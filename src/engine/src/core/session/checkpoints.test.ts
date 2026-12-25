/**
 * S176 — per-entry checkpoints (20-contract.md §7.2, §7.4, "Capturing a session"; 07 §6).
 *
 * The session layer records one checkpoint per committed entry; a capture carries them; and
 * `compareCheckpoints` replays the capture and names the first entry whose replayed state or
 * events stopped matching. Each mutation below leaves the replay verdict at `match` — which is
 * exactly the case the comparison exists for: the verdict says nothing diverged, the comparison
 * says where the run changed anyway.
 */

import { describe, it, expect } from "vitest";
import { createEngine } from "../kernel/engine.js";
import { createCountingIds } from "../determinism/counting-ids.js";
import { createInMemoryProfileStore } from "./profile-store.js";
import { createSessionLayer } from "./store.js";
import { checkpointOf } from "./checkpoints.js";
import { compareCheckpoints, runReplayFixture, buildReplayOutcome, type ReplayRunnerContext } from "../replay/runner.js";
import type { ReplayFixture } from "../replay/types.js";
import type { AdvanceResult, GameState, Kind, KindRegistry } from "../kernel/types.js";
import type { Campaign, ContentRegistry } from "../registry/types.js";
import type { IdSource } from "../composition/types.js";
import type { SessionPersistence, StoredSaveRecord, StoredSessionRecord } from "./types.js";
import { ENGINE_VERSION } from "../../version.js";

const FIXED_IDS: IdSource = { newGameId: () => "replay-game-id", newSeed: () => "fixed-seed" };
const DIGEST = /^sha-256:[0-9a-f]{64}$/;

interface DiceState {
  total: number;
  endingId?: string;
}

/** What a changed build does differently, from the second entry (`ctx.seq >= 1`) on:
 *  `rng` draws once more before the roll it keeps, `event` emits different data over the same
 *  state, and `reject` refuses every action — so the second entry is never committed. */
type Mutation = "none" | "rng" | "event" | "reject";

function makeDiceKind(mutation: Mutation = "none"): Kind<DiceState> {
  return {
    id: "story-graph",
    version: "1.0.0",
    reasonCodes: [],
    reasonMessages: new Map(),
    eventNames: ["kind.story-graph.rolled"],
    initialState: () => ({ state: { total: 0 }, status: "active", changes: [], messages: [] }),
    availableActions: () => [
      { id: "roll", labelKey: "test.roll", available: true },
      { id: "end", labelKey: "test.end", available: true },
    ],
    scene: (state) => ({ textKey: "test.scene", text: `total=${state.total}` }),
    advance: (state, actionId, _params, ctx): AdvanceResult<DiceState> => {
      const mutated = mutation !== "none" && ctx.seq >= 1;
      if ((mutated && mutation === "reject") || (actionId !== "roll" && actionId !== "end")) {
        return { state, status: "active", changes: [], messages: [], error: { code: "unknown_action", messageKey: "core.reason.unknown_action" } };
      }
      if (actionId === "end") return { state: { ...state, endingId: "the_end" }, status: "ended", changes: [], messages: [] };
      if (mutated && mutation === "rng") ctx.rng.nextInt(0, 1_000_000);
      const roll = ctx.rng.nextInt(0, 1_000_000);
      ctx.emit.emit("kind.story-graph.rolled", "debug", { data: { parity: mutated && mutation === "event" ? "changed" : roll % 2 } });
      return { state: { ...state, total: state.total + roll }, status: "active", changes: [], messages: [] };
    },
    project: (state) => ({ total: state.total }),
    validateCampaign: () => ({ ok: true, errors: [], warnings: [] }),
    validateState: () => true,
    outcome: (state) => {
      const endingId = state.endingId ?? null;
      return { terminal: endingId !== null, terminalId: endingId, endingId };
    },
  };
}

function makeRegistry(): ContentRegistry {
  const campaign: Campaign = { id: "dice", kindId: "story-graph", version: "1", titleKey: "test.title", content: {} };
  return { campaigns: new Map([["dice", campaign]]), strings: new Map(), provenance: new Map([["dice", { strings: new Map(), attachments: [] }]]) };
}

const kindsFor = (mutation: Mutation) => ({ "story-graph": makeDiceKind(mutation) }) as unknown as KindRegistry;

function layerFor(persistence?: SessionPersistence) {
  const registry = makeRegistry();
  return createSessionLayer({
    engine: createEngine({ kinds: kindsFor("none"), registry, ids: createCountingIds() }),
    registry,
    ...(persistence ? { persistence } : {}),
  });
}

