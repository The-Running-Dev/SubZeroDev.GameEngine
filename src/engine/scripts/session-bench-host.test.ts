import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import {
  MANY_SESSION_SCENARIOS, SESSION_SCENARIOS, prepareManySessions, prepareScenario,
  type CacheChurnScenario, type PinnedExcessScenario, type PreparedManySessions, type PreparedScenario,
} from "./session-bench-fixture.js";
import { createMemoryPersistence, loadPersistenceModule } from "./session-bench-persistence.js";
import { runScenario } from "./session-bench.js";
import { runCacheChurn, runPinnedExcess } from "./session-concurrency-bench.js";
import { main, parseArgs } from "./bench-session.js";

const packageRoot = fileURLToPath(new URL("../", import.meta.url));
const fixture = (name: string) => `scripts/fixtures/session-persistence/${name}.ts`;
const options = { runs: 1, warmups: 1, seed: "session-bench-host-tests" };

const shortened = (id: string, maxActions: number, buckets: readonly number[]): PreparedScenario => {
  const prepared = prepareScenario(SESSION_SCENARIOS.find((s) => s.id === id)!, options.seed);
  return { ...prepared, scenario: { ...prepared.scenario, maxActions, buckets } };
};
const many = <T extends PreparedManySessions["scenario"]>(id: string, override: Partial<T>) =>
  prepareManySessions({ ...(MANY_SESSION_SCENARIOS.find((s) => s.id === id)! as T), ...override }, options.seed) as PreparedManySessions & { scenario: T };

/** `--persistence` resolves against the working directory, as the CLI's does: the package root under npm. */
async function load(name: string) {
  const cwd = process.cwd();
  process.chdir(packageRoot);
  try { return await loadPersistenceModule(fixture(name)); } finally { process.chdir(cwd); }
}

describe("a host's own SessionPersistence (S150)", () => {
  it("takes --persistence from the CLI", () => {
    expect(parseArgs(["--persistence", fixture("test-adapter"), "--scenario", "story-bureaucracy"]).persistence).toBe(fixture("test-adapter"));
    expect(parseArgs([]).persistence).toBeUndefined();
    expect(() => parseArgs(["--persistence"])).toThrow("Invalid argument");
  });

  it.each([
    ["a missing module", "no-such-adapter", "no such module"],
    ["a directory", "..", "no such module"],
    ["a module with no default export", "no-default-export", "the module has no default export factory"],
    ["a default export that is not a factory", "default-not-a-function", "the module has no default export factory"],
    ["a factory that returns no SessionPersistence", "not-persistence", "the factory returned no SessionPersistence (missing sessions.delete, saves.get, saves.put, saves.listByProfile, saves.delete)"],
  ])("refuses %s", async (_case, name, message) => {
    await expect(load(name)).rejects.toThrow(`--persistence ${fixture(name)}: ${message}`);
  });

  it("refuses a bad module before any row is built or timed", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cwd = process.cwd();
    process.chdir(packageRoot);
    try {
      await expect(main(["--persistence", fixture("not-persistence"), "--scenario", "story-bureaucracy"])).rejects.toThrow("no SessionPersistence");
      expect(log).not.toHaveBeenCalled();
    } finally { process.chdir(cwd); log.mockRestore(); }
  });

  it("names the host's adapter by the path given and the file's SHA-256", async () => {
    const { adapter } = await load("test-adapter");
    expect(adapter).toEqual({
      source: "host", module: fixture("test-adapter"),
      sha256: createHash("sha256").update(readFileSync(join(packageRoot, fixture("test-adapter")))).digest("hex"),
      storageTime: "the host's: adapter time is the host's storage, not the engine's",
    });
  });

  it.each([
    ["simulation", () => shortened("simulation-long-horizon", 30, [0, 10])],
    ["world-graph", () => shortened("world-graph-density-map-8", 20, [0, 10])],
    ["story-graph", () => prepareScenario(SESSION_SCENARIOS.find((s) => s.id === "story-bureaucracy")!, options.seed)],
  ] as const)("%s: the host's adapter reaches the reference adapter's final state, through the same calls", async (_kind, build) => {
    const { create } = await load("test-adapter");
    const prepared = build();
    const reference = await runScenario(prepared, options, undefined, createMemoryPersistence);
    const host = await runScenario(prepared, options, undefined, create);
    expect(host.verification.finalStateSha256).toBe(reference.verification.finalStateSha256);
    expect(host.adapterCalls).toEqual(reference.adapterCalls);
    expect(host.bytesWritten).toEqual(reference.bytesWritten);
  }, 30_000);

  it("many sessions: evicted sessions reload from the host's adapter and reach the reference states", async () => {
    const { create } = await load("test-adapter");
    const churn = many<CacheChurnScenario>("cache-churn", { sessions: 6, cacheRatios: [0.5], commands: 24 });
    const pinned = many<PinnedExcessScenario>("pinned-excess", { sessions: 6, cacheLimit: 2 });
    const [churnReference, churnHost] = [await runCacheChurn(churn, options, undefined), await runCacheChurn(churn, options, undefined, create)];
    expect(churnHost.verification.identicalToUnbounded).toBe(true);
    expect(churnHost.limits.map((l) => l.reloads)).toEqual(churnReference.limits.map((l) => l.reloads));
    const pinnedHost = await runPinnedExcess(pinned, options, undefined, create);
    expect(pinnedHost).toMatchObject({ loadReloads: 4, inFlightProbeReloads: 0, settledProbeReloads: 4 });
  });

  it("executes the actual Node CLI over a host's adapter and names it in the report", () => {
    const directory = mkdtempSync(join(tmpdir(), "session-bench-host-"));
    const output = join(directory, "results.json");
    try {
      execFileSync(process.execPath, ["--import", "tsx", "scripts/bench-session.ts", "--scenario", "story-bureaucracy",
        "--persistence", fixture("test-adapter"), "--out", output], { cwd: packageRoot, stdio: "pipe" });
      const result = JSON.parse(readFileSync(output, "utf8"));
      expect(result.schemaVersion).toBe(4);
      expect(result.adapter).toMatchObject({ source: "host", module: fixture("test-adapter"), sha256: expect.stringMatching(/^[a-f0-9]{64}$/) });
      expect(result.measurement.store).toContain("the host's SessionPersistence");
      expect(result.measurement.adapter).toContain("the host's storage, not the engine's");
      expect(result.results[0].finalStatus).toBe("ended");
    } finally { rmSync(directory, { recursive: true, force: true }); }
  });
});
