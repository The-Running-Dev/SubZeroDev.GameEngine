/**
 * The in-memory `SessionStore` — the thin stateful layer above the pure engine.
 *
 * Contract: `04-core.md` §7, §7.1; `05-observability.md` §6, §6.1; `06-extensibility.md`
 * §5.2, §5.4. Design decisions: `plans/14-w7-session-store.md`, `plans/15-w8-profile-store.md`.
 *
 * Profile upserts (W8) run only around a successful `submitAction`, never at
 * `createSession` — nothing in resolution ever reads a profile (04 §7.1), and
 * `SessionHandle` has no warnings field to report a load problem through even if this
 * unit wanted to load one there. See plan 15, Decision 3.
 */

import type {
  ActionParams,
  ActionResult,
  Engine,
  GameState,
  Kind,
  NewGameConfig,
  PendingResult,
  ResultReport,
  Scene,
} from "../kernel/types.js";
import type { OutcomeMessage, StateChange } from "../kernel/reasons.js";
import type { Campaign, ContentRegistry } from "../registry/types.js";
import type { ContentChannel, ContentScope } from "../registry/archive.js";
import { isEpochEntry, isLoggedAction, isResultEntry, startingCampaignVersion } from "../kernel/log.js";
import { buildSaveEnvelope, resolveSaveEnvelope, serializeSaveEnvelope } from "../persistence/envelope.js";
import { canonicalize as canonicalStringify } from "subzerodev-data-json";
import { ENGINE_VERSION } from "../../version.js";
import type { ReplayFixture, Submission } from "../replay/types.js";
import type { PlayerView, ProjectionAudience } from "../projection/types.js";
import type { LocKey, StringTable } from "../localization/types.js";
import type { ValidationWarning } from "../validation/types.js";
import type { Clock, RecordIdSource } from "../composition/types.js";
import type { Emitter, EmittedRecord, EmittedRecordSink } from "../observability/types.js";
import { defaultClock } from "../composition/defaults.js";
import { emitSystemEvent, makeResolutionEmitters } from "../observability/emitter.js";
import { CORE_EVENTS } from "../observability/events.js";
import { elapsedMs, SESSION_EVENTS } from "./events.js";
import type {
  CampaignCatalog,
  CampaignProgress,
  CampaignSummary,
  CreateSessionConfig,
  KindProfileRecord,
  PlayerProfile,
  ProfileStore,
  ProfileWarning,
  SaveHandle,
  SaveSummary,
  SessionActionResult,
  SessionHandle,
  SessionStore,
  SessionPersistence,
  StoredSaveRecord,
  SessionCheckpoint,
  SessionInitialization,
  StoredSessionRecord,
  TerminalRecord,
} from "./types.js";
import { checkpointOf, createEventTap, type EventTap } from "./checkpoints.js";
import {
  SESSION_PERSISTENCE_CONFLICT,
  SessionStoreError as SessionStoreErrorValue,
} from "./types.js";
import type { SessionHost, SessionLayer } from "../composition/types.js";
import { engineAliases, IDENTITY_ALIASES, isEngineOwned, registryAuthoredStrings, type ResponseAliases } from "../kernel/aliases.js";

const noopRecordSink: EmittedRecordSink = { write: () => {} };

interface SessionRecord {
  sessionId: string;
  /** Canonical serialization only — never a live `GameState` (06 §5.2). */
  blob: string;
  audience: ProjectionAudience;
  /** Per-session submission counter (05 §6, plan 14 Decision 4). Only `submitAction`
   *  increments it; every other command stamps the current value. */
  attemptCounter: number;
  /** The committed-write counter a multi-writer adapter compares (20-contract.md §7.2) —
   *  `0` when the record is first written, `+1` on every accepted `submitAction` write, and
   *  never moved by a rejection or a preview. Distinct from `attemptCounter`, which a
   *  rejected submission also advances without any write. */
  revision: number;
  /** Set once at `createSession`, never swapped (06 §4's "supplied once" convention).
   *  Omitted → anonymous session: no profile read, no profile write (04 §7.1). */
  profileId?: string;
  /** What `createSession` handed `initialState` (20-contract.md §7.2), carried through every
   *  save, load and branch of the lineage so a branch replays the original input. Absent →
   *  the record predates the field, and the original is unknown. */
  initialization?: SessionInitialization;
  /** One per entry this lineage committed live (20-contract.md §7.2, S176), in log order. Absent
   *  → none recorded yet: a new session, a `loadGame`, or a record that predates the field. */
  checkpoints?: readonly SessionCheckpoint[];
  /** False once this lineage has passed through a migrated `loadGame` — sticky forward,
   *  never reset (04 §10.2: a migrated save is no longer byte-replayable). Stamped into
   *  the next `SaveEnvelope` this session's `saveGame` produces. */
  replayCompatible: boolean;
  /** Wall-clock, ISO-8601, via `Clock` (04 §7) — outside the replayable `GameState`,
   *  never read by `advance`. Set once at `createSession`/`loadGame`, never swapped. */
  createdAt: string;
  /** Stamped on every command that mutates `blob` (`submitAction`); left as `createdAt`
   *  by commands that only read or copy state. */
  updatedAt: string;
}

/**
 * The cross-kind, session-store-facing convention for an achievement unlock (plan 15
 * Decision 1) — `04-core.md`/`03-story-graph-kind.md` name the mechanism but not this
 * exact shape, so it's fixed here and recorded as an open item in `TODO.md`. `story-graph`
 * writes the flat `achieved.<id>` shape; `world-graph` (12 §13/W85) writes its own
 * member-scoped `unlockedAchievementIds.<id>.exists`, following its own path-addressing
 * rule (20-contract.md §13) rather than the flat one — both are matched here since neither
 * kind's own contract is wrong, they simply chose different literal shapes.
 */
const ACHIEVEMENT_REASON = "achievement_unlocked";
const ACHIEVEMENT_PATH_PREFIX = "achieved.";
const ACHIEVEMENT_MEMBER_PATH_PREFIX = "unlockedAchievementIds.";
const ACHIEVEMENT_MEMBER_PATH_SUFFIX = ".exists";

function achievementIdFrom(change: StateChange): string | undefined {
  if (change.reason !== ACHIEVEMENT_REASON) return undefined;
  if (change.path.startsWith(ACHIEVEMENT_PATH_PREFIX)) return change.path.slice(ACHIEVEMENT_PATH_PREFIX.length);
  if (change.path.startsWith(ACHIEVEMENT_MEMBER_PATH_PREFIX) && change.path.endsWith(ACHIEVEMENT_MEMBER_PATH_SUFFIX)) {
    return change.path.slice(ACHIEVEMENT_MEMBER_PATH_PREFIX.length, -ACHIEVEMENT_MEMBER_PATH_SUFFIX.length);
  }
  return undefined;
}

function toValidationWarning(warning: ProfileWarning): ValidationWarning {
  const path = warning.kindId !== undefined ? `${warning.profileId}:${warning.kindId}` : warning.profileId;
  return { code: warning.code, messageKey: `core.reason.${warning.code}`, path };
}

/** The one player-response projection (20-contract.md §7): every exit of `submitAction` and
 *  `previewAction` passes through here, so a hidden `StateChange` or `OutcomeMessage` never
 *  leaves the store, for any audience. The engine's own `ActionResult` stays complete — it is
 *  the audit surface the profile fold, replay and observability read. */
function toPlayerResult(result: {
  ok: boolean;
  scene?: Scene;
  errors: SessionActionResult["errors"];
  warnings: SessionActionResult["warnings"];
  changes: readonly StateChange[];
  messages: readonly OutcomeMessage[];
}, aliases: ResponseAliases): SessionActionResult {
  // C29: engine-owned keys take their response alias here, after the profile fold and logging
  // read them unaliased. An item a producer marked authored keeps its key.
  const aliased = (value: object, key: LocKey): LocKey | undefined =>
    isEngineOwned(value, key, aliases) && aliases.aliases(key) ? aliases.engineRef(key) : undefined;
  const issue = <T extends { messageKey: LocKey }>(item: T): T => {
    const key = aliased(item, item.messageKey);
    return key === undefined ? item : { ...item, messageKey: key };
  };
  const projected: SessionActionResult = {
    ok: result.ok,
    errors: result.errors.map(issue),
    warnings: result.warnings.map(issue),
    changes: result.changes.filter((change) => change.visible),
    messages: result.messages.filter((message) => message.visible).map((message) => {
      const key = aliased(message, message.key);
      return key === undefined ? message : { ...message, key };
    }),
  };
  if (result.scene !== undefined) projected.scene = result.scene;
  return projected;
}

/** The canonical serialization of a folded `KindProfileRecord.data` must not exceed this
 *  many bytes (04 §7.1) — a per-record cap, not per-profile, so one kind cannot starve
 *  another. */
const KIND_PROFILE_DATA_MAX_BYTES = 65536;