/** The replay side: a separate engine, pinning a different `gameId` than the live session's. */
function replayContext(mutation: Mutation = "none"): ReplayRunnerContext {
  const registry = makeRegistry();
  const kinds = kindsFor(mutation);
  return { engine: createEngine({ kinds, registry, ids: FIXED_IDS }), kinds, registry, profiles: createInMemoryProfileStore(), profileId: "checkpoint-profile" };
}

const ACTIONS = ["roll", "roll", "roll", "end"] as const;

async function playAndCapture(): Promise<ReplayFixture> {
  const layer = layerFor();
  const { sessionId } = await layer.createSession({ campaignId: "dice", seed: "fixed-seed" });
  for (const actionId of ACTIONS) expect((await layer.submitAction(sessionId, actionId)).ok).toBe(true);
  return layer.captureSession(sessionId, "dice");
}

describe("S176.1 — the session layer records one checkpoint per committed entry", () => {
  it("a capture carries a checkpoint for every entry, in log order, under this engine version", async () => {
    const captured = await playAndCapture();
    expect(captured.checkpoints?.map((c) => c.seq)).toEqual([0, 1, 2, 3]);
    for (const checkpoint of captured.checkpoints ?? []) {
      expect(checkpoint.engineVersion).toBe(ENGINE_VERSION);
      expect(checkpoint.state).toMatch(DIGEST);
      expect(checkpoint.events).toMatch(DIGEST);
    }
  });

  it("two sessions of the same inputs record the same checkpoints, though their gameIds differ", async () => {
    const [a, b] = [await playAndCapture(), await playAndCapture()];
    expect(a.checkpoints).toEqual(b.checkpoints);
  });

  it("a rejected submission records nothing", async () => {
    const layer = layerFor();
    const { sessionId } = await layer.createSession({ campaignId: "dice", seed: "fixed-seed" });
    expect((await layer.submitAction(sessionId, "roll")).ok).toBe(true);
    expect((await layer.submitAction(sessionId, "no-such-action")).ok).toBe(false);
    const captured = await layer.captureSession(sessionId, "dice");
    expect(captured.checkpoints?.map((c) => c.seq)).toEqual([0]);
  });

  it("a branch keeps exactly the source's checkpoints for the entries it retains", async () => {
    const layer = layerFor();
    const { sessionId } = await layer.createSession({ campaignId: "dice", seed: "fixed-seed" });
    for (const actionId of ACTIONS) await layer.submitAction(sessionId, actionId);
    const source = await layer.captureSession(sessionId, "source");
    const branch = await layer.branchSession(sessionId, 2);
    const captured = await layer.captureSession(branch.sessionId, "branch");
    expect(captured.checkpoints).toEqual(source.checkpoints?.slice(0, 2));
  });

  it("a session made by loadGame starts with none, so its capture omits the field", async () => {
    const layer = layerFor();
    const { sessionId } = await layer.createSession({ campaignId: "dice", seed: "fixed-seed" });
    await layer.submitAction(sessionId, "roll");
    const { saveId } = await layer.saveGame(sessionId);
    const loaded = await layer.loadGame(saveId);
    const captured = await layer.captureSession(loaded.sessionId, "loaded");
    expect("checkpoints" in captured).toBe(false);
    await layer.submitAction(loaded.sessionId, "roll");
    expect((await layer.captureSession(loaded.sessionId, "loaded")).checkpoints?.map((c) => c.seq)).toEqual([1]);
  });

  it("a record an adapter stored without checkpoints captures without the field", async () => {
    const sessions = new Map<string, StoredSessionRecord>();
    const saves = new Map<string, StoredSaveRecord>();
    const dropping: SessionPersistence = {
      sessions: {
        get: async (id) => sessions.get(id),
        put: async (record) => {
          const rest = { ...record };
          delete rest.checkpoints;
          sessions.set(record.sessionId, rest);
        },
        delete: async (id) => void sessions.delete(id),
      },
      saves: {
        get: async (id) => saves.get(id),
        put: async (record) => void saves.set(record.saveId, record),
        listByProfile: async () => [],
        delete: async (id) => void saves.delete(id),
      },
    };
    const { sessionId } = await layerFor(dropping).createSession({ campaignId: "dice", seed: "fixed-seed" });
    await layerFor(dropping).submitAction(sessionId, "roll");
    const captured = await layerFor(dropping).captureSession(sessionId, "legacy");
    expect(captured.submissions).toHaveLength(1);
    expect("checkpoints" in captured).toBe(false);
  });

  it("an entry whose events cannot be digested has no checkpoint, and the commit stands", () => {
    const state = { actionLog: [{}] } as unknown as GameState;
    const events = [{ scope: "system", name: "core.test", severity: "debug", ordinal: 0, data: { bad: Number.NaN } }];
    expect(checkpointOf(state, events as never)).toBeUndefined();
  });
});

