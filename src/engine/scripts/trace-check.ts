/**
 * S173 — a trace invariant checker. It reads the records a session store emitted (05 §6) and
 * either accepts them or names the first invalid transition: its index in the input, the
 * record's event name and the rule it broke. Test-only, and outside the package: it reads the
 * observability stream, which never feeds back into play (05 §1), so it can constrain nothing
 * at runtime and ships nowhere.
 *
 * Two models, each run per session (`EmittedRecord.sessionId`), over the records in emission order:
 *
 * - **Session lifecycle.** A session opens with `core.game.created` or `session.load.completed`.
 *   Only the opening resolution's own records (its span, its game) come before it, and they are
 *   held to the same rules once it opens; a session that never opens holds no progress. An
 *   accepted action, an adoption and a save each stand at the session's current seq; a refusal or
 *   a pin changes nothing. Every `core.migration.applied` of a load comes before its
 *   `session.load.completed`, in the same span, kind before campaign, and their count is the one
 *   the load reports — so a dropped migration is caught, and a migrated load is never
 *   replay-compatible. Nothing is accepted after `core.game.ended`.
 *
 * - **World-graph tick pipeline.** The stage of a world-graph event is the tick-pipeline system
 *   that emits it (`src/kinds/world-graph/tick/order.ts`); the kind emits no per-system event, so
 *   the stage is read from the event name, and a name more than one system emits maps to each of
 *   their stages. Within a tick the stage never decreases; pipeline events appear only inside a
 *   batch; the tick moves only when `tick.finalized` closes it, and a batch starts and ends on the
 *   tick the session stands on.
 *
 * A branch's replay records are attributed to the source session (05 §8.1), so a trace that
 * includes `branchSession` is outside the session model; branches are held to their source by
 * the replay-equivalence tests instead.
 */

import type { EmittedRecord } from "../src/core/observability/types.js";
import { WORLD_GRAPH_EVENTS } from "../src/kinds/world-graph/events.js";

export type TraceVerdict = { readonly ok: true } | { readonly ok: false; readonly index: number; readonly name: string; readonly rule: string };

const OK: TraceVerdict = { ok: true };

type WorldGraphEventKey = keyof typeof WORLD_GRAPH_EVENTS;

/**
 * Every world-graph event's stages: the indices, in `TICK_SYSTEMS` order, of the systems that emit
 * it. An empty list is an event only a player action emits, never the pipeline; `batch` marks the
 * two events that bracket a batch.
 */
export const WORLD_GRAPH_STAGES: Readonly<Record<WorldGraphEventKey, readonly number[] | "batch">> = {
  // 0 scenario · 1 guest-spawn · 2 guest-needs · 3 guest-service · 4 queues · 5 guest-intent
  // 6 guest-path · 7 guest-move · 8 task-generate · 9 task-assign · 10 staff-work · 11 construction
  // 12 buildings · 13 cleanliness-wear · 14 finance · 15 incidents · 16 objectives · 17 failure
  // 18 alerts · 19 tick-finalize
  scenarioEffectApplied: [0, 13],
  guestSpawned: [1],
  guestMeterChanged: [2],
  guestServed: [3],
  queueAbandoned: [4],
  queueJoined: [4],
  serviceStarted: [4],
  guestIntentSelected: [5],
  guestPathCommitted: [6],
  guestPathFailed: [6],
  guestMoved: [7],
  guestDeparted: [7],
  taskCandidateGenerated: [8],
  staffTaskAssigned: [9],
  staffMoved: [10],
  staffTaskCancelled: [10],
  staffTaskCompleted: [10, 11, 12],
  incidentResolved: [10, 15],
  constructionProgressed: [11],
  constructionCompleted: [11],
  buildingMeterChanged: [13],
  buildingStatusChanged: [13],
  financeCharged: [14],
  incidentRaised: [15],
  objectiveProgressed: [16],
  objectiveMet: [16],
  failureProgressed: [17],
  failureTriggered: [17],
  scenarioResolved: [17],
  achievementUnlocked: [18],
  alertCleared: [18],
  alertRaised: [18],
  tickFinalized: [19],
  buildingPlaced: [],
  buildingDemolished: [],
  staffHired: [],
  staffFired: [],
  staffAssigned: [],
  alertDismissed: [],
  batchStarted: "batch",
  batchEnded: "batch",
};

/** Names a player action also emits, outside any batch, as well as the pipeline inside one. */
const ALSO_FROM_ACTIONS: ReadonlySet<WorldGraphEventKey> = new Set(["buildingStatusChanged"]);

const KEY_BY_NAME: ReadonlyMap<string, WorldGraphEventKey> = new Map(
  (Object.entries(WORLD_GRAPH_EVENTS) as [WorldGraphEventKey, { name: string }][]).map(([key, entry]) => [entry.name, key]),
);

const WORLD_GRAPH_PREFIX = "kind.world-graph.";

function fail(index: number, record: EmittedRecord, rule: string): TraceVerdict {
  return { ok: false, index, name: record.event.name, rule };
}

