/**
 * Turns the consumer runners' results into one verdict that gates publication (S153, S154).
 *
 * The release workflow runs this whether or not the matrix jobs passed: a runner that crashed,
 * was cancelled or never started leaves no result, and a missing result is a failure of the
 * entry, not an absence of evidence against it. The verdict fails when:
 *
 *   - a required entry failed, or produced no result;
 *   - any result names a different revision, repository, mode or package from the record's, or
 *     measured some other engine — a green run against some other engine build is not a proof of
 *     this one. An `archive` result must name the record's archive digest; a `source-pin`
 *     result must name the record's candidate commit, no archive digest, and say it did not
 *     install the archive;
 *   - a result names an entry the record does not, names one twice, or names an optional entry
 *     or the engine's own, none of which a runner produces. A re-run keeps every earlier
 *     attempt's result: a file named `<id>.attempt-<n>.json` carries its attempt, the highest
 *     attempt for an entry decides it, and the others are listed as superseded. Two results for
 *     one entry that no attempt number orders are still a second result;
 *   - the release job, which proves the engine's own entry in its Consumer stage, did not
 *     succeed, or the archive that stage installed is not the record's. The stage reports the
 *     SHA-256 of the file it handed to `npm install`, and a missing digest is missing evidence
 *     (S175). In `--mode validate` an installed archive that is not the record's is reported,
 *     not failed: the entry reads `would-refuse` and the verdict holds, as the matrix guard's
 *     validation does, so a merged candidate does not fail every later pull request until the
 *     next release prepares its record. A failed release job or a missing digest still fails;
 *   - the record is prepared — it names the engine package's own version — and has a
 *     `service-contract` entry, but the incompatible-pair negative (`run-consumer.mjs
 *     negative`) did not pass, produced no result, or measured some other record (S154.5). Its
 *     re-runs are read as the results' are: `pair-negative.attempt-<n>.json`, the highest attempt
 *     deciding it and the others listed as superseded.
 *
 * An optional entry is listed as not run, with the record's reason for it, and never as passed.
 * So is the pair negative of a record that is not prepared: it reports not-run, and a negative
 * that claims to have passed against an unprepared record is a problem, not a pass.
 *
 * Usage:
 *   node scripts/aggregate-consumers.mjs --record <path> --results <dir> --engine-job <result>
 *                                        --out <file> [--engine-archive <sha256>]
 *                                        [--mode validate|publish]
 *                                        [--summary <file>] [--negative <file|dir>]
 *                                        [--engine-package <package.json>]
 *
 * `--engine-job` is the release job's result as the workflow reports it (`success`,
 * `failure`, `cancelled`, `skipped`). `--engine-archive` is the SHA-256 the release job's
 * Consumer stage installed; omitted or empty, there is none. `--mode` is the release mode,
 * `publish` when omitted or empty, so a caller that forgets it, or a release job that failed
 * before it resolved its mode, gets the strict verdict. `--results` is the directory the
 * runners' result files were downloaded into; when it does not exist, there are no results. `--out` receives the
 * aggregate JSON (`consumer-matrix.json`); `--summary`, when given, has a markdown table
 * appended — the workflow passes `$GITHUB_STEP_SUMMARY`. `--negative` is the pair negative's
 * result file, or the directory its attempts were downloaded into; when it is omitted, does not
 * exist or is an empty directory, there is none. `--engine-package` defaults
 * to the engine's own `package.json`, in the directory above this script's.
 *
 * Exit codes, as `verify-release.mjs`: 0 the matrix holds, 1 it rejects the candidate, 2 it
 * could not be evaluated. The aggregate is written for 1 as well as 0.
 */

import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ENGINE_CONSUMER_ID, matrixProblems } from "./release-record.mjs";

const EXIT_OK = 0;
const EXIT_REJECTED = 1;
const EXIT_UNEVALUATED = 2;
const AGGREGATE_SCHEMA_VERSION = 1;
const RESULT_SCHEMA_VERSION = 1;
const CONTRACT_ENTRY = "service-contract";
const HERE = dirname(fileURLToPath(import.meta.url));
/** `<id>.attempt-<n>.json`, as the release workflow's consumer jobs name their results. */
const ATTEMPT_FILE = /^(.+)\.attempt-([1-9][0-9]*)\.json$/;
/** `pair-negative.attempt-<n>.json`, as the release workflow's `service-contract` job names its negative. */
const NEGATIVE_ATTEMPT_FILE = /^pair-negative\.attempt-([1-9][0-9]*)\.json$/;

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
    const named = ATTEMPT_FILE.exec(name);
    if (named !== null && named[1] !== result.id) {
      problems.push(`result ${name}: the file names '${named[1]}', but the result is for '${result.id}'`);
      continue;
    }
    results.push({ file: name, result, attempt: named === null ? null : Number(named[2]) });
  }
  return results;
}

