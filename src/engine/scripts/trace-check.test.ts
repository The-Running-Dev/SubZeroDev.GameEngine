/**
 * S173 — the trace checker accepts what the engine actually emits and names what it must not.
 *
 * Every committed replay fixture whose campaign one of the compositions below holds is played
 * through a session store, and its records must check ok (S173.4). Then one mutation per model —
 * a reordered pair, a dropped migration, an action after the end — must be named by index.
 * Beside the other campaign-playing tests under `scripts/`, since the core's dependency-arrow
 * rule (04 §1.1) keeps kinds out of `src/core/**`.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { createEngine } from "../src/core/kernel/engine.js";
import { createSessionLayer } from "../src/core/session/store.js";
import { buildValidatedContentRegistry } from "../src/core/validation/tiered.js";
import { createContentArchive, type ContentArchive } from "../src/core/registry/archive.js";
import type { KindRegistry } from "../src/core/kernel/types.js";
import type { ContentRegistry } from "../src/core/registry/types.js";
import type { EmittedRecord } from "../src/core/observability/types.js";
import type { ReplayFixture } from "../src/core/replay/types.js";
import type { SessionPersistence, StoredSaveRecord, StoredSessionRecord } from "../src/core/session/types.js";
import type { StoryGraphCampaign } from "../src/kinds/story-graph/campaign.js";
import { simulationKind } from "../src/kinds/simulation/kind.js";
import { WORLD_GRAPH_EVENTS } from "../src/kinds/world-graph/events.js";
import { buildBulgariaBureaucracyCampaign, BULGARIA_BUREAUCRACY_CAMPAIGN_ID } from "../src/campaigns/bulgaria-bureaucracy.js";
import { STABLE_LIFE_CAMPAIGN_ID } from "../src/campaigns/stable-life.js";
import { bulgariaCulturePack, resolveStableLifeRegistry, stableLifeBasePack } from "../src/campaigns/stable-life-packs.js";
import { FIXTURES_DIR, fixtureNamesByPrefix, loadFixture } from "../src/campaigns/replay-corpus.js";

import { buildRegistry } from "./capture-save-fixtures.js";
import { checkSessionLifecycle, checkTrace, checkWorldGraphTicks, WORLD_GRAPH_STAGES } from "./trace-check.js";

interface Composition {
  readonly kinds: KindRegistry;
  readonly registry: ContentRegistry;
  readonly archive?: ContentArchive;
}

/** Bureaucracy plus the `2.1.0` epoch `bureaucracy-epoch-crossing` adopts, as its replay test derives it. */
function storyGraph(): Composition {
  const { kinds, registry } = buildRegistry("story-graph");
  const built = buildBulgariaBureaucracyCampaign();
  if (!built.ok || !built.value) throw new Error("expected bulgaria-bureaucracy to build");
  const content = built.value.campaign.content as StoryGraphCampaign;
  const next = buildValidatedContentRegistry([{
    ...built.value,
    campaign: { ...built.value.campaign, version: "2.1.0", content: { ...content, variables: { ...content.variables, forms_refiled: { type: "int", initial: 0 } } } },
  }], kinds);
  if (!next.ok || !next.value) throw new Error("expected the 2.1.0 epoch to validate");
  const archive = createContentArchive({ kinds, initial: registry });
  if (!archive.publish(next.value).ok) throw new Error("expected the 2.1.0 epoch to publish");
  return { kinds, registry, archive };
}

/** Stable Life with the Bulgarian culture pack, as the `bulgaria-stable-life-*` fixtures were captured. */
function bulgarianStableLife(): Composition {
  const kinds = { simulation: simulationKind } as unknown as KindRegistry;
  const result = resolveStableLifeRegistry([stableLifeBasePack, bulgariaCulturePack], kinds);
  if (!result.ok || !result.value) throw new Error("expected the Bulgarian pack set to resolve");
  return { kinds, registry: result.value };
}

/** Tried in order; a fixture plays under the first whose registry holds its campaign. */
const COMPOSITIONS: readonly (() => Composition)[] = [
  storyGraph,
  () => buildRegistry("simulation"),
  () => buildRegistry("world-graph"),
];

