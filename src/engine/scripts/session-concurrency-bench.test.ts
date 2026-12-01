import { describe, expect, it, vi } from "vitest";
import {
  MANY_SESSION_SCENARIOS, cacheLimitFor, prepareManySessions, validateManySessions,
  type CacheChurnScenario, type ConcurrencyScenario, type ManySessionsScenario, type PinnedExcessScenario, type PreparedManySessions,
} from "./session-bench-fixture.js";
import { createInstrumentedPersistence } from "./session-bench-persistence.js";
import { churnSchedule, runCacheChurn, runConcurrency, runManySessions, runPinnedExcess } from "./session-concurrency-bench.js";
import { parseArgs } from "./bench-session.js";
import { WORLD_GRAPH_SYSTEMS } from "../src/kinds/world-graph/tick/pipeline.js";

const options = { runs: 1, warmups: 1, seed: "session-concurrency-tests" };
const row = <T extends ManySessionsScenario>(id: string): T => MANY_SESSION_SCENARIOS.find((s) => s.id === id)! as T;
const prepared = <T extends ManySessionsScenario>(scenario: T) => prepareManySessions(scenario, options.seed) as PreparedManySessions & { scenario: T };

const concurrency = prepared<ConcurrencyScenario>({ ...row<ConcurrencyScenario>("concurrency"), sessionCounts: [1, 3], actionsPerSession: 3 });
const churn = prepared<CacheChurnScenario>({ ...row<CacheChurnScenario>("cache-churn"), sessions: 6, cacheRatios: [0.25, 0.5], commands: 24 });
const pinned = prepared<PinnedExcessScenario>({ ...row<PinnedExcessScenario>("pinned-excess"), sessions: 6, cacheLimit: 2 });

/** Every finance step adds one more cent than the last: no two runs reach one state. */
function divergingFinance() {
  const system = WORLD_GRAPH_SYSTEMS.find((s) => s.id === "finance")!;
  const original = system.run;
  let calls = 0;
  return vi.spyOn(system, "run").mockImplementation((frame) => {
    const next = original(frame);
    return { ...next, state: { ...next.state, finances: { ...next.state.finances, cashCents: next.state.finances.cashCents + ++calls } } };
  });
}