function numberField(record: EmittedRecord, field: string): number | undefined {
  const value = record.event.data?.[field];
  return typeof value === "number" ? value : undefined;
}

function seqOf(record: EmittedRecord): number | undefined {
  return record.event.scope === "game" ? record.event.seq : undefined;
}

function spanKey(record: EmittedRecord): string {
  return `${record.traceId}/${record.spanId}`;
}

/** The records of each session, with their indices in the whole trace, in order. */
function bySession(records: readonly EmittedRecord[]): Map<string, [number, EmittedRecord][]> {
  const sessions = new Map<string, [number, EmittedRecord][]>();
  records.forEach((record, index) => {
    if (record.sessionId === undefined) return;
    const list = sessions.get(record.sessionId) ?? [];
    list.push([index, record]);
    sessions.set(record.sessionId, list);
  });
  return sessions;
}

/** The earliest failure across sessions, so a verdict names the first invalid transition. */
function earliest(verdicts: readonly TraceVerdict[]): TraceVerdict {
  let first: TraceVerdict = OK;
  for (const verdict of verdicts) {
    if (!verdict.ok && (first.ok || verdict.index < first.index)) first = verdict;
  }
  return first;
}

/** Records that only a session that opened can emit; one that never opened must hold none. */
const PROGRESS: ReadonlySet<string> = new Set([
  "core.action.accepted",
  "core.game.ended",
  "core.migration.applied",
  "session.save.written",
]);

/** The order a load runs its migrators in (04 §10.2): the kind's, then the campaign's. */
const MIGRATOR_ORDER: readonly unknown[] = ["kind", "campaign"];

function checkOneSession(entries: readonly [number, EmittedRecord][]): TraceVerdict {
  let phase: "none" | "active" | "ended" = "none";
  let gameId: string | undefined;
  let seq: number | undefined;
  /** What a session emits before the record that opens it — the resolution that opens it. */
  const opening: [number, EmittedRecord][] = [];

  /** `actual` must be the session's current seq, once that is known; a load learns it here. */
  const atSeq = (actual: number | undefined): boolean => {
    if (actual === undefined) return true;
    if (seq === undefined) seq = actual;
    return actual === seq;
  };

  /** One record of an open session, against the rules; `undefined` when it is valid. */
  const step = (index: number, record: EmittedRecord): TraceVerdict | undefined => {
    const { name } = record.event;
    switch (name) {
      case "core.action.accepted":
        if (phase === "ended") return fail(index, record, "action-after-end");
        if (!atSeq(seqOf(record))) return fail(index, record, "accepted-at-current-seq");
        seq = seqOf(record)! + 1;
        return undefined;
      case "core.content.adopted":
        if (phase === "ended") return fail(index, record, "adoption-after-end");
        if (!atSeq(seqOf(record))) return fail(index, record, "adopted-at-current-seq");
        seq = seqOf(record)! + 1;
        return undefined;
      case "core.action.rejected":
      case "core.content.pinned":
        return atSeq(seqOf(record)) ? undefined : fail(index, record, "refusal-changes-nothing");
      case "core.game.ended":
        if (phase === "ended") return fail(index, record, "ended-twice");
        phase = "ended";
        return undefined;
      case "session.save.written": {
        const count = numberField(record, "actionCount");
        if (count !== undefined && seq !== undefined && count !== seq) return fail(index, record, "save-at-current-seq");
        if (count !== undefined && seq === undefined) seq = count;
        return undefined;
      }
      default:
        // A kind's events ride the resolution that emits them, at the seq it stands on.
        return name.startsWith("kind.") && !atSeq(seqOf(record)) ? fail(index, record, "kind-event-at-current-seq") : undefined;
    }
  };

  /** The records before the opening one must be its own resolution's: in its span, of its game. */
  const strayBefore = (record: EmittedRecord): TraceVerdict => {
    for (const [index, early] of opening) {
      if (spanKey(early) !== spanKey(record)) return fail(index, early, "event-before-session");
      if (early.event.scope === "game" && record.event.scope === "game" && early.event.gameId !== record.event.gameId) {
        return fail(index, early, "foreign-game");
      }
    }
    return OK;
  };

  /** The opening resolution's other records, through the same rules, once the session is open. */
  const replayOpening = (): TraceVerdict => {
    for (const [index, early] of opening) {
      if (early.event.name === "core.migration.applied") continue;
      const verdict = step(index, early);
      if (verdict) return verdict;
    }
    return OK;
  };

  for (const [index, record] of entries) {
    const { name, scope } = record.event;

    if (scope === "game") {
      if (gameId !== undefined && record.event.gameId !== gameId) return fail(index, record, "foreign-game");
    }

    if (name === "core.migration.applied" && phase !== "none") return fail(index, record, "migration-after-open");
    if (name === "core.game.created") {
      if (phase !== "none") return fail(index, record, "session-opened-twice");
      if (seqOf(record) !== 0) return fail(index, record, "created-at-seq-0");
      const stray = strayBefore(record);
      if (!stray.ok) return stray;
      const migration = opening.find(([, early]) => early.event.name === "core.migration.applied");
      if (migration) return fail(migration[0], migration[1], "migration-outside-load");
      // The creating resolution's own records stand at seq 0, the seq the game is created on.
      phase = "active";
      seq = 0;
      if (scope === "game") gameId = record.event.gameId;
      const replayed = replayOpening();
      if (!replayed.ok) return replayed;
      continue;
    }
    if (name === "session.load.completed") {
      if (phase !== "none") return fail(index, record, "session-opened-twice");
      const stray = strayBefore(record);
      if (!stray.ok) return stray;
      const applied = opening.filter(([, early]) => early.event.name === "core.migration.applied");
      if (applied.length !== (numberField(record, "migrations") ?? 0)) return fail(index, record, "migration-recorded");
      if (applied.length > 0 && record.event.data?.["replayCompatible"] !== false) {
        return fail(index, record, "migration-not-replay-compatible");
      }
      // One load's migrators run in order, each at most once, on the one state the load migrated.
      let lastOrder = -1;
      for (const [appliedIndex, early] of applied) {
        const order = MIGRATOR_ORDER.indexOf(early.event.data?.["migrator"]);
        if (order <= lastOrder || seqOf(early) !== seqOf(applied[0]![1])) return fail(appliedIndex, early, "migration-order");
        lastOrder = order;
        if (early.event.scope === "game") gameId = early.event.gameId;
      }
      phase = "active";
      // A migration stands at the seq the migrated state does; with none, the next event says.
      seq = applied.length > 0 ? seqOf(applied[0]![1]) : undefined;
      const replayed = replayOpening();
      if (!replayed.ok) return replayed;
      continue;
    }
    if (phase === "none") {
      opening.push([index, record]);
      continue;
    }
    const verdict = step(index, record);
    if (verdict) return verdict;
  }
  // A session that never opened — a command that failed — may leave diagnostics, never progress.
  const progress = opening.find(([, early]) => PROGRESS.has(early.event.name));
  if (phase === "none" && progress) return fail(progress[0], progress[1], "event-before-session");
  return OK;
}

