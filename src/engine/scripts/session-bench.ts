/**
 * Benchmark-only: drives a real session store through a row's whole action sequence (S148).
 * Performance clocks, heap readings and host data never enter engine state.
 */
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { createEngine } from "../src/core/kernel/engine.js";
import type { GameState } from "../src/core/kernel/types.js";
import { createCountingIds } from "../src/core/determinism/counting-ids.js";
import { createInMemorySessionStore } from "../src/core/session/store.js";
import type { Clock, RecordIdSource } from "../src/core/composition/types.js";
import { buildValidatedContentRegistry } from "../src/core/validation/tiered.js";
import { SESSION_KINDS, SESSION_MATRIX_VERSION, type PreparedScenario } from "./session-bench-fixture.js";
import { createMemoryPersistence, difference, instrument, totalTimeMs, type AdapterTotals, type PersistenceFactory } from "./session-bench-persistence.js";
import { digest } from "./world-graph-bench.js";

export interface SessionBenchOptions { readonly runs: number; readonly warmups: number; readonly seed: string }

export function validateOptions(options: SessionBenchOptions): void {
  if (!Number.isSafeInteger(options.runs) || options.runs < 1 || options.runs > 5) throw new Error("runs must be 1..5");
  if (!Number.isSafeInteger(options.warmups) || options.warmups < 1 || options.warmups > 3) throw new Error("warmups must be 1..3");
  if (!options.seed || options.seed.length > 128) throw new Error("seed must contain 1..128 characters");
}

export const sha256 = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

/** Nearest rank: `sorted[ceil(q * n) - 1]`. */
export function nearestRank(sorted: readonly number[], q: number): number {
  return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)]!;
}

export function distribution(values: readonly number[]) {
  if (values.length === 0 || values.some((n) => !Number.isFinite(n) || n < 0)) throw new Error("Invalid latency samples");
  const sorted = [...values].sort((a, b) => a - b);
  return { samples: sorted.length, p50Ms: nearestRank(sorted, 0.5), p95Ms: nearestRank(sorted, 0.95), p99Ms: nearestRank(sorted, 0.99),
    minMs: sorted[0]!, maxMs: sorted.at(-1)! };
}

/** Every final serialized state must hash the same, or the run reports nothing (S148.7). */
export function assertIdentical(scenarioId: string, digests: readonly string[]): string {
  const first = digests[0];
  if (first === undefined || digests.some((d) => d !== first)) throw new Error(`Non-repeatable final state: ${scenarioId}`);
  return first;
}

/** A clock and id source that never read the wall: the same run writes the same records. */
export function countingClock(): Clock {
  let n = 0;
  return { now: () => new Date(Date.UTC(2026, 0, 1) + 1000 * n++).toISOString() };
}
export function countingRecordIds(): RecordIdSource {
  let sessions = 0;
  let saves = 0;
  return { newSessionId: () => `bench-session-${sessions++}`, newSaveId: () => `bench-save-${saves++}` };
}

function registryFor(prepared: PreparedScenario) {
  const registry = buildValidatedContentRegistry([prepared.built], SESSION_KINDS);
  if (!registry.ok || !registry.value) throw new Error(`${prepared.scenario.id}: registry failed`);
  return registry.value;
}

const bucketIndex = (buckets: readonly number[], history: number): number => {
  let index = 0;
  buckets.forEach((b, i) => { if (history >= b) index = i; });
  return index;
};

export type Collect = () => void;

interface StoreSample { history: number; commandMs: number; adapterMs: number; blobBytes: number; growthBytes: number }
interface SaveSample { history: number; commandMs: number; adapterMs: number; blobBytes: number }
interface HeapSample { history: number; heapUsedBytes: number }

