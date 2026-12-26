/**
 * The local data directory's identity and its two ways of publishing a file (design 18 §5 step 4,
 * §8; contract 04 §13.4).
 *
 * - **Identity.** `layout.json` is `{ layoutVersion: 1, directoryId }`, written once. It is created
 *   only in a directory holding none of `holder.json`, `epochs/`, `saves/` or `profiles/`: a
 *   directory with data but no identity is refused, never given a new one, because the lock is
 *   keyed by the identity and a second one would key a second lock.
 * - **Write-once** publication links a complete temp file to the target no-clobber, so of two
 *   racing writers one wins and the other reads the winner's file.
 * - **Replaceable** publication renames a complete temp file over the target.
 * - **Nothing below the root is a link.** Every entry this host opens is checked with `lstat`
 *   before it is opened; a symbolic link or junction is refused, not followed.
 *
 * Every refusal is a sentence for stderr; the caller exits 3.
 */

import { randomBytes } from "node:crypto";
import { closeSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, unlinkSync, writeSync } from "node:fs";
import { dirname, join } from "node:path";

export const LAYOUT_FILE = "layout.json";
export const HOLDER_FILE = "holder.json";
const TMP_DIR = "tmp";
/** What makes a directory "hold data": any of these, present without a `layout.json`. */
const DATA_ENTRIES = [HOLDER_FILE, "epochs", "saves", "profiles"] as const;
/** Every top-level entry this host opens or will open. None may be a link. */
const OWN_ENTRIES = [LAYOUT_FILE, HOLDER_FILE, TMP_DIR, "epochs", "saves", "profiles"] as const;

export interface LocalLayout {
  readonly layoutVersion: 1;
  readonly directoryId: string;
}

export type Checked<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: string };

function refuse<T>(reason: string): Checked<T> {
  return { ok: false, reason };
}

