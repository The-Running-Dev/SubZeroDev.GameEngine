/**
 * Runs one consumer-matrix entry against the exact candidate archive (S153).
 *
 * A consumer's green run proves nothing about this release unless it ran against this
 * release's archive. So for an `archive` entry the runner:
 *
 *   1. checks the consumer out at the revision the record names, without a credential — every
 *      companion is a public repository, and no consumer code runs where a token is reachable;
 *   2. before installing anything, refuses unless the tarball the consumer's own revision
 *      vendors has the record's SHA-256. It never copies the candidate over the consumer's
 *      tarball: the proof is that the consumer already names this archive;
 *   3. runs the entry's commands in order, timing each one, and after the first `npm ci`
 *      refuses unless the installed package's files are the archive's files, byte for byte;
 *   4. refuses if the commands left the checkout changed, tracked or untracked outside ignored
 *      paths — a command that regenerates its own golden transcript would otherwise pass
 *      against a fixture it had just rewritten;
 *   5. writes a result naming the entry, the revision and archive digest it measured, the Node
 *      version, the runner image and every command's outcome, for the aggregator
 *      (`aggregate-consumers.mjs`) to bind back to the record.
 *
 * The engine's own entry (`consumer-smoke`) is not run here: the release job's Consumer stage
 * proves it against the archive that job packed. `source-pin` entries arrive with S154.
 *
 * Usage:
 *   node scripts/run-consumer.mjs list --record <path>
 *   node scripts/run-consumer.mjs run  --record <path> --id <entry> --work <dir> --out <file>
 *                                      [--source <git url or path>]
 *
 * `list` prints, as one JSON line, the ids of the required entries this runner owns — the
 * workflow's matrix. `--source` defaults to `https://github.com/<repository>.git`; the tests
 * point it at a local repository.
 *
 * Exit codes, as `verify-release.mjs`: 0 the entry passed, 1 the entry failed, 2 the entry
 * could not be evaluated. A result is written for 1 as well as 0, so a failed entry reaches
 * the aggregator as a failure rather than as a missing result.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { ENGINE_CONSUMER_ID, isTarFile, matrixProblems, tarEntries } from "./release-record.mjs";

const EXIT_OK = 0;
const EXIT_REJECTED = 1;
const EXIT_UNEVALUATED = 2;
const RESULT_SCHEMA_VERSION = 1;

class Unevaluated extends Error {}

/** Environment names a consumer command never inherits. The job holds no secret, so this is
 *  the second line, not the first: it keeps a runner started somewhere else from leaking one. */
const CREDENTIAL_NAME = /TOKEN|SECRET|PASSWORD|NODE_AUTH/i;

function parseArgs(argv) {
  const options = { _: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) {
      options._.push(token);
      continue;
    }
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) {
      options[token.slice(2)] = true;
      continue;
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

/** The entries this runner owns: required, and not the engine's own. */
const runnableEntries = (record) =>
  record.consumers.filter((consumer) => consumer.id !== ENGINE_CONSUMER_ID && consumer.requirement === "required");

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function consumerEnvironment() {
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !CREDENTIAL_NAME.test(name)));
}

