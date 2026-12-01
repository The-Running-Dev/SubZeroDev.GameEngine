/**
 * Turns the consumer runners' results into one verdict that gates publication (S153).
 *
 * The release workflow runs this whether or not the matrix jobs passed: a runner that crashed,
 * was cancelled or never started leaves no result, and a missing result is a failure of the
 * entry, not an absence of evidence against it. The verdict fails when:
 *
 *   - a required entry failed, or produced no result;
 *   - any result names a different archive digest, revision, repository, mode or package from
 *     the record's — a green run against some other engine build is not a proof of this one;
 *   - a result names an entry the record does not, names one twice, or names an optional entry
 *     or the engine's own, none of which a runner produces;
 *   - the release job, which proves the engine's own entry in its Consumer stage, did not
 *     succeed.
 *
 * An optional entry is listed as not run, with the record's reason for it, and never as passed.
 *
 * Usage:
 *   node scripts/aggregate-consumers.mjs --record <path> --results <dir> --engine-job <result>
 *                                        --out <file> [--summary <file>]
 *
 * `--engine-job` is the release job's result as the workflow reports it (`success`,
 * `failure`, `cancelled`, `skipped`). `--results` is the directory the runners' result files
 * were downloaded into; when it does not exist, there are no results. `--out` receives the
 * aggregate JSON (`consumer-matrix.json`); `--summary`, when given, has a markdown table
 * appended — the workflow passes `$GITHUB_STEP_SUMMARY`.
 *
 * Exit codes, as `verify-release.mjs`: 0 the matrix holds, 1 it rejects the candidate, 2 it
 * could not be evaluated. The aggregate is written for 1 as well as 0.
 */

import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { ENGINE_CONSUMER_ID, matrixProblems } from "./release-record.mjs";

const EXIT_OK = 0;
const EXIT_REJECTED = 1;
const EXIT_UNEVALUATED = 2;
const AGGREGATE_SCHEMA_VERSION = 1;
const RESULT_SCHEMA_VERSION = 1;

class Unevaluated extends Error {}

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const value = argv[index + 1];
    if (!token.startsWith("--") || value === undefined || value.startsWith("--")) {
      throw new Unevaluated(`unexpected argument ${JSON.stringify(token)}`);
    }
    options[token.slice(2)] = value;
    index += 1;
  }
  return options;
}

function required(options, name) {
  const value = options[name];
  if (typeof value !== "string" || value.length === 0) throw new Unevaluated(`--${name} is required`);
  return value;
}

