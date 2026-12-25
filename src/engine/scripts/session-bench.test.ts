import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { SESSION_SCENARIOS, prepareScenario, validateScenario, type PreparedScenario, type SessionScenario } from "./session-bench-fixture.js";
import { createInstrumentedPersistence } from "./session-bench-persistence.js";
import { assertCaptureReadOnly, assertIdentical, assertReplayMatches, distribution, runScenario } from "./session-bench.js";
import { parseArgs } from "./bench-session.js";
import { WORKLOADS } from "./world-graph-bench-fixture.js";
import { WORLD_GRAPH_SYSTEMS } from "../src/kinds/world-graph/tick/pipeline.js";
import { SESSION_PERSISTENCE_CONFLICT } from "../src/core/session/types.js";

const options = { runs: 1, warmups: 1, seed: "session-bench-tests" };
const row = (id: string): SessionScenario => SESSION_SCENARIOS.find((s) => s.id === id)!;

/** A short slice of a row: the same campaign and sequence, stopped after `maxActions`. */
function shortened(id: string, maxActions: number, buckets: readonly number[]): PreparedScenario {
  const prepared = prepareScenario(row(id), options.seed);
  return { ...prepared, scenario: { ...prepared.scenario, maxActions, buckets } };
}

const SHORT_ROWS: readonly (readonly [string, () => PreparedScenario, "active" | "ended"])[] = [
  ["simulation", () => shortened("simulation-long-horizon", 30, [0, 10]), "active"],
  ["world-graph", () => shortened("world-graph-density-map-8", 20, [0, 10]), "active"],
  ["story-graph", () => prepareScenario(row("story-bureaucracy"), options.seed), "ended"],
];