/** S173.3 — the session lifecycle model over every session in `records`. */
export function checkSessionLifecycle(records: readonly EmittedRecord[]): TraceVerdict {
  return earliest([...bySession(records).values()].map(checkOneSession));
}

function checkOneWorldGraph(entries: readonly [number, EmittedRecord][]): TraceVerdict {
  let tick: number | undefined;
  let inBatch = false;
  let stage = -1;
  let finalized = 0;

  for (const [index, record] of entries) {
    const { name } = record.event;
    if (!name.startsWith(WORLD_GRAPH_PREFIX)) continue;
    const key = KEY_BY_NAME.get(name);
    if (key === undefined) return fail(index, record, "unmapped-event");
    const stages = WORLD_GRAPH_STAGES[key];

    if (key === "batchStarted") {
      if (inBatch) return fail(index, record, "batch-nested");
      const startingTick = numberField(record, "startingTick");
      if (tick !== undefined && startingTick !== tick) return fail(index, record, "batch-starts-on-current-tick");
      tick = startingTick;
      inBatch = true;
      stage = -1;
      finalized = 0;
      continue;
    }
    if (key === "batchEnded") {
      if (!inBatch) return fail(index, record, "batch-end-without-start");
      if (numberField(record, "processedTicks") !== finalized) return fail(index, record, "batch-counts-finalized-ticks");
      if (numberField(record, "finalTick") !== tick) return fail(index, record, "batch-ends-on-current-tick");
      inBatch = false;
      continue;
    }
    if (stages === "batch") continue;

    if (!inBatch) {
      if (stages.length === 0 || ALSO_FROM_ACTIONS.has(key)) continue;
      return fail(index, record, "pipeline-event-outside-batch");
    }
    const next = stages.filter((candidate) => candidate >= stage).sort((a, b) => a - b)[0];
    if (next === undefined) return fail(index, record, stages.length === 0 ? "action-event-in-batch" : "stage-regressed");
    stage = next;

    const eventTick = numberField(record, "tick");
    if (eventTick !== undefined && tick !== undefined && eventTick !== tick) return fail(index, record, "event-on-processing-tick");

    if (key === "tickFinalized") {
      tick = (tick ?? 0) + 1;
      stage = -1;
      finalized += 1;
    }
  }
  return OK;
}

/** S173.2 — the world-graph stage and tick model over every session in `records`. */
export function checkWorldGraphTicks(records: readonly EmittedRecord[]): TraceVerdict {
  return earliest([...bySession(records).values()].map(checkOneWorldGraph));
}

/** S173.1 — both models; the first invalid transition either names, or ok. */
export function checkTrace(records: readonly EmittedRecord[]): TraceVerdict {
  return earliest([checkSessionLifecycle(records), checkWorldGraphTicks(records)]);
}