async function storeRun(prepared: PreparedScenario, create: PersistenceFactory, collect: Collect | undefined) {
  const { scenario } = prepared;
  const registry = registryFor(prepared);
  const engine = createEngine({ kinds: SESSION_KINDS, registry, ids: createCountingIds() });
  const instrumented = await instrument(create);
  const store = createInMemorySessionStore({ engine, registry, clock: countingClock(), recordIds: countingRecordIds(), persistence: instrumented.persistence });

  const created = instrumented.totals();
  const createStart = performance.now();
  const { sessionId } = await store.createSession({ campaignId: prepared.campaignId, seed: prepared.seed });
  const createMs = performance.now() - createStart;
  const createSession = { commandMs: createMs, adapterMs: totalTimeMs(difference(instrumented.totals(), created)) };
  const initialBytes = instrumented.sessionBlobBytes.at(-1);
  if (initialBytes === undefined) throw new Error(`${scenario.id}: createSession wrote no session`);

  const samples: StoreSample[] = [];
  const saves: SaveSample[] = [];
  const heap: HeapSample[] = [];
  const accepted: boolean[] = [];
  let previousBytes = initialBytes;

  async function save(history: number) {
    const before = instrumented.totals();
    const start = performance.now();
    await store.saveGame(sessionId);
    const commandMs = performance.now() - start;
    const delta = difference(instrumented.totals(), before);
    if (delta.calls["saves.put"] !== 1) throw new Error(`${scenario.id}: expected one save write per saveGame`);
    saves.push({ history, commandMs, adapterMs: totalTimeMs(delta), blobBytes: instrumented.saveBlobBytes.at(-1)! });
  }

  for (const submission of prepared.submissions) {
    const history = samples.length;
    if (scenario.maxActions !== null && history >= scenario.maxActions) break;
    // Forced collection and the heap reading sit between commands, never inside one.
    if (collect && scenario.buckets.includes(history) && !heap.some((h) => h.history === history)) {
      collect();
      heap.push({ history, heapUsedBytes: process.memoryUsage().heapUsed });
    }
    const before = instrumented.totals();
    const start = performance.now();
    const result = await store.submitAction(sessionId, submission.actionId, submission.params);
    const commandMs = performance.now() - start;
    const delta = difference(instrumented.totals(), before);
    accepted.push(result.ok);
    if (!result.ok) {
      if (delta.calls["sessions.put"] !== 0) throw new Error(`${scenario.id}: a rejected action wrote the session`);
      continue;
    }
    if (delta.calls["sessions.put"] !== 1) throw new Error(`${scenario.id}: expected one session write per accepted action`);
    const blobBytes = instrumented.sessionBlobBytes.at(-1)!;
    samples.push({ history, commandMs, adapterMs: totalTimeMs(delta), blobBytes, growthBytes: blobBytes - previousBytes });
    previousBytes = blobBytes;
    // A save at each bucket boundary, and one at the end, gives the save path its own samples.
    if (scenario.buckets.includes(samples.length)) await save(samples.length);
  }
  if (saves.at(-1)?.history !== samples.length) await save(samples.length);

  const finalBlob = await instrumented.storedBlob(sessionId);
  if (finalBlob === undefined) throw new Error(`${scenario.id}: no stored session`);
  return { samples, saves, heap, accepted, createSession, initialBytes, finalStateSha256: sha256(finalBlob), totals: instrumented.totals() };
}

function engineRun(prepared: PreparedScenario, accepted: readonly boolean[]) {
  const { scenario } = prepared;
  const engine = createEngine({ kinds: SESSION_KINDS, registry: registryFor(prepared), ids: createCountingIds() });
  const created = engine.createGame({ campaignId: prepared.campaignId, seed: prepared.seed });
  if (!created.ok || !created.value) throw new Error(`${scenario.id}: engine createGame failed`);
  let state: GameState = created.value;
  const samples: { history: number; engineMs: number }[] = [];
  prepared.submissions.slice(0, accepted.length).forEach((submission, index) => {
    const history = samples.length;
    const start = performance.now();
    const result = engine.submitAction(state, submission.actionId, submission.params);
    const engineMs = performance.now() - start;
    if (result.ok !== accepted[index]) throw new Error(`${scenario.id}: the engine alone and the store disagree on submission ${index}`);
    if (!result.ok || !result.value) return;
    state = result.value;
    samples.push({ history, engineMs });
  });
  return { samples, status: state.status, finalStateSha256: sha256(engine.serialize(state)) };
}

const sameTotals = (a: AdapterTotals, b: AdapterTotals): boolean =>
  JSON.stringify([a.calls, a.bytesWritten]) === JSON.stringify([b.calls, b.bytesWritten]);

