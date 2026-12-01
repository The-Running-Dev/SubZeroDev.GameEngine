/**
 * Benchmark-only: many sessions on one store (S149). Concurrency, a bounded cache under churn,
 * and the transient excess of pinned sessions. Cache occupancy is inferred from the adapter's
 * reads, never read through a store method (S149.7). Performance clocks and heap readings never
 * enter engine state.
 */
import { performance } from "node:perf_hooks";
import { createEngine } from "../src/core/kernel/engine.js";
import type { Engine } from "../src/core/kernel/types.js";
import type { EmittedRecordSink, Emitter } from "../src/core/observability/types.js";
import type { SessionLayer } from "../src/core/composition/types.js";
import { createCountingIds } from "../src/core/determinism/counting-ids.js";
import { createSessionLayer } from "../src/core/session/store.js";
import { buildValidatedContentRegistry } from "../src/core/validation/tiered.js";
import {
  SESSION_KINDS, SESSION_MATRIX_VERSION, cacheLimitFor,
  type CacheChurnScenario, type ConcurrencyScenario, type PinnedExcessScenario, type PreparedManySessions,
} from "./session-bench-fixture.js";
import { createMemoryPersistence, instrument, type InstrumentedPersistence, type PersistenceFactory } from "./session-bench-persistence.js";
import { assertIdentical, countingClock, countingRecordIds, distribution, sha256, validateOptions, type Collect, type SessionBenchOptions } from "./session-bench.js";

/**
 * S149.2. The store calls `engine.withEmitter` once per command, inside the session lock, about
 * one microtask after taking it. Patching that one method on the engine object — the same
 * object, so the session layer's alias link still holds — stamps the moment, and the first
 * emitted record the command writes names its `sessionId` and `attempt`.
 */
export function lockProbe(engine: Engine): { recordSink: EmittedRecordSink; acquiredAt(sessionId: string, attempt: number): number | undefined } {
  const acquired = new Map<string, number>();
  let current: { at: number; key?: string } | undefined;
  const original = engine.withEmitter;
  (engine as { withEmitter: Engine["withEmitter"] }).withEmitter = (decorator: Emitter) => {
    const token: { at: number; key?: string } = { at: performance.now() };
    return original({
      emit(event) {
        const previous = current;
        current = token;
        try { decorator.emit(event); } finally { current = previous; }
      },
    });
  };
  return {
    recordSink: {
      write(record) {
        if (!current || current.key !== undefined || record.sessionId === undefined) return;
        current.key = `${record.sessionId}#${record.attempt}`;
        if (acquired.has(current.key)) throw new Error(`lock probe: ${current.key} acquired twice`);
        acquired.set(current.key, current.at);
      },
    },
    acquiredAt: (sessionId, attempt) => acquired.get(`${sessionId}#${attempt}`),
  };
}

interface Harness { readonly layer: SessionLayer; readonly instrumented: InstrumentedPersistence; readonly sessionIds: readonly string[] }

/** A fresh store over a fresh adapter from `create`, holding `sessions` sessions created one at a time. */
async function harness(prepared: PreparedManySessions, create: PersistenceFactory, sessions: number, cacheLimit: number | undefined, recordSink?: (engine: Engine) => EmittedRecordSink): Promise<Harness> {
  const registry = buildValidatedContentRegistry([prepared.built], SESSION_KINDS);
  if (!registry.ok || !registry.value) throw new Error(`${prepared.scenario.id}: registry failed`);
  const engine = createEngine({ kinds: SESSION_KINDS, registry: registry.value, ids: createCountingIds() });
  const instrumented = await instrument(create);
  const layer = createSessionLayer({
    engine, registry: registry.value, clock: countingClock(), recordIds: countingRecordIds(), persistence: instrumented.persistence,
    ...(cacheLimit !== undefined ? { sessionCacheLimit: cacheLimit } : {}),
    ...(recordSink ? { recordSink: recordSink(engine) } : {}),
  });
  const sessionIds: string[] = [];
  for (let i = 0; i < sessions; i += 1) {
    sessionIds.push((await layer.createSession({ campaignId: prepared.campaignId, seed: `${prepared.seed}-${i}` })).sessionId);
  }
  return { layer, instrumented, sessionIds };
}

