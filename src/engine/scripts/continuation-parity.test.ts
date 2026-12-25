/**
 * S172 — a save is a true continuation point. For each kind, a live session and a session
 * loaded from its save, in a second store that shares only persistence, take the same suffix;
 * at least one suffix action draws from the RNG. Everything that could differ (state, views,
 * scenes, per-action results, emitted events) must not, beyond `gameId`, `seq` and timestamps.
 *
 * Lives beside the W104 save-fixture tests rather than under `src/core/session/`: it plays real
 * campaigns, and the core's dependency-arrow lint rule (04 §1.1) keeps kinds out of `src/core/**`,
 * tests included.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { createEngine } from "../src/core/kernel/engine.js";
import { createInMemorySessionStore } from "../src/core/session/store.js";
import type { ActionParams, Kind, KindContext, KindRegistry } from "../src/core/kernel/types.js";
import type { EmittedRecord } from "../src/core/observability/types.js";
import type { SessionPersistence, SessionStore, StoredSaveRecord, StoredSessionRecord } from "../src/core/session/types.js";
import { BULGARIA_BUREAUCRACY_CAMPAIGN_ID } from "../src/campaigns/bulgaria-bureaucracy.js";
import { STABLE_LIFE_CAMPAIGN_ID } from "../src/campaigns/stable-life.js";
import { STABLE_LIFE_EVENTS_CAMPAIGN_ID } from "../src/campaigns/stable-life-events.js";
import { WORLD_GRAPH_MVP_CAMPAIGN_ID } from "../src/campaigns/world-graph-mvp.js";

import { buildRegistry } from "./capture-save-fixtures.js";

type KindId = "story-graph" | "simulation" | "world-graph";
type RngHandle = KindContext["rng"];
type AnyKind = Kind<unknown>;

interface Step {
  actionId: string;
  params?: ActionParams;
}

interface ParityCase {
  kindId: KindId;
  campaignId: string;
  seed: string;
  /** Played before the save: the midpoint. */
  prefix: Step[];
  /** Played by both the live and the loaded session after it. */
  suffix: Step[];
}

const CASES: ParityCase[] = [
  {
    // Seed and route from `bulgaria-bureaucracy.determinism.test.ts`: the route's random
    // nodes sit after `registry_route_listen`, so the suffix crosses a weighted pick.
    kindId: "story-graph",
    campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID,
    seed: "bureaucracy-seed-1",
    prefix: [{ actionId: "wait" }],
    suffix: [
      { actionId: "registry_route_listen" },
      { actionId: "registry_route_event_1a_proceed" },
      { actionId: "registry_route_prepare" },
    ],
  },
  {
    // The events campaign rolls its weekly events from the `end_of_week` stream.
    kindId: "simulation",
    campaignId: STABLE_LIFE_EVENTS_CAMPAIGN_ID,
    seed: "s172-simulation",
    prefix: [{ actionId: "end_week" }],
    suffix: [{ actionId: "end_week" }, { actionId: "end_week" }],
  },
  {
    // The `world-graph-mvp-incidents` replay fixture's opening, split at tick 3: its later ticks
    // roll incidents from the tick stream.
    kindId: "world-graph",
    campaignId: WORLD_GRAPH_MVP_CAMPAIGN_ID,
    seed: "world-graph-mvp-incidents-seed",
    prefix: [
      { actionId: "hire_staff", params: { definitionId: "cleaner" } },
      { actionId: "hire_staff", params: { definitionId: "builder" } },
      { actionId: "hire_staff", params: { definitionId: "restocker" } },
      { actionId: "advance_ticks", params: { ticks: 3 } },
    ],
    suffix: [{ actionId: "advance_ticks", params: { ticks: 6 } }],
  },
];

