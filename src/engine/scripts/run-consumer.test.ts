/**
 * S153, S154: the consumer runner (`run-consumer.mjs`), against temporary git repositories
 * holding minimal consumers of a packed `@example/engine`. One case passes; one vendors
 * another archive and is refused before anything is installed; one dirties the checkout in a
 * command; one installs files the archive does not hold; one command fails. S154 adds a
 * consumer installing a second package root, one pinning the engine source as a submodule, one
 * vendoring a ServiceContract the pair check reads, the hooks, and the pair negative against a
 * stand-in ServiceContract whose build refuses a declared engine version it was not built for.
 *
 * Invoked as a child process, as the release guard tests are: the contract is the exit code
 * and the result file. Exit 1 is a failed entry, exit 2 an entry that could not be evaluated.
 */

import { execFileSync, execSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("./run-consumer.mjs", import.meta.url));
const PACKAGE = "@example/engine";
const TARBALL = "example-engine-1.0.0.tgz";
const SLOW = 90_000;
const CONTRACT = "@subzerodev/service-contract";


const workspace = mkdtempSync(join(tmpdir(), "run-consumer-"));
afterAll(() => rmSync(workspace, { recursive: true, force: true }));

type Consumer = Record<string, unknown>;
type CommandOutcome = { command: string; exitCode?: number; durationMs?: number; outcome?: string };
type Result = {
  id: string;
  repository: string;
  revision: string | null;
  mode: string;
  package: string;
  archiveSha256: string | null;
  engineSource: string;
  engineCommit: string | null;
  archiveInstalled: boolean;
  detail: string | null;
  node: string;
  runner: string;
  pairChecks: Record<string, unknown>[];
  hooks: { hook: string; exitCode: number }[];
  hookEnvironment: string[];
  commands: CommandOutcome[];
  status: string;
  failures: string[];
};

const sha256 = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");

function npm(cwd: string, args: string): string {
  return execSync(`npm ${args}`, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function gitIn(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** Packs `@example/engine`, optionally with an install script that adds a file to itself. */
function packEngine(name: string, postinstall: boolean): string {
  const dir = join(workspace, name);
  mkdirSync(dir);
  const scripts = postinstall ? { postinstall: "node postinstall.js" } : {};
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ name: PACKAGE, version: "1.0.0", main: "index.js", scripts }, null, 2),
  );
  writeFileSync(join(dir, "index.js"), "module.exports = { engine: true };\n");
  if (postinstall) writeFileSync(join(dir, "postinstall.js"), "require('fs').writeFileSync('extra.txt', 'x');\n");
  npm(dir, "pack --silent");
  return join(dir, TARBALL);
}

/** Packs `@subzerodev/service-contract` at `version`, declaring `engineVersion` in its artifact. */
function packContract(name: string, version: string, engineVersion: string): string {
  const dir = join(workspace, name);
  mkdirSync(join(dir, "dist"), { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: CONTRACT, version }, null, 2));
  writeFileSync(join(dir, "dist", "contract.json"), JSON.stringify({ engineVersion }));
  npm(dir, "pack --silent");
  return join(dir, `subzerodev-service-contract-${version}.tgz`);
}

function commitAll(dir: string): string {
  gitIn(dir, "init", "--quiet");
  gitIn(dir, "add", ".");
  gitIn(dir, "commit", "--quiet", "-m", "fixture");
  return gitIn(dir, "rev-parse", "HEAD");
}

/** A committed consumer vendoring `tarball`, with a lockfile and `node_modules` ignored. */
function makeConsumer(name: string, tarball: string, contractTarball?: string): { path: string; commit: string } {
  const dir = join(workspace, name);
  mkdirSync(join(dir, "vendor"), { recursive: true });
  copyFileSync(tarball, join(dir, "vendor", TARBALL));
  const dependencies: Record<string, string> = { [PACKAGE]: `file:vendor/${TARBALL}` };
  if (contractTarball !== undefined) {
    copyFileSync(contractTarball, join(dir, "vendor", basename(contractTarball)));
    dependencies[CONTRACT] = `file:vendor/${basename(contractTarball)}`;
  }
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "example-consumer", private: true, dependencies }, null, 2));
  writeFileSync(join(dir, ".gitignore"), "node_modules/\n");
  writeFileSync(join(dir, "smoke.js"), "if (!require('@example/engine').engine) process.exit(1);\n");
  writeFileSync(join(dir, "dirty.js"), "require('fs').writeFileSync('golden.txt', 'regenerated');\n");
  writeFileSync(join(dir, "fail.js"), "process.exit(3);\n");
  writeFileSync(join(dir, "credentials.js"), "if (process.env.EXAMPLE_TOKEN || process.env.NODE_AUTH_TOKEN) process.exit(9);\n");
  writeFileSync(join(dir, "hookenv.js"), "if (process.env.MARKER_PASSWORD !== 'from-setup') process.exit(7);\n");
  npm(dir, "install --ignore-scripts --no-audit --no-fund --silent");
  rmSync(join(dir, "node_modules"), { recursive: true, force: true });
  return { path: dir, commit: commitAll(dir) };
}

