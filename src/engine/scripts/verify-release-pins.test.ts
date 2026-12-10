/**
 * Review finding GE-07: `verify-release.mjs pins` reads every revision a publish run checks out
 * from a fresh clone, as a consumer job does. `0.16.0`'s first publish attempt failed because
 * Adventures' pinned commit was squash-merged and its branch deleted before the tag, so no ref
 * reached it; this is the check that runs before the tag instead.
 *
 * The repositories are local, served over `file://`, which clones through the transport and so
 * — like a host — sends only what a branch or tag reaches. A local path would copy every object,
 * the unreachable commit included, and the unreachable case would pass.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// These guards spawn git and node, and `spawnSync` blocks vitest's timer, so under a full parallel
// run on a loaded machine a hook or test outlasts the 10 s / 5 s defaults while passing alone.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 60_000 });

const SCRIPT = fileURLToPath(new URL("./verify-release.mjs", import.meta.url));

const workspace = mkdtempSync(join(tmpdir(), "verify-release-pins-"));
afterAll(() => rmSync(workspace, { recursive: true, force: true }));

const hosted = join(workspace, "hosted");
const base = `${pathToFileURL(hosted).href}/`;

function git(cwd: string, ...args: string[]): string {
  const result = spawnSync(
    "git",
    ["-c", "user.email=pins@example.invalid", "-c", "user.name=Pins", "-c", "core.autocrlf=false", ...args],
    { cwd, encoding: "utf8" },
  );
  if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
}

/** A repository at `hosted/<owner>/<name>.git` (non-bare; the clone reads its refs the same way). */
function repository(name: string): { path: string; commit: (message: string) => string } {
  const path = join(hosted, `${name}.git`);
  mkdirSync(path, { recursive: true });
  git(path, "init", "-q", "-b", "main");
  let count = 0;
  return {
    path,
    commit: (message: string): string => {
      count += 1;
      writeFileSync(join(path, "file.txt"), `${message} ${count}\n`);
      git(path, "add", "file.txt");
      git(path, "commit", "-qm", message);
      return git(path, "rev-parse", "HEAD");
    },
  };
}

const pins = { candidate: "", companion: "", branchOnly: "", squashed: "", optional: "" };

beforeAll(() => {
  const engine = repository("Example/Engine");
  pins.candidate = engine.commit("candidate");
  git(engine.path, "tag", "v1.2.3");

  const companion = repository("Example/Companion");
  pins.companion = companion.commit("on main");

  // A pull request's branch that is still open: reachable, but only from that branch.
  git(companion.path, "switch", "-q", "-c", "engine-candidate");
  pins.branchOnly = companion.commit("pin the engine");

  // A pull request squash-merged onto main, its branch then deleted: the pinned commit is gone.
  git(companion.path, "switch", "-q", "-c", "squashed", "main");
  pins.squashed = companion.commit("pinned before the squash");
  pins.optional = companion.commit("an optional entry's pin");
  git(companion.path, "switch", "-q", "main");
  git(companion.path, "branch", "-q", "-D", "squashed");
  companion.commit("the squash merge");
});

function entry(id: string, repository: string, commit: string, requirement = "required") {
  return {
    id,
    repository,
    commit,
    requirement,
    reason: `The ${id} entry.`,
    commands: ["npm ci", "npm test"],
    mode: "archive",
  };
}

function record(companionCommit: string, extra: object[] = []) {
  return {
    schemaVersion: 1,
    package: "@example/engine",
    version: "1.2.3",
    candidate: pins.candidate,
    archiveSha256: "a".repeat(64),
    consumers: [
      entry("consumer-smoke", "Example/Engine", pins.candidate),
      entry("companion", "Example/Companion", companionCommit),
      ...extra,
    ],
  };
}

let recordCount = 0;
function check(body: object, ...args: string[]): { code: number; output: string } {
  recordCount += 1;
  const path = join(workspace, `record-${recordCount}.json`);
  writeFileSync(path, JSON.stringify(body, null, 2));
  const result = spawnSync(process.execPath, [SCRIPT, "pins", "--record", path, "--source-base", base, ...args], {
    encoding: "utf8",
  });
  return { code: result.status ?? -1, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

describe("verify-release pins", () => {
  it("passes a publish when every required pin is reachable, naming the refs that hold each", () => {
    const { code, output } = check(record(pins.companion), "--mode", "publish");
    expect(code, output).toBe(0);
    expect(output).toContain("pins=3");
    expect(output).toContain("unreachable=0");
    expect(output).toContain(`pin.candidate=Example/Engine@${pins.candidate} reachable from refs/heads/main, refs/tags/v1.2.3`);
    expect(output).toContain(`pin.companion=Example/Companion@${pins.companion} reachable from refs/heads/main`);
    expect(output).toContain("publish=would-proceed");
  });

  it("refuses a publish when a required pin was squash-merged away, naming the entry and commit", () => {
    const { code, output } = check(record(pins.squashed), "--mode", "publish");
    expect(code, output).toBe(1);
    expect(output).toContain("REJECTED pins");
    expect(output).toContain(`- companion: Example/Companion@${pins.squashed}`);
  });

  it("reports the same unreachable pin in validation without failing it", () => {
    const { code, output } = check(record(pins.squashed));
    expect(code, output).toBe(0);
    expect(output).toContain("unreachable=1");
    expect(output).toContain(`pin.companion=Example/Companion@${pins.squashed} unreachable`);
    expect(output).toContain(`publish=would-refuse: companion ${pins.squashed} is unreachable`);
  });

  it("marks a pin that only a branch holds, without refusing it", () => {
    const { code, output } = check(record(pins.branchOnly), "--mode", "publish");
    expect(code, output).toBe(0);
    expect(output).toContain(
      `pin.companion=Example/Companion@${pins.branchOnly} reachable from refs/heads/engine-candidate (branches only`,
    );
  });

  it("refuses an unreachable candidate, which a source pin clones the engine at", () => {
    const body = { ...record(pins.companion), candidate: pins.squashed };
    body.consumers[0] = entry("consumer-smoke", "Example/Companion", pins.squashed);
    const { code, output } = check(body, "--mode", "publish");
    expect(code, output).toBe(1);
    expect(output).toContain(`- candidate: Example/Companion@${pins.squashed}`);
  });

  it("does not check an optional entry, which no publish job runs", () => {
    const { code, output } = check(
      record(pins.companion, [entry("later", "Example/Companion", pins.optional, "optional")]),
      "--mode",
      "publish",
    );
    expect(code, output).toBe(0);
    expect(output).not.toContain("pin.later");
  });

  it("is unevaluated, not passed, when a repository cannot be cloned", () => {
    const { code, output } = check(
      record(pins.companion, [entry("missing", "Example/Missing", pins.companion)]),
      "--mode",
      "publish",
    );
    expect(code, output).toBe(2);
    expect(output).toContain("UNEVALUATED pins");
    expect(output).toContain("Could not clone Example/Missing");
  });

  it("rejects a malformed record before cloning anything", () => {
    const { code, output } = check({ schemaVersion: 1 }, "--mode", "publish");
    expect(code, output).toBe(1);
    expect(output).toContain("is malformed");
  });
});
