/**
 * Session — the store above the pure engine, and the profile store beside it.
 *
 * Contract: `04-core.md` §7, §7.1, §7.4.
 *
 * The core is a pure function; sessions are a *store concern*. The client holds a
 * `sessionId`, never authoritative state, which is what preserves "the engine owns the
 * truth" while still allowing resume on another device.
 *
 * This surface is also the client contract's whole vocabulary (09 §4): fourteen operations,
 * fourteen MCP tools, one-to-one — so "no AI-specific path" is checkable by counting.
 */

import type { LocKey, StringTable } from "../localization/types.js";
import type {
  ActionParams,
  KindId,
  NewGameConfig,
  Scene,
} from "../kernel/types.js";
import type {
  OutcomeMessage,
  StateChange,
} from "../kernel/reasons.js";
import type { PlayerView } from "../projection/types.js";
import type { ValidationError, ValidationWarning } from "../validation/types.js";
import type { ProjectionAudience } from "../projection/types.js";

export interface CampaignSummary {
  campaignId: string;
  kindId: KindId;
  titleKey: LocKey;
  /** Present iff `listCampaigns` was given a `profileId` (04 §7.3). */
  progress?: CampaignProgress;
}

export interface CampaignProgress {
  /** Distinct `TerminalRecord.terminalId`s this profile has reached for this campaign. */
  discovered: number;
  /** What `Kind.terminalCount` reports for this campaign. */
  total: number;
}

/** `strings` resolves every `LocKey` the summaries carry, and nothing else (04 §7.3). */
export interface CampaignCatalog {
  readonly campaigns: readonly CampaignSummary[];
  readonly strings: StringTable;
}

/** Identity lives here and never on `NewGameConfig` or in the serialized envelope. */
export interface CreateSessionConfig extends NewGameConfig {
  /** Omitted → anonymous session: no profile read, no profile write. */
  profileId?: string;
}

export interface SessionHandle {
  sessionId: string;
  scene: Scene;
}

export interface SaveHandle {
  saveId: string;
  savedAtSeq: number;
}

/** Save-list metadata only (04 §7.4) — never a blob, never an envelope, never kind content. */
export interface SaveSummary {
  saveId: string;
  campaignId: string;
  /** Clock-stamped (06 §5.4); the primary sort key. */
  savedAt: string;
  savedAtSeq: number;
}

/**
 * §7.2. What `createSession` gave `initialState` beyond the state's own `{ campaignId, seed }`,
 * recorded so `branchSession` replays from the original input rather than re-reading a profile
 * that has moved on since. Present and empty → recorded, and there was no profile data.
 */
export interface SessionInitialization {
  /** The resolved, migrated slice passed as `NewGameConfig.kindProfileData`. */
  kindProfileData?: unknown;
}

/**
 * §7.2. One committed log entry's fingerprint, taken where the entry was committed. Both digests
 * are `"sha-256:" + SHA-256(canonical JSON)` with `gameId` normalized, so a replay that pins a
 * different id still compares; `events` covers the `EngineEvent`s that entry's resolution emitted,
 * never the clock-stamped `EmittedRecord`s. A digest is only comparable under the
 * `engineVersion` it was taken by.
 */
export interface SessionCheckpoint {
  /** The committed entry's `actionLog` index. */
  readonly seq: number;
  readonly engineVersion: string;
  readonly state: string;
  readonly events: string;
}

/** Host-owned records. They deliberately live outside GameState and are never replayed. */
export interface StoredSessionRecord {
  sessionId: string;
  blob: string;
  audience: ProjectionAudience;
  /** Telemetry stamping only (05 §6) — a rejected submission advances it without a write,
   *  so an adapter must never compare it. */
  attemptCounter: number;
  /** §7.2's compare-and-swap field: `0` when first written, `+1` on every accepted write,
   *  never moved by a rejection or a preview. */
  revision: number;
  replayCompatible: boolean;
  createdAt: string;
  updatedAt: string;
  profileId?: string;
  /** Absent → written before this field existed, so the original initialization is unknown. */
  initialization?: SessionInitialization;
  /** One per committed entry this record's sessions committed, in log order. Absent → none was
   *  recorded: the record predates the field, was made by `loadGame`, or an adapter dropped it. */
  checkpoints?: readonly SessionCheckpoint[];
}