const reads = (h: Harness): number => h.instrumented.totals().calls["sessions.get"];

async function submit(h: Harness, prepared: PreparedManySessions, sessionId: string): Promise<void> {
  const result = await h.layer.submitAction(sessionId, prepared.submission.actionId, prepared.submission.params);
  if (!result.ok) throw new Error(`${prepared.scenario.id}: ${sessionId} rejected an action`);
}

/** Every session's final committed state, by SHA-256. */
async function finalStates(h: Harness, id: string): Promise<Map<string, string>> {
  const states = new Map<string, string>();
  for (const sessionId of h.sessionIds) {
    const blob = await h.instrumented.storedBlob(sessionId);
    if (blob === undefined) throw new Error(`${id}: ${sessionId} has no stored state`);
    states.set(sessionId, sha256(blob));
  }
  return states;
}

/** S149.5: every session matches the unbounded run, or the row reports nothing. */
function assertSameStates(id: string, against: string, actual: ReadonlyMap<string, string>, expected: ReadonlyMap<string, string>): void {
  if (actual.size !== expected.size) throw new Error(`${id}: ${actual.size} sessions against ${expected.size} in the ${against} run`);
  for (const [sessionId, digest] of actual) {
    if (expected.get(sessionId) !== digest) throw new Error(`${id}: ${sessionId} differs from the ${against} run`);
  }
}

/** The same commands, one at a time, with no cache limit: the reference every bounded or concurrent run must reach. */
async function unboundedRun(prepared: PreparedManySessions, create: PersistenceFactory, sessions: number, schedule: readonly number[]): Promise<Map<string, string>> {
  const h = await harness(prepared, create, sessions, undefined);
  for (const index of schedule) await submit(h, prepared, h.sessionIds[index]!);
  if (reads(h) !== 0) throw new Error(`${prepared.scenario.id}: an unbounded cache read persistence`);
  return finalStates(h, prepared.scenario.id);
}

const heapNow = (collect: Collect): number => { collect(); return process.memoryUsage().heapUsed; };
const heapReport = (collect: Collect | undefined) => collect
  ? { measured: true as const, method: "process.memoryUsage().heapUsed after a forced collection" }
  : { measured: false as const, reason: "started without --expose-gc" };

/**
 * Touches every session, most recently used first, and counts reloads. A cache holding exactly
 * the `limit` most recent sessions hits the first `limit` and reloads the rest, each reload
 * evicting a session the probe has already passed — so a cache at its limit reloads exactly
 * `sessions - limit`, and one holding fewer reloads more.
 */
async function probe(h: Harness, mostRecentFirst: readonly string[]): Promise<number> {
  const before = reads(h);
  for (const sessionId of mostRecentFirst) await h.layer.getScene(sessionId);
  return reads(h) - before;
}

// ── S149.1–.2 ──

async function concurrencyLevel(prepared: PreparedManySessions, create: PersistenceFactory, sessions: number, actions: number) {
  let probeHandle: ReturnType<typeof lockProbe> | undefined;
  const h = await harness(prepared, create, sessions, undefined, (engine) => (probeHandle = lockProbe(engine)).recordSink);
  const locks = probeHandle!;
  const commands: { sessionId: string; attempt: number; calledAt: number; settledAt: number }[] = [];
  const start = performance.now();
  // Every session's whole sequence at once: commands to one session queue on its lock (S149.2).
  await Promise.all(h.sessionIds.flatMap((sessionId) => Array.from({ length: actions }, (_, j) => {
    const calledAt = performance.now();
    return submit(h, prepared, sessionId).then(() => { commands.push({ sessionId, attempt: j + 1, calledAt, settledAt: performance.now() }); });
  })));
  const wallMs = performance.now() - start;
  if (reads(h) !== 0) throw new Error(`${prepared.scenario.id}: an unbounded cache read persistence`);
  const samples = commands.map((c) => {
    // A fresh session's attempt j + 1 is its j-th submission: the lock grants them in call order.
    const acquiredAt = locks.acquiredAt(c.sessionId, c.attempt);
    if (acquiredAt === undefined || acquiredAt < c.calledAt || acquiredAt > c.settledAt) throw new Error(`${prepared.scenario.id}: no lock acquisition for ${c.sessionId} attempt ${c.attempt}`);
    return { latencyMs: c.settledAt - c.calledAt, waitMs: acquiredAt - c.calledAt, holdMs: c.settledAt - acquiredAt };
  });
  return { samples, wallMs, states: await finalStates(h, prepared.scenario.id) };
}