let plain: { path: string; commit: string };
let installing: { path: string; commit: string };
let plainDigest: string;
let installingDigest: string;

beforeAll(() => {
  const plainTarball = packEngine("engine-plain", false);
  const installingTarball = packEngine("engine-installing", true);
  plainDigest = sha256(plainTarball);
  installingDigest = sha256(installingTarball);
  plain = makeConsumer("consumer-plain", plainTarball);
  installing = makeConsumer("consumer-installing", installingTarball);
}, SLOW);

function entry(commit: string, overrides: Consumer = {}): Consumer {
  return {
    id: "example",
    repository: "Example/Consumer",
    commit,
    requirement: "required",
    reason: "A minimal consumer of the packed engine.",
    commands: ["npm ci", "node credentials.js", "node smoke.js"],
    mode: "archive",
    ...overrides,
  };
}

let records = 0;
function writeRecord(digest: string, ...consumers: Consumer[]): string {
  return writeRecordWith({ digest }, ...consumers);
}

function writeRecordWith(
  { digest, candidate = "d".repeat(40), version = "1.0.0" }: { digest: string; candidate?: string; version?: string },
  ...consumers: Consumer[]
): string {
  const record = {
    schemaVersion: 1,
    package: PACKAGE,
    version,
    candidate,
    archiveSha256: digest,
    consumers: [
      {
        id: "consumer-smoke",
        repository: "Example/Engine",
        commit: candidate,
        requirement: "required",
        reason: "The engine's own packed consumer.",
        commands: ["npm ci", "npm run smoke"],
        mode: "archive",
      },
      ...consumers,
    ],
  };
  records += 1;
  const path = join(workspace, `record-${records}.json`);
  writeFileSync(path, JSON.stringify(record, null, 2));
  return path;
}

