/**
 * Runs one consumer-matrix entry against the exact candidate (S153, S154).
 *
 * A consumer's green run proves nothing about this release unless it ran against this
 * release's engine. The runner:
 *
 *   1. checks the consumer out at the revision the record names, without a credential — every
 *      companion is a public repository, and no consumer code runs where a token is reachable;
 *   2. finds the package roots the entry installs — each `npm ci`, at the checkout or at its
 *      `--prefix` — and, before installing anything, binds every root that depends on the
 *      record's package to the candidate:
 *        - `archive`: the tarball that root vendors, tracked at the consumer's revision, must
 *          have the record's SHA-256. The runner never copies the candidate over it: the proof
 *          is that the consumer already names this archive. A root that also vendors
 *          ServiceContract must vendor the version the record's `service-contract` revision
 *          declares, and that contract must declare the record's engine version (the pair
 *          check, S154.2);
 *        - `source-pin`: the consumer's `engine` submodule at its revision must be the
 *          record's candidate commit. The runner clones the engine at that commit into the
 *          submodule's path, and every root must depend on a directory inside it. The archive
 *          is not installed, and the result says so (S154.3);
 *   3. runs the entry's commands in order, timing each one. After each `npm ci` it refuses
 *      unless the installed package is the archive's files, byte for byte (`archive`), or a
 *      link to the pinned engine source (`source-pin`);
 *   4. runs the entry's hooks, when it has them: `<id>.setup.sh` after the first install, and
 *      `<id>.after.sh` once the setup point was reached, whether or not a later command failed.
 *      Hooks bring up what a command needs and the runner does not own — a database, a guard —
 *      and take it down again. A failing hook fails the entry;
 *   5. refuses if the commands left the checkout changed, tracked or untracked outside ignored
 *      paths — a command that regenerates its own golden transcript would otherwise pass
 *      against a fixture it had just rewritten;
 *   6. writes a result naming the entry, the revision and engine it measured, the Node version,
 *      the runner image and every command's outcome, for the aggregator
 *      (`aggregate-consumers.mjs`) to bind back to the record.
 *
 * `negative` is the incompatible-pair negative (S154.5): it copies a ServiceContract checkout,
 * rewrites the engine version its build declares, and passes only when the build then fails
 * with `EngineVersionMismatch`. A record that is not prepared for the engine package's version
 * gets a result saying the negative did not run.
 *
 * The engine's own entry (`consumer-smoke`) is not run here: the release job's Consumer stage
 * proves it against the archive that job packed.
 *
 * Usage:
 *   node scripts/run-consumer.mjs list     --record <path>
 *   node scripts/run-consumer.mjs run      --record <path> --id <entry> --work <dir> --out <file>
 *                                          [--source <git url or path>] [--engine-source <…>]
 *                                          [--contract-source <…>] [--hooks <dir>]
 *   node scripts/run-consumer.mjs negative --record <path> --checkout <dir> --out <file>
 *                                          [--engine-package <package.json>]
 *
 * `list` prints, as one JSON line, the ids of the required entries this runner owns — the
 * workflow's matrix. The sources default to `https://github.com/<repository>.git` of the entry,
 * the engine's own entry and the `service-contract` entry; the tests point them at local
 * repositories. `--hooks` defaults to the `consumers/` directory beside this script. The hooks
 * run under bash with the checkout as their directory and `CONSUMER_ID`, `CONSUMER_CHECKOUT`,
 * `CONSUMER_PACKAGE_ROOT`, `CONSUMER_TOOLS` (a scratch directory outside the checkout) and
 * `CONSUMER_ENV` (a file of `KEY=VALUE` lines the later commands and the after hook receive,
 * exempt from the credential strip — the one way a hook hands a generated password on).
 *
 * Exit codes, as `verify-release.mjs`: 0 the entry passed, 1 the entry failed, 2 the entry
 * could not be evaluated. A result is written for 1 as well as 0, so a failed entry reaches
 * the aggregator as a failure rather than as a missing result.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { ENGINE_CONSUMER_ID, isTarFile, matrixProblems, tarEntries } from "./release-record.mjs";

const EXIT_OK = 0;
const EXIT_REJECTED = 1;
const EXIT_UNEVALUATED = 2;
const RESULT_SCHEMA_VERSION = 1;

/** The package a consumer vendors to speak the engine's wire, and the record entry that pins
 *  its revision (S154.2). */