function makePersistence() {
  const rows = new Map<string, StoredSessionRecord>();
  const saves = new Map<string, StoredSaveRecord>();
  const persistence: SessionPersistence = {
    sessions: {
      get: async (id) => (rows.has(id) ? { ...rows.get(id)! } : undefined),
      put: async (record) => void rows.set(record.sessionId, { ...record }),
      delete: async (id) => void rows.delete(id),
    },
    saves: {
      get: async (id) => (saves.has(id) ? { ...saves.get(id)! } : undefined),
      put: async (record) => void saves.set(record.saveId, { ...record }),
      listByProfile: async (profileId) => [...saves.values()].filter((row) => row.profileId === profileId),
      delete: async (id) => void saves.delete(id),
    },
  };
  return { saves, persistence };
}

/** A session store over `composition` whose records land in `records`; `offer` is its content channel. */
function openStore(composition: Composition, records: EmittedRecord[], persistence?: SessionPersistence) {
  const channel: { offer: string | undefined } = { offer: undefined };
  const engine = createEngine({ kinds: composition.kinds, registry: composition.registry, ...(composition.archive ? { archive: composition.archive } : {}) });
  const store = createSessionLayer({
    engine,
    registry: composition.registry,
    content: { current: () => channel.offer },
    recordSink: { write: (record) => records.push(record) },
    ...(persistence ? { persistence } : {}),
  });
  return { store, channel };
}

/** Plays `fixture` through a session store, an adoption offered with the action before it (16 §5.3). */
async function playFixture(fixture: ReplayFixture, composition: Composition, records: EmittedRecord[]) {
  const { store, channel } = openStore(composition, records);
  const { sessionId } = await store.createSession(fixture.config);
  for (const [index, submission] of fixture.submissions.entries()) {
    if ("adopt" in submission) continue;
    const next = fixture.submissions[index + 1];
    if (next !== undefined && "adopt" in next) channel.offer = next.adopt;
    if ("result" in submission) await store.reportResult(sessionId, submission.result);
    else await store.submitAction(sessionId, submission.actionId, submission.params);
  }
  return { store, sessionId };
}

function composeFor(fixture: ReplayFixture): Composition | undefined {
  if (fixture.name.startsWith("bulgaria-stable-life-")) return bulgarianStableLife();
  for (const compose of COMPOSITIONS) {
    const composition = compose();
    if (composition.registry.campaigns.has(fixture.config.campaignId)) return composition;
  }
  return undefined;
}

/** The fixtures this test plays — every committed one a composition above holds. */
const FIXTURE_NAMES = fixtureNamesByPrefix("", FIXTURES_DIR).filter((name) => composeFor(loadFixture(name, FIXTURES_DIR)) !== undefined);

async function fixtureTrace(name: string): Promise<EmittedRecord[]> {
  const fixture = loadFixture(name, FIXTURES_DIR);
  const records: EmittedRecord[] = [];
  await playFixture(fixture, composeFor(fixture)!, records);
  return records;
}

const names = (records: readonly EmittedRecord[]) => records.map((record) => record.event.name);

describe("S173.4 — traces from the committed replay fixtures check ok", () => {
  it("plays fixtures of every kind", () => {
    const kinds = new Set(FIXTURE_NAMES.flatMap((name) => Object.keys(composeFor(loadFixture(name, FIXTURES_DIR))!.kinds)));
    expect([...kinds].sort()).toEqual(["simulation", "story-graph", "world-graph"]);
    expect(FIXTURE_NAMES).toContain("bureaucracy-epoch-crossing");
  });

  it.each(FIXTURE_NAMES)("%s", async (name) => {
    const records = await fixtureTrace(name);
    expect(records.length).toBeGreaterThan(0);
    expect(checkTrace(records)).toEqual({ ok: true });
  });
});

