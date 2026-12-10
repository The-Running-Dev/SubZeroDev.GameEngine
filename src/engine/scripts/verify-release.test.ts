/**
 * W108.5: the release workflow's tag/version, clean-build and archive guards, exercised
 * in a non-publishing path — a correct candidate passes, and every negative case is
 * rejected through the same code the workflow runs.
 *
 * The guards are invoked as a child process rather than imported, for the same reason the
 * workflow invokes them that way: the contract under test is the exit code, and an
 * imported function cannot fail the way a called script does. Exit 1 is a rejection,
 * exit 2 is "could not be evaluated" — never a pass.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { afterAll, describe, expect, it, vi } from "vitest";

// These guards spawn git and node, and `spawnSync` blocks vitest's timer, so under a full parallel
// run on a loaded machine a hook or test outlasts the 10 s / 5 s defaults while passing alone.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 60_000 });

const SCRIPT = fileURLToPath(new URL("./verify-release.mjs", import.meta.url));
const ENGINE_ROOT = fileURLToPath(new URL("..", import.meta.url));
const MANIFEST_VERSION = (
  JSON.parse(readFileSync(resolve(ENGINE_ROOT, "package.json"), "utf8")) as { version: string }
).version;

const workspace = mkdtempSync(join(tmpdir(), "verify-release-"));
afterAll(() => rmSync(workspace, { recursive: true, force: true }));

function guard(...args: string[]): { code: number; output: string } {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
  return { code: result.status ?? -1, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

/** A minimal ustar member, so the content assertions can be exercised entry by entry. */
function tarMember(name: string, body = ""): Buffer {
  const header = Buffer.alloc(512, 0);
  header.write(name, 0, 100, "utf8");
  header.write("0000644\0", 100, 8, "utf8");
  header.write("0000000\0", 108, 8, "utf8");
  header.write("0000000\0", 116, 8, "utf8");
  header.write(`${body.length.toString(8).padStart(11, "0")}\0`, 124, 12, "utf8");
  header.write("00000000000\0", 136, 12, "utf8");
  header.write("        ", 148, 8, "utf8");
  header.write("0", 156, 1, "utf8");
  header.write("ustar\x0000", 257, 8, "utf8");
  let checksum = 0;
  for (const byte of header) checksum += byte;
  header.write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148, 8, "utf8");

  const content = Buffer.alloc(Math.ceil(body.length / 512) * 512, 0);
  content.write(body, 0, body.length, "utf8");
  return Buffer.concat([header, content]);
}

function writeArchive(fileName: string, entries: readonly string[]): string {
  const members = entries.map((entry) => tarMember(entry, `// ${entry}\n`));
  const archive = Buffer.concat([...members, Buffer.alloc(1024, 0)]);
  const path = join(workspace, fileName);
  writeFileSync(path, gzipSync(archive));
  return path;
}

const WELL_FORMED = ["package/package.json", "package/LICENSE", "package/dist/index.js", "package/dist/index.d.ts"] as const;