const CONTRACT_PACKAGE = "@subzerodev/service-contract";
const CONTRACT_ENTRY = "service-contract";
/** The submodule path a `source-pin` consumer holds the engine at (S154.3). */
const ENGINE_SUBMODULE = "engine";

const HERE = dirname(fileURLToPath(import.meta.url));

class Unevaluated extends Error {}

/** Environment names a consumer command never inherits. The job holds no secret, so this is
 *  the second line, not the first: it keeps a runner started somewhere else from leaking one. */
const CREDENTIAL_NAME = /TOKEN|SECRET|PASSWORD|NODE_AUTH/i;

/** Shell syntax an `npm ci` command may not carry: the runner reads its package root from the
 *  command, and a compound command would install somewhere it cannot see. */
const SHELL_SYNTAX = /[&|;<>`$()]/;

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
const posix = (path) => path.replaceAll("\\", "/");
const isInside = (root, path) => {
  const inside = relative(root, path);
  return inside === "" || (!inside.startsWith("..") && !isAbsolute(inside));
};
const indent = (lines) => lines.map((line) => `  ${line}`).join("\n");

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
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Clones `source` into `target` and checks `commit` out detached; returns HEAD. */
function checkout(source, target, commit) {
  mkdirSync(dirname(target), { recursive: true });
  git(dirname(target), "clone", "--quiet", "--no-checkout", source, target);
  git(target, "-c", "advice.detachedHead=false", "checkout", "--quiet", "--detach", commit);
  return git(target, "rev-parse", "HEAD").trim();
}

const gitError = (error) => (error.stderr || error.message).toString().trim();

function runnerImage() {
  const { ImageOS: os, ImageVersion: version } = process.env;
  if (os && version) return `${os}/${version}`;
  return `${process.platform}-${process.arch} (not a hosted runner image)`;
}

/** bash for the hooks. Windows' `bash` on PATH may be WSL's, which cannot see a Windows path. */
function bashPath() {
  if (process.env.CONSUMER_BASH) return process.env.CONSUMER_BASH;
  if (process.platform === "win32") {
    const gitBash = join(process.env.ProgramFiles ?? "C:\\Program Files", "Git", "bin", "bash.exe");
    if (existsSync(gitBash)) return gitBash;
  }
  return "bash";
}

const isInstallCommand = (command) => /^npm\s+ci(\s|$)/.test(command.trim());

/** The package root an `npm ci` command installs, relative to the checkout. */
function installRoot(command) {
  if (SHELL_SYNTAX.test(command)) {
    throw new Unevaluated(
      `'${command}' installs with shell syntax around it; an npm ci command must be plain so the runner knows which package root it installs`,
    );
  }
  const tokens = command.trim().split(/\s+/).slice(2);
  let prefix = ".";
  for (let index = 0; index < tokens.length; index += 1) {
    if (tokens[index] === "--prefix") {
      prefix = tokens[index + 1];
      index += 1;
    } else if (tokens[index].startsWith("--prefix=")) {
      prefix = tokens[index].slice("--prefix=".length);
    }
  }
  if (typeof prefix !== "string" || prefix.length === 0) throw new Unevaluated(`'${command}' gives --prefix no directory`);
  if (isAbsolute(prefix) || prefix.split(/[\\/]/).includes("..")) {
    throw new Unevaluated(`'${command}' installs outside the checkout (--prefix ${prefix})`);
  }
  return posix(prefix).replace(/\/+$/, "") || ".";
}

function readManifest(checkout, root) {
  const path = join(checkout, root, "package.json");
  if (!existsSync(path)) throw new Error(`the package root ${root} has no package.json`);
  return JSON.parse(readFileSync(path, "utf8"));
}

/** The spec a manifest gives `packageName`, from any dependency field; null when it has none. */
function dependencySpec(manifest, packageName) {
  for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
    const spec = manifest[field]?.[packageName];
    if (typeof spec === "string") return spec;
  }
  return null;
}

/**
 * The tarball a package root vendors for `packageName`: its `file:…tgz` spec resolved against
 * the root, inside the checkout and tracked by git, so the bytes are the revision's and not
 * something a previous step left behind.
 */
function vendoredTarball(checkout, root, spec, packageName) {
  if (!/^file:.+\.tgz$/.test(spec)) {
    throw new Error(`${root}/package.json depends on ${packageName} as ${JSON.stringify(spec)}, not a vendored file:…tgz archive`);
  }
  const path = resolve(checkout, root, spec.slice("file:".length));
  if (!isInside(checkout, path)) throw new Error(`the vendored archive ${spec} in ${root} is outside the checkout`);
  const inside = posix(relative(checkout, path));
  try {
    git(checkout, "ls-files", "--error-unmatch", "--", inside);
  } catch {
    throw new Error(`the vendored archive ${inside} is not tracked at this revision`);
  }
  return { spec, path, relativePath: inside };
}

/** The archive's files, keyed by their path inside the package. */
function archiveFiles(archiveBytes) {
  return new Map(
    tarEntries(archiveBytes)
      .filter(isTarFile)
      .map((entry) => [entry.name.replace(/^[^/]+\//, ""), entry.data]),
  );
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
  const expected = archiveFiles(archiveBytes);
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

/**
 * The pair check (S154.2): the ServiceContract tarball a root vendors must be the version the
 * record's `service-contract` revision declares, and every contract artifact in it that names an
 * engine version must name the record's. Throws with the reason when the pair does not hold.
 */
function pairCheck({ record, checkout, root, spec, contractSource, tools }) {
  const vendored = vendoredTarball(checkout, root, spec, CONTRACT_PACKAGE);
  const contract = record.consumers.find((consumer) => consumer.id === CONTRACT_ENTRY);
  if (contract === undefined) {
    throw new Error(
      `${root} vendors ${CONTRACT_PACKAGE}, but the record has no '${CONTRACT_ENTRY}' entry naming the revision it must match`,
    );
  }

  const bare = join(tools, "service-contract.git");
  let declared;
  try {
    if (!existsSync(bare)) git(tools, "clone", "--quiet", "--bare", contractSource ?? `https://github.com/${contract.repository}.git`, bare);
    declared = JSON.parse(git(bare, "show", `${contract.commit}:package.json`)).version;
  } catch (error) {
    throw new Error(`cannot read ${contract.repository}'s package.json at ${contract.commit}: ${gitError(error)}`);
  }

  const bytes = readFileSync(vendored.path);
  const files = archiveFiles(bytes);
  const manifest = files.get("package.json");
  const vendoredVersion = manifest === undefined ? null : JSON.parse(manifest.toString("utf8")).version;
  const evidence = {
    root,
    vendored: vendored.relativePath,
    vendoredSha256: sha256(bytes),
    vendoredVersion,
    contractRevision: contract.commit,
    contractVersion: declared,
    engineVersions: {},
  };
  if (vendoredVersion !== declared) {
    throw Object.assign(
      new Error(
        `${vendored.relativePath} is ${CONTRACT_PACKAGE} ${vendoredVersion}, not ${declared}, the version ${contract.repository} declares at the record's revision ${contract.commit}`,
      ),
      { evidence },
    );
  }
  for (const [path, data] of files) {
    if (!/^dist\/[^/]*contract\.json$/.test(path)) continue;
    const artifact = JSON.parse(data.toString("utf8"));
    if (typeof artifact?.engineVersion === "string") evidence.engineVersions[path] = artifact.engineVersion;
  }
  const declaredEngines = Object.entries(evidence.engineVersions);
  if (declaredEngines.length === 0) {
    throw Object.assign(new Error(`${vendored.relativePath} holds no dist/*contract.json declaring an engineVersion`), { evidence });
  }
  const wrong = declaredEngines.filter(([, version]) => version !== record.version);
  if (wrong.length > 0) {
    throw Object.assign(
      new Error(
        `${vendored.relativePath} declares engine ${wrong.map(([path, version]) => `${version} (${path})`).join(", ")}, not the candidate's ${record.version}`,
      ),
      { evidence },
    );
  }
  return evidence;
}

