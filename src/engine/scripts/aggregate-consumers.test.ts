/**
 * S153, S154: the consumer-matrix aggregator (`aggregate-consumers.mjs`). One verdict from the
 * runners' results: it holds for a passing set; it fails for a failed or missing required
 * entry, for a result bound to another archive or revision, for a source-pin result that built
 * some other engine or installed the archive, and for a release job that did not prove the
 * engine's own entry; and it lists an optional entry as not run, never as passed. The pair
 * negative must have passed when the record is prepared and has a contract entry, and is
 * not-run — never passed — otherwise.
 *
 * Invoked as a child process: exit 1 rejects the candidate, exit 2 is "could not be evaluated".
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("./aggregate-consumers.mjs", import.meta.url));
const COMMITTED_RECORD = fileURLToPath(new URL("../../../release/consumer-matrix.json", import.meta.url));
const RELEASE_WORKFLOW = fileURLToPath(new URL("../../../.github/workflows/release-engine-package.yml", import.meta.url));

const PACKAGE = "@example/engine";
const DIGEST = "a".repeat(64);
const OTHER_DIGEST = "b".repeat(64);
const CANDIDATE = "c".repeat(40);
const ALPHA_COMMIT = "1".repeat(40);
const OTHER_COMMIT = "2".repeat(40);
const OPTIONAL_REASON = "Exercises the hosted path; not yet a release blocker.";

const workspace = mkdtempSync(join(tmpdir(), "aggregate-consumers-"));
afterAll(() => rmSync(workspace, { recursive: true, force: true }));

type Entry = { id: string; status: string; detail: string; problems: string[] };
type Aggregate = {
  mode: string;
  verdict: string;
  wouldRefuse: string[];
  superseded: string[];
  entries: Entry[];
  problems: string[];
  archiveSha256: string;
  pairNegative: { status: string; detail: string; problems: string[] };
};

const VERSION = "1.0.0";
const PINNED_COMMIT = "3".repeat(40);
const CONTRACT_COMMIT = "4".repeat(40);

function record({ pinned = false, contract = false }: { pinned?: boolean; contract?: boolean } = {}): Record<string, unknown> {
  const extra: Record<string, unknown>[] = [];
  if (pinned) {
    extra.push({
      id: "pinned",
      repository: "Example/Pinned",
      commit: PINNED_COMMIT,
      requirement: "required",
      reason: "Builds the engine from the submodule it pins.",
      commands: ["npm ci", "npm test"],
      mode: "source-pin",
    });
  }
  if (contract) {
    extra.push({
      id: "service-contract",
      repository: "Example/ServiceContract",
      commit: CONTRACT_COMMIT,
      requirement: "required",
      reason: "The contract the pair negative rewrites.",
      commands: ["npm ci", "npm run build"],
      mode: "archive",
    });
  }
  return {
    schemaVersion: 1,
    package: PACKAGE,
    version: VERSION,
    candidate: CANDIDATE,
    archiveSha256: DIGEST,
    consumers: [
      {
        id: "consumer-smoke",
        repository: "Example/Engine",
        commit: CANDIDATE,
        requirement: "required",
        reason: "The engine's own packed consumer.",
        commands: ["npm ci", "npm run smoke"],
        mode: "archive",
      },
      {
        id: "alpha",
        repository: "Example/Alpha",
        commit: ALPHA_COMMIT,
        requirement: "required",
        reason: "A required companion.",
        commands: ["npm ci", "npm test"],
        mode: "archive",
      },
      ...extra,
      {
        id: "later",
        repository: "Example/Later",
        commit: OTHER_COMMIT,
        requirement: "optional",
        reason: OPTIONAL_REASON,
        commands: ["npm test"],
        mode: "source-pin",
      },
    ],
  };
}

function alphaResult(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    id: "alpha",
    repository: "Example/Alpha",
    revision: ALPHA_COMMIT,
    mode: "archive",
    package: PACKAGE,
    archiveSha256: DIGEST,
    engineSource: "archive",
    engineCommit: null,
    archiveInstalled: true,
    node: "v24.0.0",
    runner: "ubuntu24/20261201.1",
    commands: [
      { command: "npm ci", exitCode: 0, durationMs: 1200 },
      { command: "npm test", exitCode: 0, durationMs: 3400 },
    ],
    status: "passed",
    failures: [],
    ...overrides,
  };
}

function pinnedResult(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return alphaResult({
    id: "pinned",
    repository: "Example/Pinned",
    revision: PINNED_COMMIT,
    mode: "source-pin",
    archiveSha256: null,
    engineSource: "pinned-source",
    engineCommit: CANDIDATE,
    archiveInstalled: false,
    ...overrides,
  });
}

function contractResult(): Record<string, unknown> {
  return alphaResult({ id: "service-contract", repository: "Example/ServiceContract", revision: CONTRACT_COMMIT });
}

function negativeResult(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    kind: "pair-negative",
    version: VERSION,
    candidate: CANDIDATE,
    contractRevision: CONTRACT_COMMIT,
    rewrittenTo: "0.0.0",
    rewritten: [{ file: "scripts/generate-contract.ts", count: 1 }],
    status: "passed",
    exitCode: 1,
    detail: "npm run build exited 1 with EngineVersionMismatch after the declared engine version was rewritten to 0.0.0",
    ...overrides,
  };
}

let cases = 0;
function aggregate(
  results: Record<string, unknown>[] | Record<string, Record<string, unknown>> | null,
  {
    engineJob = "success",
    engineArchive = DIGEST,
    mode,
    recordPath,
    recordValue = record(),
    engineVersion = "0.0.1",
    enginePackage,
    negative,
    negatives,
  }: {
    engineJob?: string;
    engineArchive?: string | null;
    mode?: string | undefined;
    recordPath?: string;
    recordValue?: Record<string, unknown>;
    engineVersion?: string;
    enginePackage?: string;
    negative?: Record<string, unknown>;
    /** Pair-negative files by name, written to a directory passed as `--negative`, as a re-run downloads them. */
    negatives?: Record<string, Record<string, unknown>>;
  } = {},
) {
  cases += 1;
  const dir = join(workspace, `case-${cases}`);
  mkdirSync(dir);
  const path = recordPath ?? join(dir, "record.json");
  if (recordPath === undefined) writeFileSync(path, JSON.stringify(recordValue));
  const packagePath = enginePackage ?? join(dir, "package.json");
  if (enginePackage === undefined) writeFileSync(packagePath, JSON.stringify({ name: PACKAGE, version: engineVersion }));
  let negativePath = join(dir, "pair-negative.json");
  if (negative !== undefined) writeFileSync(negativePath, JSON.stringify(negative));
  if (negatives !== undefined) {
    negativePath = join(dir, "pair-negative");
    mkdirSync(negativePath);
    for (const [name, result] of Object.entries(negatives)) writeFileSync(join(negativePath, name), JSON.stringify(result));
  }
  const resultsDir = join(dir, "results");
  if (results !== null) {
    mkdirSync(resultsDir);
    // An array is written as 0.json, 1.json, ...; an object names each file.
    const files = Array.isArray(results) ? results.map((result, index) => [`${index}.json`, result] as const) : Object.entries(results);
    for (const [name, result] of files) writeFileSync(join(resultsDir, name), JSON.stringify(result));
  }
  const out = join(dir, "consumer-matrix.json");
  const summaryPath = join(dir, "summary.md");
  const run = spawnSync(
    process.execPath,
    [
      SCRIPT,
      ...["--record", path, "--results", resultsDir, "--engine-job", engineJob, "--out", out, "--summary", summaryPath],
      ...["--engine-package", packagePath, "--negative", negativePath],
      ...(engineArchive === null ? [] : ["--engine-archive", engineArchive]),
      ...(mode === undefined ? [] : ["--mode", mode]),
    ],
    { encoding: "utf8" },
  );
  const read = (file: string) => {
    try {
      return readFileSync(file, "utf8");
    } catch {
      return undefined;
    }
  };
  const written = read(out);
  return {
    code: run.status ?? -1,
    output: `${run.stdout ?? ""}${run.stderr ?? ""}`,
    aggregate: written === undefined ? undefined : (JSON.parse(written) as Aggregate),
    summary: read(summaryPath),
  };
}