export interface StoredSaveRecord {
  saveId: string;
  campaignId: string;
  blob: string;
  /** Clock-stamped (06 §5.4) — §7.4's `listSaves` sort key and `deleteSave` precondition. */
  savedAt: string;
  savedAtSeq: number;
  audience: ProjectionAudience;
  profileId?: string;
  /** The saved session's, carried to the session `loadGame` makes. Absent → unknown, as above. */
  initialization?: SessionInitialization;
}

export interface SessionRecordStore {
  get(sessionId: string): Promise<StoredSessionRecord | undefined>;
  /** §7.2. An adapter that detects concurrent writers accepts a `put` for an existing
   *  `sessionId` only when its stored `revision` equals `record.revision - 1`, and otherwise
   *  throws a `SessionPersistenceConflict`-branded error. */
  put(record: StoredSessionRecord): Promise<void>;
  /** §7.4. Conditional: remove `sessionId` only while its stored `revision` still matches.
   *  A record that is gone or differs throws the `SessionPersistenceConflict` brand. */
  delete(sessionId: string, expectedRevision: number): Promise<void>;
}

export interface SaveRecordStore {
  get(saveId: string): Promise<StoredSaveRecord | undefined>;
  put(record: StoredSaveRecord): Promise<void>;
  /** §7.4. Every record this adapter holds for one profile, in any order — the store sorts. */
  listByProfile(profileId: string): Promise<readonly StoredSaveRecord[]>;
  /** §7.4. Conditional: remove `saveId` only while its stored `savedAt` still matches. */
  delete(saveId: string, expectedSavedAt: string): Promise<void>;
}

export interface SessionPersistence {
  sessions: SessionRecordStore;
  saves: SaveRecordStore;
}

/** Every member is a registered `ReasonCode` with a shipped `core.reason.*` message
 *  (`kernel/reasons.ts`, 04 §12) — that is what makes `code` renderable through the string
 *  table and `message` never worth reading (09 §3). */
export type SessionStoreErrorCode =
  | "unknown_session"
  | "unknown_save"
  | "storage_failure"
  | "unknown_campaign"
  | "invalid_state"
  | "unknown_kind"
  | "save_requires_migration"
  | "migration_failed"
  | "concurrent_modification"
  | "invalid_fork_point"
  | "history_not_replayable";

/**
 * The one persistence failure a host may classify for callers: another writer changed
 * the same session after this request read it. The name property is the brand so the
 * engine recognises it across duplicated package copies without relying on `instanceof`.
 */
export const SESSION_PERSISTENCE_CONFLICT = "SessionPersistenceConflict";

export interface SessionPersistenceConflict extends Error {
  readonly name: typeof SESSION_PERSISTENCE_CONFLICT;
}

/**
 * Expected host/session failures. They retain exception semantics because none of
 * `SessionStore`'s signatures has an error channel (04 §7, §7.2), but `code` is a real
 * `ReasonCode`, so a client renders it rather than parsing `message`.
 */
export class SessionStoreError extends Error {
  readonly operation: string;
  readonly code: SessionStoreErrorCode;

  constructor(operation: string, code: SessionStoreErrorCode, message?: string) {
    super(message ?? `session store: ${operation} — ${code}`);
    this.name = "SessionStoreError";
    this.operation = operation;
    this.code = code;
  }
}

/**
 * Deliberately **not** `ActionResult` — that carries a raw `GameState`, and a client
 * never receives one. This returns the new `Scene`, which is a projection.
 */
export interface SessionActionResult {
  ok: boolean;
  /** The new scene, on success. */
  scene?: Scene;
  errors: ValidationError[];
  warnings: ValidationWarning[];
  /** Audit records — only `visible: true` ones; the store applies the gate (20-contract.md §7). */
  changes: StateChange[];
  /** Only `visible: true` messages, gated by the store like `changes`. */
  messages: OutcomeMessage[];
}

