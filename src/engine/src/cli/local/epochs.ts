/**
 * The local host's epoch files: `StoredEpoch` evidence, restored at startup and written once
 * (design 18 §5 steps 6 and 8, §8; contract 04 §13.4).
 *
 * - **One file per epoch**, `epochs/<h(campaignId + NUL + campaignVersion)>.json`, holding the
 *   archive's `StoredEpoch` unchanged. The file embeds its identity (`form.campaign.id` and
 *   `.version`); one whose identity is not the one its name was derived from, or is not
 *   well-formed UTF-16, is corrupt.
 * - **Restore writes nothing.** Every file is shape-checked and handed to `archive.restore`, and
 *   every outcome is collected before any is acted on. `classifyRestore` is the closed table:
 *   only `restored` and `unsupported` continue; every `integrity_failure`, whatever its reason,
 *   refuses the start (exit 6).
 * - **Written once.** An epoch file is published no-clobber; an existing file with equal bytes,
 *   or the same digest, is a no-op, and any other is a conflict.
 */

import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Campaign } from "../../core/registry/types.js";
import type { ContentArchive, RestoreResult, StoredEpoch } from "../../core/registry/archive.js";
import { flushDirectory, publishOnce } from "./directory.js";

export const EPOCHS_DIR = "epochs";

const EPOCH_NAME = /^([0-9a-f]{64})\.json$/;

/** `String.prototype.isWellFormed` (ES2024); Node 24 has it, the ES2022 lib does not declare it. */
export function isWellFormed(value: string): boolean {
  return (value as string & { isWellFormed(): boolean }).isWellFormed();
}

