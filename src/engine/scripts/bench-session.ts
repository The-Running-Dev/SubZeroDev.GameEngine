/** CLI only: performance clocks, heap readings and host metadata never enter engine state (S148). */
import { execFileSync } from "node:child_process";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { cpus, availableParallelism, platform, release, arch, totalmem } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MANY_SESSION_SCENARIOS, SESSION_MATRIX_VERSION, SESSION_SCENARIOS, prepareManySessions, prepareScenario } from "./session-bench-fixture.js";
import { runManySessions } from "./session-concurrency-bench.js";
import { REFERENCE_ADAPTER, createMemoryPersistence, loadPersistenceModule } from "./session-bench-persistence.js";
import { runScenario, validateOptions } from "./session-bench.js";
import { digest } from "./world-graph-bench.js";

const HARNESS = ["bench-session.ts", "session-bench.ts", "session-bench-fixture.ts", "session-bench-persistence.ts", "session-concurrency-bench.ts", "world-graph-bench-fixture.ts"];

/** Rejects every malformed argument before a fixture is built (S148.8). */
export function parseArgs(args: readonly string[]) {
  const values: Record<string, string> = {};
  const allowed = new Set(["runs", "warmups", "seed", "scenario", "out", "persistence"]);
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i]?.slice(2); const value = args[i + 1];
    if (!args[i]?.startsWith("--") || !key || !allowed.has(key) || !value || value.startsWith("--") || values[key] !== undefined) throw new Error(`Invalid argument: ${args[i]}`);
    values[key] = value;
  }
  const options = { runs: Number(values.runs ?? 1), warmups: Number(values.warmups ?? 1), seed: values.seed ?? "session-bench-v1" };
  validateOptions(options);
  const pick = <T extends { id: string }>(rows: readonly T[]) => values.scenario ? rows.filter((s) => s.id === values.scenario) : rows;
  const scenarios = pick(SESSION_SCENARIOS);
  const manySessions = pick(MANY_SESSION_SCENARIOS);
  if (scenarios.length + manySessions.length === 0) throw new Error(`Unknown scenario: ${values.scenario}`);
  return { options, scenarios, manySessions, out: values.out, persistence: values.persistence };
}

export async function main(args: readonly string[]): Promise<void> {
  if (Number(process.versions.node.split(".")[0]) < 24) throw new Error("Session benchmark requires Node >=24");
  const { options, scenarios, manySessions, out, persistence } = parseArgs(args);
  // A host's adapter is loaded and probed before git, fixtures or timing (S150.4).
  const source = persistence ? await loadPersistenceModule(persistence) : { create: createMemoryPersistence, adapter: REFERENCE_ADAPTER };
  const packageRoot = fileURLToPath(new URL("../", import.meta.url));
  const git = (...gitArgs: string[]) => execFileSync("git", gitArgs, { cwd: packageRoot, encoding: "utf8" }).trim();
  // Fail before spending time if this isn't an identifiable git checkout.
  const commit = git("rev-parse", "HEAD");
  const status = git("status", "--porcelain", "--untracked-files=normal");
  // Every selected row is built and validated before anything is timed (S148.2).
  const prepared = scenarios.map((s) => prepareScenario(s, options.seed));
  const preparedMany = manySessions.map((s) => prepareManySessions(s, options.seed));
  const results = [];
  for (const row of prepared) {
    console.error(`Benchmark ${row.scenario.id}: ${options.warmups} warm-up + ${options.runs} measured runs`);
    results.push(await runScenario(row, options, globalThis.gc, source.create));
  }
  const manySessionResults = [];
  for (const row of preparedMany) {
    console.error(`Benchmark ${row.scenario.id}: ${options.warmups} warm-up + ${options.runs} measured runs`);
    manySessionResults.push(await runManySessions(row, options, globalThis.gc, source.create));
  }
  const report = {
    schemaVersion: 4, benchmark: "session-history", recordedAt: new Date().toISOString(),
    source: { commit, dirty: status.length > 0, status,
      harnessDigest: digest(HARNESS.map((p) => readFileSync(resolve(packageRoot, "scripts", p), "utf8"))),
      lockfileDigest: digest(readFileSync(resolve(packageRoot, "package-lock.json"), "utf8")) },
    runtime: { node: process.version, versions: process.versions, execArgv: process.execArgv, platform: platform(), release: release(), arch: arch(),
      cpu: cpus()[0]?.model ?? "unknown", logicalCpus: cpus().length, availableParallelism: availableParallelism(), totalMemoryBytes: totalmem() },
    options, arguments: args, matrixVersion: SESSION_MATRIX_VERSION, adapter: source.adapter,
    measurement: { unit: "ms", entrypoint: "SessionStore.submitAction", store: `createSessionLayer over ${source.adapter.source === "host" ? "the host's" : "the in-memory reference"} SessionPersistence, instrumented`,
      engineOnly: "the same accepted sequence through engine.submitAction, no store", adapter: `time inside SessionPersistence calls, part of command time; ${source.adapter.storageTime}`,
      fixtureSetupTimed: false, sample: "one accepted action, labelled with its prior history length",
      percentile: "nearest rank: sorted[ceil(q * n) - 1]", heap: typeof globalThis.gc === "function" ? "process.memoryUsage().heapUsed after a forced collection" : "not measured: started without --expose-gc",
      manySessions: { entrypoint: "SessionLayer over createSessionLayer, one store per row and level",
        concurrency: "every session's whole sequence issued at once and awaited with Promise.all; latency is call to settle",
        lockWait: "call to the store binding the command's emitter (engine.withEmitter), about one microtask after it takes the session lock",
        lockHold: "that binding to settle", occupancy: "inferred from per-session sessions.get calls: a read is a cache miss",
        evictions: "inferred: sessions created + reloads - cacheLimit, the probe showing cacheLimit remain" },
      captureReplay: { capture: "SessionLayer.captureSession once per run, after the last action and save; adapter time is its read under the session lock",
        replay: "buildReplayOutcome on the captured fixture, a fresh engine and replay context per run, context setup untimed",
        checkpointCompare: "compareCheckpoints on the same fixture, a second whole replay that digests each entry",
        fixtureBytes: "UTF-8 length of the fixture's JSON", retention: "not measured: how long a host keeps fixtures is its owner's policy" },
      limitsEstablished: false },
    results, manySessionResults,
  };
  const json = `${JSON.stringify(report, null, 2)}\n`;
  if (out) { const target = resolve(out); mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, json); }
  else process.stdout.write(json);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error: unknown) => { console.error(error); process.exitCode = 1; });
}