/** The runner is started holding credentials; no consumer command may see them. */
function runner(...args: string[]): { code: number; output: string } {
  const env = { ...process.env, EXAMPLE_TOKEN: "not-a-secret", NODE_AUTH_TOKEN: "not-a-secret" };
  const result = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", env });
  return { code: result.status ?? -1, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

function run(name: string, record: string, source: string, id = "example", ...extra: string[]) {
  const work = join(workspace, `work-${name}`);
  const out = join(workspace, "results", `${name}.json`);
  const { code, output } = runner("run", "--record", record, "--id", id, "--work", work, "--out", out, "--source", source, ...extra);
  const result = existsSync(out) ? (JSON.parse(readFileSync(out, "utf8")) as Result) : undefined;
  return { code, output, work, result };
}

describe("run-consumer list", () => {
  it("names the required entries the runner owns, and neither the engine's own nor an optional one", () => {
    const record = writeRecord(
      plainDigest,
      entry("a".repeat(40)),
      entry("b".repeat(40), { id: "later", requirement: "optional", reason: "Not yet a blocker." }),
    );
    const { code, output } = runner("list", "--record", record);
    expect(code).toBe(0);
    expect(JSON.parse(output.trim())).toEqual(["example"]);
  });

  it("cannot be evaluated against a malformed record", () => {
    const path = join(workspace, "malformed.json");
    writeFileSync(path, JSON.stringify({ schemaVersion: 1 }));
    const { code, output } = runner("list", "--record", path);
    expect(code).toBe(2);
    expect(output).toContain("malformed");
  });
});

describe("run-consumer run", () => {
  it("passes a consumer that vendors the record's archive, without its commands seeing a credential", () => {
    const { code, output, result } = run("passes", writeRecord(plainDigest, entry(plain.commit)), plain.path);
    expect(output).toContain("OK example");
    expect(code).toBe(0);
    expect(result).toMatchObject({
      id: "example",
      repository: "Example/Consumer",
      revision: plain.commit,
      mode: "archive",
      package: PACKAGE,
      archiveSha256: plainDigest,
      node: process.version,
      status: "passed",
      failures: [],
    });
    expect(result?.runner.length).toBeGreaterThan(0);
    expect(result?.commands.map((command) => command.command)).toEqual(["npm ci", "node credentials.js", "node smoke.js"]);
    for (const command of result?.commands ?? []) {
      expect(command.exitCode).toBe(0);
      expect(command.durationMs).toBeGreaterThanOrEqual(0);
    }
  }, SLOW);

  it("refuses a consumer that vendors another archive, before installing anything", () => {
    const { code, output, work, result } = run(
      "other-archive",
      writeRecord(installingDigest, entry(plain.commit)),
      plain.path,
    );
    expect(code).toBe(1);
    expect(output).toContain(`not the record's ${installingDigest}`);
    expect(result?.status).toBe("failed");
    expect(result?.archiveSha256).toBe(plainDigest);
    expect(result?.commands.every((command) => command.outcome === "not-run")).toBe(true);
    expect(existsSync(join(work, "node_modules"))).toBe(false);
    // The consumer's tarball is never replaced with the candidate's.
    expect(sha256(join(work, "vendor", TARBALL))).toBe(plainDigest);
  }, SLOW);

  it("fails a command that changes the checkout", () => {
    const record = writeRecord(plainDigest, entry(plain.commit, { commands: ["npm ci", "node dirty.js"] }));
    const { code, output, result } = run("dirty", record, plain.path);
    expect(code).toBe(1);
    expect(output).toContain("the commands changed the checkout");
    expect(output).toContain("golden.txt");
    expect(result?.status).toBe("failed");
    expect(result?.commands.map((command) => command.exitCode)).toEqual([0, 0]);
  }, SLOW);

  it("fails an install whose files are not the archive's", () => {
    const { code, output, result } = run("installed", writeRecord(installingDigest, entry(installing.commit)), installing.path);
    expect(code).toBe(1);
    expect(output).toContain(`the installed ${PACKAGE} is not the archive's files`);
    expect(output).toContain("extra extra.txt");
    expect(result?.archiveSha256).toBe(installingDigest);
    expect(result?.commands[1]?.outcome).toBe("not-run");
  }, SLOW);

  it("stops at a failing command, recording its exit code and leaving the rest not run", () => {
    const record = writeRecord(plainDigest, entry(plain.commit, { commands: ["npm ci", "node fail.js", "node smoke.js"] }));
    const { code, output, result } = run("failing", record, plain.path);
    expect(code).toBe(1);
    expect(output).toContain("command 2 (node fail.js) exited 3");
    expect(result?.commands[1]?.exitCode).toBe(3);
    expect(result?.commands[2]).toEqual({ command: "node smoke.js", outcome: "not-run" });
  }, SLOW);

  it("fails when the record's revision is not in the consumer's repository", () => {
    const { code, output, result } = run("revision", writeRecord(plainDigest, entry("e".repeat(40))), plain.path);
    expect(code).toBe(1);
    expect(output).toContain(`cannot check out Example/Consumer at ${"e".repeat(40)}`);
    expect(result?.revision).toBeNull();
  }, SLOW);

  it.each([
    ["the engine's own entry", "consumer-smoke", {}, "the release job's Consumer stage proves it"],
    ["an optional entry", "example", { requirement: "optional" }, "optional entries are listed by the aggregator"],
    ["an entry that never runs npm ci", "example", { commands: ["npm install"] }, "never runs npm ci"],
    ["an install wrapped in shell syntax", "example", { commands: ["npm ci && npm test"] }, "installs with shell syntax around it"],
    ["an install outside the checkout", "example", { commands: ["npm ci --prefix ../elsewhere"] }, "installs outside the checkout"],
    ["an id the record does not name", "absent", {}, "the record has no entry 'absent'"],
  ])("cannot evaluate %s", (_, id, overrides, message) => {
    const { code, output, result } = run(`refused-${id}-${records}`, writeRecord(plainDigest, entry(plain.commit, overrides)), plain.path, id);
    expect(code).toBe(2);
    expect(output).toContain(message);
    expect(result).toBeUndefined();
  });
});

describe("run-consumer run, a second package root", () => {
  let split: { path: string; commit: string };

  beforeAll(() => {
    const dir = join(workspace, "consumer-split");
    mkdirSync(join(dir, "server"), { recursive: true });
    mkdirSync(join(dir, "vendor"));
    copyFileSync(join(workspace, "engine-plain", TARBALL), join(dir, "vendor", TARBALL));
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "example-split", private: true }, null, 2));
    writeFileSync(
      join(dir, "server", "package.json"),
      JSON.stringify({ name: "example-server", private: true, dependencies: { [PACKAGE]: `file:../vendor/${TARBALL}` } }, null, 2),
    );
    writeFileSync(join(dir, "server", "smoke.js"), "if (!require('@example/engine').engine) process.exit(1);\n");
    writeFileSync(join(dir, ".gitignore"), "node_modules/\n");
    npm(dir, "install --ignore-scripts --no-audit --no-fund --silent");
    npm(join(dir, "server"), "install --ignore-scripts --no-audit --no-fund --silent");
    rmSync(join(dir, "node_modules"), { recursive: true, force: true });
    rmSync(join(dir, "server", "node_modules"), { recursive: true, force: true });
    split = { path: dir, commit: commitAll(dir) };
  }, SLOW);

  it("binds the root an `npm ci --prefix` installs, and checks what it installed", () => {
    const commands = ["npm ci", "npm ci --prefix server", "node server/smoke.js"];
    const { code, output, result } = run("split", writeRecord(plainDigest, entry(split.commit, { commands })), split.path);
    expect(output).toContain("OK example");
    expect(code).toBe(0);
    expect(result).toMatchObject({ archiveSha256: plainDigest, archiveInstalled: true, status: "passed" });
  }, SLOW);

  it("fails when no root the entry installs depends on the engine", () => {
    const record = writeRecord(plainDigest, entry(split.commit, { commands: ["npm ci", "node server/smoke.js"] }));
    const { code, output, result } = run("split-root-only", record, split.path);
    expect(code).toBe(1);
    expect(output).toContain(`no package root the entry installs (.) depends on ${PACKAGE}`);
    expect(result?.commands.every((command) => command.outcome === "not-run")).toBe(true);
  }, SLOW);
});