export async function runConcurrency(
  prepared: PreparedManySessions & { scenario: ConcurrencyScenario }, options: SessionBenchOptions, create: PersistenceFactory = createMemoryPersistence,
) {
  validateOptions(options);
  const { scenario } = prepared;
  const actions = scenario.actionsPerSession;
  const levels = [];
  for (const sessions of scenario.sessionCounts) {
    const reference = await unboundedRun(prepared, create, sessions, Array.from({ length: sessions * actions }, (_, i) => i % sessions));
    const measured: Awaited<ReturnType<typeof concurrencyLevel>>[] = [];
    for (let i = 0; i < options.warmups + options.runs; i += 1) {
      const run = await concurrencyLevel(prepared, create, sessions, actions);
      assertSameStates(scenario.id, "sequential", run.states, reference);
      if (i >= options.warmups) measured.push(run);
    }
    const all = measured.flatMap((run) => run.samples);
    levels.push({
      sessions, commands: sessions * actions,
      command: distribution(all.map((s) => s.latencyMs)),
      lockWait: distribution(all.map((s) => s.waitMs)),
      lockHold: distribution(all.map((s) => s.holdMs)),
      wallMs: measured.map((run) => run.wallMs),
      throughputCommandsPerSecond: measured.map((run) => (sessions * actions) / (run.wallMs / 1000)),
    });
  }
  return {
    scenario: scenario.id, shape: scenario.shape, kind: scenario.kind, workload: scenario.workload, matrixVersion: SESSION_MATRIX_VERSION,
    actionsPerSession: actions, levels,
    verification: { identicalToSequential: true, comparedBy: "SHA-256 of each session's final stored blob" },
  };
}

// ── S149.3, .5, .6 ──

/** Which session each command goes to: a seeded hash, so every run and the unbounded reference agree. */
export function churnSchedule(scenario: CacheChurnScenario, seed: string): number[] {
  return Array.from({ length: scenario.commands }, (_, step) => Number.parseInt(sha256(`${seed}:churn:${step}`).slice(0, 8), 16) % scenario.sessions);
}

async function churnRun(prepared: PreparedManySessions & { scenario: CacheChurnScenario }, create: PersistenceFactory, cacheLimit: number, schedule: readonly number[], collect: Collect | undefined) {
  const { scenario } = prepared;
  const h = await harness(prepared, create, scenario.sessions, cacheLimit);
  if (reads(h) !== 0) throw new Error(`${scenario.id}: creating a session read persistence`);
  const recency = [...h.sessionIds];
  const hits: number[] = [];
  const reloads: number[] = [];
  for (const index of schedule) {
    const sessionId = h.sessionIds[index]!;
    const before = reads(h);
    const start = performance.now();
    await submit(h, prepared, sessionId);
    const commandMs = performance.now() - start;
    const read = reads(h) - before;
    if (read > 1) throw new Error(`${scenario.id}: one command read persistence ${read} times`);
    (read === 1 ? reloads : hits).push(commandMs);
    recency.splice(recency.indexOf(sessionId), 1);
    recency.push(sessionId);
  }
  const reloadedSessions = h.sessionIds.filter((id) => h.instrumented.readsOf(id) > 0).length;
  const states = await finalStates(h, scenario.id);
  const settledProbeReloads = await probe(h, [...recency].reverse());
  if (settledProbeReloads !== scenario.sessions - cacheLimit) throw new Error(`${scenario.id}: the cache did not settle at its limit of ${cacheLimit} (probe reloaded ${settledProbeReloads})`);
  // S149.6: the probe leaves exactly `cacheLimit` sessions cached and none pinned. Forgetting
  // them all frees exactly those records, and nothing else the run holds.
  let heapPerCachedSessionBytes: number | null = null;
  if (collect) {
    const cached = heapNow(collect);
    for (const sessionId of h.sessionIds) await h.layer.forget(sessionId);
    heapPerCachedSessionBytes = (cached - heapNow(collect)) / cacheLimit;
  }
  return { hits, reloads, reloadedSessions, settledProbeReloads, states, heapPerCachedSessionBytes };
}

