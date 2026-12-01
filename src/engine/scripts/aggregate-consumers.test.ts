/**
 * S153: the consumer-matrix aggregator (`aggregate-consumers.mjs`). One verdict from the
 * runners' results: it holds for a passing set; it fails for a failed or missing required
 * entry, for a result bound to another archive or revision, and for a release job that did not
 * prove the engine's own entry; and it lists an optional entry as not run, never as passed.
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
type Aggregate = { verdict: string; entries: Entry[]; problems: string[]; archiveSha256: string };

function record(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    package: PACKAGE,
    version: "1.0.0",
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

let cases = 0;
function aggregate(
  results: Record<string, unknown>[] | null,
  { engineJob = "success", recordPath }: { engineJob?: string; recordPath?: string } = {},
) {
  cases += 1;
  const dir = join(workspace, `case-${cases}`);
  mkdirSync(dir);
  const path = recordPath ?? join(dir, "record.json");
  if (recordPath === undefined) writeFileSync(path, JSON.stringify(record()));
  const resultsDir = join(dir, "results");
  if (results !== null) {
    mkdirSync(resultsDir);
    results.forEach((result, index) => writeFileSync(join(resultsDir, `${index}.json`), JSON.stringify(result)));
  }
  const out = join(dir, "consumer-matrix.json");
  const summaryPath = join(dir, "summary.md");
  const run = spawnSync(
    process.execPath,
    [SCRIPT, "--record", path, "--results", resultsDir, "--engine-job", engineJob, "--out", out, "--summary", summaryPath],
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

  it("fails a result for an entry the record does not name, and a second result for one it does", () => {
    const { code, output } = aggregate([alphaResult(), alphaResult(), alphaResult({ id: "stranger" })]);
    expect(code).toBe(1);
    expect(output).toContain("a second result for 'alpha'");
    expect(output).toContain("a result names 'stranger', which the record does not");
  });

  it("fails a results file that is not a consumer result", () => {
    const { code, output } = aggregate([{ schemaVersion: 1 }]);
    expect(code).toBe(1);
    expect(output).toContain("not a consumer result (no id)");
  });

  it("holds for the committed record, whose only entry the release job proves", () => {
    const { code, aggregate: result } = aggregate([], { recordPath: COMMITTED_RECORD });
    expect(code).toBe(0);
    expect(result?.entries.map((entry) => [entry.id, entry.status])).toEqual([["consumer-smoke", "passed"]]);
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