/**
 * Runs *after* `decoratedEngine.submitAction` has already returned — there is no code
 * path between "profile loaded" and "engine invoked" for the loaded profile to travel
 * through, which is what makes "a profile read never affects resolution" true by
 * construction rather than by convention (plan 15 Decision 3). Idempotent: an
 * already-present `{campaignId, achievementId}` is never re-added, whether it arrived via
 * an earlier action on this same profile or twice in one `changes` array.
 *
 * Exported for the replay regression oracle (`07-replay.md` §3.2), which drives the same
 * profile-upsert path directly against a raw `Engine` rather than through this
 * `SessionStore` — the oracle needs `finalStatus`/`terminal` off the raw `GameState`, which
 * `SessionStore`'s client-facing surface never exposes, but achievements must still go
 * through this exact tested path rather than a second, drifting reimplementation.
 */
export async function upsertAchievements(
  profiles: ProfileStore,
  profileId: string,
  campaignId: string,
  changes: readonly StateChange[],
): Promise<ValidationWarning[]> {
  const achievementIds = [...new Set(changes.map(achievementIdFrom).filter((id): id is string => id !== undefined))];
  if (achievementIds.length === 0) return [];

  const { profile, warnings: loadWarnings } = await profiles.load(profileId);
  const existing = new Set(profile.achievements.filter((a) => a.campaignId === campaignId).map((a) => a.achievementId));
  const newRecords = achievementIds.filter((id) => !existing.has(id)).map((achievementId) => ({ campaignId, achievementId }));

  if (newRecords.length === 0) {
    return loadWarnings.map(toValidationWarning);
  }

  const updated: PlayerProfile = { ...profile, achievements: [...profile.achievements, ...newRecords] };
  const { warnings: saveWarnings } = await profiles.save(updated);
  return [...loadWarnings, ...saveWarnings].map(toValidationWarning);
}

/**
 * The terminal mirror (04 §7.1, §7.3) — same shape and same reasoning as
 * `upsertAchievements` above, run on the same write. A `null` `terminalId` records
 * nothing: not every ended game names a terminal (04 §3.2).
 */
export async function upsertTerminals(
  profiles: ProfileStore,
  profileId: string,
  campaignId: string,
  terminalId: string | null,
): Promise<ValidationWarning[]> {
  if (terminalId === null) return [];

  const { profile, warnings: loadWarnings } = await profiles.load(profileId);
  const alreadyRecorded = profile.terminals.some((t) => t.campaignId === campaignId && t.terminalId === terminalId);
  if (alreadyRecorded) {
    return loadWarnings.map(toValidationWarning);
  }

  const newRecord: TerminalRecord = { campaignId, terminalId };
  const updated: PlayerProfile = { ...profile, terminals: [...profile.terminals, newRecord] };
  const { warnings: saveWarnings } = await profiles.save(updated);
  return [...loadWarnings, ...saveWarnings].map(toValidationWarning);
}

/**
 * The third mirror (04 §7.1) — a kind's own cross-game slice, folded through
 * `Kind.profileData.fold` on the same profile-keyed write as the achievement and terminal
 * upserts. A no-op when `kind` declares no `profileData` at all: no record is ever created
 * for it, exactly as the contract states.
 *
 * `fold` is invoked defensively — content-adjacent code that may throw, the same treatment
 * `resolveSaveEnvelope` already gives `migrateState`. A throw, or a result the canonical
 * serializer rejects (non-finite numbers, `bigint`, an `undefined` in a value position), is
 * refused: the previous `data` is retained untouched and one `profile_kind_data_rejected`
 * warning names the kind. A folded value canonically equal to the current one is not
 * written at all — this is what makes `fold`'s idempotence observable (P6/P8, §7.1).
 */
export async function upsertKindProfileData(
  profiles: ProfileStore,
  profileId: string,
  kind: Kind<unknown>,
  campaign: Campaign,
  changes: readonly StateChange[],
): Promise<ValidationWarning[]> {
  const profileData = kind.profileData;
  if (!profileData) return [];

  const { profile, warnings: loadWarnings } = await profiles.load(profileId);
  const existingIndex = profile.kindData.findIndex((r) => r.kindId === kind.id);
  const current = existingIndex === -1 ? undefined : profile.kindData[existingIndex]!.data;
  const rejected: ProfileWarning = { code: "profile_kind_data_rejected", profileId, kindId: kind.id };

  let folded: unknown;
  try {
    folded = profileData.fold(current, campaign, changes);
  } catch {
    return [...loadWarnings, rejected].map(toValidationWarning);
  }

  let serialized: string | undefined;
  let currentSerialized: string | undefined;
  try {
    serialized = folded === undefined ? undefined : canonicalStringify(folded);
    currentSerialized = current === undefined ? undefined : canonicalStringify(current);
  } catch {
    return [...loadWarnings, rejected].map(toValidationWarning);
  }

  if (serialized === currentSerialized) {
    return loadWarnings.map(toValidationWarning);
  }
  if (serialized !== undefined && new TextEncoder().encode(serialized).length > KIND_PROFILE_DATA_MAX_BYTES) {
    return [...loadWarnings, rejected].map(toValidationWarning);
  }

  const newRecord: KindProfileRecord = { kindId: kind.id, dataVersion: profileData.version, data: folded };
  const kindData = existingIndex === -1
    ? [...profile.kindData, newRecord].sort((a, b) => (a.kindId < b.kindId ? -1 : a.kindId > b.kindId ? 1 : 0))
    : profile.kindData.map((r, i) => (i === existingIndex ? newRecord : r));

  const updated: PlayerProfile = { ...profile, kindData };
  const { warnings: saveWarnings } = await profiles.save(updated);
  return [...loadWarnings, ...saveWarnings].map(toValidationWarning);
}

/**
 * The initialization a replay of `source` starts from (20-contract.md §7.2). A record from
 * before the field existed is reconstructable only where `createSession` could not have read
 * a profile — an anonymous session, or a kind that declares no `profileData` — and is refused
 * otherwise: substituting an empty or a current profile would replay a different game.
 * `operation` is whichever of `branchSession` or `captureSession` is asking.
 */
function branchInitialization(source: SessionRecord, kind: Kind<unknown> | undefined, operation: string): SessionInitialization {
  if (source.initialization !== undefined) return source.initialization;
  if (source.profileId === undefined || !kind?.profileData) return {};
  throw new SessionStoreErrorValue(operation, "invalid_state");
}

/** One command's trace and span ids (05 §6.1). */
interface CommandSpan {
  readonly traceId: string;
  readonly spanId: string;
}

/** A stored session's log, gated and ready to replay: what `branchSession` and
 *  `captureSession` share (§7.4; "Capturing a session"). */
interface ReplayPlan {
  readonly sourceState: GameState;
  readonly retained: GameState["actionLog"];
  readonly startVersion: string;
  readonly initialization: SessionInitialization;
}

/**
 * §7.1: reads the profile once, at `createSession`, and resolves/migrates the one
 * `KindProfileRecord` matching this campaign's kind — never at `resumeSession`, `loadGame`
 * or `branchSession`, which must not re-seed from a profile that has moved on since. A
 * missing record, an unregistered kind declaring no `profileData`, or an anonymous session
 * (no `profileId`) all resolve to `undefined`, exactly as an absent `NewGameConfig.
 * kindProfileData` already means "no cross-game history" to `initialState`.
 *
 * `SessionHandle` has no warnings channel (same limitation `createSession`'s own header
 * states for achievements), so a version mismatch with no migration, or a migration that
 * fails or throws, degrades silently to "no cross-game history" rather than surfacing
 * `profile_kind_data_unreadable` — the same degradation §7.1 states for the general case.
 */