export async function runCacheChurn(
  prepared: PreparedManySessions & { scenario: CacheChurnScenario }, options: SessionBenchOptions, collect: Collect | undefined = globalThis.gc,
  create: PersistenceFactory = createMemoryPersistence,
) {
  validateOptions(options);
  const { scenario } = prepared;
  const schedule = churnSchedule(scenario, prepared.seed);
  const reference = await unboundedRun(prepared, create, scenario.sessions, schedule);
  const limits = [];
  let reloadedSessions = 0;
  for (const cacheRatio of scenario.cacheRatios) {
    const cacheLimit = cacheLimitFor(scenario.sessions, cacheRatio);
    const measured: Awaited<ReturnType<typeof churnRun>>[] = [];
    for (let i = 0; i < options.warmups + options.runs; i += 1) {
      const run = await churnRun(prepared, create, cacheLimit, schedule, collect);
      assertSameStates(scenario.id, "unbounded", run.states, reference);
      if (i >= options.warmups) measured.push(run);
    }
    const first = measured[0]!;
    if (measured.some((run) => run.reloads.length !== first.reloads.length)) throw new Error(`${scenario.id}: reloads differ between runs`);
    reloadedSessions = Math.max(reloadedSessions, first.reloadedSessions);
    const reloadMs = measured.flatMap((run) => run.reloads);
    const hitMs = measured.flatMap((run) => run.hits);
    limits.push({
      cacheRatio, cacheLimit,
      // Each create and each reload caches one session; the probe shows `cacheLimit` remain.
      evictions: scenario.sessions + first.reloads.length - cacheLimit,
      reloads: first.reloads.length, hits: first.hits.length, reloadedSessions: first.reloadedSessions,
      settledProbeReloads: first.settledProbeReloads,
      hitCommand: hitMs.length > 0 ? distribution(hitMs) : null,
      reloadCommand: reloadMs.length > 0 ? distribution(reloadMs) : null,
      heapPerCachedSessionBytes: collect ? measured.map((run) => run.heapPerCachedSessionBytes) : null,
    });
  }
  if (reloadedSessions === 0) throw new Error(`${scenario.id}: no session was evicted and reloaded, so nothing was compared`);
  return {
    scenario: scenario.id, shape: scenario.shape, kind: scenario.kind, workload: scenario.workload, matrixVersion: SESSION_MATRIX_VERSION,
    sessions: scenario.sessions, commands: scenario.commands, limits, heap: heapReport(collect),
    verification: { identicalToUnbounded: true, sessionsCompared: scenario.sessions, comparedBy: "SHA-256 of each session's final stored blob" },
  };
}

// ── S149.4 ──