describe("S173.3 — the session lifecycle model", () => {
  it("accepts create, accept, refuse, adopt, save, a migrating load, end, and a refusal after the end", async () => {
    const records: EmittedRecord[] = [];

    // Create, accept, adopt and refuse on story-graph, then save.
    const shared = makePersistence();
    const story = openStore(storyGraph(), records, shared.persistence);
    const created = await story.store.createSession({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: "bureaucracy-seed-1" });
    story.channel.offer = "2.1.0";
    expect((await story.store.submitAction(created.sessionId, "wait")).ok).toBe(true);
    expect((await story.store.submitAction(created.sessionId, "no_such_action")).ok).toBe(false);
    const { saveId } = await story.store.saveGame(created.sessionId);
    await story.store.loadGame(saveId);

    // A save that needs migration (S172.3's fixture) loads in a second store.
    const migrating = makePersistence();
    migrating.saves.set("s173", {
      saveId: "s173", campaignId: STABLE_LIFE_CAMPAIGN_ID, savedAt: "2026-12-03T00:00:00.000Z", savedAtSeq: 10, audience: "player",
      blob: readFileSync(fileURLToPath(new URL("../fixtures/saves/simulation-0.10.0-kind-1.0.0.json", import.meta.url)), "utf8").trim(),
    });
    const simulation = openStore(buildRegistry("simulation"), records, migrating.persistence);
    const loaded = await simulation.store.loadGame("s173");
    expect((await simulation.store.submitAction(loaded.sessionId, "end_week")).ok).toBe(true);

    // A world-graph session played to its end, then refused.
    const { store, sessionId } = await playFixture(loadFixture("world-graph-mvp-loss", FIXTURES_DIR), buildRegistry("world-graph"), records);
    expect((await store.submitAction(sessionId, "advance_ticks", { ticks: 1 })).ok).toBe(false);

    for (const expected of [
      "core.game.created", "core.action.accepted", "core.content.adopted", "core.action.rejected", "session.save.written",
      "core.migration.applied", "session.load.completed", "core.game.ended",
    ]) expect(names(records)).toContain(expected);
    expect(checkSessionLifecycle(records)).toEqual({ ok: true });
  });

  it("names a dropped migration at the load that reported it", async () => {
    const records: EmittedRecord[] = [];
    const migrating = makePersistence();
    migrating.saves.set("s173", {
      saveId: "s173", campaignId: STABLE_LIFE_CAMPAIGN_ID, savedAt: "2026-12-03T00:00:00.000Z", savedAtSeq: 10, audience: "player",
      blob: readFileSync(fileURLToPath(new URL("../fixtures/saves/simulation-0.10.0-kind-1.0.0.json", import.meta.url)), "utf8").trim(),
    });
    const { store } = openStore(buildRegistry("simulation"), records, migrating.persistence);
    await store.loadGame("s173");
    expect(checkSessionLifecycle(records)).toEqual({ ok: true });

    const dropped = records.filter((record) => record.event.name !== "core.migration.applied");
    expect(dropped.length).toBe(records.length - 1);
    const index = names(dropped).indexOf("session.load.completed");
    expect(checkSessionLifecycle(dropped)).toEqual({ ok: false, index, name: "session.load.completed", rule: "migration-recorded" });
  });

  it("names an action accepted after the end", async () => {
    const records = await fixtureTrace("world-graph-mvp-loss");
    const ended = names(records).lastIndexOf("core.game.ended");
    const accepted = records[names(records).lastIndexOf("core.action.accepted")]!;
    expect(ended).toBeGreaterThan(-1);
    const mutated = [...records, { ...accepted, event: { ...accepted.event, seq: (accepted.event as { seq: number }).seq + 1 } } as EmittedRecord];
    expect(checkSessionLifecycle(mutated)).toEqual({ ok: false, index: records.length, name: "core.action.accepted", rule: "action-after-end" });
  });
});

/** One hand-built record of session `s1`, game `g1`: the opening span unless `span` says otherwise. */
function rec(name: string, seq: number | undefined, data?: Record<string, string | number | boolean>, span = "load"): EmittedRecord {
  const event = seq === undefined
    ? { name, severity: "info" as const, ordinal: 0, scope: "system" as const, ...(data ? { data } : {}) }
    : { name, severity: "info" as const, ordinal: 0, scope: "game" as const, gameId: "g1", seq, ...(data ? { data } : {}) };
  return { event, emittedAt: "2026-12-03T00:00:00Z", traceId: span, spanId: span, attempt: 0, sessionId: "s1" };
}

const migrated = (migrator: string, seq = 4) => rec("core.migration.applied", seq, { migrator, fromVersion: 1, toVersion: 2 });
const loaded = (migrations: number) => rec("session.load.completed", undefined, { replayCompatible: migrations === 0, migrations });

