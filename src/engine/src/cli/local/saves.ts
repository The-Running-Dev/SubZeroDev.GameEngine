/**
 * The local host's `SaveRecordStore`, and the in-memory `SessionRecordStore` beside it (design
 * 18 §5 steps 7 and 9, §8; contract 04 §13.4).
 *
 * - **One file per save**, `saves/<h(saveId)>.json`, a `LocalSaveFile`: the store's record and
 *   the `(campaignId, campaignVersion, epochDigest)` of every epoch its log depends on, sorted,
 *   with no duplicates.
 * - **The read check derives the references from the log.** It parses the record's
 *   `SaveEnvelope` and requires the file's `epochs` keys to equal exactly the embedded
 *   `campaignId` with the starting version and every content or migration entry's `to`, and the
 *   outer `campaignId` to equal the embedded one. Only then is each digest resolved in the
 *   archive. A save failing any of it is never listed and never loaded (`storage_failure`).
 * - **A record is never relabelled.** One with no `profileId`, an audience other than `player`,
 *   an unknown `localFormat`, or an embedded `saveId` its name was not derived from is refused.
 * - **Every referenced epoch is on disk before the save is published**, and the save is
 *   published by rename over the old file, so an interrupted write leaves the old one whole.
 * - **Deletion is conditional** on the file's `savedAt`. Every operation runs synchronously
 *   inside its promise, so two never interleave: of two racing deletes, at most one finds the
 *   file.
 *
 * The archive is fixed once startup has restored and published (no content channel is set), so
 * every read re-checks against the same archive startup verified with.
 */

import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import type { ContentArchive } from "../../core/registry/archive.js";
import { SESSION_PERSISTENCE_CONFLICT, type SaveRecordStore, type SessionRecordStore, type StoredSaveRecord, type StoredSessionRecord } from "../../core/session/types.js";
import { flushDirectory, publishReplace } from "./directory.js";
import { codeOf, describeKey, epochKey, isWellFormed, messageOf, writeEpoch } from "./epochs.js";

export const SAVES_DIR = "saves";

const SAVE_NAME = /^([0-9a-f]{64})\.json$/;

export interface LocalEpochRef {
  readonly campaignId: string;
  readonly campaignVersion: string;
  readonly epochDigest: string;
}

export interface LocalSaveFile {
  readonly localFormat: 1;
  readonly record: StoredSaveRecord;
  readonly epochs: readonly LocalEpochRef[];
}