describe("S176.2 — compareCheckpoints names the first entry a replay stopped matching", () => {
  it("an unchanged build compares every checkpoint equal", async () => {
    const captured = await playAndCapture();
    expect(await compareCheckpoints(replayContext(), captured)).toEqual({ kind: "equal", compared: 4, skipped: 0 });
  });

  it("a build that consumes the RNG differently differs on state at the first entry it changed", async () => {
    const captured = await playAndCapture();
    const ctx = replayContext("rng");
    const outcome = await buildReplayOutcome(replayContext(), captured);
    if (outcome.kind !== "outcome") throw new Error("expected an outcome");
    expect(await runReplayFixture(ctx, captured, outcome.outcome)).toEqual({ kind: "match" });
    expect(await compareCheckpoints(ctx, captured)).toEqual({
      kind: "differs",
      index: 1,
      seq: 1,
      digest: "state",
      expected: captured.checkpoints?.[1]?.state,
      actual: expect.stringMatching(DIGEST),
    });
  });

  it("a build that emits different event data over the same state differs on events", async () => {
    const captured = await playAndCapture();
    const ctx = replayContext("event");
    const outcome = await buildReplayOutcome(replayContext(), captured);
    if (outcome.kind !== "outcome") throw new Error("expected an outcome");
    expect(await runReplayFixture(ctx, captured, outcome.outcome)).toEqual({ kind: "match" });
    expect(await compareCheckpoints(ctx, captured)).toEqual({
      kind: "differs",
      index: 1,
      seq: 1,
      digest: "events",
      expected: captured.checkpoints?.[1]?.events,
      actual: expect.stringMatching(DIGEST),
    });
  });

  it("an entry the replay never committed differs with actual: null, at the submission that first tried", async () => {
    const captured = await playAndCapture();
    expect(await compareCheckpoints(replayContext("reject"), captured)).toEqual({
      kind: "differs",
      index: 1,
      seq: 1,
      digest: "state",
      expected: captured.checkpoints?.[1]?.state,
      actual: null,
    });
  });

  it("a checkpoint past the last submission differs at index submissions.length", async () => {
    const captured = await playAndCapture();
    const truncated: ReplayFixture = { ...captured, submissions: captured.submissions.slice(0, 2) };
    expect(await compareCheckpoints(replayContext(), truncated)).toMatchObject({ kind: "differs", index: 2, seq: 2, actual: null });
  });

  it("checkpoints from another engine version are skipped, never compared", async () => {
    const captured = await playAndCapture();
    const elsewhere = (captured.checkpoints ?? []).map((c) => ({ ...c, engineVersion: "0.0.0-elsewhere", state: "sha-256:0" }));
    expect(await compareCheckpoints(replayContext("rng"), { ...captured, checkpoints: elsewhere })).toEqual({ kind: "not_comparable", skipped: 4 });
    const mixed = [...elsewhere.slice(0, 1), ...(captured.checkpoints ?? []).slice(1)];
    expect(await compareCheckpoints(replayContext(), { ...captured, checkpoints: mixed })).toEqual({ kind: "equal", compared: 3, skipped: 1 });
  });

  it("a fixture with no checkpoints is not comparable, and nothing is replayed", async () => {
    const captured = await playAndCapture();
    const bare = { ...captured };
    delete bare.checkpoints;
    expect(await compareCheckpoints(replayContext(), { ...bare, campaignVersion: "missing" })).toEqual({ kind: "not_comparable", skipped: 0 });
  });

  it("a fixture the oracle cannot run is unrunnable, as the verdict would be", async () => {
    const captured = await playAndCapture();
    expect(await compareCheckpoints(replayContext(), { ...captured, campaignVersion: "missing" })).toEqual({ kind: "unrunnable", reason: "campaign_version_missing" });
  });

  it("comparing writes nothing to the context's profile store", async () => {
    const captured = await playAndCapture();
    const ctx = replayContext();
    await compareCheckpoints(ctx, captured);
    expect((await ctx.profiles.load(ctx.profileId)).profile.achievements).toEqual([]);
  });
});