async function pinnedRun(prepared: PreparedManySessions & { scenario: PinnedExcessScenario }, create: PersistenceFactory, collect: Collect | undefined) {
  const { scenario } = prepared;
  const excess = scenario.sessions - scenario.cacheLimit;
  const h = await harness(prepared, create, scenario.sessions, scenario.cacheLimit);
  const held = h.instrumented.holdPuts();
  const pending = new Map(h.sessionIds.map((sessionId) => [sessionId, submit(h, prepared, sessionId)]));
  // Every command has loaded its session and is waiting to commit it: all N are pinned. The
  // cache held only the last L created, so the first N - L were read back, once each.
  await held.whenWaiting(scenario.sessions);
  const loadReloads = reads(h);
  if (loadReloads !== excess || h.sessionIds.some((id) => h.instrumented.readsOf(id) > 1)) throw new Error(`${scenario.id}: loading ${scenario.sessions} sessions read persistence ${loadReloads} times, not once for each of the ${excess} uncached`);
  // A cache holding all N answers every session without a read: N - L above its limit. The
  // probe also leaves them in creation order, the last created most recently used.
  const inFlightProbeReloads = await probe(h, h.sessionIds);
  if (inFlightProbeReloads !== 0) throw new Error(`${scenario.id}: the cache did not hold every in-flight session (probe reloaded ${inFlightProbeReloads})`);
  const heapInFlightBytes = collect ? heapNow(collect) : null;
  // Commands commit in creation order. Each one unpinned while the cache is over its limit is
  // the only unpinned session, so the trim drops it: the last L to settle are the L kept.
  for (const sessionId of h.sessionIds) {
    held.release(sessionId);
    await pending.get(sessionId);
  }
  held.release();
  const heapSettledBytes = collect ? heapNow(collect) : null;
  const settledProbeReloads = await probe(h, [...h.sessionIds].reverse());
  if (settledProbeReloads !== excess) throw new Error(`${scenario.id}: the cache did not return to its limit of ${scenario.cacheLimit} (probe reloaded ${settledProbeReloads})`);
  return { loadReloads, inFlightProbeReloads, settledProbeReloads, heapInFlightBytes, heapSettledBytes, states: await finalStates(h, scenario.id) };
}

export async function runPinnedExcess(
  prepared: PreparedManySessions & { scenario: PinnedExcessScenario }, options: SessionBenchOptions, collect: Collect | undefined = globalThis.gc,
  create: PersistenceFactory = createMemoryPersistence,
) {
  validateOptions(options);
  const { scenario } = prepared;
  const reference = await unboundedRun(prepared, create, scenario.sessions, [...Array(scenario.sessions).keys()]);
  const measured: Awaited<ReturnType<typeof pinnedRun>>[] = [];
  for (let i = 0; i < options.warmups + options.runs; i += 1) {
    const run = await pinnedRun(prepared, create, collect);
    assertSameStates(scenario.id, "unbounded", run.states, reference);
    if (i >= options.warmups) measured.push(run);
  }
  const first = measured[0]!;
  assertIdentical(scenario.id, measured.map((run) => JSON.stringify([run.loadReloads, run.inFlightProbeReloads, run.settledProbeReloads])));
  return {
    scenario: scenario.id, shape: scenario.shape, kind: scenario.kind, workload: scenario.workload, matrixVersion: SESSION_MATRIX_VERSION,
    sessions: scenario.sessions, cacheLimit: scenario.cacheLimit,
    excess: scenario.sessions - scenario.cacheLimit,
    loadReloads: first.loadReloads, inFlightProbeReloads: first.inFlightProbeReloads, settledProbeReloads: first.settledProbeReloads,
    heapInFlightBytes: collect ? measured.map((run) => run.heapInFlightBytes) : null,
    heapSettledBytes: collect ? measured.map((run) => run.heapSettledBytes) : null,
    heap: heapReport(collect),
    verification: { identicalToUnbounded: true, sessionsCompared: scenario.sessions, comparedBy: "SHA-256 of each session's final stored blob" },
  };
}

/** One many-session row, by its shape, over adapters from `create`. */
export function runManySessions(
  prepared: PreparedManySessions, options: SessionBenchOptions, collect: Collect | undefined = globalThis.gc, create: PersistenceFactory = createMemoryPersistence,
) {
  const { scenario } = prepared;
  switch (scenario.shape) {
    case "concurrency": return runConcurrency({ ...prepared, scenario }, options, create);
    case "cache-churn": return runCacheChurn({ ...prepared, scenario }, options, collect, create);
    case "pinned-excess": return runPinnedExcess({ ...prepared, scenario }, options, collect, create);
  }
}