/** The filename stem of `saveId`: 64 lowercase hex digits, whatever the id. */
export function saveKey(saveId: string): string {
  return createHash("sha256").update(saveId, "utf8").digest("hex");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function compareRefs(a: { campaignId: string; campaignVersion: string }, b: { campaignId: string; campaignVersion: string }): number {
  if (a.campaignId !== b.campaignId) return a.campaignId < b.campaignId ? -1 : 1;
  if (a.campaignVersion !== b.campaignVersion) return a.campaignVersion < b.campaignVersion ? -1 : 1;
  return 0;
}

type Derived = { readonly ok: true; readonly campaignId: string; readonly versions: readonly string[] } | { readonly ok: false; readonly reason: string };

/**
 * The keys a save's log depends on (04 §13.4): the embedded `campaignId`, with the starting
 * version — the first epoch entry's `from`, else `campaignVersion` — and every content or
 * migration entry's `to`. Versions sorted, without duplicates.
 */
export function deriveEpochKeys(blob: string): Derived {
  let envelope: unknown;
  try {
    envelope = JSON.parse(blob);
  } catch (error) {
    return { ok: false, reason: `its record's blob is not JSON: ${messageOf(error)}` };
  }
  if (!isObject(envelope) || typeof envelope.campaignId !== "string" || typeof envelope.campaignVersion !== "string") return { ok: false, reason: "its record's blob is not a save envelope" };
  const state = envelope.state;
  if (!isObject(state) || !Array.isArray(state.actionLog)) return { ok: false, reason: "its save envelope has no action log" };
  const versions: string[] = [];
  for (const entry of state.actionLog as unknown[]) {
    if (!isObject(entry) || (entry.system !== "content" && entry.system !== "migration")) continue;
    if (typeof entry.from !== "string" || typeof entry.to !== "string") return { ok: false, reason: "an epoch entry of its log has no string from and to" };
    if (versions.length === 0) versions.push(entry.from);
    versions.push(entry.to);
  }
  if (versions.length === 0) versions.push(envelope.campaignVersion);
  const { campaignId } = envelope;
  if (!isWellFormed(campaignId) || !versions.every(isWellFormed)) return { ok: false, reason: "its save envelope names a campaign id or version that is not well-formed UTF-16" };
  return { ok: true, campaignId, versions: [...new Set(versions)].sort() };
}

/** The record's own shape: what the store and the session layer read from it. */
function recordProblem(record: unknown): string | undefined {
  if (!isObject(record)) return "its record is not an object";
  for (const field of ["saveId", "campaignId", "blob", "savedAt", "audience"] as const) {
    if (typeof record[field] !== "string") return `its record's ${field} is not a string`;
  }
  if (typeof record.savedAtSeq !== "number") return "its record's savedAtSeq is not a number";
  if (record.profileId === undefined) return "its record has no profileId, and a save is never assigned one";
  if (typeof record.profileId !== "string") return "its record's profileId is not a string";
  if (record.audience !== "player") return `its record's audience is ${JSON.stringify(record.audience)}, not "player"`;
  if (record.initialization !== undefined && !isObject(record.initialization)) return "its record's initialization is not an object";
  return undefined;
}

function refsProblem(epochs: unknown): string | undefined {
  if (!Array.isArray(epochs)) return "its epochs are not an array";
  for (const [i, ref] of epochs.entries()) {
    if (!isObject(ref) || typeof ref.campaignId !== "string" || typeof ref.campaignVersion !== "string" || typeof ref.epochDigest !== "string") return `its epochs[${i}] is not an epoch reference`;
    if (i > 0 && compareRefs(epochs[i - 1] as LocalEpochRef, ref as unknown as LocalEpochRef) >= 0) return "its epochs are not sorted by campaignId then campaignVersion, without duplicates";
  }
  return undefined;
}

export type SaveCheck =
  | { readonly kind: "valid"; readonly file: LocalSaveFile }
  | { readonly kind: "missing" }
  | { readonly kind: "link"; readonly reason: string }
  /** Corrupt, unsupported, or naming an epoch not held: never listed, never loaded. */
  | { readonly kind: "unloadable"; readonly reason: string }
  /** A reference the archive holds with a different digest: refuses a start (exit 6). */
  | { readonly kind: "conflict"; readonly reason: string };

export interface SaveCheckContext {
  readonly archive: ContentArchive;
  /** Keys (`epochKey`) whose epoch is unsupported by this build, with the sentence saying so. */
  readonly unsupported: ReadonlyMap<string, string>;
}

/** 18 §8's read check over `saves/<name>`, `stem` being the hash its name carries. Writes nothing. */
export function checkSave(root: string, stem: string, context: SaveCheckContext): SaveCheck {
  const path = join(root, SAVES_DIR, `${stem}.json`);
  let text: string;
  try {
    if (lstatSync(join(root, SAVES_DIR)).isSymbolicLink() || lstatSync(path).isSymbolicLink()) {
      return { kind: "link", reason: "it is a symbolic link or junction; nothing below the data directory may be a link, and none is followed" };
    }
    text = readFileSync(path, "utf8");
  } catch (error) {
    if (codeOf(error) === "ENOENT") return { kind: "missing" };
    return { kind: "unloadable", reason: `it cannot be read: ${messageOf(error)}` };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { kind: "unloadable", reason: `it is corrupt: it is not JSON: ${messageOf(error)}` };
  }
  if (!isObject(value)) return { kind: "unloadable", reason: "it is corrupt: it is not a JSON object" };
  if (value.localFormat !== 1) return { kind: "unloadable", reason: `it has localFormat ${JSON.stringify(value.localFormat)}, which this build does not know; it is never reinterpreted` };
  const problem = recordProblem(value.record) ?? refsProblem(value.epochs);
  if (problem !== undefined) return { kind: "unloadable", reason: `it is corrupt: ${problem}` };
  const file = value as unknown as LocalSaveFile;
  const { record } = file;
  if (!isWellFormed(record.saveId)) return { kind: "unloadable", reason: "it is corrupt: its embedded saveId is not well-formed UTF-16" };
  if (saveKey(record.saveId) !== stem) return { kind: "unloadable", reason: "it is corrupt: its embedded saveId is not the one its name was derived from" };

  const derived = deriveEpochKeys(record.blob);
  if (!derived.ok) return { kind: "unloadable", reason: `it is corrupt: ${derived.reason}` };
  if (record.campaignId !== derived.campaignId) return { kind: "unloadable", reason: `it is corrupt: its record names campaign ${JSON.stringify(record.campaignId)}, but its envelope ${JSON.stringify(derived.campaignId)}` };
  const keysMatch = file.epochs.length === derived.versions.length && file.epochs.every((ref, i) => ref.campaignId === derived.campaignId && ref.campaignVersion === derived.versions[i]);
  if (!keysMatch) {
    const wanted = derived.versions.map((version) => describeKey(derived.campaignId, version)).join(", ");
    return { kind: "unloadable", reason: `it is corrupt: its epochs are not exactly the keys its log depends on (${wanted})` };
  }

  // Every reference is checked, and a conflict wins over a reference not held: stopping at the
  // first unheld one would let step 8 write an edited input's epoch under a later key this save
  // also depends on, and the next start could then never load it.
  let unheld: string | undefined;
  for (const ref of file.epochs) {
    const key = describeKey(ref.campaignId, ref.campaignVersion);
    const held = context.archive.stored(ref.campaignId, ref.campaignVersion);
    if (held === undefined) {
      const unsupported = context.unsupported.get(epochKey(ref.campaignId, ref.campaignVersion));
      unheld ??= unsupported !== undefined ? `it was made under epoch ${key}, which is unsupported by this build` : `it was made under epoch ${key}, which neither an epoch file nor a named input supplies`;
    } else if (held.digest !== ref.epochDigest) {
      return {
        kind: "conflict",
        reason: `it was made under epoch ${key} with digest ${ref.epochDigest}, but the key is now held with digest ${held.digest}: a named input reuses the version for different content (C23); give the edited campaign a new version`,
      };
    }
  }
  if (unheld !== undefined) return { kind: "unloadable", reason: unheld };
  return { kind: "valid", file };
}

/** The stems of `saves/`, and the names there that are not save files. */
function listSaveNames(root: string): { stems: string[]; foreign: string[] } {
  let names: string[];
  try {
    names = readdirSync(join(root, SAVES_DIR));
  } catch (error) {
    if (codeOf(error) === "ENOENT") return { stems: [], foreign: [] };
    throw error;
  }
  const stems: string[] = [];
  const foreign: string[] = [];
  for (const name of names.sort()) {
    const match = SAVE_NAME.exec(name);
    if (match === null) foreign.push(name);
    else stems.push(match[1] as string);
  }
  return { stems, foreign };
}

export interface SaveVerification {
  /** Exit 6. */
  readonly refusals: readonly string[];
  /** Exit 3. */
  readonly links: readonly string[];
  /** Saves that will not load this run, and other diagnostics that refuse nothing. */
  readonly notes: readonly string[];
  /** Every key (`epochKey`) a verified save references. */
  readonly referenced: ReadonlySet<string>;
}

/** 18 §5 step 7: every save's references, checked against the restored archive. Writes nothing. */
export function verifySaves(root: string, context: SaveCheckContext): SaveVerification {
  const refusals: string[] = [];
  const links: string[] = [];
  const notes: string[] = [];
  const referenced = new Set<string>();
  const { stems, foreign } = listSaveNames(root);
  for (const name of foreign) {
    const where = `${SAVES_DIR}/${name}`;
    if (lstatSync(join(root, SAVES_DIR, name)).isSymbolicLink()) links.push(`${where} is a symbolic link or junction; nothing below the data directory may be a link, and none is followed`);
    else notes.push(`${where} is not a save file this layout names, and is ignored`);
  }
  for (const stem of stems) {
    const where = `${SAVES_DIR}/${stem}.json`;
    const check = checkSave(root, stem, context);
    switch (check.kind) {
      case "valid":
        for (const ref of check.file.epochs) referenced.add(epochKey(ref.campaignId, ref.campaignVersion));
        break;
      case "missing":
        break;
      case "link":
        links.push(`${where} ${check.reason}`);
        break;
      case "conflict":
        refusals.push(`${where}: ${check.reason}`);
        break;
      case "unloadable":
        notes.push(`${where} will not load this run: ${check.reason}`);
        break;
    }
  }
  return { refusals, links, notes, referenced };
}

export interface FileSaveStoreOptions extends SaveCheckContext {
  /** One diagnostic line, without its newline. */
  readonly diagnostic: (line: string) => void;
  /** Runs after the temp file is complete and before it is renamed into place; tests interrupt a
   *  write here. */
  readonly beforeRename?: () => void;
}

function conflict(message: string): Error {
  const error = new Error(message);
  error.name = SESSION_PERSISTENCE_CONFLICT;
  return error;
}

export function createFileSaveStore(root: string, options: FileSaveStoreOptions): SaveRecordStore {
  const { diagnostic, beforeRename } = options;

  function refused(stem: string, reason: string): void {
    diagnostic(`${SAVES_DIR}/${stem}.json is refused: ${reason}`);
  }

  return {
    async get(saveId: string): Promise<StoredSaveRecord | undefined> {
      if (typeof saveId !== "string" || !isWellFormed(saveId)) return undefined;
      const stem = saveKey(saveId);
      const check = checkSave(root, stem, options);
      if (check.kind === "missing") return undefined;
      if (check.kind === "valid") return structuredClone(check.file.record);
      refused(stem, check.reason);
      throw new Error(`save ${JSON.stringify(saveId)} does not load: ${check.reason}`);
    },

    async put(record: StoredSaveRecord): Promise<void> {
      const problem = recordProblem(record);
      if (problem !== undefined) throw new Error(`the save is not written: ${problem}`);
      if (!isWellFormed(record.saveId)) throw new Error("the save is not written: its saveId is not well-formed UTF-16");
      const derived = deriveEpochKeys(record.blob);
      if (!derived.ok) throw new Error(`the save is not written: ${derived.reason}`);
      if (derived.campaignId !== record.campaignId) throw new Error("the save is not written: its record and envelope name different campaigns");
      const epochs: LocalEpochRef[] = [];
      for (const version of derived.versions) {
        const stored = options.archive.stored(derived.campaignId, version);
        if (stored === undefined) throw new Error(`the save is not written: epoch ${describeKey(derived.campaignId, version)} is not held`);
        // Write-once and on disk before the save names it (18 §8).
        writeEpoch(root, stored);
        epochs.push({ campaignId: derived.campaignId, campaignVersion: version, epochDigest: stored.digest });
      }
      if (lstatSafe(join(root, SAVES_DIR)) === "link") throw new Error(`${SAVES_DIR}/ is a symbolic link or junction, and none is followed`);
      if (mkdirSync(join(root, SAVES_DIR), { recursive: true }) !== undefined) flushDirectory(root);
      const name = join(SAVES_DIR, `${saveKey(record.saveId)}.json`);
      if (lstatSafe(join(root, name)) === "link") throw new Error(`${name} is a symbolic link or junction, and none is followed`);
      const file: LocalSaveFile = { localFormat: 1, record, epochs };
      publishReplace(root, name, `${JSON.stringify(file)}\n`, beforeRename);
    },

    async listByProfile(profileId: string): Promise<readonly StoredSaveRecord[]> {
      const records: StoredSaveRecord[] = [];
      for (const stem of listSaveNames(root).stems) {
        const check = checkSave(root, stem, options);
        if (check.kind === "valid") {
          if (check.file.record.profileId === profileId) records.push(structuredClone(check.file.record));
        } else if (check.kind !== "missing") refused(stem, check.reason);
      }
      return records;
    },

    async delete(saveId: string, expectedSavedAt: string): Promise<void> {
      const stem = saveKey(saveId);
      const path = join(root, SAVES_DIR, `${stem}.json`);
      if (lstatSafe(join(root, SAVES_DIR)) === "link" || lstatSafe(path) === "link") throw new Error(`${SAVES_DIR}/${stem}.json is a symbolic link or junction, and none is followed`);
      let savedAt: unknown;
      try {
        savedAt = (JSON.parse(readFileSync(path, "utf8")) as { record?: { savedAt?: unknown } }).record?.savedAt;
      } catch (error) {
        if (codeOf(error) === "ENOENT") throw conflict(`save ${JSON.stringify(saveId)} is already gone`);
        throw error;
      }
      if (savedAt !== expectedSavedAt) throw conflict(`save ${JSON.stringify(saveId)} was saved at ${String(savedAt)}, not ${expectedSavedAt}`);
      unlinkSync(path);
      try {
        flushDirectory(join(root, SAVES_DIR));
      } catch {
        // The save is gone either way: a failed flush must not report a deletion that happened
        // as a storage failure (publishReplace makes the same choice).
      }
    },
  };
}

function lstatSafe(path: string): "absent" | "link" | "present" {
  try {
    return lstatSync(path).isSymbolicLink() ? "link" : "present";
  } catch (error) {
    if (codeOf(error) === "ENOENT") return "absent";
    throw error;
  }
}

/**
 * The session half of 18 §5 step 9's persistence: sessions live in memory and end with the run.
 * A `put` for an existing `sessionId` is accepted only at the next revision, a `put` for one
 * not held only at revision 0, and a `delete` only at the stored revision (04 §7.2, §7.4).
 */
export function createMemorySessionStore(): SessionRecordStore {
  const records = new Map<string, StoredSessionRecord>();
  return {
    async get(sessionId: string): Promise<StoredSessionRecord | undefined> {
      const record = records.get(sessionId);
      return record === undefined ? undefined : structuredClone(record);
    },
    async put(record: StoredSessionRecord): Promise<void> {
      const current = records.get(record.sessionId);
      if (current === undefined && record.revision > 0) {
        throw conflict(`session ${JSON.stringify(record.sessionId)} is not stored, so revision ${record.revision} has no predecessor`);
      }
      if (current !== undefined && current.revision !== record.revision - 1) {
        throw conflict(`session ${JSON.stringify(record.sessionId)} is at revision ${current.revision}, not ${record.revision - 1}`);
      }
      records.set(record.sessionId, structuredClone(record));
    },
    async delete(sessionId: string, expectedRevision: number): Promise<void> {
      if (records.get(sessionId)?.revision !== expectedRevision) {
        throw conflict(`session ${JSON.stringify(sessionId)} is not stored at revision ${expectedRevision}`);
      }
      records.delete(sessionId);
    },
  };
}