describe("session benchmark correctness (no latency thresholds)", () => {
  it("validates every matrix row and covers each kind's history and every density map size", () => {
    SESSION_SCENARIOS.forEach(validateScenario);
    expect(new Set(SESSION_SCENARIOS.map((s) => s.id)).size).toBe(SESSION_SCENARIOS.length);
    const history = SESSION_SCENARIOS.filter((s) => s.shape === "history");
    expect(history.map((s) => s.kind).sort()).toEqual(["simulation", "story-graph", "world-graph"]);
    expect(history.find((s) => s.kind === "world-graph")!.maxActions).toBeGreaterThanOrEqual(1000);
    expect(history.filter((s) => s.kind !== "world-graph").every((s) => s.maxActions === null)).toBe(true);
    const density = SESSION_SCENARIOS.filter((s) => s.shape === "density" && s.source === "world-graph-benchmark");
    expect(density.map((s) => s.source === "world-graph-benchmark" && WORKLOADS.find((w) => w.id === s.workload)!.mapSize)).toEqual([8, 16, 32, 64]);
  });

  it.each([
    { buckets: [] }, { buckets: [1, 10] }, { buckets: [0, 10, 10] }, { buckets: [0, 100] }, { buckets: [0, 1.5] },
    { maxActions: 0 }, { maxActions: 4097 }, { id: "Bad Id" }, { kind: "card-game" }, { shape: "width" },
    { workload: "no-such-workload" }, { maxActions: null }, { source: "elsewhere" },
  ])("rejects an invalid matrix row %j", (invalid) => {
    expect(() => validateScenario({ ...row("world-graph-density-map-8"), ...invalid } as SessionScenario)).toThrow();
  });

  it("rejects a replay row whose fixture has no campaign builder", () => {
    expect(() => prepareScenario({ ...row("story-bureaucracy"), fixture: "no-such-fixture" } as SessionScenario, options.seed)).toThrow("no campaign builder");
  });

  it.each(SHORT_ROWS)("%s: store, warm-up and engine-only runs reach one final state", async (_kind, build, status) => {
    const prepared = build();
    const first = await runScenario(prepared, { ...options, runs: 2 }, undefined);
    const second = await runScenario(prepared, options, undefined);
    expect(first.verification.identicalFinalState).toBe(true);
    expect(first.verification.storeRuns).toBe(3);
    expect(first.verification.finalStateSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(second.verification.finalStateSha256).toBe(first.verification.finalStateSha256);
    expect(first.finalStatus).toBe(status);
    expect(first.adapterCalls["sessions.put"]).toBe(first.acceptedActions + 1);
    expect(first.rawSamples).toHaveLength(2);
    expect(first.rawSamples[0]!.store).toHaveLength(first.acceptedActions);
    expect(first.rawSamples[0]!.engineOnly).toHaveLength(first.acceptedActions);
    expect(first.buckets.reduce((sum, b) => sum + b.samples, 0)).toBe(2 * first.acceptedActions);
    expect(first.bytesWritten.total).toBe(first.bytesWritten.sessions + first.bytesWritten.saves);
    expect(first.rawSamples[0]!.store.at(-1)!.blobBytes).toBe(first.blob.finalBytes);
    expect(first.heap).toEqual({ measured: false, reason: "started without --expose-gc" });
    expect(first.buckets.every((b) => b.heapUsedBytes === null)).toBe(true);
    // S187: the played session captures, replays to the same outcome, and compares every checkpoint.
    expect(first.verification.identicalFixture).toBe(true);
    expect(first.captureReplay.fixture.sha256).toBe(second.captureReplay.fixture.sha256);
    expect(first.captureReplay.fixture.submissions).toBe(first.submissions);
    expect(first.captureReplay.fixture.checkpoints).toBeGreaterThan(0);
    expect(first.captureReplay.fixture.bytes).toBeGreaterThan(0);
    expect(first.captureReplay.captureAdapterCalls).toMatchObject({ "sessions.get": 1, "sessions.put": 0, "saves.put": 0, "saves.delete": 0 });
    for (const series of [first.captureReplay.captureMs, first.captureReplay.replayMs, first.captureReplay.checkpointCompareMs]) {
      expect(series).toHaveLength(2);
      expect(series.every((ms) => Number.isFinite(ms) && ms >= 0)).toBe(true);
    }
    expect(first.rawSamples[0]!.replay.checkpointsCompared).toBe(first.captureReplay.fixture.checkpoints);
   }, 30_000);

  it("refuses a capture that writes and a replay that reaches another outcome or checkpoint", () => {
    const reads = { "sessions.get": 1, "sessions.put": 0, "sessions.delete": 0, "saves.get": 0, "saves.put": 0, "saves.listByProfile": 0, "saves.delete": 0 };
    expect(() => assertCaptureReadOnly("row", reads)).not.toThrow();
    for (const op of ["sessions.put", "saves.put", "saves.delete"] as const) {
      expect(() => assertCaptureReadOnly("row", { ...reads, [op]: 1 })).toThrow("a capture wrote to persistence");
    }
    const fixture = { checkpoints: [{}, {}] } as never;
    const outcome = { kind: "outcome", outcome: { finalStatus: "active", acceptedActions: 5, decisions: [], achievements: [] } } as const;
    const equal = { kind: "equal", compared: 2, skipped: 0 } as const;
    const expected = { status: "active", acceptedActions: 5 };
    expect(assertReplayMatches("row", fixture, outcome, equal, expected)).toBe(2);
    expect(() => assertReplayMatches("row", fixture, { kind: "unrunnable", reason: "campaign_withdrawn" }, equal, expected)).toThrow("unrunnable");
    expect(() => assertReplayMatches("row", fixture, outcome, equal, { ...expected, acceptedActions: 4 })).toThrow("another outcome");
    expect(() => assertReplayMatches("row", fixture, outcome, equal, { ...expected, status: "ended" })).toThrow("another outcome");
    expect(() => assertReplayMatches("row", fixture, outcome, { ...equal, compared: 1 }, expected)).toThrow("do not compare equal");
    expect(() => assertReplayMatches("row", fixture, outcome, { kind: "not_comparable", skipped: 2 }, expected)).toThrow("do not compare equal");
    expect(() => assertReplayMatches("row", fixture, outcome,
      { kind: "differs", index: 0, seq: 0, digest: "state", expected: "a", actual: "b" }, expected)).toThrow("do not compare equal");
  });

  it("plays a replay row to its terminal and rejects one that stops short", async () => {
    const prepared = prepareScenario(row("story-bureaucracy"), options.seed);
    await expect(runScenario({ ...prepared, submissions: prepared.submissions.slice(0, -1) }, options, undefined)).rejects.toThrow("did not reach its terminal");
  });

  it("samples heap once per bucket per run, between commands, when a collector is present", async () => {
    const collect = vi.fn();
    const result = await runScenario(shortened("simulation-long-horizon", 30, [0, 10]), { ...options, runs: 2 }, collect);
    expect(collect).toHaveBeenCalledTimes(3 * 2);
    expect(result.heap.measured).toBe(true);
    expect(result.buckets.every((b) => Array.isArray(b.heapUsedBytes) && b.heapUsedBytes.length === 2 && b.heapUsedBytes.every((n) => typeof n === "number" && n > 0))).toBe(true);
  });

  it("rejects a final state that differs between runs", async () => {
    const system = WORLD_GRAPH_SYSTEMS.find((s) => s.id === "finance")!;
    const original = system.run;
    let calls = 0;
    const spy = vi.spyOn(system, "run").mockImplementation((frame) => {
      const next = original(frame);
      return { ...next, state: { ...next.state, finances: { ...next.state.finances, cashCents: next.state.finances.cashCents + ++calls } } };
    });
    try { await expect(runScenario(shortened("world-graph-density-map-8", 5, [0]), options, undefined)).rejects.toThrow("Non-repeatable final state"); }
    finally { spy.mockRestore(); }
  });

  it("refuses mismatched digests and computes nearest-rank percentiles without mutating input", () => {
    expect(assertIdentical("row", ["a", "a"])).toBe("a");
    expect(() => assertIdentical("row", ["a", "b"])).toThrow("Non-repeatable final state: row");
    expect(() => assertIdentical("row", [])).toThrow();
    const values = [4, 1, 3, 2];
    expect(distribution(values)).toEqual({ samples: 4, p50Ms: 2, p95Ms: 4, p99Ms: 4, minMs: 1, maxMs: 4 });
    expect(values).toEqual([4, 1, 3, 2]);
    const hundred = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(distribution(hundred)).toMatchObject({ p50Ms: 50, p95Ms: 95, p99Ms: 99 });
    expect(() => distribution([])).toThrow();
    expect(() => distribution([-1])).toThrow();
  });

  it("holds compare-and-swap and conditional delete in the instrumented adapter", async () => {
    const { persistence, totals } = createInstrumentedPersistence();
    const record = { sessionId: "s", revision: 0, blob: "{}", initialization: { recorded: false } } as never;
    await persistence.sessions.put(record);
    await expect(persistence.sessions.put({ ...(record as object), revision: 2 } as never)).rejects.toMatchObject({ name: SESSION_PERSISTENCE_CONFLICT });
    await expect(persistence.sessions.delete("s", 1)).rejects.toMatchObject({ name: SESSION_PERSISTENCE_CONFLICT });
    await persistence.sessions.delete("s", 0);
    expect(await persistence.sessions.get("s")).toBeUndefined();
    await persistence.saves.put({ saveId: "x", profileId: "p", savedAt: "t1", blob: "ab" } as never);
    await persistence.saves.delete("x", "t0");
    expect(await persistence.saves.listByProfile("p")).toHaveLength(1);
    await persistence.saves.delete("x", "t1");
    expect(await persistence.saves.get("x")).toBeUndefined();
    expect(totals().calls).toEqual({ "sessions.get": 1, "sessions.put": 2, "sessions.delete": 2, "saves.get": 1, "saves.put": 1, "saves.listByProfile": 1, "saves.delete": 2 });
    expect(totals().bytesWritten).toEqual({ sessions: 2, saves: 2 });
  });

  it.each([
    ["--runs", "0"], ["--runs", "6"], ["--runs", "NaN"], ["--warmups", "0"], ["--warmups", "4"], ["--seed", "x".repeat(129)],
    ["--scenario", "unknown"], ["--typo", "1"], ["--runs"], ["runs", "1"], ["--runs", "--warmups"], ["--runs", "1", "--runs", "2"],
  ])("rejects invalid CLI arguments %j", (...args) => {
    expect(() => parseArgs(args)).toThrow();
  });

  it("executes the actual Node CLI and emits parseable results with provenance", () => {
    const directory = mkdtempSync(join(tmpdir(), "session-bench-"));
    const output = join(directory, "results.json");
    try {
      execFileSync(process.execPath, ["--import", "tsx", "scripts/bench-session.ts", "--scenario", "story-bureaucracy", "--out", output], {
        cwd: fileURLToPath(new URL("../", import.meta.url)), stdio: "pipe",
      });
      const result = JSON.parse(readFileSync(output, "utf8"));
      expect(result.schemaVersion).toBe(4);
      expect(result.adapter).toMatchObject({ source: "engine", module: null, sha256: null });
      expect(result.matrixVersion).toBe(2);
      expect(result.manySessionResults).toEqual([]);
      expect(result.benchmark).toBe("session-history");
      expect(result.source.commit).toMatch(/^[a-f0-9]{40}$/);
      expect(result.source.harnessDigest).toMatch(/^[a-f0-9]{64}$/);
      expect(result.runtime.node).toBe(process.version);
      expect(result.options).toEqual({ runs: 1, warmups: 1, seed: "session-bench-v1" });
      expect(result.results).toHaveLength(1);
      expect(result.results[0].finalStatus).toBe("ended");
      expect(result.results[0].heap.measured).toBe(false);
      expect(result.measurement.limitsEstablished).toBe(false);
    } finally { rmSync(directory, { recursive: true, force: true }); }
  });
});