/**
 * The latest attempt's result for each entry. A re-run keeps every earlier attempt's artifact,
 * and the verdict downloads them all, so a re-run's pass sits beside the failure it replaces. The
 * highest attempt wins; the rest are returned as superseded. Results for one entry that no
 * attempt number orders — one lacks a number, or two share one — are all kept, so the aggregate
 * reports a second result rather than picking one.
 */
function latestAttempts(results) {
  const byId = new Map();
  for (const entry of results) byId.set(entry.result.id, [...(byId.get(entry.result.id) ?? []), entry]);
  const kept = [];
  const superseded = [];
  for (const group of byId.values()) {
    const attempts = group.map((entry) => entry.attempt);
    const ordered = group.length > 1 && attempts.every((attempt) => attempt !== null) && new Set(attempts).size === attempts.length;
    if (!ordered) {
      kept.push(...group);
      continue;
    }
    const latest = group.reduce((best, entry) => (entry.attempt > best.attempt ? entry : best));
    kept.push(latest);
    superseded.push(...group.filter((entry) => entry !== latest).map((entry) => entry.file));
  }
  return { kept: kept.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0)), superseded: superseded.sort() };
}

/** Where a result disagrees with the record entry it claims to prove. */
function bindingProblems(record, entry, result) {
  const problems = [];
  const expect = (field, actual, wanted, label = field) => {
    if (actual !== wanted) problems.push(`${label} ${JSON.stringify(actual)} is not the record's ${JSON.stringify(wanted)}`);
  };
  expect("revision", result.revision, entry.commit);
  expect("repository", result.repository, entry.repository);
  expect("mode", result.mode, entry.mode);
  expect("package", result.package, record.package);
  if (entry.mode === "source-pin") {
    // Built from the pinned engine source: the archive's digest has nothing to bind to, and a
    // result carrying one installed something the record did not ask for.
    expect("engineSource", result.engineSource, "pinned-source", "engine source");
    expect("engineCommit", result.engineCommit, record.candidate, "engine commit");
    expect("archiveSha256", result.archiveSha256, null, "archive digest");
    expect("archiveInstalled", result.archiveInstalled, false, "archive installed");
  } else {
    expect("engineSource", result.engineSource, "archive", "engine source");
    expect("archiveSha256", result.archiveSha256, record.archiveSha256, "archive digest");
  }
  return problems;
}