export function codeOf(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : undefined;
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The filename stem of an epoch: the lowercase hex SHA-256 of `campaignId`, one NUL, then `campaignVersion`. */
export function epochKey(campaignId: string, campaignVersion: string): string {
  return createHash("sha256").update(`${campaignId}\0${campaignVersion}`, "utf8").digest("hex");
}

/** The path of an epoch's file, relative to the data directory. */
export function epochPath(campaignId: string, campaignVersion: string): string {
  return join(EPOCHS_DIR, `${epochKey(campaignId, campaignVersion)}.json`);
}

/** How the key reads in a diagnostic. */
export function describeKey(campaignId: string, campaignVersion: string): string {
  return `(${JSON.stringify(campaignId)}, ${JSON.stringify(campaignVersion)})`;
}

/** The bytes an epoch file holds: the `StoredEpoch` as the archive gives it, one line. */
export function epochBytes(stored: StoredEpoch): string {
  return `${JSON.stringify(stored)}\n`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The outer shape `restore` needs to be handed at all; `restore` checks the rest. */
function shapeProblem(value: unknown): string | undefined {
  if (!isObject(value)) return "it is not a JSON object";
  const { form, publication, digest } = value;
  if (typeof digest !== "string") return "its digest is not a string";
  if (!isObject(form)) return "its form is not an object";
  if (!isObject(form.campaign)) return "its form has no campaign";
  if (typeof form.campaign.id !== "string" || typeof form.campaign.version !== "string") return "its form's campaign has no string id and version";
  if (typeof form.campaign.kindId !== "string") return "its form's campaign has no kindId";
  if (!Array.isArray(form.attachments)) return "its form's attachments are not an array";
  if (!isObject(form.strings)) return "its form's strings are not an object";
  if (!isObject(publication)) return "its publication is not an object";
  if (typeof publication.kindId !== "string" || typeof publication.kindVersion !== "string") return "its publication has no kindId and kindVersion";
  if (!Array.isArray(publication.reservedKeys) || !publication.reservedKeys.every((key) => typeof key === "string")) return "its publication's reservedKeys are not strings";
  return undefined;
}

export type EpochFile =
  | { readonly kind: "epoch"; readonly name: string; readonly stored: StoredEpoch }
  | { readonly kind: "corrupt"; readonly name: string; readonly reason: string }
  | { readonly kind: "link"; readonly name: string }
  | { readonly kind: "foreign"; readonly name: string };

/** Every entry of `epochs/`, sorted by name, each read and shape-checked. Writes nothing. */
export function readEpochFiles(root: string): EpochFile[] {
  let names: string[];
  try {
    names = readdirSync(join(root, EPOCHS_DIR));
  } catch (error) {
    if (codeOf(error) === "ENOENT") return [];
    throw error;
  }
  return names.sort().map((name): EpochFile => {
    const path = join(root, EPOCHS_DIR, name);
    if (lstatSync(path).isSymbolicLink()) return { kind: "link", name };
    const match = EPOCH_NAME.exec(name);
    if (match === null) return { kind: "foreign", name };
    let value: unknown;
    try {
      value = JSON.parse(readFileSync(path, "utf8"));
    } catch (error) {
      return { kind: "corrupt", name, reason: `it cannot be read as JSON: ${messageOf(error)}` };
    }
    const problem = shapeProblem(value);
    if (problem !== undefined) return { kind: "corrupt", name, reason: problem };
    const stored = value as StoredEpoch;
    const { id, version } = stored.form.campaign;
    if (!isWellFormed(id) || !isWellFormed(version)) return { kind: "corrupt", name, reason: "its embedded campaign id or version is not well-formed UTF-16" };
    if (epochKey(id, version) !== match[1]) return { kind: "corrupt", name, reason: `its embedded identity ${describeKey(id, version)} is not the one its name was derived from` };
    return { kind: "epoch", name, stored };
  });
}

/** What a restore outcome means to the start: go on, or refuse with a sentence. */
export type RestoreClass =
  | { readonly action: "continue"; readonly outcome: "restored" }
  | { readonly action: "continue"; readonly outcome: "unsupported"; readonly reason: string }
  | { readonly action: "refuse"; readonly reason: string };

export interface RestoreContext {
  /** The digest the file carries. */
  readonly fileDigest: string;
  /** The digest the archive already holds for the key, when it holds one. */
  readonly heldDigest?: string;
  /** The named input that supplies the key's campaign id, when one does. */
  readonly inputFile?: string;
}

/**
 * 18 §5 step 6's closed table. `restored` and `unsupported` continue; every
 * `integrity_failure` refuses, and one whose reason is not listed refuses as corrupt evidence
 * naming the reason, so no outcome falls through.
 */
export function classifyRestore(result: RestoreResult, context: RestoreContext): RestoreClass {
  const key = describeKey(result.ref.campaignId, result.ref.campaignVersion);
  switch (result.outcome) {
    case "restored":
      return { action: "continue", outcome: "restored" };
    case "unsupported": {
      const codes = result.errors.map((error) => error.code).join(", ");
      return {
        action: "continue",
        outcome: "unsupported",
        reason: `epoch ${key} is unsupported by this build: published by ${result.publishedBy.kindId} ${result.publishedBy.kindVersion}, rejected by ${result.rejectedBy.kindId} ${result.rejectedBy.kindVersion} (${codes})`,
      };
    }
    case "integrity_failure": {
      const first = result.errors[0];
      const code = first?.code ?? "no error";
      const details = (first?.details ?? {}) as Record<string, unknown>;
      if (code === "invalid_state" && details.reason === "digest_mismatch") {
        return { action: "refuse", reason: `epoch ${key} is corrupt: its digest ${context.fileDigest} does not match its form` };
      }
      if (code === "protected_string_key") {
        return { action: "refuse", reason: `epoch ${key} is corrupt: its strings author a key the engine reserves (protected_string_key${first?.path === undefined ? "" : ` at ${first.path}`})` };
      }
      if (code === "content_version_conflict") {
        const input = context.inputFile === undefined ? "an earlier epoch" : `the named input ${context.inputFile}`;
        return {
          action: "refuse",
          reason: `epoch ${key} conflicts with ${input}: the key is held with digest ${context.heldDigest ?? "unknown"}, but the epoch file has digest ${context.fileDigest}. A published (campaignId, campaignVersion) never names different content (C23); give the edited campaign a new version`,
        };
      }
      return { action: "refuse", reason: `epoch ${key} is corrupt evidence: integrity failure ${code}${details.reason === undefined ? "" : ` (${String(details.reason)})`}` };
    }
  }
}

/** A named input, as step 6 needs it. */
export interface NamedInput {
  readonly file: string;
  readonly migrateState?: Campaign["migrateState"];
}

export interface EpochRestore {
  /** Exit 6: refusals of persisted evidence, one sentence each. */
  readonly refusals: readonly string[];
  /** Exit 3: links below the root. */
  readonly links: readonly string[];
  /** Keys whose epoch is unsupported by this build, by `epochKey`, with the sentence saying so. */
  readonly unsupported: ReadonlyMap<string, string>;
  /** Diagnostics that refuse nothing. */
  readonly notes: readonly string[];
}

/**
 * 18 §5 step 6: restores every epoch file into `archive`, collecting every outcome before the
 * caller acts on any. Writes nothing.
 */
export function restoreEpochFiles(root: string, archive: ContentArchive, inputs: ReadonlyMap<string, NamedInput>): EpochRestore {
  const refusals: string[] = [];
  const links: string[] = [];
  const notes: string[] = [];
  const unsupported = new Map<string, string>();
  for (const file of readEpochFiles(root)) {
    const where = `${EPOCHS_DIR}/${file.name}`;
    switch (file.kind) {
      case "link":
        links.push(`${where} is a symbolic link or junction; nothing below the data directory may be a link, and none is followed`);
        continue;
      case "foreign":
        notes.push(`${where} is not an epoch file this layout names, and is ignored`);
        continue;
      case "corrupt":
        refusals.push(`${where}: the epoch file is corrupt: ${file.reason}`);
        continue;
      case "epoch":
        break;
    }
    const { id, version } = file.stored.form.campaign;
    const input = inputs.get(id);
    const heldDigest = archive.stored(id, version)?.digest;
    const result = archive.restore(file.stored, input?.migrateState === undefined ? {} : { migrateState: input.migrateState });
    const classified = classifyRestore(result, {
      fileDigest: file.stored.digest,
      ...(heldDigest === undefined ? {} : { heldDigest }),
      ...(input === undefined ? {} : { inputFile: input.file }),
    });
    if (classified.action === "refuse") refusals.push(`${where}: ${classified.reason}`);
    else if (classified.outcome === "unsupported") {
      unsupported.set(epochKey(id, version), classified.reason);
      notes.push(`${where}: ${classified.reason}; its saves will not load`);
    }
  }
  return { refusals, links, unsupported, notes };
}

/** Creates `epochs/` when absent, flushing the root so a file in it is reachable. */
function ensureEpochsDirectory(root: string): void {
  if (mkdirSync(join(root, EPOCHS_DIR), { recursive: true }) !== undefined) flushDirectory(root);
}

/**
 * Publishes `stored` write-once. `"published"` when this call wrote it; `"present"` when a file
 * with equal bytes or the same digest was already there. Throws when the existing file holds
 * different content, or is a link.
 */
export function writeEpoch(root: string, stored: StoredEpoch): "published" | "present" {
  const { id, version } = stored.form.campaign;
  ensureEpochsDirectory(root);
  const path = epochPath(id, version);
  try {
    if (lstatSync(join(root, path)).isSymbolicLink()) throw new Error(`${path} is a symbolic link or junction, and none is followed`);
  } catch (error) {
    if (codeOf(error) !== "ENOENT") throw error;
  }
  const bytes = epochBytes(stored);
  const outcome = publishOnce(root, path, bytes);
  if (outcome.kind === "published") return "published";
  if (outcome.existing === bytes) return "present";
  let existingDigest: unknown;
  try {
    existingDigest = (JSON.parse(outcome.existing) as { digest?: unknown }).digest;
  } catch {
    existingDigest = undefined;
  }
  if (existingDigest === stored.digest) return "present";
  throw new Error(`${path} already holds different content for ${describeKey(id, version)}; an epoch file is never replaced`);
}
