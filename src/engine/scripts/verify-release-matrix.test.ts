/**
 * S152: the consumer-matrix record guard (`verify-release.mjs matrix`). A malformed record is
 * rejected with every problem named; a record for another version is *not prepared*, which a
 * validation run reports and a publish run refuses; and a publish run refuses a record that
 * does not describe the tag, the packed archive, or the tagged commit's `src/engine` tree.
 *
 * Invoked as a child process, as `verify-release.test.ts` does and for the same reason: the
 * contract under test is the exit code. Exit 1 is a rejection, exit 2 is "could not be
 * evaluated" — never a pass.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// These guards spawn git and node, and `spawnSync` blocks vitest's timer, so under a full parallel
// run on a loaded machine a hook or test outlasts the 10 s / 5 s defaults while passing alone.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 60_000 });

const SCRIPT = fileURLToPath(new URL("./verify-release.mjs", import.meta.url));
const COMMITTED_RECORD = fileURLToPath(new URL("../../../release/consumer-matrix.json", import.meta.url));

const workspace = mkdtempSync(join(tmpdir(), "verify-release-matrix-"));
afterAll(() => rmSync(workspace, { recursive: true, force: true }));

function guard(...args: string[]): { code: number; output: string } {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
  return { code: result.status ?? -1, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

const PACKAGE = "@example/engine";
const VERSION = "1.2.3";
const DIGEST = "a".repeat(64);
const OTHER_DIGEST = "b".repeat(64);

type Consumer = Record<string, unknown>;
type MatrixRecord = Record<string, unknown> & { consumers: Consumer[] };

function engineConsumer(commit: string): Consumer {
  return {
    id: "consumer-smoke",
    repository: "Example/Engine",
    commit,
    requirement: "required",
    reason: "The engine's own packed consumer.",
    commands: ["npm ci", "npm run smoke"],
    mode: "archive",
  };
}

function validRecord(candidate: string): MatrixRecord {
  return {
    schemaVersion: 1,
    package: PACKAGE,
    version: VERSION,
    candidate,
    archiveSha256: DIGEST,
    consumers: [
      engineConsumer(candidate),
      {
        id: "companion",
        repository: "Example/Companion",
        commit: "c".repeat(40),
        requirement: "optional",
        reason: "Exercises the hosted path; not yet a release blocker.",
        commands: ["npm test"],
        mode: "source-pin",
      },
    ],
  };
}

let recordCount = 0;
function writeRecord(record: unknown): string {
  recordCount += 1;
  const path = join(workspace, `record-${recordCount}.json`);
  writeFileSync(path, typeof record === "string" ? record : JSON.stringify(record, null, 2));
  return path;
}

/**
 * A repository shaped like this one: a candidate commit that fixes `src/engine`, then a later
 * commit that adds only the record, which is where the tag goes (S152.4). `changed` is a third
 * commit whose `src/engine` tree differs from the candidate's.
 */
const repo = { root: "", manifest: "", candidate: "", tagged: "", changed: "" };

beforeAll(() => {
  repo.root = mkdtempSync(join(workspace, "repo-"));
  const git = (...args: string[]): string => {
    const result = spawnSync("git", args, { cwd: repo.root, encoding: "utf8" });
    if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
    return result.stdout.trim();
  };
  const write = (path: string, body: string): void => {
    const target = join(repo.root, path);
    mkdirSync(resolve(target, ".."), { recursive: true });
    writeFileSync(target, body);
  };
  git("init", "-q");
  git("config", "user.email", "guard@example.invalid");
  git("config", "user.name", "Guard");
  git("config", "core.autocrlf", "false");

  write("src/engine/package.json", JSON.stringify({ name: PACKAGE, version: VERSION }));
  write("src/engine/index.js", "export const engine = 1;\n");
  git("add", "src/engine");
  git("commit", "-qm", "candidate");
  repo.candidate = git("rev-parse", "HEAD");

  write("release/consumer-matrix.json", "{}\n");
  git("add", "release");
  git("commit", "-qm", "record");
  repo.tagged = git("rev-parse", "HEAD");

  write("src/engine/index.js", "export const engine = 2;\n");
  git("add", "src/engine");
  git("commit", "-qm", "engine changed after the candidate");
  repo.changed = git("rev-parse", "HEAD");

  repo.manifest = join(repo.root, "src/engine/package.json");
});

function matrix(record: unknown, ...args: string[]): { code: number; output: string } {
  return guard("matrix", "--record", writeRecord(record), "--manifest", repo.manifest, "--root", repo.root, ...args);
}