describe("run-consumer run, source-pin", () => {
  let engine: { path: string; commit: string };
  let pinned: { path: string; commit: string };
  let stale: { path: string; commit: string };
  const STALE = "f".repeat(40);

  /** A consumer depending on `file:engine`, whose `engine` is a submodule pinned at `pin`. */
  function makePinned(name: string, pin: string): { path: string; commit: string } {
    const dir = join(workspace, name);
    mkdirSync(join(dir, "engine"), { recursive: true });
    for (const file of ["package.json", "index.js"]) copyFileSync(join(engine.path, file), join(dir, "engine", file));
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ name: "example-pinned", private: true, dependencies: { [PACKAGE]: "file:engine" } }, null, 2),
    );
    writeFileSync(join(dir, ".gitignore"), "node_modules/\n");
    writeFileSync(join(dir, "smoke.js"), "if (!require('@example/engine').engine) process.exit(1);\n");
    npm(dir, "install --ignore-scripts --no-audit --no-fund --silent");
    rmSync(join(dir, "node_modules"), { recursive: true, force: true });
    rmSync(join(dir, "engine"), { recursive: true, force: true });
    gitIn(dir, "init", "--quiet");
    gitIn(dir, "add", ".");
    gitIn(dir, "update-index", "--add", "--cacheinfo", `160000,${pin},engine`);
    gitIn(dir, "commit", "--quiet", "-m", "pinned consumer");
    return { path: dir, commit: gitIn(dir, "rev-parse", "HEAD") };
  }

  beforeAll(() => {
    const dir = join(workspace, "engine-source");
    mkdirSync(dir);
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: PACKAGE, version: "1.0.0", main: "index.js" }, null, 2));
    writeFileSync(join(dir, "index.js"), "module.exports = { engine: true };\n");
    engine = { path: dir, commit: commitAll(dir) };
    pinned = makePinned("consumer-pinned", engine.commit);
    stale = makePinned("consumer-stale", STALE);
  }, SLOW);

  const pinEntry = (commit: string) => entry(commit, { mode: "source-pin", commands: ["npm ci", "node smoke.js"] });

  it("builds from the engine source the consumer pins at the candidate, and does not install the archive", () => {
    const record = writeRecordWith({ digest: plainDigest, candidate: engine.commit }, pinEntry(pinned.commit));
    const { code, output, result } = run("pinned", record, pinned.path, "example", "--engine-source", engine.path);
    expect(output).toContain(`engineCommit=${engine.commit}`);
    expect(code).toBe(0);
    expect(result).toMatchObject({
      mode: "source-pin",
      revision: pinned.commit,
      archiveSha256: null,
      engineSource: "pinned-source",
      engineCommit: engine.commit,
      archiveInstalled: false,
      status: "passed",
    });
    expect(result?.detail).toContain("the archive was not installed");
  }, SLOW);

  it("refuses a consumer whose submodule pins another engine commit, before installing anything", () => {
    const record = writeRecordWith({ digest: plainDigest, candidate: engine.commit }, pinEntry(stale.commit));
    const { code, output, work, result } = run("stale", record, stale.path, "example", "--engine-source", engine.path);
    expect(code).toBe(1);
    expect(output).toContain(`pins ${STALE}, not the record's candidate ${engine.commit}`);
    expect(result?.engineCommit).toBeNull();
    expect(result?.commands.every((command) => command.outcome === "not-run")).toBe(true);
    expect(existsSync(join(work, "node_modules"))).toBe(false);
  }, SLOW);
});