async function resolveKindProfileData(
  profiles: ProfileStore | undefined,
  profileId: string | undefined,
  kind: Kind<unknown> | undefined,
): Promise<unknown> {
  if (!profiles || profileId === undefined || !kind?.profileData) return undefined;

  const { profile } = await profiles.load(profileId);
  const record = profile.kindData.find((r) => r.kindId === kind.id);
  if (!record) return undefined;

  if (record.dataVersion === kind.profileData.version) return record.data;
  if (record.dataVersion < kind.profileData.version && kind.profileData.migrate) {
    try {
      const migrated = kind.profileData.migrate(record.data, record.dataVersion);
      return migrated.ok ? migrated.value : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

interface SaveRecord {
  saveId: string;
  campaignId: string;
  blob: string;
  /** Clock-stamped (06 §5.4), never `Date.now` — §7.4's `listSaves` sort key and
   *  `deleteSave`'s compare-and-delete precondition. */
  savedAt: string;
  savedAtSeq: number;
  audience: ProjectionAudience;
  /** Round-tripped the same way `audience` is — store-record metadata, never written into
   *  the serialized envelope/blob (08-session-capture.md §3.1: identity "live[s] on the
   *  session store's own record ... and stay[s] there"). Omitted → the saved session was
   *  anonymous; `loadGame` must not resurrect a profile association that never existed. */
  profileId?: string;
  /** The saving session's, round-tripped the same way `profileId` is. */
  initialization?: SessionInitialization;
}

export interface InMemorySessionStoreOptions {
  engine: Engine;
  registry: ContentRegistry;
  /** Defaults to `defaultClock` (the real wall clock) — see `composition/defaults.ts`. */
  clock?: Clock;
  /** Defaults to a no-op — no boundary sink is wired unless a caller asks for one. */
  recordSink?: EmittedRecordSink;
  /** Resolved, enrolled assignments stamped unchanged onto every emitted record.
   *  Omitted → no experiment attribution (05 §6, 06 §5.5). */
  experiments?: Readonly<Record<string, string>>;
  /** Omitted → every session is anonymous: no profile is ever loaded or saved (04 §7.1). */
  profiles?: ProfileStore;
  /** Optional host persistence. The in-memory maps remain the default implementation. */
  persistence?: SessionPersistence;
  /** Omitted → session and save ids are minted as they are today (`mintId`, unseamed). */
  recordIds?: RecordIdSource;
  /** 06 §5.2. With `persistence`, the most sessions held in memory; the least recently used
   *  idle one is dropped and re-read from persistence on its next use. Omitted → unbounded.
   *  A positive integer, and only with `persistence` — without it the map is the storage. */
  sessionCacheLimit?: number;
  /** 16 §4.2, §5.3. Omitted → no session is ever offered content. */
  content?: ContentChannel;
}

/**
 * 16 §5.7: the versions a session's strings are drawn from, oldest first — its starting version,
 * or the last migration entry's `to` when the log carries one, then every content entry's `to`
 * after it. A migration restamps the save onto content that may not hold the earlier epochs'
 * keys at all, so nothing before the last one is live.
 */
function liveEpochs(state: GameState): string[] {
  const log = state.actionLog;
  let lastMigration = -1;
  log.forEach((entry, index) => {
    if (isEpochEntry(entry) && entry.system === "migration") lastMigration = index;
  });
  const migration = log[lastMigration];
  const start = migration !== undefined && isEpochEntry(migration)
    ? migration.to
    : startingCampaignVersion(log, state.campaignVersion)!;
  const versions = [start];
  for (const entry of log.slice(lastMigration + 1)) {
    if (isEpochEntry(entry)) versions.push(entry.to);
  }
  return versions;
}

/**
 * A `sessionId`/`saveId` never enters `GameState` — it's store metadata, the same category
 * `traceId`/`spanId` fall into (plan 14 Decision 8). `crypto.randomUUID()` matches
 * `defaultIdSource`'s own choice for exactly the same reason: this is the one place
 * unpredictability is legitimate.
 */
function mintId(): string {
  return crypto.randomUUID();
}

/** Session id for `createSession`/`loadGame` — `recordIds`, when supplied, replaces
 *  only this call site and the one in `newSaveId` below; `traceId`/`spanId` keep minting
 *  through `mintId()` unconditionally (06 §5.7's `RecordIdSource` governs session and save
 *  ids only — trace and span ids are per-command correlation, not host-addressed records). */
function newSessionId(recordIds: RecordIdSource | undefined): string {
  return recordIds ? recordIds.newSessionId() : mintId();
}

function newSaveId(recordIds: RecordIdSource | undefined): string {
  return recordIds ? recordIds.newSaveId() : mintId();
}

/**
 * Builds the short-lived per-command decorator `Emitter` (05 §6.1) that turns every bare
 * `EngineEvent` the decorated engine emits into a stamped `EmittedRecord`, forwarded to the
 * store's configured boundary sink. Scoped to one command by construction — nothing here
 * outlives the call that builds it.
 */
function buildDecorator(
  clock: Clock,
  sink: EmittedRecordSink,
  ctx: {
    traceId: string;
    spanId: string;
    attempt: number;
    sessionId?: string;
    experiments?: Readonly<Record<string, string>>;
  },
): Emitter {
  return {
    emit(event) {
      const record: EmittedRecord = {
        event,
        emittedAt: clock.now(),
        traceId: ctx.traceId,
        spanId: ctx.spanId,
        attempt: ctx.attempt,
        ...(ctx.sessionId !== undefined ? { sessionId: ctx.sessionId } : {}),
        ...(ctx.experiments !== undefined ? { experiments: ctx.experiments } : {}),
      };
      // Same "must not throw, and the core defends anyway" contract as safeEmit
      // (observability/emitter.ts, 05 §10) — a faulty EmittedRecordSink must not be able
      // to abort a session-store command.
      try {
        sink.write(record);
      } catch {
        // Discarded — see safeEmit's doc comment; the same reasoning applies here.
      }
    },
  };
}

/**
 * `deserialize` on a blob this store produced itself should always succeed. A failure here
 * is unreachable except through store corruption, and is treated the same defensive way
 * `kernel/engine.ts` treats its own "can only happen via a foreign state" checks.
 */
function mustDeserialize(engine: Engine, blob: string): GameState {
  const result = engine.deserialize(blob);
  if (!result.ok || !result.value) {
    throw new Error("session store: a stored blob failed to deserialize against its own engine");
  }
  return result.value;
}

/**
 * Runs `fn` after every operation already queued on `key` has settled, and returns its result.
 * The queue entry is removed once its last run settles — only while it is still the map's
 * current tail, so an operation queued behind it in the meantime keeps its place (S127).
 */
export function runExclusive<T>(locks: Map<string, Promise<unknown>>, key: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  const tail = run.then(
    () => undefined,
    () => undefined,
  );
  locks.set(key, tail);
  void tail.then(() => {
    if (locks.get(key) === tail) locks.delete(key);
  });
  return run;
}

function createStore(options: InMemorySessionStoreOptions): SessionLayer {
  const { engine, registry } = options;
  // Read off `engine` rather than taken as a second, independently-suppliable option
  // (Qodo review, PR #92) — this is the same `KindRegistry` every gameplay call already
  // resolves `state.kindId` against, so `saveGame`/`loadGame`'s stamping and migration
  // dispatch structurally cannot disagree with it.
  const kinds = engine.kinds;
  // The engine's own response-alias map (06 §4). Both composition roots have already refused an
  // unlinked engine, so the identity fallback only satisfies the type.
  const aliases = engineAliases(engine) ?? IDENTITY_ALIASES;
  const clock = options.clock ?? defaultClock;
  const recordSink = options.recordSink ?? noopRecordSink;
  const recordIds = options.recordIds;
  const experiments = options.experiments;
  const sessionCacheLimit = options.sessionCacheLimit;
  if (sessionCacheLimit !== undefined) {
    if (!Number.isSafeInteger(sessionCacheLimit) || sessionCacheLimit < 1) {
      throw new RangeError("session store: sessionCacheLimit must be a positive integer");
    }
    if (!options.persistence) {
      throw new RangeError("session store: sessionCacheLimit requires persistence — without it the cache is the storage");
    }
  }

  // With `persistence`, `sessions` is a cache — bounded when `sessionCacheLimit` is set, in
  // least-recently-used order (the Map's insertion order, refreshed on every use but a
  // `readSource`, which leaves the cache alone) — and `saves` stays empty: a save
  // is read from persistence each time (S127). Without it, both maps are the storage and are
  // never trimmed.
  const sessions = new Map<string, SessionRecord>();
  const saves = new Map<string, SaveRecord>();
  // Sessions a command is holding a record for, from its `getSession` to its settling. Never
  // evicted: a second command would re-read the row into a second object, and the two would
  // write over each other with no adapter conflict to catch it on a single-writer host.
  const pinnedSessions = new Map<string, number>();
  // A persistence read in flight, shared by every caller that misses the cache for the same
  // session meanwhile — for the same reason: two reads would make two objects.
  const sessionReads = new Map<string, Promise<SessionRecord>>();
  // Sessions deleted while a command still held them (§7.4). The command finds its id here
  // once it has the lock; the entry goes with the last pin, so nothing accumulates.
  const deletedWhileHeld = new Set<string>();
  // Who is waiting for a session's last pin to be released — `forget` (06 §5.2).
  const unpinWaiters = new Map<string, (() => void)[]>();
  // Per-session serialization. `withCommand`'s `await Promise.resolve()` (Decision 9) is
  // what makes cross-session concurrency genuinely interleave for the isolation test — but
  // the same yield point would let two commands against the *same* session both read
  // `record.blob` before either writes it back, losing an update. Queuing same-session
  // commands behind their predecessor closes that without affecting cross-session
  // concurrency at all, since each sessionId gets its own independent queue.
  const sessionLocks = new Map<string, Promise<unknown>>();
  // Same reasoning, one lock domain over: `upsertAchievements`'s load→merge→save is
  // itself a read-modify-write, and two *different* sessions can share the same
  // `profileId` (that's the whole point of a profile) — `sessionLocks` alone doesn't
  // serialize that. A second, independent lock domain keyed by `profileId` closes it
  // without coupling to session locking at all.
  const profileLocks = new Map<string, Promise<unknown>>();
  // A third, independent lock domain (04 §7): a save outlives the session that wrote it,
  // and `deleteSave` is addressed by `saveId` alone, so its compare-and-delete needs its
  // own queue rather than either of the two above.
  const saveLocks = new Map<string, Promise<unknown>>();

  /** Caches `record` as the most recently used session, then trims to `sessionCacheLimit`. */
  function cacheSession(sessionId: string, record: SessionRecord): void {
    sessions.delete(sessionId);
    sessions.set(sessionId, record);
    trimSessions();
  }

  /** Drops the least recently used unpinned sessions until the cache is within its limit. A
   *  cache full of pinned sessions stays over it until one is released. */
  function trimSessions(): void {
    if (sessionCacheLimit === undefined) return;
    for (const sessionId of sessions.keys()) {
      if (sessions.size <= sessionCacheLimit) return;
      if (!pinnedSessions.has(sessionId)) sessions.delete(sessionId);
    }
  }

  /** `fn` with `sessionId`'s record, pinned in the cache until `fn` settles. */
  async function holdSession<T>(sessionId: string, fn: (record: SessionRecord) => Promise<T>): Promise<T> {
    pinnedSessions.set(sessionId, (pinnedSessions.get(sessionId) ?? 0) + 1);
    try {
      return await fn(await getSession(sessionId));
    } finally {
      const pins = (pinnedSessions.get(sessionId) ?? 1) - 1;
      if (pins === 0) {
        pinnedSessions.delete(sessionId);
        deletedWhileHeld.delete(sessionId);
        const waiters = unpinWaiters.get(sessionId) ?? [];
        unpinWaiters.delete(sessionId);
        for (const wake of waiters) wake();
      } else pinnedSessions.set(sessionId, pins);
      trimSessions();
    }
  }

  function unknownSession(sessionId: string, operation: string): SessionStoreErrorValue {
    return new SessionStoreErrorValue(operation, "unknown_session", `session store: unknown sessionId "${sessionId}"`);
  }

  /** A command's turn on the session lock. A session deleted while it queued is gone (§7.4). */
  function lockSession<T>(sessionId: string, fn: () => Promise<T>): Promise<T> {
    return runExclusive(sessionLocks, sessionId, async () => {
      if (deletedWhileHeld.has(sessionId)) throw unknownSession(sessionId, "session");
      return fn();
    });
  }

  async function getSession(sessionId: string): Promise<SessionRecord> {
    const record = sessions.get(sessionId);
    if (record) {
      if (sessionCacheLimit !== undefined) cacheSession(sessionId, record);
      return record;
    }
    const pending = sessionReads.get(sessionId);
    if (pending) return pending;
    const read = readSession(sessionId);
    sessionReads.set(sessionId, read);
    try {
      return await read;
    } finally {
      sessionReads.delete(sessionId);
    }
  }

  async function readSession(sessionId: string): Promise<SessionRecord> {
    try {
      const stored = await options.persistence?.sessions.get(sessionId);
      if (stored) {
        // Copied: the store publishes a committed write onto its cached record in place, and
        // an adapter that hands back its own object would see that mutation in its stored row.
        const restored: SessionRecord = { ...stored };
        cacheSession(sessionId, restored);
        return restored;
      }
    } catch {
      throw new SessionStoreErrorValue("session", "storage_failure");
    }
    throw unknownSession(sessionId, "session");
  }

  /**
   * 06 §5.2. Waits until no command holds `sessionId` and no persistence read for it is in
   * flight, then drops the cached record without writing it. A command pins the session before
   * it queues on `sessionLocks` and releases it after, so the pin covers the queue too. Each
   * wait is re-checked, since a command can arrive while another settles. Every read that began
   * before the call has settled by the drop, so whatever it cached goes with it.
   */
  async function forget(sessionId: string): Promise<void> {
    for (;;) {
      const read = sessionReads.get(sessionId);
      if (read) {
        await read.catch(() => undefined);
        continue;
      }
      if (pinnedSessions.has(sessionId)) {
        await new Promise<void>((wake) => {
          unpinWaiters.set(sessionId, [...(unpinWaiters.get(sessionId) ?? []), wake]);
        });
        continue;
      }
      break;
    }
    sessions.delete(sessionId);
  }

  async function getSave(saveId: string, operation = "loadGame"): Promise<SaveRecord> {
    if (!options.persistence) {
      const record = saves.get(saveId);
      if (record) return record;
      throw new SessionStoreErrorValue(operation, "unknown_save", `session store: unknown saveId "${saveId}"`);
    }
    try {
      const stored = await options.persistence.saves.get(saveId);
      if (stored) return { ...stored };
    } catch {
      throw new SessionStoreErrorValue(operation, "storage_failure");
    }
    throw new SessionStoreErrorValue(operation, "unknown_save", `session store: unknown saveId "${saveId}"`);
  }

  /** The one persistence failure the store classifies rather than flattening (§7.2) —
   *  shared by `writeSession`'s inline check and `deleteSave`'s conditional remove. */
  function isPersistenceConflict(error: unknown): boolean {
    return typeof error === "object" && error !== null && "name" in error && error.name === SESSION_PERSISTENCE_CONFLICT;
  }

  async function writeSession(record: SessionRecord): Promise<void> {
    if (!options.persistence) return;
    try {
      await options.persistence.sessions.put(record as StoredSessionRecord);
    } catch (error) {
      if (
        typeof error === "object"
        && error !== null
        && "name" in error
        && error.name === SESSION_PERSISTENCE_CONFLICT
      ) {
        throw new SessionStoreErrorValue("session", "concurrent_modification");
      }
      throw new SessionStoreErrorValue("session", "storage_failure");
    }
  }

  /**
   * Durable first, then published (20-contract.md §7.2): the write is made from a candidate
   * copy, and `record` — the object every query and every queued command reads — takes the
   * candidate's fields only once the write has returned. A query running while the write is
   * pending serves the last committed state, and a refused write leaves nothing to undo.
   *
   * On a conflict the record is evicted as well: another writer committed past it, so the
   * retry the shipped message asks for re-reads persistence. A `storage_failure` keeps it, since
   * there the cache was right and only the write failed. A command already queued on this lock
   * still holds the unchanged object, and offers its stale revision, so the adapter refuses it
   * rather than accepting a successor of the refused write.
   */
  async function commitSession(record: SessionRecord, next: Pick<SessionRecord, "blob" | "updatedAt" | "revision" | "checkpoints">): Promise<void> {
    const candidate: SessionRecord = { ...record, ...next };
    try {
      await writeSession(candidate);
    } catch (error) {
      if (error instanceof SessionStoreErrorValue && error.code === "concurrent_modification" && sessions.get(record.sessionId) === record) {
        sessions.delete(record.sessionId);
      }
      throw error;
    }
    Object.assign(record, next);
  }

  async function writeSave(record: SaveRecord): Promise<void> {
    if (!options.persistence) return;
    try {
      await options.persistence.saves.put(record as StoredSaveRecord);
    } catch {
      throw new SessionStoreErrorValue("saveGame", "storage_failure");
    }
  }

  /**
   * The five **commands** 05 §6.1 names get a span: `createSession`, `resumeSession`,
   * `submitAction`, `saveGame`, `loadGame`. Each mints a fresh `traceId`/`spanId`, yields
   * once (plan 14 Decision 9 — what makes the concurrency property test meaningful rather
   * than a restatement of JS's run-to-completion semantics), then hands the caller an
   * engine rebound to this command's stamping decorator.
   */
  /** The channel's offer for `scope`, or undefined for none. A throw, or an answer that is not
   *  a version, is read as no offer (16 §5.3): a host defect in a policy hook must not stop a
   *  player mid-turn. */
  function offeredVersion(scope: ContentScope): string | undefined {
    if (!options.content) return undefined;
    try {
      const offered = options.content.current(scope);
      return typeof offered === "string" ? offered : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * One adoption point (16 §5.3), called under the session lock: `state` moved onto the
   * channel's offer, or `state` itself — the same object — when there is no offer, the offer
   * is the version it is on, or the engine refuses it. A refusal is never an error: the
   * session stays pinned and the command it rides on completes (C25).
   */
  function adoptOffered(decoratedEngine: Engine, state: GameState, record: SessionRecord): GameState {
    const offered = offeredVersion({
      campaignId: state.campaignId,
      sessionId: record.sessionId,
      ...(record.profileId !== undefined ? { profileId: record.profileId } : {}),
    });
    if (offered === undefined || offered === state.campaignVersion) return state;
    const adoption = decoratedEngine.adoptContent(state, offered);
    return adoption.adopted ? adoption.state : state;
  }

  function newSpan(): CommandSpan {
    return { traceId: mintId(), spanId: mintId() };
  }

  /** The stamping emitter for one command's span, attributed to `sessionId` (05 §6.1). */
  function commandEmitter(span: CommandSpan, sessionId: string | undefined, attempt: number): Emitter {
    return buildDecorator(clock, recordSink, {
      ...span,
      attempt,
      ...(sessionId !== undefined ? { sessionId } : {}),
      ...(experiments !== undefined ? { experiments } : {}),
    });
  }

  /**
   * Runs `fn` against an engine decorated for one command. `emitter` is that same decorator,
   * for the session events (05 §8.1) the layer emits itself. `tap` sits between the engine and
   * the decorator and holds what the engine emitted, for a checkpoint (§7.2); the layer's own
   * events bypass it. `span` lets a command that already emitted under a span
   * (`branchSession`'s source records) keep it.
   */
  async function withCommand<T>(
    sessionId: string | undefined,
    attempt: number,
    fn: (decoratedEngine: Engine, emitter: Emitter, tap: EventTap) => T | Promise<T>,
    span: CommandSpan = newSpan(),
  ): Promise<T> {
    await Promise.resolve();
    const decorator = commandEmitter(span, sessionId, attempt);
    const tap = createEventTap(decorator);
    return await fn(engine.withEmitter(tap), decorator, tap);
  }

  /**
   * `record`'s checkpoints with `added` appended (§7.2). An entry `checkpointOf` could not
   * digest is skipped, never refused.
   */
  function withCheckpoints(
    existing: readonly SessionCheckpoint[] | undefined,
    ...added: (SessionCheckpoint | undefined)[]
  ): readonly SessionCheckpoint[] {
    return [...(existing ?? []), ...added.filter((checkpoint): checkpoint is SessionCheckpoint => checkpoint !== undefined)];
  }

  /** `source`'s checkpoints for the entries `plan` retains, in log order, each copied. */
  function retainedCheckpoints(source: SessionRecord, plan: ReplayPlan): SessionCheckpoint[] {
    return (source.checkpoints ?? [])
      .filter((checkpoint) => checkpoint.seq < plan.retained.length)
      .map((checkpoint) => ({ ...checkpoint }))
      .sort((a, b) => a.seq - b.seq);
  }

  /**
   * `adoptOffered`, and the adoption's checkpoint when it adopted. `tap` is emptied first, so
   * the checkpoint covers the adoption's own events only.
   */
  function adoptWithCheckpoint(
    decoratedEngine: Engine,
    tap: EventTap,
    state: GameState,
    record: SessionRecord,
  ): { state: GameState; checkpoint?: SessionCheckpoint } {
    tap.take();
    const adopted = adoptOffered(decoratedEngine, state, record);
    if (adopted === state) return { state };
    const checkpoint = checkpointOf(adopted, tap.take());
    return checkpoint ? { state: adopted, checkpoint } : { state: adopted };
  }

  /**
   * `session.replay.refused` (05 §8.1) for a typed replay refusal, then the refusal itself,
   * unchanged. Anything else — the defensive throws — passes through unrecorded.
   */
  function refusedReplay(emitter: Emitter, operation: string, error: unknown): never {
    if (error instanceof SessionStoreErrorValue) {
      const { name, severity } = SESSION_EVENTS.replayRefused;
      emitSystemEvent(emitter, name, severity, { reason: error.code, data: { operation } });
    }
    throw error;
  }

  /**
   * The gates a replay of `source` passes, in `branchSession`'s order (§7.4), each refusal
   * typed under `operation` and raised before anything is created, so a refusal writes
   * nothing. Without `atActionCount` the whole log is replayed.
   */
  function planReplay(operation: string, source: SessionRecord, atActionCount?: number): ReplayPlan {
    if (!source.replayCompatible) {
      throw new SessionStoreErrorValue(operation, "invalid_state");
    }
    const sourceState = mustDeserialize(engine, source.blob);
    const log = sourceState.actionLog;
    // 16 §3.5: a migration entry implies a migrated load, which no replay can perform. The
    // record already refuses above wherever one exists; this makes it readable from the log.
    if (log.some((entry) => isEpochEntry(entry) && entry.system === "migration")) {
      throw new SessionStoreErrorValue(operation, "invalid_state");
    }
    // `atActionCount` counts entries of every type, so a fork may fall either side of an
    // adoption (16 §5.6).
    const at = atActionCount ?? log.length;
    if (!Number.isInteger(at) || at < 0 || at > log.length) {
      throw new SessionStoreErrorValue(operation, "invalid_fork_point");
    }
    const retained = log.slice(0, at);
    const startVersion = startingCampaignVersion(log, sourceState.campaignVersion)!;
    // Every epoch the replay stands on — the start and each retained adoption's target —
    // must still be held.
    const named = [startVersion, ...retained.filter(isEpochEntry).map((entry) => entry.to)];
    const isHeld = (version: string): boolean =>
      engine.content.resolve(sourceState.campaignId, version)?.campaigns.get(sourceState.campaignId)?.version === version;
    if (!named.every(isHeld)) {
      throw new SessionStoreErrorValue(operation, "unknown_campaign");
    }
    return { sourceState, retained, startVersion, initialization: branchInitialization(source, kinds[sourceState.kindId], operation) };
  }

  /**
   * Re-runs `plan` on `replayEngine`: a fresh game from the source's `{ campaignId, seed }` on
   * the log's starting version (16 §5.6), its `gameId` then pinned to the source's own,
   * because `gameId` is opaque, serialized data the engine never parses, compares, or derives
   * from (§2) — overwriting it after creation is exactly what a pinned `IdSource.newGameId`
   * would have produced (§7.4, "Reproducing a stored session from its log").
   */
  function replayPlan(operation: string, replayEngine: Engine, plan: ReplayPlan): GameState {
    const { sourceState, retained, startVersion, initialization } = plan;
    // The source's own initialization, never the profile as it is now (§7.1), and a copy of
    // it, so nothing `initialState` does reaches the record.
    const created = replayEngine.createGame({
      campaignId: sourceState.campaignId,
      seed: sourceState.seed,
      ...(initialization.kindProfileData !== undefined ? { kindProfileData: structuredClone(initialization.kindProfileData) } : {}),
    }, startVersion);
    if (!created.ok || !created.value) {
      // Defensive, same class as mustDeserialize's own throw: the starting epoch was just
      // resolved by the same id/version in `planReplay`.
      throw new Error(`session store: ${operation} — createGame rejected for an already-validated campaign`);
    }
    let state: GameState = { ...created.value, gameId: sourceState.gameId };
    for (const logged of retained) {
      if (isResultEntry(logged)) {
        // S184: a host's report replays like an action — accepted once, so a refusal now means
        // the kind has since narrowed what it accepts.
        const reported = replayEngine.reportResult(state, logged.report);
        if (!reported.ok || !reported.value) throw new SessionStoreErrorValue(operation, "history_not_replayable");
        state = reported.value;
        continue;
      }
      if (!isLoggedAction(logged)) {
        // 16 §5.6: a recorded adoption must adopt again. One the kind now refuses means the
        // log cannot be reproduced, and nothing has been written yet.
        const adoption = replayEngine.adoptContent(state, logged.to);
        if (!adoption.adopted) throw new SessionStoreErrorValue(operation, "invalid_state");
        state = adoption.state;
        continue;
      }
      const result = replayEngine.submitAction(state, logged.actionId, logged.params);
      if (!result.ok || !result.value) {
        // Every entry was accepted once (04 §4 logs only an action that advanced the state),
        // but a kind can since have narrowed what it accepts — S136's undeclared-params
        // refusal is the first case. The log then cannot be reproduced. S170 gives it its own
        // code, so a host can tell it from a corrupt record; nothing has been written yet.
        throw new SessionStoreErrorValue(operation, "history_not_replayable");
      }
      state = result.value;
    }
    return state;
  }

  /**
   * `sessionId`'s record, at least as new as the durable one. The caller holds the session
   * lock. With persistence, the stored record is read and taken when its `revision` is higher
   * than the cached one's, so another host's committed submission is not lost to a stale cache
   * entry. A record cached here and absent there was deleted: the cached one is dropped.
   * Nothing is cached, and a record still stored leaves the cached one as it was.
   */
  async function currentRecord(
    sessionId: string,
    operation: string,
  ): Promise<{ record: SessionRecord; storedNewerThanCached: boolean }> {
    const cached = sessions.get(sessionId);
    if (!options.persistence) {
      if (cached) return { record: cached, storedNewerThanCached: false };
      throw unknownSession(sessionId, operation);
    }
    let stored: StoredSessionRecord | undefined;
    try {
      stored = await options.persistence.sessions.get(sessionId);
    } catch {
      throw new SessionStoreErrorValue(operation, "storage_failure");
    }
    if (!stored) {
      sessions.delete(sessionId);
      throw unknownSession(sessionId, operation);
    }
    if (!cached || stored.revision > cached.revision) {
      return { record: { ...stored }, storedNewerThanCached: cached !== undefined };
    }
    return { record: cached, storedNewerThanCached: false };
  }

  /**
   * A copy of `sessionId`'s record for a replay to start from, at least as new as the durable
   * record when its lock was taken: `captureSession` (S169) and `branchSession` (S200) share it.
   * The cached record is left as it was, and the read is not a use the cache limit counts.
   *
   * Queued behind every command already holding the session, so a read during a write sees its
   * outcome — the record a commit publishes in place, or the one a failure leaves — never the
   * attempt.
   */
  async function readSource(
    sessionId: string,
    operation: string,
  ): Promise<{ source: SessionRecord; storedNewerThanCached: boolean }> {
    return runExclusive(sessionLocks, sessionId, async () => {
      const { record, storedNewerThanCached } = await currentRecord(sessionId, operation);
      return { source: { ...record }, storedNewerThanCached };
    });
  }

  /**
   * One committed command — a player action or a host-reported result (S184) — under the
   * session lock: the attempt counter, the checkpoints, content adoption, the write, and the
   * profile upserts, all identical whichever entry point `dispatch` calls.
   */
  async function commitCommand(
    sessionId: string,
    dispatch: (decoratedEngine: Engine, state: GameState) => ActionResult,
  ): Promise<SessionActionResult> {
    return holdSession(sessionId, async (record) => {

      return lockSession(sessionId, () => {
        // Increments before dispatch, including for a submission that goes on to be
        // rejected — plan 14 Decision 4. `attempt: 1` on the first submission, not `0`.
        // Deferred to inside the lock so two same-session submissions still attempt in
        // the order they acquire it, not the order they were called.
        record.attemptCounter += 1;
        const attempt = record.attemptCounter;

        return withCommand(sessionId, attempt, async (decoratedEngine, _emitter, tap) => {
          const state = mustDeserialize(decoratedEngine, record.blob);
          tap.take();
          const result = dispatch(decoratedEngine, state);

          if (result.ok && result.value) {
            const newState = result.value;
            // §7.2: the action's checkpoint, over only what its own resolution emitted.
            const actionCheckpoint = checkpointOf(newState, tap.take());
            // 16 §5.3: after the action commits, in the action's own write. The player
            // resolved what they were shown; the next scene is the first drawn from the
            // adopted content, and the messages stay the old epoch's.
            const { state: committed, checkpoint: adoptionCheckpoint } = adoptWithCheckpoint(decoratedEngine, tap, newState, record);
            try {
              await commitSession(record, {
                blob: decoratedEngine.serialize(committed),
                updatedAt: clock.now(),
                revision: record.revision + 1,
                checkpoints: withCheckpoints(record.checkpoints, actionCheckpoint, adoptionCheckpoint),
              });
            } catch (error) {
              // The counter incremented above is part of `StoredSessionRecord`, so leaving it
              // raised keeps the cache one attempt ahead of a record persistence never took,
              // and `getSession` is cache-first.
              record.attemptCounter = attempt - 1;
              throw error;
            }

            // "After a successful action" (04 §7.1) — never on rejection, and never
            // before the engine call above has already returned (plan 15 Decision 3).
            // Locked per-profileId (not just per-session): two different sessions can
            // share a profileId, and the upsert itself is a load-modify-save that would
            // otherwise race across them. Caught, not propagated: a throwing/rejecting
            // ProfileStore must degrade to a warning, the same as an explicit
            // profile_write_failed — it must never abort a command whose game action has
            // already advanced and been persisted.
            const { profiles } = options;
            let profileWarnings: ValidationWarning[] = [];
            if (profiles && record.profileId) {
              const profileId = record.profileId;
              try {
                profileWarnings = await runExclusive(profileLocks, profileId, async () => {
                  const achievementWarnings = await upsertAchievements(profiles, profileId, state.campaignId, result.changes);
                  const kind = kinds[state.kindId];
                  // The epoch the action resolved on, which is the registry's only while the
                  // session has never been on another (16 §5.2).
                  const campaign = decoratedEngine.content.resolve(state.campaignId, state.campaignVersion)?.campaigns.get(state.campaignId)
                    ?? registry.campaigns.get(state.campaignId)!;
                  const kindDataWarnings = await upsertKindProfileData(profiles, profileId, kind, campaign, result.changes);
                  // "After an action whose AdvanceResult.status is ended" (04 §7.1) — the
                  // same write as the achievement and kind-data upserts, on the same lock.
                  if (newState.status !== "ended") return [...achievementWarnings, ...kindDataWarnings];
                  const terminalId = kind.outcome(newState.kindState).terminalId;
                  const terminalWarnings = await upsertTerminals(profiles, profileId, state.campaignId, terminalId);
                  return [...achievementWarnings, ...kindDataWarnings, ...terminalWarnings];
                });
              } catch {
                profileWarnings = [{ code: "profile_write_failed", messageKey: "core.reason.profile_write_failed", path: profileId }];
              }
            }

            return toPlayerResult({
              ok: true,
              scene: decoratedEngine.scene(committed),
              errors: result.errors,
              warnings: [...result.warnings, ...profileWarnings],
              changes: result.changes,
              messages: result.messages,
            }, aliases);
          }

          return toPlayerResult({ ok: false, errors: result.errors, warnings: result.warnings, changes: result.changes, messages: result.messages }, aliases);
        });
      });
    });
  }

  return {
    forget,
    // ── Queries — no span, no decorator (05 §6.1 names only the five commands below) ──
    async listCampaigns(profileId?: string): Promise<CampaignCatalog> {
      // Session-free (04 §7.3) — no session lock, no engine call. Progress is read here,
      // through the store's own ProfileStore, and nowhere near resolution — `advance`
      // and `project` never see a profile.
      const profile = profileId !== undefined && options.profiles ? (await options.profiles.load(profileId)).profile : undefined;

      const strings: Record<string, string> = {};
      const campaigns: CampaignSummary[] = [...registry.campaigns.values()].map((campaign) => {
        const titleText = registry.strings.get(campaign.titleKey);
        if (titleText !== undefined) strings[campaign.titleKey] = titleText;

        let progress: CampaignProgress | undefined;
        const terminalCount = kinds[campaign.kindId]?.terminalCount;
        if (profile && terminalCount) {
          const discovered = new Set(
            profile.terminals.filter((t) => t.campaignId === campaign.id).map((t) => t.terminalId),
          ).size;
          progress = { discovered, total: terminalCount(campaign) };
        }

        return {
          campaignId: campaign.id,
          kindId: campaign.kindId,
          titleKey: campaign.titleKey,
          ...(progress !== undefined ? { progress } : {}),
        };
      });

      return { campaigns, strings };
    },

    async getScene(sessionId: string): Promise<Scene> {
      const record = await getSession(sessionId);
      const state = mustDeserialize(engine, record.blob);
      return engine.scene(state);
    },

    async getView(sessionId: string): Promise<PlayerView> {
      const record = await getSession(sessionId);
      const state = mustDeserialize(engine, record.blob);
      return engine.view(state, record.audience);
    },

    async getStrings(sessionId: string): Promise<StringTable> {
      // C27 (16 §5.7): the union of the live epochs' tables, oldest first, so each key ends on
      // the most recent epoch that defines it. Each epoch contributes its whole frozen
      // registry table — plan 14 Decision 7: a registry has no per-campaign string partition
      // to narrow by. A session that never adopted has one live epoch, and gets its table.
      //
      // C28/C29 (20-contract §7): an epoch contributes only its authored strings; every
      // engine-owned key resolves to the running catalog's text, under its response alias
      // where it takes one — so a colliding `k` is the authored text and `alias(k)` the engine's.
      const record = await getSession(sessionId);
      const state = mustDeserialize(engine, record.blob);
      const table: Record<string, string> = {};
      for (const version of liveEpochs(state)) {
        // Every live epoch resolves through an append-only archive; one a host-supplied
        // archive no longer holds contributes nothing rather than failing the query.
        const epoch = engine.content.resolve(state.campaignId, version);
        if (!epoch) continue;
        for (const [key, text] of registryAuthoredStrings(epoch, aliases.catalog)) {
          table[key] = text;
        }
      }
      for (const [key, text] of aliases.catalog) {
        table[aliases.engineRef(key)] = text;
      }
      return table;
    },

    /** §7.4. Session-free, like `listCampaigns` — no session to lock or resolve. Reads
     *  `persistence.saves.listByProfile` when there is one, and the store's own map when
     *  there is not; never both, since with persistence the store holds no saves (S127). */
    async listSaves(profileId: string): Promise<readonly SaveSummary[]> {
      const byId = new Map<string, SaveRecord>();
      if (options.persistence) {
        try {
          for (const record of await options.persistence.saves.listByProfile(profileId)) {
            if (record.profileId === profileId) byId.set(record.saveId, record);
          }
        } catch {
          throw new SessionStoreErrorValue("listSaves", "storage_failure");
        }
      } else {
        for (const [saveId, record] of saves) {
          if (record.profileId === profileId) byId.set(saveId, record);
        }
      }

      return [...byId.values()]
        .sort((a, b) => {
          if (a.savedAt !== b.savedAt) return a.savedAt < b.savedAt ? 1 : -1;
          return a.saveId < b.saveId ? -1 : a.saveId > b.saveId ? 1 : 0;
        })
        .map((record) => ({
          saveId: record.saveId,
          campaignId: record.campaignId,
          savedAt: record.savedAt,
          savedAtSeq: record.savedAtSeq,
        }));
    },

    // ── Commands — spanned and stamped (05 §6.1) ──
    async createSession(config: CreateSessionConfig): Promise<SessionHandle> {
      const sessionId = newSessionId(recordIds);
      const audience = config.audience ?? "player";
      // 16 §5.2: asked once, for the version to start on. Creation, not adoption — the game
      // starts on that epoch with no content entry. No offer → the registry's version.
      const version = offeredVersion({
        campaignId: config.campaignId,
        sessionId,
        ...(config.profileId !== undefined ? { profileId: config.profileId } : {}),
      });
      const campaign = version === undefined
        ? registry.campaigns.get(config.campaignId)
        : engine.content.resolve(config.campaignId, version)?.campaigns.get(config.campaignId);
      const kind = campaign ? kinds[campaign.kindId] : undefined;
      const kindProfileData = await resolveKindProfileData(options.profiles, config.profileId, kind);
      const newGameConfig: NewGameConfig = {
        campaignId: config.campaignId,
        ...(config.seed !== undefined ? { seed: config.seed } : {}),
        audience,
        ...(kindProfileData !== undefined ? { kindProfileData } : {}),
      };

      return withCommand(sessionId, 0, async (decoratedEngine) => {
        const created = decoratedEngine.createGame(newGameConfig, version);
        if (!created.ok || !created.value) {
          // createSession's return type carries no error channel (session/types.ts) —
          // same reasoning as getSession's throw above.
          const code = created.errors[0]?.code ?? "unknown_campaign";
          throw new SessionStoreErrorValue("createSession", code === "unknown_campaign" ? code : "invalid_state");
        }
        const state = created.value;
        const now = clock.now();
        const record: SessionRecord = {
          sessionId,
          blob: decoratedEngine.serialize(state),
          audience,
          attemptCounter: 0,
          revision: 0,
          replayCompatible: true,
          createdAt: now,
          updatedAt: now,
          ...(config.profileId !== undefined ? { profileId: config.profileId } : {}),
          // An owned copy: the profile store's object may change after this, and the
          // branch replay this record exists for must see the value `initialState` saw.
          initialization: kindProfileData !== undefined ? { kindProfileData: structuredClone(kindProfileData) } : {},
        };
        await writeSession(record);
        cacheSession(sessionId, record);
        return { sessionId, scene: decoratedEngine.scene(state) };
      });
    },

    async resumeSession(sessionId: string): Promise<Scene> {
      return holdSession(sessionId, async (record) => {
        return lockSession(sessionId, () =>
          withCommand(sessionId, record.attemptCounter, async (decoratedEngine, _emitter, tap) => {
            const state = mustDeserialize(decoratedEngine, record.blob);
            const { state: adopted, checkpoint } = adoptWithCheckpoint(decoratedEngine, tap, state, record);
            if (adopted === state) return decoratedEngine.scene(state);

            // 16 §5.3: its own write, at revision + 1. Adoption never fails a command, so a
            // refused write leaves the unadopted record in place and serves its scene; the next
            // adoption point offers again. A conflict evicts the record as `submitAction` does,
            // since another writer committed past it.
            try {
              await commitSession(record, {
                blob: decoratedEngine.serialize(adopted),
                updatedAt: clock.now(),
                revision: record.revision + 1,
                checkpoints: withCheckpoints(record.checkpoints, checkpoint),
              });
            } catch (error) {
              if (!(error instanceof SessionStoreErrorValue)) throw error;
              return decoratedEngine.scene(state);
            }
            return decoratedEngine.scene(adopted);
          }),
        );
      });
    },

    async submitAction(sessionId: string, actionId: string, params?: ActionParams): Promise<SessionActionResult> {
      return commitCommand(sessionId, (decoratedEngine, state) => decoratedEngine.submitAction(state, actionId, params));
    },

    async pendingResult(sessionId: string): Promise<PendingResult | null> {
      return holdSession(sessionId, async (record) =>
        lockSession(sessionId, async () => engine.pendingResult(mustDeserialize(engine, record.blob))),
      );
    },

    async reportResult(sessionId: string, report: ResultReport): Promise<SessionActionResult> {
      // S184: the host-only input. Not on `SessionStore`, so no client surface reaches it.
      return commitCommand(sessionId, (decoratedEngine, state) => decoratedEngine.reportResult(state, report));
    },

    async previewAction(sessionId: string, actionId: string, params?: ActionParams): Promise<SessionActionResult> {
      return holdSession(sessionId, async (record) => {

        // Shares the session queue with submissions so the preview cannot evaluate one version
        // while a neighbouring command persists another. It deliberately does not increment
        // attemptCounter, write record.blob, or touch profile persistence.
        return lockSession(sessionId, async () => {
          const state = mustDeserialize(engine, record.blob);
          const result = engine.previewAction(state, actionId, params);

          if (result.ok && result.value) {
            return toPlayerResult({
              ok: true,
              scene: engine.scene(result.value),
              errors: result.errors,
              warnings: result.warnings,
              changes: result.changes,
              messages: result.messages,
            }, aliases);
          }

          return toPlayerResult({ ok: false, errors: result.errors, warnings: result.warnings, changes: result.changes, messages: result.messages }, aliases);
        });
      });
    },

    async saveGame(sessionId: string): Promise<SaveHandle> {
      return holdSession(sessionId, async (record) => {
        return lockSession(sessionId, () =>
          withCommand(sessionId, record.attemptCounter, async (decoratedEngine, emitter) => {
            const state = mustDeserialize(decoratedEngine, record.blob);
            // The epoch the state is on, so the envelope names the version a later load
            // resolves it from (16 §7) — the registry's only while the session never moved.
            const campaign = decoratedEngine.content.resolve(state.campaignId, state.campaignVersion)?.campaigns.get(state.campaignId);
            const kind = kinds[state.kindId];
            if (!campaign || !kind) {
              // Defensive, same class as mustDeserialize's own throw above: a state this
              // engine just resolved (deserializeState checks its epoch and kindId)
              // cannot fail either lookup except through store corruption.
              throw new Error("session store: saveGame — resolved state's campaign or kind is missing from the registry");
            }
            const envelope = buildSaveEnvelope({ state, kind, campaign, replayCompatible: record.replayCompatible });
            const saveId = newSaveId(recordIds);
            const blob = serializeSaveEnvelope(envelope);
            const save: SaveRecord = {
              saveId,
              campaignId: state.campaignId,
              blob,
              savedAt: clock.now(),
              savedAtSeq: state.actionLog.length,
              audience: record.audience,
              ...(record.profileId !== undefined ? { profileId: record.profileId } : {}),
              ...(record.initialization !== undefined ? { initialization: record.initialization } : {}),
            };
            // Durable first, then published (20-contract.md §7.2): a save whose write throws
            // must never be listed or loadable from this instance's cache, since no other
            // instance, and no restart of this one, would ever find it.
            await writeSave(save);
            if (!options.persistence) saves.set(saveId, save);
            emitSystemEvent(emitter, SESSION_EVENTS.saveWritten.name, SESSION_EVENTS.saveWritten.severity, {
              data: { bytes: new TextEncoder().encode(blob).length, actionCount: state.actionLog.length },
            });
            return { saveId, savedAtSeq: state.actionLog.length };
          }),
        );
      });
    },

    async loadGame(saveId: string): Promise<SessionHandle> {
      const save = await getSave(saveId);
      const sessionId = newSessionId(recordIds);

      return withCommand(sessionId, 0, async (decoratedEngine, emitter, tap) => {
        const resolution = resolveSaveEnvelope(save.blob, kinds, registry, (campaignId, version) => decoratedEngine.content.resolve(campaignId, version));
        if (!resolution.ok) {
          // No CommandResult channel on SaveHandle/SessionHandle to report this through —
          // same reasoning as createSession's throw above (plan 14, Design item 1).
          throw new SessionStoreErrorValue("loadGame", resolution.code);
        }
        // Re-validated through the engine's own deserialize — the same boundary check and
        // event emission every other state entering a session goes through, rather than
        // envelope.ts's own checks (necessarily narrower: they only need enough to compare
        // versions) standing in as a second, parallel guarantee.
        const loaded = mustDeserialize(decoratedEngine, decoratedEngine.serialize(resolution.state));
        // The saved audience and profileId both round-trip through SaveRecord (set in
        // saveGame above), never through the serialized envelope — a session created with
        // audience: "ai" must still be "ai" after save/load, and a profiled session must
        // not silently become anonymous (achievements would stop mirroring to the profile).
        const now = clock.now();
        const record: SessionRecord = {
          sessionId,
          blob: "",
          audience: save.audience,
          attemptCounter: 0,
          revision: 0,
          replayCompatible: resolution.replayCompatible,
          createdAt: now,
          updatedAt: now,
          ...(save.profileId !== undefined ? { profileId: save.profileId } : {}),
          ...(save.initialization !== undefined ? { initialization: save.initialization } : {}),
        };
        // 16 §5.3: the adoption point, persisted in the new session's first write. §7.2: a
        // loaded session starts with no checkpoints, since the saved one's are not carried; an
        // adoption made here is committed live, so it records its own.
        const { state, checkpoint } = adoptWithCheckpoint(decoratedEngine, tap, loaded, record);
        if (checkpoint) record.checkpoints = [checkpoint];
        record.blob = decoratedEngine.serialize(state);
        await writeSession(record);
        cacheSession(sessionId, record);
        // 05 §8: one `core.migration.applied` per migrator that ran, kind first, at the seq the
        // migrated state stands on. Emitted here, not in `Engine.migrateState` (a pass-through to
        // deserialize): the envelope is where a save is migrated. And only once the session is
        // written, so a load that fails leaves no migration record of a session that never opened (S173).
        const migrationEvents = makeResolutionEmitters(emitter, resolution.state.gameId, resolution.state.actionLog.length);
        for (const migration of resolution.migrations) {
          migrationEvents.core.emit(CORE_EVENTS.migrationApplied.name, CORE_EVENTS.migrationApplied.severity, {
            data: { migrator: migration.migrator, fromVersion: migration.fromVersion, toVersion: migration.toVersion },
          });
        }
        emitSystemEvent(emitter, SESSION_EVENTS.loadCompleted.name, SESSION_EVENTS.loadCompleted.severity, {
          data: { replayCompatible: record.replayCompatible, migrations: resolution.migrations.length },
        });
        return { sessionId, scene: decoratedEngine.scene(state) };
      });
    },

    /**
     * §7.4. A wrong-profile delete is indistinguishable from a missing save (D3) — both
     * raise `unknown_save` before the compare-and-delete is ever reached, so this never
     * confirms a `saveId`'s existence to a caller holding no claim on it. Locked per
     * `saveId` (D2): the local equality check covers the single-instance case, and a
     * conflict branded by a multi-instance adapter's own conditional delete covers the
     * rest — both routes leave every record untouched on failure (D1).
     */
    async deleteSave(profileId: string, saveId: string, expectedSavedAt: string): Promise<void> {
      return runExclusive(saveLocks, saveId, async () => {
        const record = await getSave(saveId, "deleteSave");
        if (record.profileId !== profileId) {
          throw new SessionStoreErrorValue("deleteSave", "unknown_save", `session store: unknown saveId "${saveId}"`);
        }
        if (record.savedAt !== expectedSavedAt) {
          throw new SessionStoreErrorValue("deleteSave", "concurrent_modification");
        }
        try {
          await options.persistence?.saves.delete(saveId, expectedSavedAt);
        } catch (error) {
          throw new SessionStoreErrorValue("deleteSave", isPersistenceConflict(error) ? "concurrent_modification" : "storage_failure");
        }
        saves.delete(saveId);
      });
    },

    /**
     * §7.4. The store supplies the precondition: the revision of the record whose ownership it
     * checked, so a write committed by another instance in between refuses the delete. A
     * mismatched `profileId` is indistinguishable from a missing session (E2).
     */
    async deleteSession(sessionId: string, profileId?: string): Promise<void> {
      return runExclusive(sessionLocks, sessionId, async () => {
        const { record } = await currentRecord(sessionId, "deleteSession");
        if (record.profileId !== profileId) throw unknownSession(sessionId, "deleteSession");
        try {
          await options.persistence?.sessions.delete(sessionId, record.revision);
        } catch (error) {
          if (!isPersistenceConflict(error)) throw new SessionStoreErrorValue("deleteSession", "storage_failure");
          sessions.delete(sessionId);
          throw new SessionStoreErrorValue("deleteSession", "concurrent_modification");
        }
        if (pinnedSessions.has(sessionId)) deletedWhileHeld.add(sessionId);
        // A read begun before the removal may still cache the record when it settles.
        for (let read = sessionReads.get(sessionId); read; read = sessionReads.get(sessionId)) {
          await read.catch(() => undefined);
        }
        sessions.delete(sessionId);
      });
    },

    /**
     * §7.4. A lifecycle operation, not a resolution — it never reaches a `Kind` and never
     * appears in `{ seed, actionLog }` (A1). The branch is replayed, not copied: a fresh
     * game is created from the source's `{ campaignId, seed }` on the log's starting
     * version (16 §5.6) and its `gameId` is then
     * pinned to the source's own, because `gameId` is opaque, serialized data the engine
     * never parses, compares, or derives from (§2) — overwriting it after creation is
     * exactly what a pinned `IdSource.newGameId` would have produced (§7.4, "Reproducing a
     * stored session from its log"). The new `sessionId` comes from `RecordIdSource`, not
     * `IdSource` — the port whose values never enter `GameState` (§7.4).
     */
    async branchSession(sessionId: string, atActionCount: number): Promise<SessionHandle> {
      // Read behind every command already queued on the source, so a branch cannot copy a write
      // that later fails, and never older than what another host had committed (S200). A source
      // that cannot be read reports `session`, as every command addressing a session does.
      const { source } = await readSource(sessionId, "session");
      // One span for the whole command. The replay records describe the source's log, so they
      // are attributed to the source session; the branch's own engine events to the branch.
      const span = newSpan();
      const sourceEmitter = commandEmitter(span, sessionId, source.attemptCounter);
      let plan: ReplayPlan;
      try {
        plan = planReplay("branchSession", source, atActionCount);
      } catch (error) {
        refusedReplay(sourceEmitter, "branchSession", error);
      }
      const { initialization } = plan;

      const branchSessionId = newSessionId(recordIds);

      return withCommand(branchSessionId, 0, async (decoratedEngine, _emitter, tap) => {
        const started = clock.now();
        let state: GameState;
        try {
          state = replayPlan("branchSession", decoratedEngine, plan);
        } catch (error) {
          refusedReplay(sourceEmitter, "branchSession", error);
        }
        const durationMs = elapsedMs(started, clock.now());
        emitSystemEvent(sourceEmitter, SESSION_EVENTS.replayCompleted.name, SESSION_EVENTS.replayCompleted.severity, {
          data: { operation: "branchSession", entries: plan.retained.length, ...(durationMs !== undefined ? { durationMs } : {}) },
        });

        const now = clock.now();
        const record: SessionRecord = {
          sessionId: branchSessionId,
          blob: "",
          audience: source.audience,
          attemptCounter: 0,
          revision: 0,
          replayCompatible: true,
          createdAt: now,
          updatedAt: now,
          ...(source.profileId !== undefined ? { profileId: source.profileId } : {}),
          initialization,
        };
        // 16 §5.3: the branch's own adoption point, persisted in its first write. A branch
        // taken before an adoption starts on the old epoch and is offered the new one here.
        // §7.2: the source's checkpoints up to the fork, then this adoption's own, if any.
        const adoption = adoptWithCheckpoint(decoratedEngine, tap, state, record);
        state = adoption.state;
        const checkpoints = withCheckpoints(retainedCheckpoints(source, plan), adoption.checkpoint);
        if (checkpoints.length > 0) record.checkpoints = checkpoints;
        record.blob = decoratedEngine.serialize(state);
        await writeSession(record);
        cacheSession(branchSessionId, record);
        return { sessionId: branchSessionId, scene: decoratedEngine.scene(state) };
      }, span);
    },

    /**
     * 20-contract.md, "Capturing a session": a whole-log replay through `branchSession`'s
     * gates, on an engine whose emitter drops every event, that keeps the replayed input and
     * discards the state. No record, cache entry or content offer results (F1), and of the
     * emitted records only `session.capture.completed` (S174), or `session.replay.refused`
     * for a refusal — none of the replay's own; the submissions are the log one to one (F2); nothing of the session's identity,
     * audience, timing or host reaches the fixture (F3). The replay's own `createGame` mints
     * a `gameId` that is overwritten and never read.
     *
     * Freshness (S169): a capture is at least as new as the durable record when its lock was
     * taken, and caches nothing — `readSource`.
     */
    async captureSession(sessionId: string, name: string): Promise<ReplayFixture> {
      const { source, storedNewerThanCached } = await readSource(sessionId, "captureSession");
      const emitter = commandEmitter(newSpan(), sessionId, source.attemptCounter);
      let plan: ReplayPlan;
      try {
        plan = planReplay("captureSession", source);
        // S139: the replay's own engine events go nowhere; only the capture's record is emitted.
        replayPlan("captureSession", engine.withEmitter({ emit: () => {} }), plan);
      } catch (error) {
        refusedReplay(emitter, "captureSession", error);
      }
      emitSystemEvent(emitter, SESSION_EVENTS.captureCompleted.name, SESSION_EVENTS.captureCompleted.severity, {
        data: { revision: source.revision, entries: plan.retained.length, storedNewerThanCached },
      });

      const { sourceState, retained, startVersion, initialization } = plan;
      const submissions: Submission[] = retained.map((logged) =>
        isLoggedAction(logged)
          ? { actionId: logged.actionId, ...(logged.params !== undefined ? { params: structuredClone(logged.params) } : {}) }
          : isResultEntry(logged)
            ? { result: structuredClone(logged.report) }
            : { adopt: logged.to },
      );
      // §7.4: the retained entries' checkpoints, as recorded. None, or some, never refuses.
      const checkpoints = retainedCheckpoints(source, plan);
      return {
        name,
        config: {
          campaignId: sourceState.campaignId,
          seed: sourceState.seed,
          ...(initialization.kindProfileData !== undefined ? { kindProfileData: structuredClone(initialization.kindProfileData) } : {}),
        },
        campaignVersion: startVersion,
        capturedUnder: ENGINE_VERSION,
        submissions,
        ...(checkpoints.length > 0 ? { checkpoints } : {}),
      };
    },
  };
}

/** The canonical session-layer composition root. */
export function createSessionLayer(host: SessionHost): SessionLayer {
  requireAliasLink("createSessionLayer", "host.engine", host.engine);
  return createStore(host);
}

/** Compatibility convenience for the default in-memory host. */
export function createInMemorySessionStore(options: InMemorySessionStoreOptions): SessionStore {
  requireAliasLink("createInMemorySessionStore", "options.engine", options.engine);
  return createStore(options);
}

/** 06 §4: both roots refuse an engine without the alias link rather than answer unaliased. */
function requireAliasLink(root: string, name: string, engine: Engine): void {
  if (engineAliases(engine) === undefined) {
    throw new TypeError(`${root}: ${name} must be an Engine returned by createEngine or withEmitter (06 §4) — it carries the response-alias map the session layer answers with`);
  }
}
