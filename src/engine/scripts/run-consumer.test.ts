/**
 * S153: the consumer runner (`run-consumer.mjs`), against a temporary git repository holding a
 * minimal consumer that vendors a packed `@example/engine`. One case passes; one vendors
 * another archive and is refused before anything is installed; one dirties the checkout in a
 * command; one installs files the archive does not hold; one command fails.
 *
 * Invoked as a child process, as the release guard tests are: the contract is the exit code
 * and the result file. Exit 1 is a failed entry, exit 2 an entry that could not be evaluated.
 */

import { execFileSync, execSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("./run-consumer.mjs", import.meta.url));
const PACKAGE = "@example/engine";
const TARBALL = "example-engine-1.0.0.tgz";
const SLOW = 90_000;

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
  node: string;
  runner: string;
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

/** A committed consumer vendoring `tarball`, with a lockfile and `node_modules` ignored. */
function makeConsumer(name: string, tarball: string): { path: string; commit: string } {
  const dir = join(workspace, name);
  mkdirSync(join(dir, "vendor"), { recursive: true });
  copyFileSync(tarball, join(dir, "vendor", TARBALL));
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify(
      { name: "example-consumer", private: true, dependencies: { [PACKAGE]: `file:vendor/${TARBALL}` } },
      null,
      2,
    ),
  );
  writeFileSync(join(dir, ".gitignore"), "node_modules/\n");
  writeFileSync(join(dir, "smoke.js"), "if (!require('@example/engine').engine) process.exit(1);\n");
  writeFileSync(join(dir, "dirty.js"), "require('fs').writeFileSync('golden.txt', 'regenerated');\n");
  writeFileSync(join(dir, "fail.js"), "process.exit(3);\n");
  writeFileSync(join(dir, "credentials.js"), "if (process.env.EXAMPLE_TOKEN || process.env.NODE_AUTH_TOKEN) process.exit(9);\n");
  npm(dir, "install --ignore-scripts --no-audit --no-fund --silent");
  rmSync(join(dir, "node_modules"), { recursive: true, force: true });
  gitIn(dir, "init", "--quiet");
  gitIn(dir, "add", ".");
  gitIn(dir, "commit", "--quiet", "-m", "consumer");
  return { path: dir, commit: gitIn(dir, "rev-parse", "HEAD") };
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
  const candidate = "d".repeat(40);
  const record = {
    schemaVersion: 1,
    package: PACKAGE,
    version: "1.0.0",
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

function run(name: string, record: string, source: string, id = "example") {
  const work = join(workspace, `work-${name}`);
  const out = join(workspace, "results", `${name}.json`);
  const { code, output } = runner("run", "--record", record, "--id", id, "--work", work, "--out", out, "--source", source);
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
    ["a source-pin entry", "example", { mode: "source-pin" }, "source-pin arrives with S154"],
    ["an entry that never runs npm ci", "example", { commands: ["npm install"] }, "never runs npm ci"],
    ["an id the record does not name", "absent", {}, "the record has no entry 'absent'"],
  ])("cannot evaluate %s", (_, id, overrides, message) => {
    const { code, output, result } = run(`refused-${id}-${records}`, writeRecord(plainDigest, entry(plain.commit, overrides)), plain.path, id);
    expect(code).toBe(2);
    expect(output).toContain(message);
    expect(result).toBeUndefined();
  });
});