function readRecord(path) {
  let record;
  try {
    record = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Unevaluated(`cannot read the consumer-matrix record ${path}: ${error.message}`);
  }
  const problems = matrixProblems(record);
  if (problems.length > 0) {
    throw new Unevaluated(`the consumer-matrix record is malformed:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  }
  return record;
}

/** Every result file in `directory`, parsed; a file that is not a result is a problem. */
function readResults(directory, problems) {
  if (!existsSync(directory)) return [];
  const results = [];
  for (const name of readdirSync(directory).filter((file) => file.endsWith(".json")).sort()) {
    let result;
    try {
      result = JSON.parse(readFileSync(join(directory, name), "utf8"));
    } catch (error) {
      problems.push(`result ${name}: not JSON (${error.message})`);
      continue;
    }
    if (result === null || typeof result !== "object" || Array.isArray(result) || typeof result.id !== "string") {
      problems.push(`result ${name}: not a consumer result (no id)`);
      continue;
    }
    if (result.schemaVersion !== RESULT_SCHEMA_VERSION) {
      problems.push(`result ${name}: schemaVersion ${JSON.stringify(result.schemaVersion)} is not one this aggregator reads`);
      continue;
    }
    results.push({ file: name, result });
  }
  return results;
}

/** Where a result disagrees with the record entry it claims to prove. */
function bindingProblems(record, entry, result) {
  const problems = [];
  const expect = (field, actual, wanted, label = field) => {
    if (actual !== wanted) problems.push(`${label} ${JSON.stringify(actual)} is not the record's ${JSON.stringify(wanted)}`);
  };
  expect("revision", result.revision, entry.commit);
  expect("archiveSha256", result.archiveSha256, record.archiveSha256, "archive digest");
  expect("repository", result.repository, entry.repository);
  expect("mode", result.mode, entry.mode);
  expect("package", result.package, record.package);
  return problems;
}

function aggregate(record, results, engineJob, problems) {
  const byId = new Map();
  for (const { file, result } of results) {
    if (byId.has(result.id)) {
      problems.push(`result ${file}: a second result for '${result.id}'`);
      continue;
    }
    byId.set(result.id, result);
  }

  const entries = record.consumers.map((consumer) => {
    const result = byId.get(consumer.id) ?? null;
    byId.delete(consumer.id);
    const base = {
      id: consumer.id,
      repository: consumer.repository,
      commit: consumer.commit,
      requirement: consumer.requirement,
      mode: consumer.mode,
    };
    const entryProblems = [];

    if (consumer.id === ENGINE_CONSUMER_ID) {
      if (result !== null) entryProblems.push("a runner produced a result for the engine's own entry, which no runner runs");
      if (engineJob !== "success") entryProblems.push(`the release job, whose Consumer stage proves this entry, ended '${engineJob}'`);
      return {
        ...base,
        status: entryProblems.length === 0 ? "passed" : "failed",
        detail: `proven by the release job's Consumer stage (release job: ${engineJob})`,
        problems: entryProblems,
        result,
      };
    }

    if (consumer.requirement === "optional") {
      if (result !== null) entryProblems.push("an optional entry produced a result; optional entries are not run");
      return { ...base, status: entryProblems.length === 0 ? "not-run" : "failed", detail: consumer.reason, problems: entryProblems, result };
    }

    if (result === null) {
      entryProblems.push("a required entry produced no result");
      return { ...base, status: "missing", detail: "no result", problems: entryProblems, result };
    }
    if (result.status !== "passed") {
      const failures = Array.isArray(result.failures) && result.failures.length > 0 ? result.failures : ["(no failure recorded)"];
      entryProblems.push(`a required entry ${result.status === "failed" ? "failed" : `reported '${result.status}'`}: ${failures.join("; ")}`);
    }
    entryProblems.push(...bindingProblems(record, consumer, result));
    return {
      ...base,
      status: entryProblems.length === 0 ? "passed" : "failed",
      detail: entryProblems.length === 0 ? `passed at ${result.revision}` : entryProblems[0],
      problems: entryProblems,
      result,
    };
  });

  for (const id of byId.keys()) problems.push(`a result names '${id}', which the record does not`);
  for (const entry of entries) problems.push(...entry.problems.map((problem) => `${entry.id}: ${problem}`));
  return entries;
}

const cell = (value) => String(value).replaceAll("|", "\\|").replaceAll("\n", " ");

function summary(aggregateRecord) {
  const lines = [
    `### Consumer matrix — ${aggregateRecord.package}@${aggregateRecord.version}`,
    "",
    `Verdict: **${aggregateRecord.verdict}** · archive \`${aggregateRecord.archiveSha256}\``,
    "",
    "| Entry | Requirement | Mode | Revision | Status | Detail |",
    "| --- | --- | --- | --- | --- | --- |",
    ...aggregateRecord.entries.map(
      (entry) =>
        `| ${cell(entry.id)} | ${entry.requirement} | ${entry.mode} | \`${entry.commit.slice(0, 12)}\` | ${entry.status} | ${cell(entry.detail)} |`,
    ),
  ];
  if (aggregateRecord.problems.length > 0) {
    lines.push("", "Problems:", "", ...aggregateRecord.problems.map((problem) => `- ${cell(problem)}`));
  }
  return `${lines.join("\n")}\n`;
}

function main(argv) {
  const options = parseArgs(argv);
  const record = readRecord(required(options, "record"));
  const engineJob = required(options, "engine-job");
  const out = resolve(required(options, "out"));
  const problems = [];
  const results = readResults(resolve(required(options, "results")), problems);
  const entries = aggregate(record, results, engineJob, problems);

  const aggregateRecord = {
    schemaVersion: AGGREGATE_SCHEMA_VERSION,
    package: record.package,
    version: record.version,
    candidate: record.candidate,
    archiveSha256: record.archiveSha256,
    verdict: problems.length === 0 ? "passed" : "failed",
    entries,
    problems,
  };
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(aggregateRecord, null, 2)}\n`);
  const table = summary(aggregateRecord);
  if (typeof options.summary === "string") appendFileSync(options.summary, table);

  return {
    code: problems.length === 0 ? EXIT_OK : EXIT_REJECTED,
    lines: [problems.length === 0 ? "OK consumer matrix" : "REJECTED consumer matrix", ...problems, "", table],
  };
}

let outcome;
try {
  outcome = main(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof Unevaluated)) throw error;
  outcome = { code: EXIT_UNEVALUATED, lines: ["UNEVALUATED consumer matrix", error.message] };
}
for (const line of outcome.lines) process.stdout.write(`${line}\n`);
process.exitCode = outcome.code;