/** A stand-in ServiceContract: declares `ENGINE_VERSION` in a script, and `build` runs `buildJs`. */
function makeContractRepo(name: string, buildJs: string, declaration = 'export const ENGINE_VERSION = "1.0.0";\n') {
  const dir = join(workspace, name);
  mkdirSync(join(dir, "scripts"), { recursive: true });
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ name: CONTRACT, version: "0.1.0", private: true, scripts: { build: "node build.js" } }, null, 2),
  );
  writeFileSync(join(dir, "scripts", "generate-contract.ts"), declaration);
  writeFileSync(join(dir, "build.js"), buildJs);
  writeFileSync(join(dir, ".gitignore"), "node_modules/\ndist/\n");
  npm(dir, "install --ignore-scripts --no-audit --no-fund --silent");
  rmSync(join(dir, "node_modules"), { recursive: true, force: true });
  return { path: dir, commit: commitAll(dir) };
}

/** The refusal ServiceContract's generator makes when the declared and installed engines differ. */
const STRICT_BUILD = `const text = require("fs").readFileSync("scripts/generate-contract.ts", "utf8");
const declared = /ENGINE_VERSION = "([^"]+)"/.exec(text)[1];
if (declared !== "1.0.0") {
  console.error("EngineVersionMismatch: the contract declares engine " + declared + "; the installed engine is 1.0.0");
  process.exit(1);
}
`;

const contractEntry = (commit: string) =>
  entry(commit, { id: "service-contract", repository: "Example/ServiceContract", commands: ["npm ci", "npm run build"] });