export interface SessionStore {
  // Queries
  /** Session-free (04 §7.3) — the only operation a client calls before a session exists. */
  listCampaigns(profileId?: string): Promise<CampaignCatalog>;
  getScene(sessionId: string): Promise<Scene>;
  getView(sessionId: string): Promise<PlayerView>;
  /** Resolves `LocKey`s. Without this a compliant client cannot render a single label. The
   *  union of the session's live epochs' tables, each key from the most recent epoch that
   *  defines it, so a key any earlier result carried still resolves (C27). */
  getStrings(sessionId: string): Promise<StringTable>;
  /** Player-keyed, totally ordered (04 §7.4). Every profile's own saves, `savedAt`
   *  descending then `saveId` ascending, and no other profile's. */
  listSaves(profileId: string): Promise<readonly SaveSummary[]>;

  // Prospective query (resolves, projects, and discards)
  /** Runs an action against the current session without persisting its prospective state. */
  previewAction(
    sessionId: string,
    actionId: string,
    params?: ActionParams,
  ): Promise<SessionActionResult>;

  // Commands
  createSession(config: CreateSessionConfig): Promise<SessionHandle>;
  resumeSession(sessionId: string): Promise<Scene>;
  submitAction(
    sessionId: string,
    actionId: string,
    params?: ActionParams,
  ): Promise<SessionActionResult>;
  saveGame(sessionId: string): Promise<SaveHandle>;
  loadGame(saveId: string): Promise<SessionHandle>;
  /** §7.4. Removes exactly `saveId` when its stored `savedAt` still equals
   *  `expectedSavedAt`; a wrong profile or an unknown save both raise `unknown_save`. */
  deleteSave(profileId: string, saveId: string, expectedSavedAt: string): Promise<void>;
  /** §7.4. Removes one session record; its saves, branches and profile survive. `profileId`
   *  must equal the record's, absence included, or the session is `unknown_session`. */
  deleteSession(sessionId: string, profileId?: string): Promise<void>;
  /** §7.4. Replays the source's retained action-log prefix into a new session under a
   *  freshly minted `sessionId`, retaining the source's `gameId`. The source session and
   *  every save it made are left untouched. */
  branchSession(sessionId: string, atActionCount: number): Promise<SessionHandle>;
}

// ---------------------------------------------------------------------------
// Profiles (§7.1)
// ---------------------------------------------------------------------------

export interface AchievementRecord {
  /** Achievement ids are only unique within a campaign. */
  campaignId: string;
  achievementId: string;
}

export interface TerminalRecord {
  /** A `terminalId` is only unique within a campaign (04 §3.2, §17). */
  campaignId: string;
  /** `KindOutcome.terminalId` — a published id, never a value. */
  terminalId: string;
}

/** At most one per kind. Ordered by `kindId` ascending, so a profile has one canonical
 *  serialization (§7.1's P5). */
export interface KindProfileRecord {
  /** A `KindId` for every kind this build knows — typed `string` (not `KindId`) so a
   *  record naming an unregistered kind still passes shape validation and is preserved,
   *  never dropped (§7.1's "unknown kinds are preserved" rule). */
  kindId: string;
  /** The `Kind.profileData.version` this `data` was written under. */
  dataVersion: number;
  /** Opaque to the core, exactly as `GameState.kindState` is. */
  data: unknown;
}

export interface PlayerProfile {
  formatVersion: 3;
  profileId: string;
  achievements: readonly AchievementRecord[];
  /** The cross-session half of campaign progress (§7.3). */
  terminals: readonly TerminalRecord[];
  /** The kind-owned cross-game slice (§7.1). */
  kindData: readonly KindProfileRecord[];
}

export type ProfileWarningCode =
  | "profile_missing"
  | "profile_corrupt"
  | "profile_write_failed"
  | "profile_kind_data_unreadable"
  | "profile_kind_data_rejected";

export interface ProfileWarning {
  code: ProfileWarningCode;
  profileId: string;
  /** Present iff the warning is about one `KindProfileRecord`. */
  kindId?: string;
}

export interface ProfileLoadResult {
  profile: PlayerProfile;
  warnings: readonly ProfileWarning[];
}

export interface ProfileSaveResult {
  ok: boolean;
  warnings: readonly ProfileWarning[];
}

/**
 * A missing or corrupt profile degrades to "no achievements" with a warning — never a
 * broken game. A failed write never rolls back the game action; profile contents and
 * write outcomes never feed back into `advance`.
 */
export interface ProfileStore {
  load(profileId: string): Promise<ProfileLoadResult>;
  save(profile: PlayerProfile): Promise<ProfileSaveResult>;
}