/** `KEY=VALUE` lines a setup hook wrote; blank lines and `#` comments are skipped. */
function readHookEnvironment(path) {
  if (!existsSync(path)) return {};
  const values = {};
  for (const [at, raw] of readFileSync(path, "utf8").split(/\r?\n/).entries()) {
    if (raw.trim() === "" || raw.trimStart().startsWith("#")) continue;
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(raw);
    if (match === null) throw new Error(`CONSUMER_ENV line ${at + 1} is not KEY=VALUE`);
    values[match[1]] = match[2];
  }
  return values;
}

function commandList(options) {
  const record = readRecord(required(options, "record"));
  return JSON.stringify(runnableEntries(record).map((entry) => entry.id));
}

function commandRun(options) {
  const record = readRecord(required(options, "record"));
  const id = required(options, "id");
  const work = resolve(required(options, "work"));
  const out = resolve(required(options, "out"));
  const tools = `${work}-tools`;
  const hooksDirectory = resolve(typeof options.hooks === "string" ? options.hooks : join(HERE, "consumers"));

  const entry = record.consumers.find((consumer) => consumer.id === id);
  if (entry === undefined) throw new Unevaluated(`the record has no entry '${id}'`);
  if (entry.id === ENGINE_CONSUMER_ID) {
    throw new Unevaluated(`'${id}' is the engine's own consumer; the release job's Consumer stage proves it, not this runner`);
  }
  if (entry.requirement !== "required") {
    throw new Unevaluated(`'${id}' is optional; optional entries are listed by the aggregator, not run`);
  }
  if (!entry.commands.some(isInstallCommand)) {
    throw new Unevaluated(`'${id}' never runs npm ci, so there is no install to bind to the candidate`);
  }
  const roots = [...new Set(entry.commands.filter(isInstallCommand).map(installRoot))];
  for (const directory of [work, tools]) {
    if (existsSync(directory) && readdirSync(directory).length > 0) throw new Unevaluated(`${directory} is not empty`);
  }
  const sourcePinned = entry.mode === "source-pin";

  const result = {
    schemaVersion: RESULT_SCHEMA_VERSION,
    id: entry.id,
    repository: entry.repository,
    revision: null,
    mode: entry.mode,
    package: record.package,
    archiveSha256: null,
    engineSource: sourcePinned ? "pinned-source" : "archive",
    engineCommit: null,
    archiveInstalled: false,
    detail: null,
    node: process.version,
    runner: runnerImage(),
    pairChecks: [],
    hooks: [],
    hookEnvironment: [],
    commands: entry.commands.map((command) => ({ command, outcome: "not-run" })),
    status: "failed",
    failures: [],
  };
  const write = () => {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
  };
  const finish = () => {
    if (result.failures.length === 0) result.status = "passed";
    write();
    if (result.status === "passed") {
      return {
        failed: false,
        lines: [
          `OK ${id}`,
          `revision=${result.revision}`,
          sourcePinned ? `engineCommit=${result.engineCommit}` : `archiveSha256=${result.archiveSha256}`,
        ],
      };
    }
    return { failed: true, lines: [`FAILED ${id}`, ...result.failures] };
  };
  const fail = (message) => {
    result.failures.push(message);
    return finish();
  };

  mkdirSync(tools, { recursive: true });
  const source = typeof options.source === "string" ? options.source : `https://github.com/${entry.repository}.git`;
  try {
    result.revision = checkout(source, work, entry.commit);
  } catch (error) {
    return fail(`cannot check out ${entry.repository} at ${entry.commit}: ${gitError(error)}`);
  }
  if (result.revision !== entry.commit) {
    return fail(`checked out ${result.revision}, not the record's revision ${entry.commit}`);
  }

  // Which roots depend on the record's package, and on what.
  const declaring = [];
  try {
    for (const root of roots) {
      const manifest = readManifest(work, root);
      const spec = dependencySpec(manifest, record.package);
      if (spec !== null) declaring.push({ root, spec, contractSpec: dependencySpec(manifest, CONTRACT_PACKAGE) });
      else if (!sourcePinned && dependencySpec(manifest, CONTRACT_PACKAGE) !== null) {
        declaring.push({ root, spec: null, contractSpec: dependencySpec(manifest, CONTRACT_PACKAGE) });
      }
    }
  } catch (error) {
    return fail(error.message);
  }
  if (!declaring.some((root) => root.spec !== null)) {
    return fail(`no package root the entry installs (${roots.join(", ")}) depends on ${record.package}`);
  }

  // Before any install, bind every declaring root to the candidate.
  const archives = new Map();
  let engineTarget = null;
  if (sourcePinned) {
    // S154.3: the consumer's own revision pins the engine source at the candidate.
    const pinned = git(work, "ls-tree", entry.commit, "--", ENGINE_SUBMODULE).trim();
    const match = /^160000 commit ([0-9a-f]{40})\t/.exec(pinned);
    if (match === null) {
      return fail(`${entry.repository} at ${entry.commit} has no '${ENGINE_SUBMODULE}' submodule pinning the engine source`);
    }
    if (match[1] !== record.candidate) {
      return fail(
        `the '${ENGINE_SUBMODULE}' submodule at ${entry.commit} pins ${match[1]}, not the record's candidate ${record.candidate}; nothing was installed`,
      );
    }
    const engineRepository = record.consumers[0].repository;
    const engineSource =
      typeof options["engine-source"] === "string" ? options["engine-source"] : `https://github.com/${engineRepository}.git`;
    const engineDirectory = join(work, ENGINE_SUBMODULE);
    try {
      result.engineCommit = checkout(engineSource, engineDirectory, record.candidate);
    } catch (error) {
      return fail(`cannot check out ${engineRepository} at the candidate ${record.candidate}: ${gitError(error)}`);
    }
    if (result.engineCommit !== record.candidate) {
      return fail(`checked out the engine at ${result.engineCommit}, not the candidate ${record.candidate}`);
    }
    for (const { root, spec } of declaring) {
      const target = spec.startsWith("file:") && !spec.endsWith(".tgz") ? resolve(work, root, spec.slice("file:".length)) : null;
      if (target === null || !isInside(engineDirectory, target)) {
        return fail(
          `${root}/package.json depends on ${record.package} as ${JSON.stringify(spec)}, not a directory inside the pinned '${ENGINE_SUBMODULE}' source`,
        );
      }
      const name = existsSync(join(target, "package.json")) ? JSON.parse(readFileSync(join(target, "package.json"), "utf8")).name : null;
      if (name !== record.package) {
        return fail(`${posix(relative(work, target))} in the pinned engine source is ${JSON.stringify(name)}, not ${record.package}`);
      }
      engineTarget ??= target;
      archives.set(root, { target });
    }
    result.detail = `built the engine from the pinned source at ${result.engineCommit}; the archive was not installed`;
  } else {
    // S153.2: each root's own revision must already vendor this archive.
    for (const { root, spec, contractSpec } of declaring) {
      if (spec !== null) {
        let archive;
        try {
          archive = vendoredTarball(work, root, spec, record.package);
        } catch (error) {
          return fail(error.message);
        }
        const bytes = readFileSync(archive.path);
        const digest = sha256(bytes);
        result.archiveSha256 ??= digest;
        if (digest !== record.archiveSha256) {
          result.archiveSha256 = digest;
          return fail(
            `the vendored archive ${archive.relativePath} has SHA-256 ${digest}, not the record's ${record.archiveSha256}; nothing was installed`,
          );
        }
        archives.set(root, { bytes });
      }
      // S154.2: the ServiceContract it vendors is the recorded revision's, for this engine.
      if (contractSpec !== null) {
        try {
          result.pairChecks.push(
            pairCheck({
              record,
              checkout: work,
              root,
              spec: contractSpec,
              contractSource: typeof options["contract-source"] === "string" ? options["contract-source"] : undefined,
              tools,
            }),
          );
        } catch (error) {
          if (error.evidence) result.pairChecks.push(error.evidence);
          return fail(error.message);
        }
      }
    }
  }

  // S153.3: the entry's commands, in order, each timed; the first failure stops the entry.
  const environment = consumerEnvironment();
  const consumerEnv = join(tools, "consumer.env");
  let hookEnvironment = {};
  let setupReached = false;
  const firstRoot = roots[0];
  const runHook = (hook) => {
    const path = join(hooksDirectory, `${id}.${hook}.sh`);
    if (!existsSync(path)) return true;
    const started = performance.now();
    const run = spawnSync(bashPath(), [posix(path)], {
      cwd: work,
      env: {
        ...environment,
        ...hookEnvironment,
        CONSUMER_ID: id,
        CONSUMER_CHECKOUT: posix(work),
        CONSUMER_PACKAGE_ROOT: posix(join(work, firstRoot)),
        CONSUMER_TOOLS: posix(tools),
        CONSUMER_ENV: posix(consumerEnv),
      },
      stdio: "inherit",
    });
    const exitCode = run.status ?? (run.error ? -1 : 128);
    result.hooks.push({ hook, exitCode, durationMs: Math.round(performance.now() - started) });
    if (exitCode !== 0) result.failures.push(`the ${hook} hook (${posix(relative(HERE, path))}) exited ${exitCode}`);
    return exitCode === 0;
  };

  for (const [index, command] of entry.commands.entries()) {
    const started = performance.now();
    const run = spawnSync(command, { cwd: work, env: { ...environment, ...hookEnvironment }, shell: true, stdio: "inherit" });
    const durationMs = Math.round(performance.now() - started);
    const exitCode = run.status ?? (run.error ? -1 : 128);
    result.commands[index] = { command, exitCode, durationMs };
    if (exitCode !== 0) {
      result.failures.push(`command ${index + 1} (${command}) exited ${exitCode}`);
      break;
    }

    if (isInstallCommand(command)) {
      const root = installRoot(command);
      const bound = archives.get(root);
      const installed = join(work, root, "node_modules", ...record.package.split("/"));
      if (bound?.bytes) {
        const differences = installDifferences(bound.bytes, installed);
        if (differences.length > 0) {
          result.failures.push(`after ${command}, the installed ${record.package} is not the archive's files:\n${indent(differences)}`);
          break;
        }
        result.archiveInstalled = true;
      } else if (bound?.target) {
        const linked = existsSync(installed) ? realpathSync.native(installed) : null;
        if (linked !== realpathSync.native(bound.target)) {
          result.failures.push(
            `after ${command}, ${posix(relative(work, installed))} is ${linked === null ? "missing" : posix(linked)}, not the pinned engine source ${posix(bound.target)}`,
          );
          break;
        }
      }
      if (!setupReached) {
        setupReached = true;
        const ok = runHook("setup");
        try {
          hookEnvironment = readHookEnvironment(consumerEnv);
          result.hookEnvironment = Object.keys(hookEnvironment).sort();
        } catch (error) {
          result.failures.push(error.message);
          break;
        }
        if (!ok) break;
      }
    }
  }
  if (setupReached) runHook("after");
  if (result.failures.length > 0) return finish();

  const ignoreSubmodules = sourcePinned ? ["--ignore-submodules=all"] : [];
  const changed = git(work, "status", "--porcelain", "--untracked-files=all", ...ignoreSubmodules).trimEnd().split("\n").filter(Boolean);
  if (sourcePinned) {
    const engineChanged = git(join(work, ENGINE_SUBMODULE), "status", "--porcelain", "--untracked-files=all").trimEnd();
    changed.push(...engineChanged.split("\n").filter(Boolean).map((line) => `${line.slice(0, 3)}${ENGINE_SUBMODULE}/${line.slice(3)}`));
  }
  if (changed.length > 0) return fail(`the commands changed the checkout:\n${indent(changed)}`);
  return finish();
}