function publish(record: unknown, overrides: { tag?: string; digest?: string; tagged?: string } = {}) {
  return matrix(
    record,
    "--mode",
    "publish",
    "--tag",
    overrides.tag ?? `v${VERSION}`,
    "--digest",
    overrides.digest ?? DIGEST,
    "--tagged",
    overrides.tagged ?? repo.tagged,
  );
}

describe("consumer-matrix record — S152.2 a malformed record is rejected with every problem named", () => {
  it("accepts a well-formed record", () => {
    const { code, output } = matrix(validRecord(repo.candidate), "--tagged", repo.tagged);
    expect(output).toContain("OK matrix");
    expect(output).toContain("consumers=2");
    expect(output).toContain("required=1");
    expect(output).toContain("optional=1");
    expect(code).toBe(0);
  });

  const cases: Array<[string, (record: MatrixRecord) => void, string]> = [
    ["a missing top-level field", (r) => delete r.archiveSha256, "record: missing field 'archiveSha256'"],
    ["a missing consumer field", (r) => delete r.consumers[0]!.repository, "missing field 'repository'"],
    ["a candidate that is not 40 hex characters", (r) => (r.candidate = "b7517d8"), "is not a full commit SHA"],
    ["a consumer commit that is not 40 hex characters", (r) => (r.consumers[1]!.commit = "C".repeat(40)), "consumers[1] 'companion': commit"],
    ["a digest that is not 64 hex characters", (r) => (r.archiveSha256 = "a".repeat(63)), "is not a SHA-256 digest"],
    ["a duplicate id", (r) => (r.consumers[1]!.id = "consumer-smoke"), "duplicate id 'consumer-smoke'"],
    ["an optional entry with no reason", (r) => delete r.consumers[1]!.reason, "an optional entry has no reason"],
    ["an optional entry with a blank reason", (r) => (r.consumers[1]!.reason = "  "), "an optional entry has no reason"],
    ["an entry with no commands", (r) => (r.consumers[1]!.commands = []), "consumers[1] 'companion': has no commands"],
    ["an unknown consumption mode", (r) => (r.consumers[1]!.mode = "vendored"), 'unknown consumption mode "vendored"'],
    ["a multi-line reason", (r) => (r.consumers[0]!.reason = "one\ntwo"), "reason must be a non-empty single-line string"],
    ["an unknown requirement", (r) => (r.consumers[1]!.requirement = "advisory"), 'requirement "advisory" is not one of'],
    ["an unknown field", (r) => (r.consumers[0]!.reasons = "typo"), "unknown field 'reasons'"],
    ["an unknown schema version", (r) => (r.schemaVersion = 2), "schemaVersion 2 is not one this guard reads"],
    ["no consumers", (r) => (r.consumers = []), "consumers must be a non-empty list"],
    [
      "a first entry that is not the engine's own packed consumer",
      (r) => r.consumers.reverse(),
      "the first entry must be the engine's own packed consumer",
    ],
  ];

  for (const [label, mutate, expected] of cases) {
    it(`rejects ${label}`, () => {
      const record = validRecord(repo.candidate);
      mutate(record);
      const { code, output } = matrix(record, "--tagged", repo.tagged);
      expect(output).toContain("REJECTED matrix");
      expect(output).toContain(expected);
      expect(code).toBe(1);
    });
  }

  it("names every problem in one run, not only the first", () => {
    const record = validRecord(repo.candidate);
    record.candidate = "short";
    record.archiveSha256 = "short";
    record.consumers[1]!.id = "consumer-smoke";
    delete record.consumers[1]!.reason;
    record.consumers[1]!.commands = [];
    record.consumers[1]!.mode = "vendored";
    delete record.package;
    const { code, output } = matrix(record);
    expect(output).toContain("malformed (7 problem(s))");
    for (const expected of [
      "missing field 'package'",
      "candidate \"short\" is not a full commit SHA",
      "archiveSha256 \"short\" is not a SHA-256 digest",
      "duplicate id 'consumer-smoke'",
      "an optional entry has no reason",
      "has no commands",
      "unknown consumption mode",
    ]) {
      expect(output).toContain(expected);
    }
    expect(code).toBe(1);
  });

  it("rejects a record that is not JSON, in either mode", () => {
    expect(matrix("{ not json").code).toBe(1);
    expect(matrix("{ not json", "--mode", "publish", "--tag", `v${VERSION}`, "--digest", DIGEST).code).toBe(1);
  });

  it("reports a record that cannot be read as unevaluated rather than as a pass", () => {
    const { code, output } = guard("matrix", "--record", join(workspace, "absent.json"));
    expect(output).toContain("UNEVALUATED matrix");
    expect(code).toBe(2);
  });

  it("reads the committed record as well-formed", () => {
    const manifest = join(workspace, "other-version.json");
    writeFileSync(manifest, JSON.stringify({ name: "@the-running-dev/game-engine", version: "0.0.0" }));
    const { code, output } = guard("matrix", "--record", COMMITTED_RECORD, "--manifest", manifest);
    expect(output).toContain("OK matrix");
    expect(output).toContain("state=not-prepared");
    expect(code).toBe(0);
  });
});