function digestOf(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

describe("release guards — tag and version name the same release", () => {
  it("accepts the tag that matches the manifest version", () => {
    const { code, output } = guard("tag", "--tag", `v${MANIFEST_VERSION}`);
    expect(output).toContain(`version=${MANIFEST_VERSION}`);
    expect(code).toBe(0);
  });

  it("rejects a mismatched tag", () => {
    const { code, output } = guard("tag", "--tag", "v9.9.9");
    expect(output).toContain("Tag/version mismatch");
    expect(code).toBe(1);
  });

  it("rejects a manifest whose version is not a release version", () => {
    const manifest = join(workspace, "not-a-release.json");
    writeFileSync(manifest, JSON.stringify({ name: "x", version: "next" }));
    const { code, output } = guard("tag", "--tag", "v0.11.0", "--manifest", manifest);
    expect(output).toContain("not a release version");
    expect(code).toBe(1);
  });

  it("reports a missing manifest as unevaluated rather than as a pass", () => {
    const { code } = guard("tag", "--tag", "v0.11.0", "--manifest", join(workspace, "absent.json"));
    expect(code).toBe(2);
  });
});

describe("release guards — publish is unreachable from a validation run", () => {
  it("selects publish only for a real v* tag push", () => {
    const { code, output } = guard("mode", "--event", "push", "--ref", "refs/tags/v0.11.0");
    expect(output).toContain("mode=publish");
    expect(output).toContain("tag=v0.11.0");
    expect(code).toBe(0);
  });

  it("selects validate for a manual run, even when the input is tag-shaped", () => {
    const { code, output } = guard(
      "mode",
      "--event",
      "workflow_dispatch",
      "--ref",
      "refs/heads/main",
      "--input-tag",
      "v0.11.0",
    );
    expect(output).toContain("mode=validate");
    expect(output).not.toContain("mode=publish");
    expect(code).toBe(0);
  });

  it("selects validate for a branch push to a tag-named branch", () => {
    const { code, output } = guard(
      "mode",
      "--event",
      "push",
      "--ref",
      "refs/heads/v0.11.0",
      "--input-tag",
      "v0.11.0",
    );
    expect(output).toContain("mode=validate");
    expect(code).toBe(0);
  });

  it("rejects a tag that is not shaped like a release tag", () => {
    const { code, output } = guard("mode", "--event", "push", "--ref", "refs/tags/v0.11", "--input-tag", "v0.11");
    expect(output).toContain("Not a release tag");
    expect(code).toBe(1);
  });

  it("will not validate without a tag to validate against", () => {
    const { code, output } = guard("mode", "--event", "workflow_dispatch", "--ref", "refs/heads/main");
    expect(output).toContain("No tag to validate against");
    expect(code).toBe(2);
  });
});

describe("release guards — the archive is the release", () => {
  it("accepts a well-formed archive and reports its digest", () => {
    const archive = writeArchive("good.tgz", WELL_FORMED);
    const { code, output } = guard("archive", "--archive", archive);
    expect(output).toContain(`digest=${digestOf(archive)}`);
    expect(code).toBe(0);
  });

  it("accepts the archive whose digest was recorded earlier", () => {
    const archive = writeArchive("recorded.tgz", WELL_FORMED);
    const { code } = guard("archive", "--archive", archive, "--expect", digestOf(archive));
    expect(code).toBe(0);
  });

  it("rejects an archive modified after its digest was recorded", () => {
    const archive = writeArchive("modified.tgz", WELL_FORMED);
    const recorded = digestOf(archive);
    writeFileSync(archive, gzipSync(Buffer.concat([tarMember("package/dist/index.js", "tampered\n"), Buffer.alloc(1024, 0)])));
    const { code, output } = guard("archive", "--archive", archive, "--expect", recorded);
    expect(output).toContain("Archive digest mismatch");
    expect(code).toBe(1);
  });

  it("rejects a different archive substituted for the recorded one", () => {
    const recorded = writeArchive("candidate.tgz", WELL_FORMED);
    const substitute = writeArchive("substitute.tgz", [...WELL_FORMED, "package/dist/extra.js"]);
    const { code, output } = guard("archive", "--archive", substitute, "--expect", digestOf(recorded));
    expect(output).toContain("modified, repacked or substituted");
    expect(code).toBe(1);
  });

  it("accepts a sha256: prefixed expectation, so a recorded digest can be pasted as written", () => {
    const archive = writeArchive("prefixed.tgz", WELL_FORMED);
    const { code } = guard("archive", "--archive", archive, "--expect", `sha256:${digestOf(archive)}`);
    expect(code).toBe(0);
  });

  it.each([
    ["source files", [...WELL_FORMED, "package/src/index.ts"], "contains source files under src/"],
    ["tsconfig files", [...WELL_FORMED, "package/tsconfig.json"], "contains tsconfig JSON files"],
    ["test artifacts", [...WELL_FORMED, "package/dist/index.test.js"], "contains test build artifacts"],
    ["no dist output", ["package/package.json", "package/LICENSE"], "does not contain dist output"],
    ["no LICENSE", ["package/package.json", "package/dist/index.js"], "does not contain the LICENSE"],
  ])("rejects an archive that %s", (_label, entries, reason) => {
    const archive = writeArchive(`${_label.replace(/\s+/g, "-")}.tgz`, entries);
    const { code, output } = guard("archive", "--archive", archive);
    expect(output).toContain(reason);
    expect(code).toBe(1);
  });

  it("reports a missing archive as unevaluated rather than as a pass", () => {
    const { code } = guard("archive", "--archive", join(workspace, "absent.tgz"));
    expect(code).toBe(2);
  });
});

describe("release guards — a candidate is a committed tree", () => {
  it("rejects a tracked modification in the candidate", () => {
    const repo = join(workspace, "dirty-repo");
    const git = (...args: string[]) => spawnSync("git", args, { cwd: repo, encoding: "utf8" });
    spawnSync("git", ["init", "-q", repo], { encoding: "utf8" });
    writeFileSync(join(repo, "tracked.txt"), "committed\n");
    git("config", "user.email", "guard@example.invalid");
    git("config", "user.name", "Guard");
    git("add", "tracked.txt");
    git("commit", "-qm", "seed");

    const clean = guard("clean", "--root", repo);
    expect(clean.code).toBe(0);

    writeFileSync(join(repo, "tracked.txt"), "uncommitted\n");
    const dirty = guard("clean", "--root", repo);
    expect(dirty.output).toContain("tracked modification");
    expect(dirty.code).toBe(1);
  });

  it("reports a path that is not a repository as unevaluated rather than as a pass", () => {
    const { code } = guard("clean", "--root", join(workspace, "absent-repo"));
    expect(code).toBe(2);
  });
});

/**
 * The brief's sharpest point: "the existing blanket `npm view` failure is not affirmative
 * proof that publication is possible." These cases are offline and deterministic — each
 * one is a way the check can fail to answer, and none of them may come back as a pass.
 */
describe("release guards — registry availability is not inferred from a failure", () => {
  const PACKAGE = "@the-running-dev/game-engine";

  function registryGuard(env: Record<string, string | undefined>, ...args: string[]) {
    const cleaned = { ...process.env, NODE_AUTH_TOKEN: undefined, GITHUB_TOKEN: undefined, GH_TOKEN: undefined, ...env };
    const result = spawnSync(process.execPath, [SCRIPT, "registry", "--package", PACKAGE, ...args], {
      encoding: "utf8",
      env: cleaned as NodeJS.ProcessEnv,
      // `spawnSync` blocks vitest's own timer, so a guard that hangs must be killed here to fail.
      timeout: 9_000,
    });
    return { code: result.status ?? -1, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
  }

  it("reports an absent credential as unknown, never as publishable", () => {
    const { code, output } = registryGuard({}, "--version", MANIFEST_VERSION);
    expect(output).toContain("No registry credential is available");
    expect(output).not.toContain("state=publishable");
    expect(code).toBe(2);
  });

  // Both registries below are local, so neither case waits on this machine's DNS. An
  // unresolvable host did, and a slow resolver alone was enough to time the test out (#480).
  it("reports an unreachable registry as unknown, never as publishable", () => {
    const { code, output } = registryGuard(
      { NODE_AUTH_TOKEN: "not-a-real-token" },
      "--version",
      MANIFEST_VERSION,
      "--registry",
      "http://127.0.0.1:1",
    );
    expect(output).toContain("unreachable");
    expect(output).not.toContain("state=publishable");
    expect(code).toBe(2);
  });

  it("reports a registry that never answers as unreachable, rather than waiting on it", async () => {
    // The kernel completes the handshake from the listen backlog, so the connection is accepted
    // even while `spawnSync` blocks this process — and nothing ever answers the request.
    const server = createServer(() => undefined).listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const { port } = server.address() as AddressInfo;
      const { code, output } = registryGuard(
        { NODE_AUTH_TOKEN: "not-a-real-token" },
        "--version",
        MANIFEST_VERSION,
        "--registry",
        `http://127.0.0.1:${port}`,
      );
      expect(output).toContain("unreachable");
      expect(output).toContain("no answer within");
      expect(output).not.toContain("state=publishable");
      expect(code).toBe(2);
    } finally {
      server.close();
    }
  }, 10_000); // The guard gives up after 3s; the rest is headroom for spawning node on a slow machine.

  it("refuses a package name it cannot look up", () => {
    const result = spawnSync(
      process.execPath,
      [SCRIPT, "registry", "--package", "not a package name", "--version", "0.1.0"],
      { encoding: "utf8", env: { ...process.env, NODE_AUTH_TOKEN: "not-a-real-token" } },
    );
    expect(result.stdout).toContain("Not a package name");
    expect(result.status).toBe(2);
  });
});

/**
 * S143: the release replay gate's two guards. `replay-baseline` chooses the release a
 * candidate is compared against; `replay-corpus` builds the corpus the Replay stage runs and
 * refuses, before anything replays, a baseline that would compare nothing or a candidate
 * whose corpus departs from the baseline without acknowledgement.
 *
 * Each case builds a throwaway repository, so the tags and committed trees are exactly the
 * ones the case names.
 */
const CORPUS = "src/engine/fixtures/replay";
const ACKNOWLEDGEMENTS = "src/engine/fixtures/replay-acknowledgements.json";

function replayRepository(): { root: string; git: (...args: string[]) => string } {
  const root = mkdtempSync(join(workspace, "replay-"));
  const git = (...args: string[]): string => {
    const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
    if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
    return result.stdout;
  };
  git("init", "-q");
  git("config", "user.email", "guard@example.invalid");
  git("config", "user.name", "Guard");
  git("config", "core.autocrlf", "false");
  git("commit", "-q", "--allow-empty", "-m", "root");
  return { root, git };
}

function writeTree(root: string, files: Record<string, string>): void {
  for (const [path, body] of Object.entries(files)) {
    const target = join(root, path);
    mkdirSync(resolve(target, ".."), { recursive: true });
    writeFileSync(target, body);
  }
}

function commitAndTag(repository: ReturnType<typeof replayRepository>, tag: string): void {
  repository.git("add", "-A");
  repository.git("commit", "-q", "--allow-empty", "-m", tag);
  repository.git("tag", tag);
}

function acknowledge(root: string, baseline: string, fixtures: Record<string, string> = {}): void {
  writeTree(root, { [ACKNOWLEDGEMENTS]: JSON.stringify({ baseline, fixtures }) });
}

const PAIR = (name: string, outcome = `{"status":"won","name":"${name}"}`): Record<string, string> => ({
  [`${CORPUS}/${name}.fixture.json`]: `{"fixture":"${name}"}`,
  [`${CORPUS}/${name}.outcome.json`]: outcome,
});

/** A repository whose `v1.0.0` commits two pairs, with the working tree left matching it. */
function baselineRepository(): ReturnType<typeof replayRepository> {
  const repository = replayRepository();
  writeTree(repository.root, { ...PAIR("alpha"), ...PAIR("beta") });
  commitAndTag(repository, "v1.0.0");
  acknowledge(repository.root, "v1.0.0");
  return repository;
}

function corpus(root: string, baseline = "v1.0.0"): { code: number; output: string; out: string } {
  const out = join(mkdtempSync(join(workspace, "corpus-")), "out");
  return { ...guard("replay-corpus", "--baseline", baseline, "--out", out, "--root", root), out };
}

describe("the replay baseline is the newest published release at or below the candidate", () => {
  const repository = replayRepository();
  for (const tag of ["v0.9.0", "v0.10.0", "v0.14.0", "v0.15.0", "v0.16.0-rc.1"]) {
    repository.git("tag", tag);
  }
  // v0.10.0 is tagged but was never published: a release this gate (or anything else)
  // refused. It must never become a baseline, or the next candidate replays against
  // outcomes nobody released.
  const PUBLISHED = "0.9.0,0.14.0,0.15.0,0.16.0-rc.1";

  function baseline(candidate: string, published = PUBLISHED, root = repository.root) {
    return guard("replay-baseline", "--tag", candidate, "--published", published, "--root", root);
  }

  it.for<[string, string, string]>([
    ["v0.16.0", "v0.16.0-rc.1", "none"],
    ["v0.16.0-rc.2", "v0.16.0-rc.1", "none"],
    ["v0.16.0-rc.1", "v0.16.0-rc.1", "none"],
    ["v0.15.0", "v0.15.0", "none"],
    ["v0.14.1", "v0.14.0", "none"],
    ["v0.11.0", "v0.9.0", "v0.10.0"],
    ["v0.10.0", "v0.9.0", "none"],
  ])("%s resolves %s, skipping %s", ([candidate, expected, skipped]) => {
    const { code, output } = baseline(candidate);
    expect(output).toContain(`baseline=${expected}`);
    expect(output).toContain(`unpublished_skipped=${skipped}`);
    expect(code).toBe(0);
  });

  it("never takes an unpublished tag, even the newest one below the candidate", () => {
    const { code, output } = baseline("v0.10.1");
    expect(output).toContain("baseline=v0.9.0");
    expect(output).not.toContain("baseline=v0.10.0");
    expect(code).toBe(0);
  });

  it("rejects a candidate with no published release at or below it", () => {
    const { code, output } = baseline("v0.8.0");
    expect(output).toContain("No published v* tag at or below v0.8.0");
    expect(code).toBe(1);
  });

  it("rejects when no tag at or below the candidate was ever published", () => {
    const { code, output } = baseline("v0.16.0", "");
    expect(output).toContain("No published v* tag at or below v0.16.0");
    expect(code).toBe(1);
  });

  it("rejects a repository with no tags at all, rather than comparing nothing", () => {
    const empty = replayRepository();
    const { code, output } = baseline("v1.0.0", "1.0.0", empty.root);
    expect(output).toContain("No published v* tag at or below v1.0.0");
    expect(code).toBe(1);
  });

  it("rejects a candidate that is not a release tag", () => {
    const { code, output } = baseline("release-1");
    expect(output).toContain("Not a release tag");
    expect(code).toBe(1);
  });

  it("is unevaluated, never a fallback to the newest tag, when the registry cannot be asked", () => {
    const result = spawnSync(
      process.execPath,
      [SCRIPT, "replay-baseline", "--tag", "v0.16.0", "--package", "@the-running-dev/game-engine", "--root", repository.root],
      {
        encoding: "utf8",
        env: { ...process.env, NODE_AUTH_TOKEN: undefined, GITHUB_TOKEN: undefined, GH_TOKEN: undefined } as NodeJS.ProcessEnv,
        timeout: 9_000,
      },
    );
    expect(result.stdout).toContain("No registry credential is available");
    expect(result.stdout).not.toContain("baseline=");
    expect(result.status).toBe(2);
  });

  it("is unevaluated when it is told neither where to look nor what was published", () => {
    const { code, output } = guard("replay-baseline", "--tag", "v0.16.0", "--root", repository.root);
    expect(output).toContain("--package is required");
    expect(code).toBe(2);
  });

  it("is unevaluated when it is told both", () => {
    const { code, output } = guard(
      "replay-baseline",
      "--tag",
      "v0.16.0",
      "--package",
      "@the-running-dev/game-engine",
      "--published",
      PUBLISHED,
      "--root",
      repository.root,
    );
    expect(output).toContain("not both");
    expect(code).toBe(2);
  });
});

describe("the replay corpus is the baseline's, checked against the candidate", () => {
  it("writes the baseline's bytes for every unchanged pair", () => {
    const { root } = baselineRepository();
    const { code, output, out } = corpus(root);
    expect(output).toContain("pairs=2");
    expect(output).toContain("compared=2");
    expect(output).toContain("unchanged=2");
    expect(code).toBe(0);
    expect(readdirSync(out).sort()).toEqual([
      "alpha.fixture.json",
      "alpha.outcome.json",
      "beta.fixture.json",
      "beta.outcome.json",
    ]);
    expect(readFileSync(join(out, "alpha.outcome.json"), "utf8")).toBe('{"status":"won","name":"alpha"}');
  });

  it("lists a candidate pair the baseline lacks as not in baseline, and does not replay it", () => {
    const { root } = baselineRepository();
    writeTree(root, PAIR("gamma"));
    const { code, output, out } = corpus(root);
    expect(output).toContain("not_in_baseline=gamma");
    expect(code).toBe(0);
    expect(existsSync(join(out, "gamma.fixture.json"))).toBe(false);
  });

  it("rejects a pair whose outcome the candidate changed", () => {
    const { root } = baselineRepository();
    writeTree(root, PAIR("alpha", '{"status":"lost"}'));
    const { code, output } = corpus(root);
    expect(output).toContain("alpha: the candidate's fixture or outcome bytes differ");
    expect(code).toBe(1);
  });

  it("rejects a pair the candidate dropped", () => {
    const { root } = baselineRepository();
    rmSync(join(root, CORPUS, "beta.outcome.json"));
    const { code, output } = corpus(root);
    expect(output).toContain("beta: the candidate lacks this pair");
    expect(code).toBe(1);
  });

  it("replays an acknowledged change against the candidate's own outcome, with its reason", () => {
    const { root } = baselineRepository();
    writeTree(root, PAIR("alpha", '{"status":"lost"}'));
    acknowledge(root, "v1.0.0", { alpha: "The ending moved deliberately." });
    const { code, output, out } = corpus(root);
    expect(output).toContain("acknowledged_changed=alpha");
    expect(output).toContain("reason.alpha=The ending moved deliberately.");
    expect(code).toBe(0);
    expect(readFileSync(join(out, "alpha.outcome.json"), "utf8")).toBe('{"status":"lost"}');
  });

  it("leaves an acknowledged dropped pair out of the corpus", () => {
    const { root } = baselineRepository();
    rmSync(join(root, CORPUS, "beta.fixture.json"));
    rmSync(join(root, CORPUS, "beta.outcome.json"));
    acknowledge(root, "v1.0.0", { beta: "Retired with its campaign." });
    const { code, output, out } = corpus(root);
    expect(output).toContain("acknowledged_dropped=beta");
    expect(output).toContain("compared=1");
    expect(code).toBe(0);
    expect(existsSync(join(out, "beta.fixture.json"))).toBe(false);
  });

  it("ignores an acknowledgement made against another baseline", () => {
    const { root } = baselineRepository();
    writeTree(root, PAIR("alpha", '{"status":"lost"}'));
    acknowledge(root, "v0.9.0", { alpha: "Approved against an older release." });
    const { code, output } = corpus(root);
    expect(output).toContain("alpha: the candidate's fixture or outcome bytes differ");
    expect(output).toContain("The acknowledgements name v0.9.0, not v1.0.0, so none of them count.");
    expect(code).toBe(1);
  });

  it("rejects an acknowledgement for a pair that did not change, so none outlives its change", () => {
    const { root } = baselineRepository();
    acknowledge(root, "v1.0.0", { alpha: "Left over from the last release." });
    const { code, output } = corpus(root);
    expect(output).toContain("alpha: acknowledged, but unchanged since v1.0.0");
    expect(code).toBe(1);
  });

  it("rejects an acknowledgement whose reason is empty", () => {
    const { root } = baselineRepository();
    writeTree(root, PAIR("alpha", '{"status":"lost"}'));
    acknowledge(root, "v1.0.0", { alpha: " " });
    const { code, output } = corpus(root);
    expect(output).toContain("the reason for 'alpha' is not a non-empty single-line string");
    expect(code).toBe(1);
  });

  it("rejects a baseline with no fixture directory", () => {
    const repository = replayRepository();
    writeTree(repository.root, { "README.md": "no corpus" });
    commitAndTag(repository, "v1.0.0");
    acknowledge(repository.root, "v1.0.0");
    const { code, output } = corpus(repository.root);
    expect(output).toContain(`v1.0.0 has no ${CORPUS}/`);
    expect(code).toBe(1);
  });

  it("rejects a baseline whose fixture directory yields no pair", () => {
    const repository = replayRepository();
    writeTree(repository.root, { [`${CORPUS}/alpha.fixture.json`]: '{"fixture":"alpha"}' });
    commitAndTag(repository, "v1.0.0");
    acknowledge(repository.root, "v1.0.0");
    const { code, output } = corpus(repository.root);
    expect(output).toContain("no fixture/outcome pair");
    expect(code).toBe(1);
  });

  it("cannot evaluate a baseline whose file git show cannot read", () => {
    const repository = baselineRepository();
    const blob = repository.git("rev-parse", `v1.0.0:${CORPUS}/alpha.outcome.json`).trim();
    const object = join(repository.root, ".git", "objects", blob.slice(0, 2), blob.slice(2));
    chmodSync(object, 0o666);
    rmSync(object);
    const { code, output } = corpus(repository.root);
    expect(output).toContain(`git show v1.0.0:${CORPUS}/alpha.outcome.json failed`);
    expect(code).toBe(2);
  });

  it("refuses to write into a directory that is not empty", () => {
    const { root } = baselineRepository();
    const out = mkdtempSync(join(workspace, "occupied-"));
    writeFileSync(join(out, "stray.json"), "{}");
    const { code, output } = guard("replay-corpus", "--baseline", "v1.0.0", "--out", out, "--root", root);
    expect(output).toContain("it is not empty");
    expect(code).toBe(2);
  });
});
