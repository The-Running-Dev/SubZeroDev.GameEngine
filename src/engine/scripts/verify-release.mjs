/**
 * The release guards, as one executable path both the release workflow and a local
 * validation run call (W108.5).
 *
 * Before this script the guards were inline shell in
 * `.github/workflows/release-engine-package.yml`, which meant three things:
 *
 *   1. They could only run by pushing a `v*` tag — the one action W108.6 forbids. The
 *      escaped-quote bug that failed the `v0.10.0` release run (run 33721497785, `syntax
 *      error near unexpected token '('`) was fixed blind, and has still never executed.
 *   2. Nothing bound the published archive to the inspected one. `npm publish` packs a
 *      second time; the digest the workflow had just asserted over was never re-checked.
 *   3. `npm view` failing was read as "this version is publishable". An unauthenticated,
 *      forbidden or unreachable registry fails exactly the same way, so the guard could
 *      not tell "not published yet" from "we cannot see the registry at all".
 *
 * Every subcommand here is non-publishing and side-effect-free apart from reading the
 * tree and the archive, except `replay-corpus`, which writes the corpus it builds into the
 * empty directory it is given (S143). `npm publish` is not reachable from this file.
 *
 * Usage:
 *   node scripts/verify-release.mjs mode     --event <name> --ref <git-ref> [--input-tag <tag>]
 *   node scripts/verify-release.mjs tag      --tag <vX.Y.Z> [--manifest <path>]
 *   node scripts/verify-release.mjs clean    [--root <path>] [--path <pathspec>]...
 *   node scripts/verify-release.mjs archive  --archive <path> [--expect <sha256>]
 *   node scripts/verify-release.mjs registry --package <name> --version <x.y.z> [--registry <url>]
 *   node scripts/verify-release.mjs replay-baseline --tag <vX.Y.Z> (--package <name> [--registry <url>] | --published <x.y.z,...>) [--root <path>]
 *   node scripts/verify-release.mjs replay-corpus   --baseline <vX.Y.Z> --out <dir> [--root <path>]
 *   node scripts/verify-release.mjs matrix   --record <path> [--mode validate|publish] [--tag <vX.Y.Z>]
 *                                            [--digest <sha256>] [--tagged <commit>] [--manifest <path>] [--root <path>]
 *
 * Exit codes: 0 the guard holds, 1 the guard rejects the candidate, 2 the guard could not
 * be evaluated. 2 is deliberately distinct: an unevaluated guard is not a passed guard,
 * and the release checklist records it as unavailable rather than as evidence.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";

const DEFAULT_REGISTRY = "https://npm.pkg.github.com";

/** How long `registry` waits for an answer before calling the registry unreachable. Without
 *  a bound, a registry that accepts the connection and never answers holds the guard open
 *  indefinitely (#480). It does not shorten a DNS failure: the report appears on time, but
 *  Node still waits for the operating system's lookup to give up before the process exits. */
const REGISTRY_TIMEOUT_MS = 3000;

const EXIT_OK = 0;
const EXIT_REJECTED = 1;
const EXIT_UNEVALUATED = 2;

class Rejected extends Error {}
class Unevaluated extends Error {}

const scriptDir = import.meta.dirname;
const engineRoot = resolve(scriptDir, "..");

function parseArgs(argv) {
  const options = { _: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) {
      options._.push(token);
      continue;
    }
    const name = token.slice(2);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) {
      options[name] = true;
      continue;
    }
    index += 1;
    if (name === "path") {
      options.path = [...(Array.isArray(options.path) ? options.path : []), value];
      continue;
    }
    options[name] = value;
  }
  return options;
}

function required(options, name) {
  const value = options[name];
  if (typeof value !== "string" || value.length === 0) {
    throw new Unevaluated(`--${name} is required.`);
  }
  return value;
}

/**
 * Which mode the workflow runs in. `publish` is reachable only from a real `v*` tag push;
 * every other trigger is `validate`, and a validation run must not be able to reach the
 * publish step even by passing a tag-shaped input.
 */
function commandMode(options) {
  const event = required(options, "event");
  const ref = required(options, "ref");
  const inputTag = typeof options["input-tag"] === "string" ? options["input-tag"] : "";

  const isTagPush = event === "push" && ref.startsWith("refs/tags/v");
  const mode = isTagPush ? "publish" : "validate";
  const tag = isTagPush ? ref.slice("refs/tags/".length) : inputTag;

  if (tag.length === 0) {
    throw new Unevaluated(
      "No tag to validate against. A validation run must supply --input-tag (the prospective tag, e.g. v0.11.0).",
    );
  }
  if (!/^v\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(tag)) {
    throw new Rejected(`Not a release tag: '${tag}'. Expected vMAJOR.MINOR.PATCH.`);
  }

  return { mode, tag };
}