/** Session rows and saves in plain maps — the only thing the two stores share. */
function makeSharedPersistence() {
  const rows = new Map<string, StoredSessionRecord>();
  const saves = new Map<string, StoredSaveRecord>();
  const persistence: SessionPersistence = {
    sessions: {
      get: async (sessionId) => {
        const row = rows.get(sessionId);
        return row ? { ...row } : undefined;
      },
      put: async (record) => {
        rows.set(record.sessionId, { ...record });
      },
      delete: async (sessionId) => void rows.delete(sessionId),
    },
    saves: {
      get: async (saveId) => {
        const row = saves.get(saveId);
        return row ? { ...row } : undefined;
      },
      put: async (record) => {
        saves.set(record.saveId, { ...record });
      },
      listByProfile: async (profileId) => [...saves.values()].filter((row) => row.profileId === profileId),
      delete: async (saveId) => {
        saves.delete(saveId);
      },
    },
  };
  return { rows, saves, persistence };
}

/** Counts every call made on an RNG handle — enough to prove a draw happened. */
function countingRng(handle: RngHandle, draws: { count: number }): RngHandle {
  return new Proxy(handle, {
    get(target, property, receiver) {
      const value: unknown = Reflect.get(target, property, receiver);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        draws.count += 1;
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
}

/** The kinds as given, except `advance` sees an RNG that counts its draws. */
function countingKinds(kinds: KindRegistry, draws: { count: number }): KindRegistry {
  const wrapped: Record<string, AnyKind> = {};
  for (const [id, kind] of Object.entries(kinds) as [string, AnyKind][]) {
    const counted = Object.create(kind) as AnyKind;
    counted.advance = (state: unknown, actionId: string, params: ActionParams | undefined, ctx: KindContext) =>
      kind.advance(state, actionId, params, {
        ...ctx,
        rng: countingRng(ctx.rng, draws),
        derive: (streamId: Parameters<KindContext["derive"]>[0]) => countingRng(ctx.derive(streamId), draws),
      });
    wrapped[id] = counted;
  }
  return wrapped as unknown as KindRegistry;
}

interface Side {
  store: SessionStore;
  records: EmittedRecord[];
  draws: { count: number };
}

/** One store with its own engine, record sink and draw counter over the shared persistence. */
function openSide(kindId: KindId, persistence: SessionPersistence): Side {
  const { kinds, registry } = buildRegistry(kindId);
  const draws = { count: 0 };
  const records: EmittedRecord[] = [];
  const engine = createEngine({ kinds: countingKinds(kinds, draws), registry });
  const store = createInMemorySessionStore({ engine, registry, persistence, recordSink: { write: (record) => records.push(record) } });
  return { store, records, draws };
}

async function play(store: SessionStore, sessionId: string, steps: Step[]) {
  const results = [];
  for (const step of steps) {
    const result = await store.submitAction(sessionId, step.actionId, step.params);
    expect(result.ok, `${step.actionId} was refused: ${JSON.stringify(result.errors)}`).toBe(true);
    results.push(result);
  }
  return results;
}

/** The stored state, with the per-session identity S172.2 allows to differ normalized. */
function storedState(row: StoredSessionRecord | undefined): Record<string, unknown> {
  if (!row) throw new Error("no stored row for the session");
  return { ...(JSON.parse(row.blob) as Record<string, unknown>), gameId: "<gameId>" };
}

/** A suffix's events, without the fields S172.2 normalizes. `emittedAt` is never compared. */
function suffixEvents(records: EmittedRecord[], from: number, sessionId: string) {
  return records
    .slice(from)
    .filter((record) => record.sessionId === sessionId)
    .map((record) => {
      const event: Record<string, unknown> = { ...record.event };
      delete event["gameId"];
      delete event["seq"];
      return event;
    });
}

describe("S172 — a loaded save continues exactly as the live session does", () => {
  it.each(CASES)("$kindId ($campaignId): state, projection and events match after the suffix", async (parity) => {
    const shared = makeSharedPersistence();
    const live = openSide(parity.kindId, shared.persistence);

    const created = await live.store.createSession({ campaignId: parity.campaignId, seed: parity.seed });
    await play(live.store, created.sessionId, parity.prefix);
    const { saveId } = await live.store.saveGame(created.sessionId);

    // S172.1: a second store, sharing nothing but persistence, loads the save.
    const restored = openSide(parity.kindId, shared.persistence);
    const loaded = await restored.store.loadGame(saveId);
    expect(storedState(shared.rows.get(loaded.sessionId))).toEqual(storedState(shared.rows.get(created.sessionId)));

    const liveMark = live.records.length;
    const restoredMark = restored.records.length;
    live.draws.count = 0;
    restored.draws.count = 0;

    const liveResults = await play(live.store, created.sessionId, parity.suffix);
    const restoredResults = await play(restored.store, loaded.sessionId, parity.suffix);

    // S172.1: the suffix exercised the RNG, on both sides.
    expect(live.draws.count).toBeGreaterThan(0);
    expect(restored.draws.count).toBe(live.draws.count);

    // S172.2: serialized state, projection, per-action results and events.
    expect(storedState(shared.rows.get(loaded.sessionId))).toEqual(storedState(shared.rows.get(created.sessionId)));
    expect(await restored.store.getView(loaded.sessionId)).toEqual(await live.store.getView(created.sessionId));
    expect(await restored.store.getScene(loaded.sessionId)).toEqual(await live.store.getScene(created.sessionId));
    expect(restoredResults).toEqual(liveResults);

    const liveEvents = suffixEvents(live.records, liveMark, created.sessionId);
    expect(liveEvents.length).toBeGreaterThan(0);
    expect(suffixEvents(restored.records, restoredMark, loaded.sessionId)).toEqual(liveEvents);
  });
});

/**
 * S172.3 — `simulation-0.10.0-kind-1.0.0.json` was written by the engine at tag v0.10.0 (b7e21e7),
 * where the simulation kind was 1.0.0, from that tag's own source: stable-life played through its
 * `stable-life-education` replay fixture, then `buildSaveEnvelope` + `serializeSaveEnvelope`, as
 * `capture-save-fixtures.ts` does today. Two runs were byte-identical (sha256 0dd3981a…afb0fd).
 * Kind 1.1.0's `migrateSimulationKindState` adds `utilitiesCents` and `transportCents` to housing.
 */
describe("S172.3 — a save that needs migration loads, keeps its facts, and plays on", () => {
  const FIXTURE = fileURLToPath(new URL("../fixtures/saves/simulation-0.10.0-kind-1.0.0.json", import.meta.url));

  it("migrates kind 1.0.0 → 1.1.0, keeps every saved fact, accepts end_week, and is not replay-compatible", async () => {
    const blob = readFileSync(FIXTURE, "utf8").trim();
    const saved = JSON.parse(blob) as { kindVersion: string; state: { kindState: { player: { housing: Record<string, unknown> } } & Record<string, unknown> } };
    expect(saved.kindVersion).toBe("1.0.0");
    expect(saved.state.kindState.player.housing).not.toHaveProperty("utilitiesCents");

    const shared = makeSharedPersistence();
    shared.saves.set("s172", {
      saveId: "s172", campaignId: STABLE_LIFE_CAMPAIGN_ID, blob,
      savedAt: "2026-12-03T00:00:00.000Z", savedAtSeq: 10, audience: "player",
    });
    const side = openSide("simulation", shared.persistence);
    const { sessionId } = await side.store.loadGame("s172");

    const row = shared.rows.get(sessionId)!;
    expect(row.replayCompatible).toBe(false);

    // Every fact the save carried survives; the migration adds exactly the two fields it names.
    const migrated = (JSON.parse(row.blob) as { kindState: typeof saved.state.kindState }).kindState;
    const expected = structuredClone(saved.state.kindState);
    expected.player.housing = { utilitiesCents: 0, transportCents: 0, ...expected.player.housing };
    expect(migrated).toEqual(expected);

    await play(side.store, sessionId, [{ actionId: "end_week" }]);
    expect(shared.rows.get(sessionId)!.replayCompatible).toBe(false);
  });
});