function aggregate(record, results, engineJob, engineArchive, mode, problems, wouldRefuse) {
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
      let refusal = null;
      if (engineArchive === null) {
        entryProblems.push("the release job's Consumer stage reported no installed archive digest, so nothing binds it to the record's archive");
      } else if (engineArchive !== record.archiveSha256) {
        const mismatch = `the Consumer stage installed archive ${JSON.stringify(engineArchive)}, not the record's ${JSON.stringify(record.archiveSha256)}`;
        if (mode === "publish") entryProblems.push(mismatch);
        else refusal = mismatch;
      }
      if (refusal !== null && entryProblems.length === 0) wouldRefuse.push(`${consumer.id}: ${refusal}`);
      return {
        ...base,
        status: entryProblems.length > 0 ? "failed" : refusal !== null ? "would-refuse" : "passed",
        detail:
          entryProblems.length > 0
            ? entryProblems[0]
            : refusal !== null
              ? `a publish would refuse this entry: ${refusal} (validation run)`
              : `proven by the release job's Consumer stage, which installed ${engineArchive} (release job: ${engineJob})`,
        installedArchiveSha256: engineArchive,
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

/**
 * The incompatible-pair negative's standing (S154.5). Required, and required to have passed,
 * exactly when the record is prepared and has a contract entry to negate. Otherwise it is
 * not-run, and a negative claiming more is a problem.
 */
function pairNegative(record, engineVersion, negative, problems) {
  const prepared = record.version === engineVersion;
  const hasContract = record.consumers.some((consumer) => consumer.id === CONTRACT_ENTRY);
  const own = [];
  if (negative !== null) {
    if (negative.kind !== "pair-negative" || negative.schemaVersion !== RESULT_SCHEMA_VERSION) {
      own.push("the negative file is not a pair-negative result this aggregator reads");
    } else {
      if (negative.version !== record.version) {
        own.push(`the negative measured version ${JSON.stringify(negative.version)}, not the record's ${JSON.stringify(record.version)}`);
      }
      if (negative.candidate !== record.candidate) {
        own.push(`the negative measured candidate ${JSON.stringify(negative.candidate)}, not the record's ${JSON.stringify(record.candidate)}`);
      }
    }
  }

  let status;
  let detail;
  if (!prepared || !hasContract) {
    status = "not-run";
    detail = !prepared
      ? `the record names ${record.version}, not the engine package's ${engineVersion}; it is not prepared, so the negative did not run`
      : `the record has no '${CONTRACT_ENTRY}' entry to negate`;
    if (negative !== null && negative.status === "passed") own.push(`a negative claims to have passed, but ${detail}`);
  } else if (negative === null) {
    status = "missing";
    detail = "the record is prepared, and the pair negative produced no result";
    own.push(detail);
  } else {
    detail = typeof negative.detail === "string" ? negative.detail : "(no detail recorded)";
    if (negative.status !== "passed") {
      own.push(`the pair negative ${negative.status === "failed" ? "failed" : `reported '${negative.status}'`}: ${detail}`);
    }
    status = own.length === 0 ? "passed" : "failed";
  }
  if (own.length > 0 && status === "not-run") status = "failed";
  problems.push(...own.map((problem) => `pair negative: ${problem}`));
  return { status, detail, problems: own, result: negative };
}

/** One pair-negative file, parsed; a file that is not an object is a problem. */
function readNegativeFile(path, problems) {
  try {
    const negative = JSON.parse(readFileSync(path, "utf8"));
    if (negative === null || typeof negative !== "object" || Array.isArray(negative)) throw new Error("not an object");
    return negative;
  } catch (error) {
    problems.push(`pair negative: ${path} is not a result (${error.message})`);
    return null;
  }
}

/**
 * The pair negative at `path`: a file, or a directory a re-run downloaded every attempt's negative
 * into. In a directory, `pair-negative.attempt-<n>.json` carries its attempt and the highest wins;
 * the rest are returned as superseded. More than one file that no attempt number orders is a
 * problem, not a choice.
 */
function readNegative(path, problems) {
  const none = { negative: null, superseded: [] };
  if (path === null || !existsSync(path)) return none;
  if (!statSync(path).isDirectory()) return { negative: readNegativeFile(path, problems), superseded: [] };
  const files = readdirSync(path).filter((file) => file.endsWith(".json")).sort();
  if (files.length === 0) return none;
  const attempts = files.map((file) => NEGATIVE_ATTEMPT_FILE.exec(file));
  if (files.length > 1 && attempts.some((named) => named === null)) {
    problems.push(`pair negative: ${files.length} results, and no attempt number orders them (${files.join(", ")})`);
    return none;
  }
  const ranked = files.map((file, index) => ({ file, attempt: attempts[index] === null ? 0 : Number(attempts[index][1]) }));
  const latest = ranked.reduce((best, entry) => (entry.attempt > best.attempt ? entry : best));
  return {
    negative: readNegativeFile(join(path, latest.file), problems),
    superseded: ranked.filter((entry) => entry !== latest).map((entry) => entry.file),
  };
}

function readEngineVersion(path) {
  try {
    const version = JSON.parse(readFileSync(path, "utf8")).version;
    if (typeof version !== "string") throw new Error("no version");
    return version;
  } catch (error) {
    throw new Unevaluated(`cannot read the engine package ${path}: ${error.message}`);
  }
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
  const negative = aggregateRecord.pairNegative;
  lines.push("", `Pair negative: **${negative.status}** — ${cell(negative.detail)}`);
  if (aggregateRecord.wouldRefuse.length > 0) {
    lines.push("", "A publish would refuse:", "", ...aggregateRecord.wouldRefuse.map((line) => `- ${cell(line)}`));
  }
  if (aggregateRecord.superseded.length > 0) {
    lines.push("", "Superseded by a later attempt:", "", ...aggregateRecord.superseded.map((file) => `- ${cell(file)}`));
  }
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
  const { kept: results, superseded } = latestAttempts(readResults(resolve(required(options, "results")), problems));
  const engineArchive = typeof options["engine-archive"] === "string" && options["engine-archive"].length > 0 ? options["engine-archive"] : null;
  const mode = typeof options.mode === "string" && options.mode.length > 0 ? options.mode : "publish";
  if (mode !== "validate" && mode !== "publish") throw new Unevaluated(`--mode must be validate or publish, not ${JSON.stringify(mode)}`);
  const wouldRefuse = [];
  const entries = aggregate(record, results, engineJob, engineArchive, mode, problems, wouldRefuse);
  const engineVersion = readEngineVersion(
    resolve(typeof options["engine-package"] === "string" ? options["engine-package"] : join(HERE, "..", "package.json")),
  );
  const { negative, superseded: supersededNegatives } = readNegative(
    typeof options.negative === "string" ? resolve(options.negative) : null,
    problems,
  );
  const negativeStanding = pairNegative(record, engineVersion, negative, problems);

  const aggregateRecord = {
    schemaVersion: AGGREGATE_SCHEMA_VERSION,
    package: record.package,
    version: record.version,
    candidate: record.candidate,
    archiveSha256: record.archiveSha256,
    mode,
    verdict: problems.length === 0 ? "passed" : "failed",
    entries,
    pairNegative: negativeStanding,
    wouldRefuse,
    superseded: [...superseded, ...supersededNegatives],
    problems,
  };
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(aggregateRecord, null, 2)}\n`);
  const table = summary(aggregateRecord);
  if (typeof options.summary === "string") appendFileSync(options.summary, table);

  return {
    code: problems.length === 0 ? EXIT_OK : EXIT_REJECTED,
    lines: [
      problems.length === 0 ? "OK consumer matrix" : "REJECTED consumer matrix",
      ...problems,
      ...wouldRefuse.map((line) => `would refuse in publish: ${line}`),
      "",
      table,
    ],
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