export async function runScenario(
  prepared: PreparedScenario, options: SessionBenchOptions, collect: Collect | undefined = globalThis.gc, create: PersistenceFactory = createMemoryPersistence,
) {
  validateOptions(options);
  const { scenario } = prepared;
  const digests: string[] = [];
  const measured: Awaited<ReturnType<typeof storeRun>>[] = [];
  const engineMeasured: ReturnType<typeof engineRun>[] = [];
  for (let i = 0; i < options.warmups + options.runs; i += 1) {
    const store = await storeRun(prepared, create, collect);
    const engine = engineRun(prepared, store.accepted);
    digests.push(store.finalStateSha256, engine.finalStateSha256);
    if (i >= options.warmups) { measured.push(store); engineMeasured.push(engine); }
  }
  const finalStateSha256 = assertIdentical(scenario.id, digests);
  const first = measured[0]!;
  if (measured.some((run) => !sameTotals(run.totals, first.totals) || run.samples.length !== first.samples.length)) throw new Error(`${scenario.id}: adapter calls or bytes differ between runs`);

  const acceptedActions = first.samples.length;
  const rejectedSubmissions = first.accepted.length - acceptedActions;
  const finalStatus = engineMeasured[0]!.status;
  if (scenario.maxActions === null && finalStatus !== "ended") throw new Error(`${scenario.id}: the fixture did not reach its terminal`);
  if (scenario.maxActions !== null && (acceptedActions !== scenario.maxActions || finalStatus !== "active")) throw new Error(`${scenario.id}: the session ended or rejected an action before ${scenario.maxActions} actions`);
  if (acceptedActions <= scenario.buckets.at(-1)!) throw new Error(`${scenario.id}: the last bucket received no samples`);

  const buckets = scenario.buckets.map((from, index) => {
    const to = scenario.buckets[index + 1] ?? null;
    const inBucket = <T extends { history: number }>(rows: readonly T[]) => rows.filter((r) => bucketIndex(scenario.buckets, r.history) === index);
    const store = measured.flatMap((run) => inBucket(run.samples));
    return {
      fromHistory: from, toHistoryExclusive: to, samples: store.length,
      command: distribution(store.map((s) => s.commandMs)),
      adapter: distribution(store.map((s) => s.adapterMs)),
      engineOnly: distribution(engineMeasured.flatMap((run) => inBucket(run.samples)).map((s) => s.engineMs)),
      blobBytes: { first: inBucket(first.samples)[0]!.blobBytes, last: inBucket(first.samples).at(-1)!.blobBytes },
      heapUsedBytes: collect ? measured.map((run) => run.heap.find((h) => h.history === from)?.heapUsedBytes ?? null) : null,
    };
  });
  const growth = first.samples.map((s) => s.growthBytes);
  const { calls, bytesWritten } = first.totals;

  return {
    scenario, matrixVersion: SESSION_MATRIX_VERSION, campaignId: prepared.campaignId, campaignVersion: prepared.built.campaign.version,
    seed: prepared.seed, inputDigest: digest(prepared.submissions), validationWarnings: prepared.validationWarnings.length,
    submissions: first.accepted.length, acceptedActions, rejectedSubmissions, finalStatus,
    buckets,
    blob: { initialBytes: first.initialBytes, finalBytes: first.samples.at(-1)!.blobBytes,
      growthPerActionBytes: { mean: growth.reduce((a, b) => a + b, 0) / growth.length, min: Math.min(...growth), max: Math.max(...growth) } },
    bytesWritten: { ...bytesWritten, total: bytesWritten.sessions + bytesWritten.saves },
    adapterCalls: calls,
    adapterTimeMs: measured.map((run) => run.totals.timeMs),
    heap: collect ? { measured: true, collection: "forced before the first action of each bucket, outside the timed command" }
      : { measured: false, reason: "started without --expose-gc" },
    verification: { finalStateSha256, storeRuns: options.warmups + options.runs, engineOnlyRuns: options.warmups + options.runs,
      identicalFinalState: true, warmupRunsDiscarded: options.warmups },
    rawSamples: measured.map((run, index) => ({
      createSession: run.createSession, store: run.samples, saves: run.saves, heap: run.heap, engineOnly: engineMeasured[index]!.samples,
    })),
  };
}