/** git, with no credential helper and no prompt: a repository that needs a credential fails. */
function git(cwd, ...args) {
  return execFileSync("git", ["-c", "credential.helper=", ...args], {
    cwd,
    encoding: "utf8",
    env: { ...consumerEnvironment(), GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function runnerImage() {
  const { ImageOS: os, ImageVersion: version } = process.env;
  if (os && version) return `${os}/${version}`;
  return `${process.platform}-${process.arch} (not a hosted runner image)`;
}

/**
 * The tarball the consumer vendors for `packageName`: the `file:…tgz` spec its root manifest
 * gives that dependency, resolved inside the checkout and tracked by git, so the bytes are the
 * revision's and not something a previous step left behind.
 */
function vendoredTarball(checkout, packageName) {
  const manifestPath = join(checkout, "package.json");
  if (!existsSync(manifestPath)) throw new Error("the consumer has no root package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const specs = ["dependencies", "devDependencies", "optionalDependencies"]
    .map((field) => manifest[field]?.[packageName])
    .filter((spec) => typeof spec === "string");
  if (specs.length === 0) throw new Error(`the consumer's package.json does not depend on ${packageName}`);
  const spec = specs.find((value) => /^file:.+\.tgz$/.test(value));
  if (spec === undefined) {
    throw new Error(`the consumer depends on ${packageName} as ${JSON.stringify(specs[0])}, not a vendored file:…tgz archive`);
  }
  const path = resolve(checkout, spec.slice("file:".length));
  const inside = relative(checkout, path);
  if (inside.startsWith("..") || isAbsolute(inside)) throw new Error(`the vendored archive ${spec} is outside the checkout`);
  try {
    git(checkout, "ls-files", "--error-unmatch", "--", inside);
  } catch {
    throw new Error(`the vendored archive ${inside} is not tracked at this revision`);
  }
  return { spec, path, relativePath: inside.replaceAll("\\", "/") };
}

/** Every file under `root`, relative and `/`-separated, skipping a nested `node_modules`. */
function installedFiles(root, prefix = "") {
  const files = new Map();
  for (const entry of readdirSync(join(root, prefix), { withFileTypes: true })) {
    const name = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (entry.name === "node_modules") continue;
      for (const [path, bytes] of installedFiles(root, name)) files.set(path, bytes);
    } else {
      files.set(name, readFileSync(join(root, name)));
    }
  }
  return files;
}

/** How the installed package differs from the archive; empty when they are the same files. */
function installDifferences(archiveBytes, installedRoot) {
  const expected = new Map(
    tarEntries(archiveBytes)
      .filter(isTarFile)
      .map((entry) => [entry.name.replace(/^[^/]+\//, ""), entry.data]),
  );
  if (!existsSync(installedRoot) || !lstatSync(installedRoot).isDirectory()) {
    return [`nothing is installed at ${installedRoot}`];
  }
  const actual = installedFiles(installedRoot);
  const differences = [];
  for (const [path, bytes] of expected) {
    if (!actual.has(path)) differences.push(`missing ${path}`);
    else if (!actual.get(path).equals(bytes)) differences.push(`differs ${path}`);
  }
  for (const path of actual.keys()) {
    if (!expected.has(path)) differences.push(`extra ${path}`);
  }
  return differences.sort();
}

const isInstallCommand = (command) => /^npm\s+ci(\s|$)/.test(command.trim());

function commandList(options) {
  const record = readRecord(required(options, "record"));
  return JSON.stringify(runnableEntries(record).map((entry) => entry.id));
}

function commandRun(options) {
  const record = readRecord(required(options, "record"));
  const id = required(options, "id");
  const work = resolve(required(options, "work"));
  const out = resolve(required(options, "out"));

  const entry = record.consumers.find((consumer) => consumer.id === id);
  if (entry === undefined) throw new Unevaluated(`the record has no entry '${id}'`);
  if (entry.id === ENGINE_CONSUMER_ID) {
    throw new Unevaluated(`'${id}' is the engine's own consumer; the release job's Consumer stage proves it, not this runner`);
  }
  if (entry.requirement !== "required") {
    throw new Unevaluated(`'${id}' is optional; optional entries are listed by the aggregator, not run`);
  }
  if (entry.mode !== "archive") {
    throw new Unevaluated(`'${id}' is a ${entry.mode} entry; this runner proves archive entries only (source-pin arrives with S154)`);
  }
  if (!entry.commands.some(isInstallCommand)) {
    throw new Unevaluated(`'${id}' never runs npm ci, so there is no install to compare with the archive`);
  }
  if (existsSync(work) && readdirSync(work).length > 0) throw new Unevaluated(`--work ${work} is not empty`);

  const result = {
    schemaVersion: RESULT_SCHEMA_VERSION,
    id: entry.id,
    repository: entry.repository,
    revision: null,
    mode: entry.mode,
    package: record.package,
    archiveSha256: null,
    node: process.version,
    runner: runnerImage(),
    commands: entry.commands.map((command) => ({ command, outcome: "not-run" })),
    status: "failed",
    failures: [],
  };
  const write = () => {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
  };
  const fail = (message) => {
    result.failures.push(message);
    write();
    return { failed: true, lines: [`FAILED ${id}`, ...result.failures] };
  };

  const source = typeof options.source === "string" ? options.source : `https://github.com/${entry.repository}.git`;
  try {
    mkdirSync(dirname(work), { recursive: true });
    git(dirname(work), "clone", "--quiet", "--no-checkout", source, work);
    git(work, "-c", "advice.detachedHead=false", "checkout", "--quiet", "--detach", entry.commit);
    result.revision = git(work, "rev-parse", "HEAD").trim();
  } catch (error) {
    return fail(`cannot check out ${entry.repository} at ${entry.commit}: ${(error.stderr || error.message).trim()}`);
  }
  if (result.revision !== entry.commit) {
    return fail(`checked out ${result.revision}, not the record's revision ${entry.commit}`);
  }

  // S153.2: the consumer's own revision must already vendor this archive — before any install.
  let archive;
  try {
    archive = vendoredTarball(work, record.package);
  } catch (error) {
    return fail(error.message);
  }
  const archiveBytes = readFileSync(archive.path);
  result.archiveSha256 = sha256(archiveBytes);
  if (result.archiveSha256 !== record.archiveSha256) {
    return fail(
      `the vendored archive ${archive.relativePath} has SHA-256 ${result.archiveSha256}, not the record's ${record.archiveSha256}; nothing was installed`,
    );
  }

  // S153.3: the entry's commands, in order, each timed; the first failure stops the entry.
  const environment = consumerEnvironment();
  let installChecked = false;
  for (const [index, command] of entry.commands.entries()) {
    const started = performance.now();
    const run = spawnSync(command, { cwd: work, env: environment, shell: true, stdio: "inherit" });
    const durationMs = Math.round(performance.now() - started);
    const exitCode = run.status ?? (run.error ? -1 : 128);
    result.commands[index] = { command, exitCode, durationMs };
    if (exitCode !== 0) return fail(`command ${index + 1} (${command}) exited ${exitCode}`);

    if (!installChecked && isInstallCommand(command)) {
      installChecked = true;
      const differences = installDifferences(archiveBytes, join(work, "node_modules", ...record.package.split("/")));
      if (differences.length > 0) {
        return fail(
          `after ${command}, the installed ${record.package} is not the archive's files:\n${differences.map((d) => `  - ${d}`).join("\n")}`,
        );
      }
    }
  }

  const changed = git(work, "status", "--porcelain", "--untracked-files=all").trimEnd();
  if (changed.length > 0) {
    return fail(`the commands changed the checkout:\n${changed.split("\n").map((line) => `  ${line}`).join("\n")}`);
  }

  result.status = "passed";
  write();
  return { failed: false, lines: [`OK ${id}`, `revision=${result.revision}`, `archiveSha256=${result.archiveSha256}`] };
}

function main(argv) {
  const [name, ...rest] = argv;
  try {
    if (name === "list") return { code: EXIT_OK, lines: [commandList(parseArgs(rest))] };
    if (name === "run") {
      const outcome = commandRun(parseArgs(rest));
      return { code: outcome.failed ? EXIT_REJECTED : EXIT_OK, lines: outcome.lines };
    }
    return { code: EXIT_UNEVALUATED, lines: [`Unknown subcommand ${JSON.stringify(name ?? "")}. Expected one of: list, run.`] };
  } catch (error) {
    if (error instanceof Unevaluated) return { code: EXIT_UNEVALUATED, lines: [`UNEVALUATED ${name}`, error.message] };
    throw error;
  }
}

const { code, lines } = main(process.argv.slice(2));
for (const line of lines) process.stdout.write(`${line}\n`);
process.exitCode = code;