describe("run-consumer run, the pair check", () => {
  let contract: { path: string; commit: string };
  let pairGood: { path: string; commit: string };
  let pairNewer: { path: string; commit: string };
  let pairOtherEngine: { path: string; commit: string };

  beforeAll(() => {
    contract = makeContractRepo("contract-pair", STRICT_BUILD);
    const plainTarball = join(workspace, "engine-plain", TARBALL);
    pairGood = makeConsumer("consumer-pair-good", plainTarball, packContract("contract-good", "0.1.0", "1.0.0"));
    pairNewer = makeConsumer("consumer-pair-newer", plainTarball, packContract("contract-newer", "0.2.0", "1.0.0"));
    pairOtherEngine = makeConsumer("consumer-pair-other", plainTarball, packContract("contract-other", "0.1.0", "0.9.0"));
  }, SLOW);

  const pairRun = (name: string, consumer: { path: string; commit: string }, withContract = true) => {
    const consumers = [entry(consumer.commit), ...(withContract ? [contractEntry(contract.commit)] : [])];
    return run(name, writeRecord(plainDigest, ...consumers), consumer.path, "example", "--contract-source", contract.path);
  };

  it("passes a consumer whose ServiceContract is the recorded revision's, for the candidate's engine", () => {
    const { code, output, result } = pairRun("pair-good", pairGood);
    expect(output).toContain("OK example");
    expect(code).toBe(0);
    expect(result?.pairChecks).toEqual([
      expect.objectContaining({
        root: ".",
        vendored: "vendor/subzerodev-service-contract-0.1.0.tgz",
        vendoredVersion: "0.1.0",
        contractRevision: contract.commit,
        contractVersion: "0.1.0",
        engineVersions: { "dist/contract.json": "1.0.0" },
      }),
    ]);
  }, SLOW);

  it("refuses a vendored ServiceContract that is not the recorded revision's version", () => {
    const { code, output, result } = pairRun("pair-newer", pairNewer);
    expect(code).toBe(1);
    expect(output).toContain(`is ${CONTRACT} 0.2.0, not 0.1.0, the version Example/ServiceContract declares`);
    expect(result?.pairChecks[0]).toMatchObject({ vendoredVersion: "0.2.0", contractVersion: "0.1.0" });
    expect(result?.commands.every((command) => command.outcome === "not-run")).toBe(true);
  }, SLOW);

  it("refuses a vendored ServiceContract built for another engine version", () => {
    const { code, output } = pairRun("pair-other", pairOtherEngine);
    expect(code).toBe(1);
    expect(output).toContain("declares engine 0.9.0 (dist/contract.json), not the candidate's 1.0.0");
  }, SLOW);

  it("refuses a vendored ServiceContract when the record names no revision for it", () => {
    const { code, output } = pairRun("pair-unrecorded", pairGood, false);
    expect(code).toBe(1);
    expect(output).toContain("but the record has no 'service-contract' entry");
  }, SLOW);
});

describe("run-consumer run, hooks", () => {
  function hooks(name: string, setup: string, after: string): string {
    const dir = join(workspace, `hooks-${name}`);
    mkdirSync(dir);
    writeFileSync(join(dir, "example.setup.sh"), setup);
    writeFileSync(join(dir, "example.after.sh"), after);
    return dir;
  }
  const SETUP = 'echo "MARKER_PASSWORD=from-setup" >> "$CONSUMER_ENV"\n';
  const AFTER = 'test "$MARKER_PASSWORD" = from-setup || exit 5\necho after > "$CONSUMER_TOOLS/after-ran"\n';
  const hookRun = (name: string, commands: string[], hookDirectory: string) =>
    run(name, writeRecord(plainDigest, entry(plain.commit, { commands })), plain.path, "example", "--hooks", hookDirectory);

  it("hands what the setup hook writes to the later commands and the after hook, past the credential strip", () => {
    const { code, output, work, result } = hookRun("hooks-pass", ["npm ci", "node hookenv.js", "node smoke.js"], hooks("pass", SETUP, AFTER));
    expect(output).toContain("OK example");
    expect(code).toBe(0);
    expect(result?.hooks.map(({ hook, exitCode }) => [hook, exitCode])).toEqual([
      ["setup", 0],
      ["after", 0],
    ]);
    expect(result?.hookEnvironment).toEqual(["MARKER_PASSWORD"]);
    expect(existsSync(`${work}-tools/after-ran`)).toBe(true);
  }, SLOW);

  it("runs the after hook when a later command fails", () => {
    const { code, output, work, result } = hookRun("hooks-command-fails", ["npm ci", "node fail.js"], hooks("command-fails", SETUP, AFTER));
    expect(code).toBe(1);
    expect(output).toContain("command 2 (node fail.js) exited 3");
    expect(result?.hooks.map(({ hook }) => hook)).toEqual(["setup", "after"]);
    expect(existsSync(`${work}-tools/after-ran`)).toBe(true);
  }, SLOW);

  it("fails the entry when the after hook fails", () => {
    const { code, output, result } = hookRun("hooks-after-fails", ["npm ci", "node smoke.js"], hooks("after-fails", SETUP, "exit 4\n"));
    expect(code).toBe(1);
    expect(output).toMatch(/the after hook \(.*example\.after\.sh\) exited 4/);
    expect(result?.commands.map((command) => command.exitCode)).toEqual([0, 0]);
  }, SLOW);

  it("stops at a failing setup hook, and still runs the after hook", () => {
    const { code, output, work, result } = hookRun("hooks-setup-fails", ["npm ci", "node smoke.js"], hooks("setup-fails", "exit 6\n", AFTER.replace(/^test.*\n/, "")));
    expect(code).toBe(1);
    expect(output).toMatch(/the setup hook \(.*example\.setup\.sh\) exited 6/);
    expect(result?.commands[1]).toEqual({ command: "node smoke.js", outcome: "not-run" });
    expect(existsSync(`${work}-tools/after-ran`)).toBe(true);
  }, SLOW);
});