function codeOf(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : undefined;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** `count` random bytes as lowercase hex. */
export function randomHex(count = 16): string {
  return randomBytes(count).toString("hex");
}

type EntryKind = "absent" | "link" | "present";

/** What `name` is directly under `root`, without following it. */
function entryKind(root: string, name: string): EntryKind {
  try {
    return lstatSync(join(root, name)).isSymbolicLink() ? "link" : "present";
  } catch (error) {
    if (codeOf(error) === "ENOENT") return "absent";
    throw error;
  }
}

/** 18 §8, *nothing escapes the root*: the first of this host's entries that is a link, if any. */
export function linkBelowRoot(root: string): string | undefined {
  return OWN_ENTRIES.find((name) => entryKind(root, name) === "link");
}

/** Writes `bytes` to a fresh file under `tmp/`, flushed, and returns its path. */
function writeTemp(root: string, bytes: string): string {
  mkdirSync(join(root, TMP_DIR), { recursive: true });
  const path = join(root, TMP_DIR, `${randomHex()}.tmp`);
  const fd = openSync(path, "wx");
  try {
    writeSync(fd, bytes);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  return path;
}

function readIfPresent(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

function removeQuietly(path: string): void {
  try {
    unlinkSync(path);
  } catch {
    // A temp file that cannot be removed is swept at a later start.
  }
}

/** Linux flushes the directory after a rename or link; Windows offers no directory flush (18 §8).
 *  The directory flushed is the one whose entries changed: the target's own, not the root. */
export function flushDirectory(directory: string): void {
  if (process.platform !== "linux") return;
  const fd = openSync(directory, "r");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

export type OnceOutcome = { readonly kind: "published" } | { readonly kind: "exists"; readonly existing: string };

/**
 * Write-once publication (18 §8): link a complete temp file to `name` no-clobber. If `name`
 * already exists the outcome carries its bytes, and the caller decides whether equal bytes are a
 * no-op or different bytes a conflict.
 */
export function publishOnce(root: string, name: string, bytes: string): OnceOutcome {
  const temp = writeTemp(root, bytes);
  try {
    linkSync(temp, join(root, name));
    flushDirectory(dirname(join(root, name)));
    return { kind: "published" };
  } catch (error) {
    if (codeOf(error) !== "EEXIST") throw error;
    return { kind: "exists", existing: readFileSync(join(root, name), "utf8") };
  } finally {
    removeQuietly(temp);
  }
}

/** Replaceable publication (18 §8): rename a complete temp file over `name`. `beforeRename` runs
 *  between the two, where a test interrupts a write; a throw from it is a failed write. Once the
 *  rename has returned the new file is in place, so a failed flush after it is not a failed
 *  write: it weakens only the power-loss promise 18 §8 already limits. */
export function publishReplace(root: string, name: string, bytes: string, beforeRename?: () => void): void {
  const temp = writeTemp(root, bytes);
  try {
    beforeRename?.();
    renameSync(temp, join(root, name));
  } catch (error) {
    removeQuietly(temp);
    throw error;
  }
  try {
    flushDirectory(dirname(join(root, name)));
  } catch {
    // The rename stands; see above.
  }
}

/**
 * 18 §5 step 8: removes `tmp/`, the temp files of writes a stopped process never finished. Called
 * only by the process that holds the lock, after its last refusal check, so no other process is
 * writing there; a refused start leaves the leftovers alone. A file that cannot be removed is no
 * harm to correctness, since nothing reads `tmp/`: it is reported and the start goes on.
 */
export function sweepTmp(root: string): string | undefined {
  try {
    rmSync(join(root, TMP_DIR), { recursive: true, force: true });
    return undefined;
  } catch (error) {
    return `${TMP_DIR}/ was not swept: ${messageOf(error)}`;
  }
}

const DIRECTORY_ID = /^[0-9a-f]{32}$/;

function decodeLayout(text: string): Checked<LocalLayout> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return refuse(`${LAYOUT_FILE} is unreadable: ${messageOf(error)}`);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return refuse(`${LAYOUT_FILE} is unreadable: not a JSON object`);
  const record = value as Record<string, unknown>;
  if (record.layoutVersion !== 1) return refuse(`${LAYOUT_FILE} has layoutVersion ${JSON.stringify(record.layoutVersion)}, which this build does not know; it is never reinterpreted`);
  const keys = Object.keys(record).sort();
  if (keys.length !== 2 || keys[0] !== "directoryId" || keys[1] !== "layoutVersion") return refuse(`${LAYOUT_FILE} is unreadable: it must hold exactly layoutVersion and directoryId`);
  if (typeof record.directoryId !== "string" || !DIRECTORY_ID.test(record.directoryId)) return refuse(`${LAYOUT_FILE} is unreadable: directoryId is not 32 lowercase hex digits`);
  return { ok: true, value: { layoutVersion: 1, directoryId: record.directoryId } };
}

/**
 * The refusals of step 4 that need nothing written: `undefined` is a directory with neither an
 * identity nor data, which `establishIdentity` may give one. `check --data` asks only this
 * (04 §13.6).
 */
export function inspectIdentity(root: string): Checked<LocalLayout | undefined> {
  try {
    return readIdentity(root);
  } catch (error) {
    return unusable(error);
  }
}

/**
 * 18 §5 step 4. Reads `layout.json`; when it is absent from a directory holding no data, creates
 * it write-once with a random `directoryId`. Two first starts race on the no-clobber link and the
 * loser reads the winner's file, so both see one identity. Needs no lock.
 */
export function establishIdentity(root: string): Checked<LocalLayout> {
  try {
    const found = readIdentity(root);
    if (!found.ok) return found;
    return found.value === undefined ? createIdentity(root) : { ok: true, value: found.value };
  } catch (error) {
    return unusable(error);
  }
}

/** An error no branch anticipated, such as a read-only directory or a `tmp` that is a file, is
 *  still a directory this process cannot use: a refusal, not a fault. */
function unusable<T>(error: unknown): Checked<T> {
  return refuse(`it cannot be used: ${messageOf(error)}`);
}

function readIdentity(root: string): Checked<LocalLayout | undefined> {
  const link = linkBelowRoot(root);
  if (link !== undefined) return refuse(`${link} is a symbolic link or junction; nothing below the data directory may be a link, and none is followed`);

  // The data entries are listed before layout.json is read. A racing first start publishes
  // layout.json before it acquires the lock and only then holder.json, so an entry seen here
  // means layout.json is already readable below; the reverse order could read layout.json as
  // absent, then see the winner's holder.json and refuse a directory that has its identity.
  const held = DATA_ENTRIES.filter((name) => entryKind(root, name) !== "absent");
  let text: string;
  try {
    text = readFileSync(join(root, LAYOUT_FILE), "utf8");
  } catch (error) {
    if (codeOf(error) !== "ENOENT") return refuse(`${LAYOUT_FILE} cannot be read: ${messageOf(error)}`);
    if (held.length > 0) {
      return refuse(
        `the directory holds ${held.join(", ")} but no ${LAYOUT_FILE}: it has data but has lost its identity, and a new one is never minted over data. ` +
          `With every process stopped, restore ${LAYOUT_FILE}, or move the data out`,
      );
    }
    return { ok: true, value: undefined };
  }
  return decodeLayout(text);
}

function createIdentity(root: string): Checked<LocalLayout> {
  const layout: LocalLayout = { layoutVersion: 1, directoryId: randomHex() };
  let outcome: OnceOutcome;
  try {
    outcome = publishOnce(root, LAYOUT_FILE, `${JSON.stringify(layout)}\n`);
  } catch (error) {
    // A racing first start that won the link may already hold the lock and have swept tmp/
    // (step 8) from under this one's temp file. Its layout.json is then readable, and is this
    // directory's identity; any other failure stands.
    const existing = readIfPresent(join(root, LAYOUT_FILE));
    if (existing === undefined) throw error;
    outcome = { kind: "exists", existing };
  }
  if (outcome.kind === "published") return { ok: true, value: layout };
  return decodeLayout(outcome.existing);
}