describe("S173.3 — a load's opening resolution, from hand-built records", () => {
  it("counts an adoption inside a migrating load, so the next action stands one seq later", () => {
    const records = [migrated("kind"), migrated("campaign"), rec("core.content.adopted", 4), loaded(2), rec("core.action.accepted", 5, undefined, "next")];
    expect(checkSessionLifecycle(records)).toEqual({ ok: true });
    const stale = [...records.slice(0, 4), rec("core.action.accepted", 4, undefined, "next")];
    expect(checkSessionLifecycle(stale)).toEqual({ ok: false, index: 4, name: "core.action.accepted", rule: "accepted-at-current-seq" });
  });

  it("names a campaign migration recorded before the kind's", () => {
    const records = [migrated("campaign"), migrated("kind"), loaded(2)];
    expect(checkSessionLifecycle(records)).toEqual({ ok: false, index: 1, name: "core.migration.applied", rule: "migration-order" });
  });

  it("names one migrator recorded twice in one load", () => {
    const records = [migrated("kind"), migrated("kind"), loaded(2)];
    expect(checkSessionLifecycle(records)).toEqual({ ok: false, index: 1, name: "core.migration.applied", rule: "migration-order" });
  });

  it("passes a failed load that left only diagnostics", () => {
    expect(checkSessionLifecycle([rec("core.content.pinned", 4)])).toEqual({ ok: true });
  });

  it("names a migration from a load that never opened the session", () => {
    expect(checkSessionLifecycle([migrated("kind")])).toEqual({ ok: false, index: 0, name: "core.migration.applied", rule: "event-before-session" });
  });
});

describe("S173.2 — the world-graph stage and tick model", () => {
  it("maps every world-graph event to a stage", () => {
    expect(Object.keys(WORLD_GRAPH_STAGES).sort()).toEqual(Object.keys(WORLD_GRAPH_EVENTS).sort());
  });

  const TICK_FINALIZE_STAGE = (WORLD_GRAPH_STAGES.tickFinalized as readonly number[])[0];

  it("names the later event of a reordered pair from two stages", async () => {
    const records = await fixtureTrace("world-graph-mvp-incidents");
    expect(checkWorldGraphTicks(records)).toEqual({ ok: true });
    // The first adjacent pair of pipeline events from two single-stage systems, earlier stage
    // first, swapped: the earlier-stage event now follows a later stage of the same tick.
    const stageOf = (record: EmittedRecord): number | undefined => {
      const key = (Object.keys(WORLD_GRAPH_EVENTS) as (keyof typeof WORLD_GRAPH_EVENTS)[]).find(
        (candidate) => WORLD_GRAPH_EVENTS[candidate].name === record.event.name,
      );
      const stages = key === undefined ? undefined : WORLD_GRAPH_STAGES[key];
      return Array.isArray(stages) && stages.length === 1 ? stages[0] : undefined;
    };
    const first = records.findIndex((record, index) => {
      const next = records[index + 1];
      const [here, there] = [stageOf(record), next && stageOf(next)];
      return here !== undefined && there !== undefined && here < there && there !== TICK_FINALIZE_STAGE;
    });
    expect(first).toBeGreaterThanOrEqual(0);
    const swapped = [...records];
    [swapped[first], swapped[first + 1]] = [swapped[first + 1]!, swapped[first]!];
    expect(checkWorldGraphTicks(swapped)).toEqual({ ok: false, index: first + 1, name: records[first]!.event.name, rule: "stage-regressed" });
  });

  it("names a tick that moves without a finalize", async () => {
    const records = await fixtureTrace("world-graph-mvp-incidents");
    const finalized = names(records).indexOf(WORLD_GRAPH_EVENTS.tickFinalized.name);
    const dropped = records.filter((_, index) => index !== finalized);
    const verdict = checkWorldGraphTicks(dropped);
    // With the finalize gone the batch never closes, so the next tick's first event runs the
    // pipeline backwards inside the same batch: named there, not left to the batch's end.
    expect(verdict).toMatchObject({ ok: false, rule: "stage-regressed" });
    if (verdict.ok) return;
    expect(verdict.index).toBeGreaterThanOrEqual(finalized);
    expect(verdict.name).toBe(dropped[verdict.index]!.event.name);
    expect(names(dropped.slice(finalized, verdict.index))).not.toContain(WORLD_GRAPH_EVENTS.batchEnded.name);
  });
});
