/**
 * The local host's `ProfileStore` (design 18 §8, *profiles degrade*; contract 04 §7.1, §13.4).
 *
 * - **One file per profile**, `profiles/<h(profileId)>.json`, where `h` is the lowercase hex
 *   SHA-256 of the id's UTF-8 bytes. The file is the `PlayerProfile` itself, so it embeds the id it
 *   was written for, and a read whose embedded id differs from the one asked for is corrupt.
 * - **Every hashed id is well-formed UTF-16.** A lone surrogate encodes as U+FFFD, so it would
 *   share a file with `"�"`: such an id is never hashed. The adapter already refuses one in a
 *   call's arguments; here it is a corrupt load and a failed write, never a file.
 * - **A missing profile loads empty with `profile_missing`; an unreadable one empty with
 *   `profile_corrupt`** and a diagnostic. Its bytes stay where they are until a save would write in
 *   their place: the save first hard-links them to `.corrupt-<n>.json`, the smallest free `n`, and
 *   writes nothing if that fails. So a damaged file is set aside, never deleted.
 * - **A failed write is `profile_write_failed`**, and the existing file is untouched (18 §8).
 * - **Nothing is a link.** `profiles/` and the profile file are checked with `lstat` before use; a
 *   link is a corrupt load and a failed write, never followed.
 *
 * Every operation runs synchronously inside its promise, so two calls never interleave: one
 * process owns the directory (S194) and its store is the profile's only writer (04 §7.1).
 */

import { createHash } from "node:crypto";
import { linkSync, lstatSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { decodePlayerProfile } from "../../core/session/profile-store.js";
import type { PlayerProfile, ProfileLoadResult, ProfileSaveResult, ProfileStore } from "../../core/session/types.js";
import { flushDirectory, publishReplace } from "./directory.js";

export const PROFILES_DIR = "profiles";

export interface FileProfileStoreOptions {
  /** One diagnostic line, without its newline. */
  readonly diagnostic: (line: string) => void;
  /** Runs after the temp file is complete and before it is renamed into place; tests interrupt a
   *  write here. */
  readonly beforeRename?: () => void;
}

/** `String.prototype.isWellFormed` (ES2024); Node 24 has it, the ES2022 lib does not declare it. */
function isWellFormed(value: string): boolean {
  return (value as string & { isWellFormed(): boolean }).isWellFormed();
}

function codeOf(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : undefined;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The filename stem of `profileId`: 64 lowercase hex digits, whatever the id. */
export function profileKey(profileId: string): string {
  return createHash("sha256").update(profileId, "utf8").digest("hex");
}

function emptyProfile(profileId: string): PlayerProfile {
  return { formatVersion: 3, profileId, achievements: [], terminals: [], kindData: [] };
}

type Read = { readonly kind: "missing" } | { readonly kind: "valid"; readonly profile: PlayerProfile } | { readonly kind: "corrupt"; readonly reason: string };

/** Throws only when `profiles/` itself is a link. */
function checkDirectory(root: string): void {
  try {
    if (lstatSync(join(root, PROFILES_DIR)).isSymbolicLink()) throw new Error(`${PROFILES_DIR}/ is a symbolic link or junction, and none is followed`);
  } catch (error) {
    if (codeOf(error) !== "ENOENT") throw error;
  }
}

function readProfile(root: string, profileId: string, name: string): Read {
  const path = join(root, PROFILES_DIR, name);
  let text: string;
  try {
    checkDirectory(root);
    if (lstatSync(path).isSymbolicLink()) return { kind: "corrupt", reason: "it is a symbolic link or junction, and none is followed" };
    text = readFileSync(path, "utf8");
  } catch (error) {
    if (codeOf(error) === "ENOENT") return { kind: "missing" };
    return { kind: "corrupt", reason: `it cannot be read: ${messageOf(error)}` };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { kind: "corrupt", reason: `it is not JSON: ${messageOf(error)}` };
  }
  const embedded = typeof raw === "object" && raw !== null ? (raw as { profileId?: unknown }).profileId : undefined;
  if (typeof embedded === "string" && !isWellFormed(embedded)) return { kind: "corrupt", reason: "its embedded profileId is not well-formed UTF-16" };
  if (embedded !== profileId) return { kind: "corrupt", reason: "its embedded profileId is not the one asked for" };
  const profile = decodePlayerProfile(raw, profileId);
  return profile === undefined ? { kind: "corrupt", reason: "it is not a profile any formatVersion this build decodes" } : { kind: "valid", profile };
}

/** Hard-links the bad file to `<key>.corrupt-<n>.json`, the smallest free `n`, without replacing anything. */
function setAside(root: string, key: string): string {
  for (let n = 1; ; n++) {
    const name = `${key}.corrupt-${n}.json`;
    try {
      linkSync(join(root, PROFILES_DIR, `${key}.json`), join(root, PROFILES_DIR, name));
      // On disk before the rename replaces the original, or power loss could keep the rename
      // and lose the only other name the corrupt bytes have.
      flushDirectory(join(root, PROFILES_DIR));
      return name;
    } catch (error) {
      if (codeOf(error) !== "EEXIST") throw error;
    }
  }
}

export function createFileProfileStore(root: string, options: FileProfileStoreOptions): ProfileStore {
  const { diagnostic, beforeRename } = options;

  function corrupt(profileId: string, reason: string): ProfileLoadResult {
    diagnostic(`profile ${JSON.stringify(profileId)} is corrupt and loads empty: ${reason}`);
    return { profile: emptyProfile(profileId), warnings: [{ code: "profile_corrupt", profileId }] };
  }

  function failed(profileId: string, reason: string): ProfileSaveResult {
    diagnostic(`profile ${JSON.stringify(profileId)} was not written: ${reason}`);
    return { ok: false, warnings: [{ code: "profile_write_failed", profileId }] };
  }

  return {
    async load(profileId: string): Promise<ProfileLoadResult> {
      if (typeof profileId !== "string" || !isWellFormed(profileId)) return corrupt(profileId, "the id is not well-formed UTF-16, so it names no file");
      const read = readProfile(root, profileId, `${profileKey(profileId)}.json`);
      switch (read.kind) {
        case "missing":
          return { profile: emptyProfile(profileId), warnings: [{ code: "profile_missing", profileId }] };
        case "corrupt":
          return corrupt(profileId, read.reason);
        case "valid":
          return { profile: read.profile, warnings: [] };
      }
    },

    async save(profile: PlayerProfile): Promise<ProfileSaveResult> {
      const { profileId } = profile;
      try {
        if (typeof profileId !== "string" || !isWellFormed(profileId)) return failed(profileId, "the id is not well-formed UTF-16, so it names no file");
        const key = profileKey(profileId);
        checkDirectory(root);
        // A new `profiles/` is an entry of the root, flushed so a profile in it is reachable.
        if (mkdirSync(join(root, PROFILES_DIR), { recursive: true }) !== undefined) flushDirectory(root);
        const current = readProfile(root, profileId, `${key}.json`);
        if (current.kind === "corrupt") {
          if (lstatSync(join(root, PROFILES_DIR, `${key}.json`)).isSymbolicLink()) return failed(profileId, `its file ${current.reason}`);
          const kept = setAside(root, key);
          diagnostic(`profile ${JSON.stringify(profileId)}: its corrupt file is kept as ${PROFILES_DIR}/${kept} before it is replaced`);
        }
        publishReplace(root, join(PROFILES_DIR, `${key}.json`), `${JSON.stringify(profile)}\n`, beforeRename);
        return { ok: true, warnings: [] };
      } catch (error) {
        return failed(profileId, messageOf(error));
      }
    },
  };
}