/** The tag and the manifest version must name the same release. */
function commandTag(options) {
  const tag = required(options, "tag");
  const manifestPath =
    typeof options.manifest === "string"
      ? resolve(options.manifest)
      : resolve(engineRoot, "package.json");

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    throw new Unevaluated(`Could not read the package manifest at ${manifestPath}: ${error.message}`);
  }

  const version = manifest.version;
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Rejected(`The manifest version is not a release version: ${JSON.stringify(version)}`);
  }
  if (`v${version}` !== tag) {
    throw new Rejected(
      `Tag/version mismatch: tag '${tag}' does not name manifest version '${version}' (expected tag 'v${version}').`,
    );
  }

  return { tag, version, name: manifest.name };
}

/**
 * A candidate is the committed tree, not the working tree. Any tracked modification means
 * the archive would carry bytes no commit records, so the recorded candidate SHA would not
 * identify what was actually packed.
 */
function commandClean(options) {
  const root = typeof options.root === "string" ? resolve(options.root) : resolve(engineRoot, "..", "..");
  const pathspecs = Array.isArray(options.path) ? options.path : [];

  let output;
  try {
    output = execFileSync(
      "git",
      ["status", "--porcelain", "--untracked-files=no", ...(pathspecs.length > 0 ? ["--", ...pathspecs] : [])],
      { cwd: root, encoding: "utf8" },
    );
  } catch (error) {
    throw new Unevaluated(`Could not read the git status of ${root}: ${error.message}`);
  }

  const dirty = output.split("\n").filter((line) => line.trim().length > 0);
  if (dirty.length > 0) {
    throw new Rejected(
      `The candidate tree has ${dirty.length} tracked modification(s); a release packs a committed tree:\n${dirty.join("\n")}`,
    );
  }

  let head;
  try {
    head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  } catch (error) {
    throw new Unevaluated(`Could not read HEAD of ${root}: ${error.message}`);
  }

  return { root, head };
}

/**
 * Tar entry names, without shelling out to `tar`. MSYS `tar` on Windows reads a `D:\…`
 * argument as an scp host and fails on content it never opened, which is how the W107
 * report ended up asserting the archive contents by hand. Parsing the 512-byte headers
 * here is both portable and exact.
 */
function tarEntryNames(archiveBytes) {
  const bytes = gunzipSync(archiveBytes);
  const names = [];
  let offset = 0;
  let longName = null;

  while (offset + 512 <= bytes.length) {
    const header = bytes.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;

    const rawName = header.subarray(0, 100).toString("utf8").replace(/\0.*$/, "");
    const prefix = header.subarray(345, 500).toString("utf8").replace(/\0.*$/, "");
    const sizeField = header.subarray(124, 136).toString("utf8").replace(/\0.*$/, "").trim();
    const size = Number.parseInt(sizeField, 8) || 0;
    const typeFlag = String.fromCharCode(header[156]);
    const dataStart = offset + 512;
    const dataEnd = dataStart + size;

    if (typeFlag === "L") {
      // GNU long name: the real name is this entry's body, and it describes the next one.
      longName = bytes.subarray(dataStart, dataEnd).toString("utf8").replace(/\0.*$/, "");
    } else {
      const name = longName ?? (prefix.length > 0 ? `${prefix}/${rawName}` : rawName);
      longName = null;
      if (name.length > 0) names.push(name);
    }

    offset = dataStart + Math.ceil(size / 512) * 512;
  }

  return names;
}

/**
 * The archive is the release. Its digest is the candidate's identity, and the four content
 * rules are the same ones the workflow asserted inline.
 */