describe("consumer-matrix record — S152.3 a record for another version is not prepared", () => {
  const otherVersion = (): MatrixRecord => ({ ...validRecord(repo.candidate), version: "1.2.2" });

  it("is reported by a validation run, which passes", () => {
    const { code, output } = matrix(otherVersion());
    expect(output).toContain("state=not-prepared");
    expect(output).toContain("The record names 1.2.2; the manifest is 1.2.3.");
    expect(code).toBe(0);
  });

  it("is refused by a publish run", () => {
    const { code, output } = publish(otherVersion());
    expect(output).toContain("REJECTED matrix");
    expect(output).toContain("It is not prepared for this candidate.");
    expect(code).toBe(1);
  });
});

describe("consumer-matrix record — S152.4 a publish run is bound to the tag, the archive and the candidate tree", () => {
  it("proceeds when the tag sits on a later commit that carries only the record", () => {
    const { code, output } = publish(validRecord(repo.candidate));
    expect(output).toContain("state=prepared");
    expect(output).toContain("publish=would-proceed");
    expect(code).toBe(0);
  });

  it("refuses a tag for another version", () => {
    const { code, output } = publish(validRecord(repo.candidate), { tag: "v1.2.4" });
    expect(output).toContain("the tag 'v1.2.4' does not name the record's version 1.2.3");
    expect(code).toBe(1);
  });

  it("refuses an archive whose digest is not the record's", () => {
    const { code, output } = publish(validRecord(repo.candidate), { digest: OTHER_DIGEST });
    expect(output).toContain(`the packed archive is sha256 ${OTHER_DIGEST}; the record names ${DIGEST}`);
    expect(code).toBe(1);
  });

  it("refuses a tagged commit whose src/engine tree differs from the candidate's", () => {
    const { code, output } = publish(validRecord(repo.candidate), { tagged: repo.changed });
    expect(output).toContain(`src/engine at ${repo.changed} is tree`);
    expect(code).toBe(1);
  });

  it("refuses a record whose package is not the manifest's", () => {
    const { code, output } = publish({ ...validRecord(repo.candidate), package: "@example/other" });
    expect(output).toContain("the record names package '@example/other'");
    expect(code).toBe(1);
  });

  it("names every disagreement in one refusal", () => {
    const { code, output } = publish(validRecord(repo.candidate), {
      tag: "v9.9.9",
      digest: OTHER_DIGEST,
      tagged: repo.changed,
    });
    expect(output).toContain("does not name the record's version");
    expect(output).toContain("the packed archive is sha256");
    expect(output).toContain("src/engine at");
    expect(code).toBe(1);
  });

  it("accepts the digest with a sha256: prefix and in upper case", () => {
    expect(publish(validRecord(repo.candidate), { digest: `sha256:${DIGEST.toUpperCase()}` }).code).toBe(0);
  });

  it("reports, rather than refuses, the same disagreements in a validation run", () => {
    const { code, output } = matrix(
      validRecord(repo.candidate),
      "--tag",
      `v${VERSION}`,
      "--digest",
      OTHER_DIGEST,
      "--tagged",
      repo.changed,
    );
    expect(output).toContain("state=prepared");
    expect(output).toContain("publish=would-refuse: the packed archive is sha256");
    expect(output).toContain(`src/engine at ${repo.changed} is tree`);
    expect(code).toBe(0);
  });

  it("cannot publish without a tag or a digest to check", () => {
    const record = validRecord(repo.candidate);
    expect(matrix(record, "--mode", "publish", "--digest", DIGEST, "--tagged", repo.tagged).code).toBe(2);
    expect(matrix(record, "--mode", "publish", "--tag", `v${VERSION}`, "--tagged", repo.tagged).code).toBe(2);
  });

  it("reports a candidate commit absent from the repository as unevaluated", () => {
    const { code, output } = publish(validRecord("d".repeat(40)));
    expect(output).toContain("UNEVALUATED matrix");
    expect(code).toBe(2);
  });

  it("refuses an unknown mode as unevaluated", () => {
    expect(matrix(validRecord(repo.candidate), "--mode", "release").code).toBe(2);
  });
});