const statusOf = (result: Aggregate | undefined, id: string) => result?.entries.find((entry) => entry.id === id)?.status;

describe("aggregate-consumers", () => {
  it("holds for a passing set, and lists the optional entry as not run with its reason", () => {
    const { code, output, aggregate: result, summary } = aggregate([alphaResult()]);
    expect(output).toContain("OK consumer matrix");
    expect(code).toBe(0);
    expect(result?.verdict).toBe("passed");
    expect(result?.archiveSha256).toBe(DIGEST);
    expect(result?.entries.map((entry) => [entry.id, entry.status])).toEqual([
      ["consumer-smoke", "passed"],
      ["alpha", "passed"],
      ["later", "not-run"],
    ]);
    expect(result?.entries[2]?.detail).toBe(OPTIONAL_REASON);
    expect(summary).toContain("| Entry | Requirement | Mode | Revision | Status | Detail |");
    expect(summary).toContain(`| later | optional | source-pin | \`${OTHER_COMMIT.slice(0, 12)}\` | not-run | ${OPTIONAL_REASON} |`);
    expect(result?.pairNegative.status).toBe("not-run");
    expect(summary).toContain("Pair negative: **not-run**");
  });

  it("fails a failed required entry", () => {
    const failed = alphaResult({ status: "failed", failures: ["command 2 (npm test) exited 1"] });
    const { code, output, aggregate: result } = aggregate([failed]);
    expect(code).toBe(1);
    expect(output).toContain("alpha: a required entry failed: command 2 (npm test) exited 1");
    expect(statusOf(result, "alpha")).toBe("failed");
    expect(result?.verdict).toBe("failed");
  });

  it("fails a required entry that produced no result", () => {
    const { code, output, aggregate: result } = aggregate([]);
    expect(code).toBe(1);
    expect(output).toContain("alpha: a required entry produced no result");
    expect(statusOf(result, "alpha")).toBe("missing");
  });

  it("fails a required entry when no results were downloaded at all", () => {
    const { code, aggregate: result } = aggregate(null);
    expect(code).toBe(1);
    expect(statusOf(result, "alpha")).toBe("missing");
  });

  it("fails a passing result bound to another archive digest", () => {
    const { code, output, aggregate: result } = aggregate([alphaResult({ archiveSha256: OTHER_DIGEST })]);
    expect(code).toBe(1);
    expect(output).toContain(`alpha: archive digest "${OTHER_DIGEST}" is not the record's "${DIGEST}"`);
    expect(statusOf(result, "alpha")).toBe("failed");
  });

  it("fails a passing result bound to another revision", () => {
    const { code, output, aggregate: result } = aggregate([alphaResult({ revision: OTHER_COMMIT })]);
    expect(code).toBe(1);
    expect(output).toContain(`alpha: revision "${OTHER_COMMIT}" is not the record's "${ALPHA_COMMIT}"`);
    expect(statusOf(result, "alpha")).toBe("failed");
  });

  it("never passes an optional entry, and fails one that produced a result", () => {
    const optional = alphaResult({ id: "later", repository: "Example/Later", revision: OTHER_COMMIT, mode: "source-pin" });
    const { code, output, aggregate: result } = aggregate([alphaResult(), optional]);
    expect(code).toBe(1);
    expect(output).toContain("later: an optional entry produced a result; optional entries are not run");
    expect(statusOf(result, "later")).toBe("failed");
  });

  it("fails when the release job did not prove the engine's own entry", () => {
    const { code, output, aggregate: result } = aggregate([alphaResult()], { engineJob: "failure" });
    expect(code).toBe(1);
    expect(output).toContain("consumer-smoke: the release job, whose Consumer stage proves this entry, ended 'failure'");
    expect(statusOf(result, "consumer-smoke")).toBe("failed");
  });

  it("credits the engine's own entry only for the archive the Consumer stage installed", () => {
    const { aggregate: result } = aggregate([alphaResult()]);
    const smoke = result?.entries.find((entry) => entry.id === "consumer-smoke");
    expect(smoke?.status).toBe("passed");
    expect(smoke?.detail).toContain(`installed ${DIGEST}`);
  });

  it("fails the engine's own entry when the Consumer stage installed a different archive, naming both", () => {
    const { code, output, aggregate: result } = aggregate([alphaResult()], { engineArchive: OTHER_DIGEST });
    expect(code).toBe(1);
    expect(output).toContain(`consumer-smoke: the Consumer stage installed archive "${OTHER_DIGEST}", not the record's "${DIGEST}"`);
    expect(statusOf(result, "consumer-smoke")).toBe("failed");
  });

  it.each([
    ["omitted", null],
    ["empty", ""],
  ])("fails the engine's own entry as missing evidence when the installed digest is %s, whatever the job or mode", (_, engineArchive) => {
    for (const engineJob of ["success", "failure"]) {
      for (const mode of [undefined, "publish", "validate"]) {
        const { code, output, aggregate: result } = aggregate([alphaResult()], { engineArchive, engineJob, mode });
        expect(code).toBe(1);
        expect(output).toContain("consumer-smoke: the release job's Consumer stage reported no installed archive digest");
        expect(statusOf(result, "consumer-smoke")).toBe("failed");
      }
    }
  });

  it("fails an installed archive that is not the record's when --mode publish is explicit", () => {
    const { code, aggregate: result } = aggregate([alphaResult()], { engineArchive: OTHER_DIGEST, mode: "publish" });
    expect(code).toBe(1);
    expect(result?.mode).toBe("publish");
    expect(statusOf(result, "consumer-smoke")).toBe("failed");
    expect(result?.wouldRefuse).toEqual([]);
  });

  it("reports, and does not fail, an installed archive that is not the record's in a validation run", () => {
    const { code, output, aggregate: result, summary } = aggregate([alphaResult()], { engineArchive: OTHER_DIGEST, mode: "validate" });
    const mismatch = `the Consumer stage installed archive "${OTHER_DIGEST}", not the record's "${DIGEST}"`;
    expect(code).toBe(0);
    expect(output).toContain("OK consumer matrix");
    expect(output).toContain(`would refuse in publish: consumer-smoke: ${mismatch}`);
    expect(result?.verdict).toBe("passed");
    expect(result?.mode).toBe("validate");
    expect(result?.problems).toEqual([]);
    expect(result?.wouldRefuse).toEqual([`consumer-smoke: ${mismatch}`]);
    expect(statusOf(result, "consumer-smoke")).toBe("would-refuse");
    expect(summary).toContain("A publish would refuse:");
  });

  it("still fails a validation run whose release job failed, and does not also list it as a would-refuse", () => {
    const { code, aggregate: result } = aggregate([alphaResult()], { engineArchive: OTHER_DIGEST, engineJob: "failure", mode: "validate" });
    expect(code).toBe(1);
    expect(statusOf(result, "consumer-smoke")).toBe("failed");
    expect(result?.wouldRefuse).toEqual([]);
  });

  it("still fails a validation run's other entries, whatever the engine's own", () => {
    const { code, aggregate: result } = aggregate([alphaResult({ archiveSha256: OTHER_DIGEST })], { engineArchive: OTHER_DIGEST, mode: "validate" });
    expect(code).toBe(1);
    expect(statusOf(result, "alpha")).toBe("failed");
    expect(statusOf(result, "consumer-smoke")).toBe("would-refuse");
  });

  it("cannot be evaluated with an unknown --mode", () => {
    const { code, output } = aggregate([alphaResult()], { mode: "dry-run" });
    expect(code).toBe(2);
    expect(output).toContain('--mode must be validate or publish, not "dry-run"');
  });

  it("fails a result for an entry the record does not name, and a second result for one it does", () => {
    const { code, output } = aggregate([alphaResult(), alphaResult(), alphaResult({ id: "stranger" })]);
    expect(code).toBe(1);
    expect(output).toContain("a second result for 'alpha'");
    expect(output).toContain("a result names 'stranger', which the record does not");
  });

  describe("re-run attempts", () => {
    // A re-run keeps the earlier attempts' artifacts, and the verdict downloads every one of them
    // into one directory. Run 47361752446's attempt 1 failed `adventures`; attempt 2 passed it, and
    // the stale failure decided the verdict. The latest attempt for each entry decides it now.
    const failed = () => alphaResult({ status: "failed", failures: ["command 2 (npm test) exited 1"] });

    it("holds when a re-run passes an entry an earlier attempt failed, and lists the superseded result", () => {
      const files = { "alpha.attempt-1.json": failed(), "alpha.attempt-2.json": alphaResult() };
      const { code, output, aggregate: result, summary } = aggregate(files);
      expect(output).toContain("OK consumer matrix");
      expect(code).toBe(0);
      expect(statusOf(result, "alpha")).toBe("passed");
      expect(result?.superseded).toEqual(["alpha.attempt-1.json"]);
      expect(summary).toContain("Superseded by a later attempt:");
    });

    it("orders attempts numerically, not by file name", () => {
      const files = { "alpha.attempt-10.json": alphaResult(), "alpha.attempt-9.json": failed() };
      const { code, aggregate: result } = aggregate(files);
      expect(code).toBe(0);
      expect(result?.superseded).toEqual(["alpha.attempt-9.json"]);
    });

    it("fails when the latest attempt failed an entry an earlier attempt passed", () => {
      const files = { "alpha.attempt-1.json": alphaResult(), "alpha.attempt-2.json": failed() };
      const { code, aggregate: result } = aggregate(files);
      expect(code).toBe(1);
      expect(statusOf(result, "alpha")).toBe("failed");
      expect(result?.superseded).toEqual(["alpha.attempt-1.json"]);
    });

    it("fails two results for an entry that no attempt number orders", () => {
      const { code, output } = aggregate({ "alpha.json": failed(), "alpha.attempt-2.json": alphaResult() });
      expect(code).toBe(1);
      expect(output).toContain("a second result for 'alpha'");
    });

    it("fails a result whose file names another entry than the result does", () => {
      const { code, output } = aggregate({ "beta.attempt-1.json": alphaResult() });
      expect(code).toBe(1);
      expect(output).toContain("result beta.attempt-1.json: the file names 'beta', but the result is for 'alpha'");
    });

    it("is what the release workflow writes: one result file and artifact per entry and attempt", () => {
      const workflow = readFileSync(RELEASE_WORKFLOW, "utf8");
      expect(workflow).toContain('--out "$RUNNER_TEMP/consumer-results/$ENTRY.attempt-$GITHUB_RUN_ATTEMPT.json"');
      expect(workflow).toContain("name: consumer-result-${{ matrix.id }}-attempt-${{ github.run_attempt }}");
      expect(workflow).toContain("path: ${{ runner.temp }}/consumer-results/${{ matrix.id }}.attempt-${{ github.run_attempt }}.json");
    });
  });

  it("fails a results file that is not a consumer result", () => {
    const { code, output } = aggregate([{ schemaVersion: 1 }]);
    expect(code).toBe(1);
    expect(output).toContain("not a consumer result (no id)");
  });

  it("fails an archive result that says it built the engine from source", () => {
    const { code, output } = aggregate([alphaResult({ engineSource: "pinned-source" })]);
    expect(code).toBe(1);
    expect(output).toContain(`alpha: engine source "pinned-source" is not the record's "archive"`);
  });

  describe("source-pin", () => {
    const options = { recordValue: record({ pinned: true }) };

    it("holds for a result built from the candidate's pinned source", () => {
      const { code, output, aggregate: result } = aggregate([alphaResult(), pinnedResult()], options);
      expect(output).toContain("OK consumer matrix");
      expect(code).toBe(0);
      expect(statusOf(result, "pinned")).toBe("passed");
    });

    it.each([
      ["another engine commit", { engineCommit: OTHER_COMMIT }, `engine commit "${OTHER_COMMIT}" is not the record's "${CANDIDATE}"`],
      ["an archive digest", { archiveSha256: DIGEST }, `archive digest "${DIGEST}" is not the record's null`],
      ["the archive installed", { archiveInstalled: true }, "archive installed true is not the record's false"],
      ["the archive as its engine", { engineSource: "archive" }, `engine source "archive" is not the record's "pinned-source"`],
    ])("fails a passing result naming %s", (_label, overrides, problem) => {
      const { code, output, aggregate: result } = aggregate([alphaResult(), pinnedResult(overrides)], options);
      expect(code).toBe(1);
      expect(output).toContain(`pinned: ${problem}`);
      expect(statusOf(result, "pinned")).toBe("failed");
    });
  });

  describe("pair negative", () => {
    const prepared = { recordValue: record({ contract: true }), engineVersion: VERSION };
    const passing = () => [alphaResult(), contractResult()];

    it("holds when a prepared record's negative passed", () => {
      const { code, output, aggregate: result, summary } = aggregate(passing(), { ...prepared, negative: negativeResult() });
      expect(output).toContain("OK consumer matrix");
      expect(code).toBe(0);
      expect(result?.pairNegative.status).toBe("passed");
      expect(summary).toContain("Pair negative: **passed**");
    });

    it("fails a prepared record whose negative produced no result", () => {
      const { code, output, aggregate: result } = aggregate(passing(), prepared);
      expect(code).toBe(1);
      expect(output).toContain("pair negative: the record is prepared, and the pair negative produced no result");
      expect(result?.pairNegative.status).toBe("missing");
    });

    it("fails a prepared record whose negative failed", () => {
      const failed = negativeResult({ status: "failed", detail: "npm run build succeeded with the declared engine version rewritten to 0.0.0; the pair is not checked" });
      const { code, output, aggregate: result } = aggregate(passing(), { ...prepared, negative: failed });
      expect(code).toBe(1);
      expect(output).toContain("pair negative: the pair negative failed: npm run build succeeded");
      expect(result?.pairNegative.status).toBe("failed");
    });

    it("fails a passing negative that measured another candidate", () => {
      const other = negativeResult({ candidate: OTHER_COMMIT });
      const { code, output, aggregate: result } = aggregate(passing(), { ...prepared, negative: other });
      expect(code).toBe(1);
      expect(output).toContain(`pair negative: the negative measured candidate "${OTHER_COMMIT}", not the record's "${CANDIDATE}"`);
      expect(result?.pairNegative.status).toBe("failed");
    });

    it("reports an unprepared record's negative as not run, never as passed", () => {
      const notRun = negativeResult({ status: "not-run", detail: "it is not prepared, so the negative did not run" });
      const options = { recordValue: record({ contract: true }), engineVersion: "9.9.9", negative: notRun };
      const { code, aggregate: result } = aggregate(passing(), options);
      expect(code).toBe(0);
      expect(result?.pairNegative.status).toBe("not-run");
      expect(result?.pairNegative.detail).toContain("not the engine package's 9.9.9");
    });

    it("fails a negative that claims to have passed against an unprepared record", () => {
      const options = { recordValue: record({ contract: true }), engineVersion: "9.9.9", negative: negativeResult() };
      const { code, output, aggregate: result } = aggregate(passing(), options);
      expect(code).toBe(1);
      expect(output).toContain("pair negative: a negative claims to have passed, but the record names 1.0.0");
      expect(result?.pairNegative.status).toBe("failed");
    });

    describe("re-run attempts", () => {
      // The negative's artifact is downloaded like the consumers' results: a re-run keeps every
      // earlier attempt's, and the latest attempt decides the negative.
      const failed = () => negativeResult({ status: "failed", detail: "npm run build succeeded; the pair is not checked" });

      it("holds when a re-run's negative passed after an earlier attempt's failed, and lists the superseded one", () => {
        const negatives = { "pair-negative.attempt-1.json": failed(), "pair-negative.attempt-2.json": negativeResult() };
        const { code, output, aggregate: result } = aggregate(passing(), { ...prepared, negatives });
        expect(output).toContain("OK consumer matrix");
        expect(code).toBe(0);
        expect(result?.pairNegative.status).toBe("passed");
        expect(result?.superseded).toEqual(["pair-negative.attempt-1.json"]);
      });

      it("orders attempts numerically, not by file name", () => {
        const negatives = { "pair-negative.attempt-10.json": negativeResult(), "pair-negative.attempt-9.json": failed() };
        const { code, aggregate: result } = aggregate(passing(), { ...prepared, negatives });
        expect(code).toBe(0);
        expect(result?.superseded).toEqual(["pair-negative.attempt-9.json"]);
      });

      it("fails when the latest attempt's negative failed after an earlier attempt's passed", () => {
        const negatives = { "pair-negative.attempt-1.json": negativeResult(), "pair-negative.attempt-2.json": failed() };
        const { code, aggregate: result } = aggregate(passing(), { ...prepared, negatives });
        expect(code).toBe(1);
        expect(result?.pairNegative.status).toBe("failed");
        expect(result?.superseded).toEqual(["pair-negative.attempt-1.json"]);
      });

      it("fails two negatives that no attempt number orders", () => {
        const negatives = { "pair-negative.json": failed(), "pair-negative.attempt-2.json": negativeResult() };
        const { code, output, aggregate: result } = aggregate(passing(), { ...prepared, negatives });
        expect(code).toBe(1);
        expect(output).toContain("pair negative: 2 results, and no attempt number orders them");
        expect(result?.pairNegative.status).toBe("missing");
      });

      it("reports a prepared record's empty negative directory as no result", () => {
        const { code, aggregate: result } = aggregate(passing(), { ...prepared, negatives: {} });
        expect(code).toBe(1);
        expect(result?.pairNegative.status).toBe("missing");
      });

      it("is what the release workflow writes: one negative file and artifact per attempt", () => {
        const workflow = readFileSync(RELEASE_WORKFLOW, "utf8");
        expect(workflow).toContain('--out "$RUNNER_TEMP/pair-negative/pair-negative.attempt-$GITHUB_RUN_ATTEMPT.json"');
        expect(workflow).toContain("name: pair-negative-attempt-${{ github.run_attempt }}");
        expect(workflow).toContain("path: ${{ runner.temp }}/pair-negative/pair-negative.attempt-${{ github.run_attempt }}.json");
        expect(workflow).toContain("pattern: pair-negative-attempt-*");
        expect(workflow).toContain('--negative "$RUNNER_TEMP/pair-negative"');
      });
    });
  });

  it("fails the committed record when its companions and its pair negative produced no results", () => {
    // The record's own version, not the checkout's: between a version bump and the matrix being
    // prepared for it, the two differ and the record is honestly unprepared (S183).
    const committed = JSON.parse(readFileSync(COMMITTED_RECORD, "utf8")) as { archiveSha256: string; version: string };
    const options = { recordPath: COMMITTED_RECORD, engineVersion: committed.version, engineArchive: committed.archiveSha256 };
    const { code, output, aggregate: result } = aggregate([], options);
    expect(code).toBe(1);
    expect(result?.entries.map((entry) => [entry.id, entry.status])).toEqual([
      ["consumer-smoke", "passed"],
      ["service-contract", "missing"],
      ["platform-game-service", "missing"],
      ["platform-game-service-isolation", "missing"],
      ["adventures", "missing"],
      ["adventures-browser", "not-run"],
      ["adventures-offline", "not-run"],
      ["adventures-pwa", "not-run"],
      ["platform-adventures-proof", "not-run"],
    ]);
    expect(result?.pairNegative.status).toBe("missing");
    expect(output).toContain("pair negative: the record is prepared, and the pair negative produced no result");
  });

  it("cannot be evaluated against a malformed record", () => {
    const path = join(workspace, "malformed.json");
    writeFileSync(path, JSON.stringify({ schemaVersion: 1 }));
    const { code, output, aggregate: result } = aggregate([], { recordPath: path });
    expect(code).toBe(2);
    expect(output).toContain("the consumer-matrix record is malformed");
    expect(result).toBeUndefined();
  });
});