describe("run-consumer negative", () => {
  let strict: { path: string; commit: string };
  let lenient: { path: string; commit: string };
  let broken: { path: string; commit: string };
  let undeclared: { path: string; commit: string };
  let enginePackage: string;
  let otherEnginePackage: string;

  beforeAll(() => {
    strict = makeContractRepo("contract-strict", STRICT_BUILD);
    lenient = makeContractRepo("contract-lenient", "process.exit(0);\n");
    broken = makeContractRepo("contract-broken", 'console.error("something else broke"); process.exit(2);\n');
    undeclared = makeContractRepo("contract-undeclared", STRICT_BUILD, "export const OTHER = 1;\n");
    enginePackage = join(workspace, "engine-package.json");
    writeFileSync(enginePackage, JSON.stringify({ name: PACKAGE, version: "1.0.0" }));
    otherEnginePackage = join(workspace, "engine-package-other.json");
    writeFileSync(otherEnginePackage, JSON.stringify({ name: PACKAGE, version: "2.0.0" }));
  }, SLOW);

  type Negative = { status: string; exitCode: number | null; detail: string; rewritten: { file: string; count: number }[]; contractRevision: string | null };
  let negatives = 0;
  function negative(checkout: { path: string; commit: string }, { recorded = checkout.commit, engine = enginePackage } = {}) {
    negatives += 1;
    const out = join(workspace, "negatives", `negative-${negatives}.json`);
    const record = writeRecord(plainDigest, contractEntry(recorded));
    const { code, output } = runner("negative", "--record", record, "--checkout", checkout.path, "--out", out, "--engine-package", engine);
    const result = existsSync(out) ? (JSON.parse(readFileSync(out, "utf8")) as Negative) : undefined;
    return { code, output, result };
  }

  it("passes when the rewritten copy refuses to build with EngineVersionMismatch, leaving the checkout as it was", () => {
    const { code, output, result } = negative(strict);
    expect(output).toContain("OK pair negative");
    expect(code).toBe(0);
    expect(result).toMatchObject({
      status: "passed",
      exitCode: 1,
      contractRevision: strict.commit,
      rewritten: [{ file: "scripts/generate-contract.ts", count: 1 }],
    });
    expect(readFileSync(join(strict.path, "scripts", "generate-contract.ts"), "utf8")).toContain('"1.0.0"');
  }, SLOW);

  it("fails when the rewritten copy still builds", () => {
    const { code, result } = negative(lenient);
    expect(code).toBe(1);
    expect(result?.status).toBe("failed");
    expect(result?.detail).toContain("succeeded with the declared engine version rewritten to 0.0.0; the pair is not checked");
  }, SLOW);

  it("fails when the build fails for some other reason", () => {
    const { code, result } = negative(broken);
    expect(code).toBe(1);
    expect(result?.detail).toBe("npm run build exited 2, but not with EngineVersionMismatch");
  }, SLOW);

  it("reports not-run, and exits 0, when the record is not prepared for the engine package's version", () => {
    const { code, output, result } = negative(strict, { engine: otherEnginePackage });
    expect(code).toBe(0);
    expect(output).toContain("NOT RUN pair negative");
    expect(result?.status).toBe("not-run");
    expect(result?.detail).toContain("not the engine package's 2.0.0");
  });

  it.each([
    ["a checkout at another revision", () => negative(strict, { recorded: "c".repeat(40) }), "not the record's 'service-contract' revision"],
    ["a checkout declaring no engine version", () => negative(undeclared), "there is nothing to negate"],
  ])("cannot evaluate %s", (_, act, message) => {
    const { code, output, result } = act();
    expect(code).toBe(2);
    expect(output).toContain(message);
    expect(result).toBeUndefined();
  });
});