describe("many-session benchmark correctness (no latency thresholds)", () => {
  it("validates every many-session row, one of each shape, every cache limit below its sessions", () => {
    MANY_SESSION_SCENARIOS.forEach(validateManySessions);
    expect(MANY_SESSION_SCENARIOS.map((s) => s.shape).sort()).toEqual(["cache-churn", "concurrency", "pinned-excess"]);
    const c = row<CacheChurnScenario>("cache-churn");
    expect(c.cacheRatios.every((r) => cacheLimitFor(c.sessions, r) < c.sessions)).toBe(true);
    expect(row<PinnedExcessScenario>("pinned-excess").cacheLimit).toBeLessThan(row<PinnedExcessScenario>("pinned-excess").sessions);
  });

  it.each([
    ["concurrency", { sessionCounts: [] }], ["concurrency", { sessionCounts: [4, 1] }], ["concurrency", { sessionCounts: [0] }],
    ["concurrency", { sessionCounts: [257] }], ["concurrency", { actionsPerSession: 1 }], ["concurrency", { kind: "simulation" }],
    ["cache-churn", { cacheRatios: [] }], ["cache-churn", { cacheRatios: [0] }], ["cache-churn", { cacheRatios: [1] }],
    ["cache-churn", { cacheRatios: [0.5, 0.25] }], ["cache-churn", { cacheRatios: [0.49, 0.5] }], ["cache-churn", { cacheRatios: [0.99] }],
    ["cache-churn", { commands: 31 }], ["cache-churn", { sessions: 1 }], ["cache-churn", { workload: "no-such-workload" }],
    ["pinned-excess", { cacheLimit: 32 }], ["pinned-excess", { cacheLimit: 0 }], ["pinned-excess", { id: "Bad Id" }],
    ["pinned-excess", { shape: "width" }], ["pinned-excess", { source: "elsewhere" }],
  ])("rejects an invalid %s row %j", (id, invalid) => {
    expect(() => validateManySessions({ ...row(id), ...invalid } as ManySessionsScenario)).toThrow();
  });

  it("concurrency: every command is timed, split into lock wait and hold, and reaches the sequential states", async () => {
    const result = await runConcurrency(concurrency, { ...options, runs: 2 });
    expect(result.levels.map((l) => l.sessions)).toEqual([1, 3]);
    for (const level of result.levels) {
      expect(level.commands).toBe(level.sessions * 3);
      for (const d of [level.command, level.lockWait, level.lockHold]) expect(d.samples).toBe(2 * level.commands);
      expect(level.lockHold.minMs).toBeGreaterThan(0);
      expect(level.lockWait.maxMs).toBeLessThanOrEqual(level.command.maxMs);
      expect(level.throughputCommandsPerSecond).toHaveLength(2);
    }
    expect(result.verification.identicalToSequential).toBe(true);
  });

  it("cache churn: reloads, hits and inferred evictions add up, and evicted sessions reach the unbounded states", async () => {
    const result = await runCacheChurn(churn, options, undefined);
    expect(result.limits.map((l) => l.cacheLimit)).toEqual([2, 3]);
    for (const limit of result.limits) {
      expect(limit.hits + limit.reloads).toBe(24);
      expect(limit.evictions).toBe(6 + limit.reloads - limit.cacheLimit);
      expect(limit.settledProbeReloads).toBe(6 - limit.cacheLimit);
      expect(limit.reloads).toBeGreaterThan(0);
      expect(limit.heapPerCachedSessionBytes).toBeNull();
    }
    expect(result.heap).toEqual({ measured: false, reason: "started without --expose-gc" });
    expect(result.verification.identicalToUnbounded).toBe(true);
    expect(churnSchedule(churn.scenario, options.seed)).toEqual(churnSchedule(churn.scenario, options.seed));
  });

  it("cache churn: heap per cached session is read once per cache size per run when a collector is present", async () => {
    const collect = vi.fn();
    const result = await runCacheChurn({ ...churn, scenario: { ...churn.scenario, cacheRatios: [0.5] } }, options, collect);
    expect(collect).toHaveBeenCalledTimes(2 * 2);
    expect(result.heap.measured).toBe(true);
    expect(result.limits[0]!.heapPerCachedSessionBytes).toHaveLength(1);
  });

  it("pinned excess: the cache holds every in-flight session, then returns to its limit", async () => {
    const result = await runPinnedExcess(pinned, options, undefined);
    expect(result).toMatchObject({ sessions: 6, cacheLimit: 2, excess: 4, loadReloads: 4, inFlightProbeReloads: 0, settledProbeReloads: 4,
      heapInFlightBytes: null, heapSettledBytes: null });
    const collect = vi.fn();
    const measured = await runManySessions(pinned, options, collect);
    expect(collect).toHaveBeenCalledTimes(2 * 2);
    expect(measured).toMatchObject({ heap: { measured: true } });
  });

  it.each([
    ["concurrency", "sequential", () => runConcurrency({ ...concurrency, scenario: { ...concurrency.scenario, sessionCounts: [2] } }, options)],
    ["cache-churn", "unbounded", () => runCacheChurn(churn, options, undefined)],
    ["pinned-excess", "unbounded", () => runPinnedExcess(pinned, options, undefined)],
  ] as const)("%s: rejects a session whose final state differs from the %s run", async (_id, against, run) => {
    const spy = divergingFinance();
    try { await expect(run()).rejects.toThrow(`differs from the ${against} run`); }
    finally { spy.mockRestore(); }
  });

  it("holds writes until released, one session at a time or all at once", async () => {
    const { persistence, holdPuts, totals } = createInstrumentedPersistence();
    const record = (sessionId: string) => ({ sessionId, revision: 0, blob: "{}", initialization: { recorded: false } }) as never;
    const held = holdPuts();
    expect(() => holdPuts()).toThrow("already held");
    const a = persistence.sessions.put(record("a"));
    const b = persistence.sessions.put(record("b"));
    await held.whenWaiting(2);
    expect(held.waiting()).toEqual(["a", "b"]);
    expect(totals().calls["sessions.put"]).toBe(0);
    held.release("b");
    await b;
    expect(held.waiting()).toEqual(["a"]);
    expect(() => held.release("b")).toThrow("no write is waiting");
    held.release();
    await a;
    await persistence.sessions.put(record("c"));
    expect(totals().calls["sessions.put"]).toBe(3);
  });

  it("selects many-session rows by id from the CLI", () => {
    expect(parseArgs(["--scenario", "pinned-excess"])).toMatchObject({ scenarios: [], manySessions: [{ id: "pinned-excess" }] });
    expect(parseArgs(["--scenario", "story-bureaucracy"])).toMatchObject({ manySessions: [] });
    expect(parseArgs([]).manySessions).toHaveLength(MANY_SESSION_SCENARIOS.length);
  });
});