/**
 * The incompatible-pair negative (S154.5): a copy of the recorded ServiceContract checkout,
 * with the engine version its build declares rewritten, must fail to build with
 * `EngineVersionMismatch`. A negative that cannot fail proves nothing about the pair check.
 */
function commandNegative(options) {
  const record = readRecord(required(options, "record"));
  const checkoutDirectory = resolve(required(options, "checkout"));
  const out = resolve(required(options, "out"));
  const enginePackage = resolve(typeof options["engine-package"] === "string" ? options["engine-package"] : join(HERE, "..", "package.json"));

  const result = {
    schemaVersion: RESULT_SCHEMA_VERSION,
    kind: "pair-negative",
    version: record.version,
    candidate: record.candidate,
    contractRevision: null,
    rewrittenTo: null,
    rewritten: [],
    status: "failed",
    exitCode: null,
    detail: null,
  };
  const write = () => {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
  };

  let engineVersion;
  try {
    engineVersion = JSON.parse(readFileSync(enginePackage, "utf8")).version;
  } catch (error) {
    throw new Unevaluated(`cannot read the engine package ${enginePackage}: ${error.message}`);
  }
  if (record.version !== engineVersion) {
    result.status = "not-run";
    result.detail = `the record names ${record.version}, not the engine package's ${engineVersion}; it is not prepared, so the negative did not run`;
    write();
    return { code: EXIT_OK, lines: ["NOT RUN pair negative", result.detail] };
  }

  const contract = record.consumers.find((consumer) => consumer.id === CONTRACT_ENTRY);
  if (contract === undefined) throw new Unevaluated(`the record has no '${CONTRACT_ENTRY}' entry to negate`);
  result.contractRevision = contract.commit;
  let head;
  try {
    head = git(checkoutDirectory, "rev-parse", "HEAD").trim();
  } catch (error) {
    throw new Unevaluated(`${checkoutDirectory} is not a git checkout: ${gitError(error)}`);
  }
  if (head !== contract.commit) {
    throw new Unevaluated(`${checkoutDirectory} is at ${head}, not the record's '${CONTRACT_ENTRY}' revision ${contract.commit}`);
  }

  const copy = mkdtempSync(join(tmpdir(), "pair-negative-"));
  try {
    cpSync(checkoutDirectory, copy, {
      recursive: true,
      verbatimSymlinks: true,
      // What the copy rebuilds, or must not carry: its own install, its build, the repository.
      filter: (path) => ![".git", "node_modules", "dist"].includes(relative(checkoutDirectory, path)),
    });

    result.rewrittenTo = record.version === "0.0.0" ? "0.0.1" : "0.0.0";
    const pattern = new RegExp(`(ENGINE_VERSION\\s*=\\s*|engineVersion\\s*:\\s*)"${record.version.replaceAll(".", "\\.")}"`, "g");
    const scripts = join(copy, "scripts");
    for (const name of existsSync(scripts) ? readdirSync(scripts).filter((file) => file.endsWith(".ts")).sort() : []) {
      const path = join(scripts, name);
      const text = readFileSync(path, "utf8");
      const count = text.match(pattern)?.length ?? 0;
      if (count === 0) continue;
      writeFileSync(path, text.replace(pattern, `$1"${result.rewrittenTo}"`));
      result.rewritten.push({ file: `scripts/${name}`, count });
    }
    if (result.rewritten.length === 0) {
      throw new Unevaluated(`no scripts/*.ts in the ${CONTRACT_ENTRY} checkout declares engine version ${record.version}; there is nothing to negate`);
    }

    const environment = consumerEnvironment();
    const install = spawnSync("npm ci --no-audit --no-fund", { cwd: copy, env: environment, shell: true, stdio: "inherit" });
    if (install.status !== 0) {
      result.exitCode = install.status;
      result.detail = `npm ci in the rewritten copy exited ${install.status}, so the build never reached the version check`;
      write();
      return { code: EXIT_REJECTED, lines: ["FAILED pair negative", result.detail] };
    }
    const build = spawnSync("npm run build", { cwd: copy, env: environment, shell: true, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const output = `${build.stdout ?? ""}${build.stderr ?? ""}`;
    process.stdout.write(output);
    result.exitCode = build.status ?? -1;
    if (result.exitCode !== 0 && output.includes("EngineVersionMismatch")) {
      result.status = "passed";
      result.detail = `npm run build exited ${result.exitCode} with EngineVersionMismatch after the declared engine version was rewritten to ${result.rewrittenTo}`;
    } else if (result.exitCode === 0) {
      result.detail = `npm run build succeeded with the declared engine version rewritten to ${result.rewrittenTo}; the pair is not checked`;
    } else {
      result.detail = `npm run build exited ${result.exitCode}, but not with EngineVersionMismatch`;
    }
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
  write();
  return {
    code: result.status === "passed" ? EXIT_OK : EXIT_REJECTED,
    lines: [result.status === "passed" ? "OK pair negative" : "FAILED pair negative", result.detail],
  };
}

function main(argv) {
  const [name, ...rest] = argv;
  try {
    if (name === "list") return { code: EXIT_OK, lines: [commandList(parseArgs(rest))] };
    if (name === "run") {
      const outcome = commandRun(parseArgs(rest));
      return { code: outcome.failed ? EXIT_REJECTED : EXIT_OK, lines: outcome.lines };
    }
    if (name === "negative") return commandNegative(parseArgs(rest));
    return {
      code: EXIT_UNEVALUATED,
      lines: [`Unknown subcommand ${JSON.stringify(name ?? "")}. Expected one of: list, run, negative.`],
    };
  } catch (error) {
    if (error instanceof Unevaluated) return { code: EXIT_UNEVALUATED, lines: [`UNEVALUATED ${name}`, error.message] };
    throw error;
  }
}

const { code, lines } = main(process.argv.slice(2));
for (const line of lines) process.stdout.write(`${line}\n`);
process.exitCode = code;