function commandArchive(options) {
  const archivePath = resolve(required(options, "archive"));

  let bytes;
  try {
    bytes = readFileSync(archivePath);
  } catch (error) {
    throw new Unevaluated(`Could not read the archive at ${archivePath}: ${error.message}`);
  }

  const digest = createHash("sha256").update(bytes).digest("hex");

  if (typeof options.expect === "string") {
    const expected = options.expect.replace(/^sha256:/, "").toLowerCase();
    if (digest !== expected) {
      throw new Rejected(
        `Archive digest mismatch: ${archivePath} is sha256 ${digest}, expected ${expected}. The archive was modified, repacked or substituted.`,
      );
    }
  }

  let names;
  try {
    names = tarEntryNames(bytes);
  } catch (error) {
    throw new Unevaluated(`Could not read the archive contents of ${archivePath}: ${error.message}`);
  }

  const failures = [];
  if (names.some((name) => /(^|\/)src\//.test(name))) failures.push("contains source files under src/");
  if (names.some((name) => /(^|\/)tsconfig[^/]*\.json$/.test(name))) failures.push("contains tsconfig JSON files");
  if (names.some((name) => /\.test\.(js|mjs|cjs|ts|d\.ts|js\.map|mjs\.map|ts\.map)$/.test(name)))
    failures.push("contains test build artifacts");
  if (!names.some((name) => name.startsWith("package/dist/"))) failures.push("does not contain dist output");
  if (!names.includes("package/LICENSE")) failures.push("does not contain the LICENSE");

  if (failures.length > 0) {
    throw new Rejected(`Archive ${archivePath} ${failures.join("; ")}.`);
  }

  return { archive: archivePath, digest, entries: names.length };
}

/**
 * Whether this version is already published — and, when that cannot be determined, saying
 * so rather than reading the failure as a free pass. `npm view` exits non-zero for a
 * version that does not exist, for an unauthenticated request, for a forbidden one and for
 * an unreachable registry; only the first is evidence that publication is possible.
 */
async function commandRegistry(options) {
  const name = required(options, "package");
  const version = required(options, "version");
  const registry = registryUrl(options);
  const spec = `${name}@${version}`;

  const published = await fetchPublishedVersions(name, registry, spec, "publishability");
  if (published === undefined) {
    return {
      spec,
      registry,
      state: "publishable",
      detail: "The registry answered 404: no such package yet, so this version is not taken.",
    };
  }
  if (published.includes(version)) {
    throw new Rejected(
      `${spec} is already published to ${registry}. A published version is never overwritten or reused.`,
    );
  }

  return {
    spec,
    registry,
    state: "publishable",
    detail: `The registry answered with ${published.length} published version(s); ${version} is not among them.`,
  };
}

function registryUrl(options) {
  return (typeof options.registry === "string" ? options.registry : DEFAULT_REGISTRY).replace(/\/+$/, "");
}

/**
 * Every version `registry` reports as published for `name`, or `undefined` when it answers
 * 404 (no such package yet). Any answer that is not one of those is unevaluated: `what` names
 * the property that is therefore unknown, so each caller's refusal reads in its own terms.
 */
async function fetchPublishedVersions(name, registry, spec, what) {
  if (!/^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name)) {
    throw new Unevaluated(`Not a package name this guard will look up: ${JSON.stringify(name)}`);
  }

  // This asks the *scoped* registry directly rather than shelling out to `npm view`. The
  // shell-out read the ambient registry configuration, so on a maintainer's machine it
  // asked registry.npmjs.org, got a 404 for a package that only exists on GitHub Packages,
  // and reported an already-published version as publishable. The registry a release
  // publishes to is the only one whose answer means anything here.
  const token = process.env.NODE_AUTH_TOKEN ?? process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? "";
  if (token.length === 0) {
    throw new Unevaluated(
      `No registry credential is available (NODE_AUTH_TOKEN/GITHUB_TOKEN/GH_TOKEN), so ${registry} was never asked about ${spec}. The ${what} is unknown, not proven.`,
    );
  }

  const url = `${registry}/${name.replace("/", "%2f")}`;
  let response;
  try {
    response = await fetch(url, {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      signal: AbortSignal.timeout(REGISTRY_TIMEOUT_MS),
    });
  } catch (error) {
    const reason = error.name === "TimeoutError" ? `no answer within ${REGISTRY_TIMEOUT_MS}ms` : error.message;
    throw new Unevaluated(
      `${registry} was unreachable while checking ${spec}, so the ${what} is unknown, not proven: ${reason}`,
    );
  }

  if (response.status === 401) {
    throw new Unevaluated(
      `${registry} rejected the credential (401) while checking ${spec}, so the ${what} is unknown, not proven.`,
    );
  }
  if (response.status === 403) {
    throw new Unevaluated(
      `${registry} refused the request (403) while checking ${spec}, so the ${what} is unknown, not proven.`,
    );
  }
  if (response.status === 404) return undefined;
  if (!response.ok) {
    throw new Unevaluated(`${registry} answered ${response.status} while checking ${spec}; treat the ${what} as unknown.`);
  }

  let packument;
  try {
    packument = await response.json();
  } catch (error) {
    throw new Unevaluated(`${registry} answered 200 with a body this guard could not read: ${error.message}`);
  }

  return Object.keys(packument?.versions ?? {});
}

const VERSION_TAG = /^v(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

function parseVersionTag(tag) {
  const match = VERSION_TAG.exec(tag);
  if (match === null) return undefined;
  return {
    tag,
    core: [match[1], match[2], match[3]].map(Number),
    pre: match[4] === undefined ? [] : match[4].split("."),
  };
}

/** Semantic-version precedence: numeric cores, then a prerelease sorting below its release,
 *  then prerelease identifiers field by field (numeric below alphanumeric). Sorting tags by
 *  name would put v0.9.0 above v0.10.0. */
function compareVersions(a, b) {
  for (let index = 0; index < 3; index += 1) {
    if (a.core[index] !== b.core[index]) return a.core[index] < b.core[index] ? -1 : 1;
  }
  if (a.pre.length === 0 && b.pre.length === 0) return 0;
  if (a.pre.length === 0) return 1;
  if (b.pre.length === 0) return -1;
  for (let index = 0; index < Math.max(a.pre.length, b.pre.length); index += 1) {
    const left = a.pre[index];
    const right = b.pre[index];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    if (left === right) continue;
    const leftNumeric = /^\d+$/.test(left);
    const rightNumeric = /^\d+$/.test(right);
    if (leftNumeric && rightNumeric) return Number(left) < Number(right) ? -1 : 1;
    if (leftNumeric) return -1;
    if (rightNumeric) return 1;
    return left < right ? -1 : 1;
  }
  return 0;
}

function repositoryRoot(options) {
  return typeof options.root === "string" ? resolve(options.root) : resolve(engineRoot, "..", "..");
}

/**
 * The release the candidate is compared against: the newest `v*` tag at or below it in
 * version order whose version the registry reports as published (S143.2). Having none is a
 * rejection, not a skip. Before S143 the oracle printed "nothing to compare yet" and exited
 * 0, so a gate that compared nothing passed.
 *
 * Published, not merely tagged: a tag whose release failed — this gate refusing it, say —
 * stays in the repository, and the next candidate would otherwise replay against outcomes
 * that were never released and so never checked. `v0.10.0` is such a tag today. At or
 * below, not strictly below: a validation run names the version already released, and the
 * comparison it should preview is the next release's, against that same release.
 *
 * `--package` asks the registry, and an unanswered registry is unevaluated (exit 2), never
 * a fallback to the newest tag. `--published` states the set instead, for the Negatives
 * stage's temporary baselines and for tests.
 */
async function commandReplayBaseline(options) {
  const tag = required(options, "tag");
  const candidate = parseVersionTag(tag);
  if (candidate === undefined) {
    throw new Rejected(`Not a release tag: '${tag}'. Expected vMAJOR.MINOR.PATCH.`);
  }
  const root = repositoryRoot(options);

  let published;
  let source;
  if (typeof options.published === "string") {
    if (options.package !== undefined) {
      throw new Unevaluated("Pass --package or --published, not both.");
    }
    published = options.published.split(",").map((version) => version.trim()).filter((version) => version.length > 0);
    source = "--published";
  } else if (options.published !== undefined) {
    throw new Unevaluated("--published needs a comma-separated list of versions.");
  } else {
    const name = required(options, "package");
    const registry = registryUrl(options);
    published = (await fetchPublishedVersions(name, registry, `${name} below ${tag}`, "replay baseline")) ?? [];
    source = registry;
  }
  const isPublished = new Set(published);

  let output;
  try {
    output = execFileSync("git", ["tag", "--list", "v*"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    throw new Unevaluated(`Could not list the tags of ${root}: ${error.message}`);
  }

  const atOrBelow = output
    .split("\n")
    .map((line) => parseVersionTag(line.trim()))
    .filter((version) => version !== undefined && compareVersions(version, candidate) <= 0)
    .sort((a, b) => compareVersions(b, a));
  const baseline = atOrBelow.find((version) => isPublished.has(version.tag.slice(1)));

  if (baseline === undefined) {
    throw new Rejected(
      `No published v* tag at or below ${tag} (${atOrBelow.length} tag(s) at or below it, ${published.length} published version(s) from ${source}): there is no earlier release to replay against, so the replay gate cannot run. Fetch every tag (fetch-depth: 0, fetch-tags: true) before this stage.`,
    );
  }

  // Tags passed over between the baseline and the candidate, reported so a skipped release
  // is visible in the job summary rather than silent. The candidate's own tag is not one.
  const skipped = atOrBelow
    .filter((version) => compareVersions(version, baseline) > 0 && version.tag !== tag)
    .map((version) => version.tag);

  return { candidate: tag, baseline: baseline.tag, unpublished_skipped: skipped.length === 0 ? "none" : skipped.join(",") };
}

const CORPUS_PATH = "src/engine/fixtures/replay";
const ACKNOWLEDGEMENTS_PATH = "src/engine/fixtures/replay-acknowledgements.json";
const CORPUS_FILE = /^(.+)\.(fixture|outcome)\.json$/;

function readAcknowledgements(path) {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Rejected(
      `Could not read the replay acknowledgements at ${path}: ${error.message}. The file is required; with nothing to acknowledge it is { "baseline": "<tag>", "fixtures": {} }.`,
    );
  }
  const problems = [];
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    problems.push("it is not a JSON object");
  } else {
    if (typeof parsed.baseline !== "string" || parseVersionTag(parsed.baseline) === undefined) {
      problems.push("'baseline' is not a v* release tag");
    }
    const fixtures = parsed.fixtures;
    if (typeof fixtures !== "object" || fixtures === null || Array.isArray(fixtures)) {
      problems.push("'fixtures' is not an object of fixture name to reason");
    } else {
      for (const [name, reason] of Object.entries(fixtures)) {
        if (typeof reason !== "string" || reason.trim().length === 0 || /[\r\n]/.test(reason)) {
          problems.push(`the reason for '${name}' is not a non-empty single-line string`);
        }
      }
    }
  }
  if (problems.length > 0) {
    throw new Rejected(`The replay acknowledgements at ${path} are malformed: ${problems.join("; ")}.`);
  }
  return { baseline: parsed.baseline, fixtures: parsed.fixtures };
}

function readCandidate(path) {
  return existsSync(path) ? readFileSync(path) : undefined;
}

/**
 * Builds the corpus the Replay stage runs: every fixture/outcome pair the baseline release
 * committed, read byte for byte with `git show`, and checked against the candidate's own
 * copy before anything is replayed (S143.3, S143.5).
 *
 * A pair whose bytes the candidate changed, or a pair the candidate dropped, rejects the
 * candidate unless `replay-acknowledgements.json` names it against this exact baseline. An
 * acknowledged pair the candidate still holds is replayed against the candidate's outcome;
 * an acknowledged dropped pair is left out. An acknowledgement for a pair that did not change
 * rejects too, so no approval outlives the change it approved.
 *
 * Writes the corpus into `--out`, which must be empty or absent. This is the one subcommand
 * that writes anything, and it writes only there.
 */
function commandReplayCorpus(options) {
  const baseline = required(options, "baseline");
  const out = resolve(required(options, "out"));
  const root = repositoryRoot(options);

  let listing;
  try {
    listing = execFileSync("git", ["ls-tree", "-r", "--name-only", baseline, "--", `${CORPUS_PATH}/`], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    throw new Unevaluated(`Could not list ${CORPUS_PATH}/ at ${baseline}: ${error.message}`);
  }

  const files = listing
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith(`${CORPUS_PATH}/`));
  if (files.length === 0) {
    throw new Rejected(
      `${baseline} has no ${CORPUS_PATH}/: the baseline holds no replay corpus, so there is nothing to compare and the gate refuses rather than passing.`,
    );
  }

  const kinds = new Map();
  for (const file of files) {
    const leaf = file.slice(CORPUS_PATH.length + 1);
    const match = leaf.includes("/") ? null : CORPUS_FILE.exec(leaf);
    if (match === null) continue;
    const entry = kinds.get(match[1]) ?? new Set();
    entry.add(match[2]);
    kinds.set(match[1], entry);
  }
  const pairs = [...kinds.entries()]
    .filter(([, members]) => members.has("fixture") && members.has("outcome"))
    .map(([name]) => name)
    .sort();
  if (pairs.length === 0) {
    throw new Rejected(
      `${baseline}'s ${CORPUS_PATH}/ holds ${files.length} file(s) and no fixture/outcome pair: there is nothing to compare, and the gate refuses rather than passing.`,
    );
  }

  const show = (path) => {
    try {
      return execFileSync("git", ["show", `${baseline}:${path}`], {
        cwd: root,
        encoding: "buffer",
        maxBuffer: 512 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (error) {
      throw new Unevaluated(`git show ${baseline}:${path} failed, so the baseline could not be read: ${error.message}`);
    }
  };

  const candidateDir = join(root, CORPUS_PATH);
  const acknowledgements = readAcknowledgements(join(root, ACKNOWLEDGEMENTS_PATH));
  const counted = acknowledgements.baseline === baseline;
  const acknowledged = counted ? acknowledgements.fixtures : {};

  const classified = pairs.map((name) => {
    const baselineFixture = show(`${CORPUS_PATH}/${name}.fixture.json`);
    const baselineOutcome = show(`${CORPUS_PATH}/${name}.outcome.json`);
    const candidateFixture = readCandidate(join(candidateDir, `${name}.fixture.json`));
    const candidateOutcome = readCandidate(join(candidateDir, `${name}.outcome.json`));
    const state =
      candidateFixture === undefined || candidateOutcome === undefined
        ? "missing"
        : candidateFixture.equals(baselineFixture) && candidateOutcome.equals(baselineOutcome)
          ? "unchanged"
          : "changed";
    return { name, state, baselineFixture, baselineOutcome, candidateFixture, candidateOutcome };
  });

  const failures = [];
  for (const { name, state } of classified) {
    if (state !== "unchanged" && !Object.hasOwn(acknowledged, name)) {
      failures.push(
        `${name}: ${state === "missing" ? "the candidate lacks this pair" : "the candidate's fixture or outcome bytes differ"} and no acknowledgement against ${baseline} names it`,
      );
    }
  }
  for (const name of Object.keys(acknowledged)) {
    const pair = classified.find((entry) => entry.name === name);
    if (pair === undefined) {
      failures.push(`${name}: acknowledged, but ${baseline} holds no such pair (a stale acknowledgement)`);
    } else if (pair.state === "unchanged") {
      failures.push(`${name}: acknowledged, but unchanged since ${baseline} (a stale acknowledgement)`);
    }
  }
  if (failures.length > 0) {
    const ignored = counted
      ? ""
      : `\nThe acknowledgements name ${acknowledgements.baseline}, not ${baseline}, so none of them count.`;
    throw new Rejected(
      `The candidate's replay corpus departs from ${baseline} without acknowledgement:\n${failures.map((line) => `- ${line}`).join("\n")}${ignored}\nRestore each pair, or name it in ${ACKNOWLEDGEMENTS_PATH} against ${baseline} with a reason.`,
    );
  }

  if (existsSync(out) && readdirSync(out).length > 0) {
    throw new Unevaluated(`Refusing to write the replay corpus into ${out}: it is not empty.`);
  }
  mkdirSync(out, { recursive: true });
  let written = 0;
  for (const pair of classified) {
    if (pair.state === "missing") continue;
    const useCandidate = pair.state === "changed";
    writeFileSync(join(out, `${pair.name}.fixture.json`), useCandidate ? pair.candidateFixture : pair.baselineFixture);
    writeFileSync(join(out, `${pair.name}.outcome.json`), useCandidate ? pair.candidateOutcome : pair.baselineOutcome);
    written += 1;
  }

  const baselineNames = new Set(pairs);
  const notInBaseline = existsSync(candidateDir)
    ? readdirSync(candidateDir)
        .map((leaf) => /^(.+)\.fixture\.json$/.exec(leaf)?.[1])
        .filter((name) => name !== undefined && !baselineNames.has(name))
        .sort()
    : [];

  const names = (state) => classified.filter((pair) => pair.state === state).map((pair) => pair.name);
  return {
    baseline,
    out,
    pairs: pairs.length,
    compared: written,
    unchanged: names("unchanged").length,
    acknowledged_changed: names("changed").join(","),
    acknowledged_dropped: names("missing").join(","),
    acknowledgements: counted
      ? `counted (names ${baseline})`
      : `ignored (names ${acknowledgements.baseline}, not ${baseline})`,
    not_in_baseline: notInBaseline.join(","),
    ...Object.fromEntries(
      classified
        .filter((pair) => pair.state !== "unchanged")
        .map((pair) => [`reason.${pair.name}`, acknowledged[pair.name]]),
    ),
  };
}

/** The consumer-matrix record format this guard reads (S152.1). A record naming any other
 *  version is refused rather than read by guesswork. */
const MATRIX_SCHEMA_VERSION = 1;
const MATRIX_FIELDS = ["schemaVersion", "package", "version", "candidate", "archiveSha256", "consumers"];
const CONSUMER_FIELDS = ["id", "repository", "commit", "requirement", "reason", "commands", "mode"];
const CONSUMER_REQUIREMENTS = ["required", "optional"];
const CONSUMPTION_MODES = ["archive", "source-pin"];
/** The engine's own packed consumer, which every record names first (S152.1). */
const ENGINE_CONSUMER_ID = "consumer-smoke";

const isCommitSha = (value) => typeof value === "string" && /^[0-9a-f]{40}$/.test(value);
const isDigest = (value) => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
const isLine = (value) => typeof value === "string" && value.trim().length > 0 && !/[\r\n]/.test(value);

/**
 * Every structural problem in a consumer-matrix record, in the order a reader meets them.
 * Collected rather than thrown one at a time, so a malformed record is fixed in one pass —
 * the same choice `readAcknowledgements` makes.
 */
function matrixProblems(record) {
  if (record === null || typeof record !== "object" || Array.isArray(record)) {
    return ["the record is not a JSON object"];
  }
  const problems = [];
  const missing = (where, field) => problems.push(`${where}: missing field '${field}'`);

  for (const field of Object.keys(record)) {
    if (!MATRIX_FIELDS.includes(field)) problems.push(`record: unknown field '${field}'`);
  }
  for (const field of MATRIX_FIELDS) {
    if (!Object.hasOwn(record, field)) missing("record", field);
  }

  if (Object.hasOwn(record, "schemaVersion") && record.schemaVersion !== MATRIX_SCHEMA_VERSION) {
    problems.push(
      `record: schemaVersion ${JSON.stringify(record.schemaVersion)} is not one this guard reads (expected ${MATRIX_SCHEMA_VERSION})`,
    );
  }
  if (Object.hasOwn(record, "package") && !isLine(record.package)) {
    problems.push("record: package must be a non-empty single-line string");
  }
  if (
    Object.hasOwn(record, "version") &&
    (typeof record.version !== "string" || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(record.version))
  ) {
    problems.push(`record: version ${JSON.stringify(record.version)} is not a release version`);
  }
  if (Object.hasOwn(record, "candidate") && !isCommitSha(record.candidate)) {
    problems.push(
      `record: candidate ${JSON.stringify(record.candidate)} is not a full commit SHA (40 lowercase hexadecimal characters)`,
    );
  }
  if (Object.hasOwn(record, "archiveSha256") && !isDigest(record.archiveSha256)) {
    problems.push(
      `record: archiveSha256 ${JSON.stringify(record.archiveSha256)} is not a SHA-256 digest (64 lowercase hexadecimal characters)`,
    );
  }

  if (!Object.hasOwn(record, "consumers")) return problems;
  if (!Array.isArray(record.consumers) || record.consumers.length === 0) {
    problems.push("record: consumers must be a non-empty list");
    return problems;
  }

  const seen = new Set();
  record.consumers.forEach((consumer, index) => {
    if (consumer === null || typeof consumer !== "object" || Array.isArray(consumer)) {
      problems.push(`consumers[${index}]: not a JSON object`);
      return;
    }
    const where = isLine(consumer.id) ? `consumers[${index}] '${consumer.id}'` : `consumers[${index}]`;

    for (const field of Object.keys(consumer)) {
      if (!CONSUMER_FIELDS.includes(field)) problems.push(`${where}: unknown field '${field}'`);
    }
    // An optional entry's missing reason is named for what it is, below, not as a bare field.
    for (const field of CONSUMER_FIELDS) {
      if (Object.hasOwn(consumer, field)) continue;
      if (field === "reason" && consumer.requirement === "optional") continue;
      missing(where, field);
    }

    if (Object.hasOwn(consumer, "id")) {
      if (!isLine(consumer.id)) {
        problems.push(`${where}: id must be a non-empty single-line string`);
      } else if (seen.has(consumer.id)) {
        problems.push(`${where}: duplicate id '${consumer.id}'`);
      } else {
        seen.add(consumer.id);
      }
    }
    if (
      Object.hasOwn(consumer, "repository") &&
      (typeof consumer.repository !== "string" || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(consumer.repository))
    ) {
      problems.push(`${where}: repository ${JSON.stringify(consumer.repository)} is not an owner/name repository`);
    }
    if (Object.hasOwn(consumer, "commit") && !isCommitSha(consumer.commit)) {
      problems.push(
        `${where}: commit ${JSON.stringify(consumer.commit)} is not a full commit SHA (40 lowercase hexadecimal characters)`,
      );
    }
    if (Object.hasOwn(consumer, "requirement") && !CONSUMER_REQUIREMENTS.includes(consumer.requirement)) {
      problems.push(
        `${where}: requirement ${JSON.stringify(consumer.requirement)} is not one of ${CONSUMER_REQUIREMENTS.join(", ")}`,
      );
    }
    if (consumer.requirement === "optional" && !isLine(consumer.reason)) {
      problems.push(`${where}: an optional entry has no reason; it must say why its failure does not block the release`);
    } else if (Object.hasOwn(consumer, "reason") && !isLine(consumer.reason)) {
      problems.push(`${where}: reason must be a non-empty single-line string`);
    }
    if (Object.hasOwn(consumer, "commands")) {
      if (!Array.isArray(consumer.commands) || consumer.commands.length === 0) {
        problems.push(`${where}: has no commands`);
      } else {
        consumer.commands.forEach((command, at) => {
          if (!isLine(command)) problems.push(`${where}: commands[${at}] must be a non-empty single-line string`);
        });
      }
    }
    if (Object.hasOwn(consumer, "mode") && !CONSUMPTION_MODES.includes(consumer.mode)) {
      problems.push(
        `${where}: unknown consumption mode ${JSON.stringify(consumer.mode)} (expected one of ${CONSUMPTION_MODES.join(", ")})`,
      );
    }
  });

  const [first] = record.consumers;
  if (
    first !== null &&
    typeof first === "object" &&
    !(first.id === ENGINE_CONSUMER_ID && first.requirement === "required" && first.mode === "archive")
  ) {
    problems.push(
      `consumers[0]: the first entry must be the engine's own packed consumer ('${ENGINE_CONSUMER_ID}', required, mode archive)`,
    );
  }

  return problems;
}

/** The `src/engine` tree object at `commit` — the candidate's identity, independent of which
 *  commit carries it. */
function engineTree(root, commit) {
  try {
    return execFileSync("git", ["rev-parse", "--verify", "--quiet", `${commit}:src/engine`], {
      cwd: root,
      encoding: "utf8",
    }).trim();
  } catch (error) {
    throw new Unevaluated(`Could not resolve ${commit}:src/engine in ${root}: ${error.message.split("\n")[0]}`);
  }
}

/**
 * The consumer-matrix record (S152): one engine version bound to its candidate commit, its
 * archive digest and the consumer revisions it is proven against.
 *
 * A malformed record is rejected in either mode. A record for a version other than the
 * manifest's is *not prepared*: a validation run reports it and passes, because the first
 * validation run of a new candidate is what produces the digest the record needs; a publish
 * run refuses it. A prepared record is then checked against the tag, the packed archive and
 * the tagged commit's `src/engine` tree. A publish run refuses on any disagreement; a
 * validation run reports what a publish would refuse and passes, so a merged candidate does
 * not fail every later pull request until the next release prepares its record.
 */
function commandMatrix(options) {
  const recordPath = resolve(required(options, "record"));
  const mode = typeof options.mode === "string" ? options.mode : "validate";
  if (mode !== "validate" && mode !== "publish") {
    throw new Unevaluated(`--mode must be validate or publish, not ${JSON.stringify(mode)}.`);
  }
  const root = repositoryRoot(options);
  const manifestPath =
    typeof options.manifest === "string" ? resolve(options.manifest) : resolve(engineRoot, "package.json");

  let text;
  try {
    text = readFileSync(recordPath, "utf8");
  } catch (error) {
    throw new Unevaluated(`Could not read the consumer-matrix record at ${recordPath}: ${error.message}`);
  }
  let record;
  try {
    record = JSON.parse(text);
  } catch (error) {
    throw new Rejected(`The consumer-matrix record ${recordPath} is not valid JSON: ${error.message}`);
  }
  const problems = matrixProblems(record);
  if (problems.length > 0) {
    throw new Rejected(
      `The consumer-matrix record ${recordPath} is malformed (${problems.length} problem(s)):\n${problems.map((line) => `- ${line}`).join("\n")}`,
    );
  }

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    throw new Unevaluated(`Could not read the package manifest at ${manifestPath}: ${error.message}`);
  }

  const requiredCount = record.consumers.filter((consumer) => consumer.requirement === "required").length;
  const summary = {
    record: recordPath,
    mode,
    version: record.version,
    candidate: record.candidate,
    archive_sha256: record.archiveSha256,
    consumers: record.consumers.length,
    required: requiredCount,
    optional: record.consumers.length - requiredCount,
  };

  if (record.version !== manifest.version) {
    const detail = `The record names ${record.version}; the manifest is ${manifest.version}. It is not prepared for this candidate.`;
    if (mode === "publish") {
      throw new Rejected(`${detail} A publish run needs a record for the version it publishes.`);
    }
    return { ...summary, state: "not-prepared", detail };
  }

  const refusals = [];
  if (record.package !== manifest.name) {
    refusals.push(`the record names package '${record.package}', the manifest '${manifest.name}'`);
  }

  const tag = typeof options.tag === "string" ? options.tag : undefined;
  if (tag === undefined) {
    if (mode === "publish") throw new Unevaluated("--tag is required in publish mode.");
  } else if (tag !== `v${record.version}`) {
    refusals.push(`the tag '${tag}' does not name the record's version ${record.version}`);
  }

  const digest = typeof options.digest === "string" ? options.digest.replace(/^sha256:/, "").toLowerCase() : undefined;
  if (digest === undefined) {
    if (mode === "publish") throw new Unevaluated("--digest is required in publish mode.");
  } else if (digest !== record.archiveSha256) {
    refusals.push(`the packed archive is sha256 ${digest}; the record names ${record.archiveSha256}`);
  }

  const tagged = typeof options.tagged === "string" ? options.tagged : "HEAD";
  const taggedTree = engineTree(root, tagged);
  const candidateTree = engineTree(root, record.candidate);
  if (taggedTree !== candidateTree) {
    refusals.push(
      `src/engine at ${tagged} is tree ${taggedTree}; at the record's candidate ${record.candidate} it is ${candidateTree}`,
    );
  }

  if (refusals.length > 0 && mode === "publish") {
    throw new Rejected(
      `The consumer-matrix record does not describe this publication:\n${refusals.map((line) => `- ${line}`).join("\n")}`,
    );
  }

  return {
    ...summary,
    state: "prepared",
    tagged,
    engine_tree: taggedTree,
    publish: refusals.length === 0 ? "would-proceed" : `would-refuse: ${refusals.join("; ")}`,
  };
}

const commands = {
  mode: commandMode,
  tag: commandTag,
  clean: commandClean,
  archive: commandArchive,
  registry: commandRegistry,
  "replay-baseline": commandReplayBaseline,
  "replay-corpus": commandReplayCorpus,
  matrix: commandMatrix,
};

async function run(argv) {
  const [name, ...rest] = argv;
  const command = commands[name ?? ""];
  if (command === undefined) {
    return {
      code: EXIT_UNEVALUATED,
      lines: [`Unknown subcommand ${JSON.stringify(name ?? "")}. Expected one of: ${Object.keys(commands).join(", ")}.`],
    };
  }

  try {
    const result = await command(parseArgs(rest));
    return {
      code: EXIT_OK,
      lines: [`OK ${name}`, ...Object.entries(result).map(([key, value]) => `${key}=${value}`)],
    };
  } catch (error) {
    if (error instanceof Rejected) return { code: EXIT_REJECTED, lines: [`REJECTED ${name}`, error.message] };
    if (error instanceof Unevaluated) return { code: EXIT_UNEVALUATED, lines: [`UNEVALUATED ${name}`, error.message] };
    throw error;
  }
}

const { code, lines } = await run(process.argv.slice(2));
for (const line of lines) process.stdout.write(`${line}\n`);
process.exitCode = code;
