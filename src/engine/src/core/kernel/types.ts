/**
 * Kernel — the `GameState` envelope, the Kind seam, the pure engine, and the generic
 * scene/action surface.
 *
 * Contract: `04-core.md` §2–§6.
 */

import type { LocKey } from "../localization/types.js";
import type { RngHandle, StreamId } from "../determinism/types.js";
import type { ProjectionAudience, PlayerView } from "../projection/types.js";
import type { ValidationError, ValidationResult } from "../validation/types.js";
import type { Campaign, ComposedAttachment, ComposedModule, ContentRegistry } from "../registry/types.js";
import type { Emitter, EventName, ResolutionEmitter } from "../observability/types.js";
import type {
  CommandResult,
  OutcomeMessage,
  ReasonCode,
  StateChange,
} from "./reasons.js";

export type KindId = "story-graph" | "simulation" | "world-graph";

export type GameStatus = "active" | "ended" | "abandoned";

/**
 * The kind-agnostic envelope — the single most important type in the platform, and what
 * `advance`, `serialize` and the session store all operate on.
 *
 * Two rules this shape enforces structurally:
 *
 * - **No persisted RNG state.** Streams derive from `(seed, streamId)`, so the envelope
 *   stores the seed and nothing else. A stored generator state would be written every
 *   action, read by nothing, and free to drift from the derivable truth.
 * - **No wall-clock.** Timestamps live in the session-store record, outside replayable
 *   state; the eslint determinism guard bans `Date.now` in source for the same reason.
 */
export interface GameState {
  /** The shape of THIS envelope (04 §10.2) — distinct from `SaveEnvelope`'s own stamp. */
  formatVersion: number;
  /** From the `IdSource` port (06 §5.1); opaque to the core. */
  gameId: string;

  kindId: KindId;
  campaignId: string;
  /** The published version this game runs. Under content packs this is a digest of the
   *  resolved pack set, not the pack's own version (11 §6). */
  campaignVersion: string;

  /** The only randomness state. */
  seed: string;

  status: GameStatus;
  /** The kind's own state — opaque to the core, and deliberately not a union, so the
   *  dependency arrow keeps pointing from kinds to the core and never back. */
  kindState: unknown;

  /** Ordered entries — the replay spine. Player actions, plus an epoch entry wherever
   *  `campaignVersion` changed once the log carried one (04 §2; 16 §3.1). */
  actionLog: LoggedEntry[];
}

export type LoggedEntry = LoggedAction | LoggedContent | LoggedMigration | LoggedResult;

export interface LoggedAction {
  /** 0-based, monotonic across every entry type. A rejected action does not advance it. */
  seq: number;
  actionId: string;
  params?: Readonly<Record<string, string | number | boolean>>;
}

/** An adoption (16 §3.1): the state moved from epoch `from` to epoch `to`. */
export interface LoggedContent {
  /** Consumes a seq, exactly like an action. */
  seq: number;
  system: "content";
  /** The `campaignVersion` before adoption. */
  from: string;
  /** The `campaignVersion` after — the last epoch entry's `to` is `campaignVersion` (C26). */
  to: string;
}

/** A migrated load that changed `campaignVersion` on a log already carrying an epoch entry
 *  (04 §10.2; 16 §3.5). Never replayed. */
export interface LoggedMigration {
  /** Consumes a seq, exactly like an action. */
  seq: number;
  system: "migration";
  /** The `campaignVersion` the save was made under. */
  from: string;
  /** The `campaignVersion` the migration restamped. */
  to: string;
}

/** A result the trusted host reported and the kind accepted (S184). Replayed exactly like an
 *  action: a log carrying one is `formatVersion: 3`. */
export interface LoggedResult {
  /** Consumes a seq, exactly like an action. */
  seq: number;
  system: "result";
  report: ResultReport;
}

export type ActionParams = Readonly<Record<string, string | number | boolean>>;

/**
 * How an encounter the host ran itself ended (S184), reported through `SessionLayer` — never
 * through `SessionStore`, so no client can submit one. `ticket` names the wait the report
 * answers; `values` are judged against the declarations `PendingResult` carries.
 */
export interface ResultReport {
  readonly resultId: string;
  readonly ticket: number;
  readonly values: ActionParams;
}

/** One declared value with every bound read (S184; the shape S178's choice parameters use). */
export type ResolvedValueDecl =
  | { readonly type: "int"; readonly min: number; readonly max: number }
  | { readonly type: "bool" }
  | { readonly type: "enum"; readonly values: readonly string[] };

/** The result a state is waiting on: which one, the ticket a report must carry, and the
 *  values it must supply. */
export interface PendingResult {
  readonly resultId: string;
  readonly ticket: number;
  readonly values: Readonly<Record<string, ResolvedValueDecl>>;
}

// ---------------------------------------------------------------------------
// The Kind seam (§3)
// ---------------------------------------------------------------------------

/** Everything a kind needs to resolve, supplied by the core. */
export interface KindContext {
  readonly registry: ContentRegistry;
  readonly campaign: Campaign;
  /** This resolution's own stream, `action:${seq}`. Discarded when `advance` returns. */
  readonly rng: RngHandle;
  /** Any other stream from the same seed — the `agent`, `system` and `tick` variants
   *  that `ctx.rng` alone cannot reach (04 §3.1). Pure; persists nothing. */
  readonly derive: (streamId: StreamId) => RngHandle;
  readonly seq: number;
  /** This resolution's event handle. `emit` returns `void` by design, so nothing about
   *  a sink can reach the game (05 §2). */
  readonly emit: ResolutionEmitter;
}

/** The wider context the three projecting members receive (§3.1); `initialState`, `advance`
 *  and `migrateState` never do, which is what keeps an alias out of state (C29). */
export interface ProjectionContext extends KindContext {
  /** Maps an engine-owned `LocKey` to the key a response carries for it (§7, response
   *  aliases). The identity in production unless an authored key in the archive collides
   *  with an engine key; every engine-owned key under the forced-alias test context. */
  readonly engineRef: (key: LocKey) => LocKey;
}

export interface AdvanceResult<KState> {
  state: KState;
  /** `advance` never yields "abandoned" — that is session-only (§7). */
  status: "active" | "ended";
  changes: StateChange[];
  messages: OutcomeMessage[];
  /** Set iff the action was rejected; `state` is then unchanged. */
  error?: ValidationError;
}

/** A kind's judgement on moving a running state between two epochs of one campaign
 *  (16 §5.4). No changes and no messages: adoption is not play (C24). */
export type AdoptDecision<KState> =
  | { adopt: true; state: KState }
  | { adopt: false; reason: ReasonCode };

/** `AdvanceResult` minus `error`: a pre-validated campaign cannot fail to start. */
export interface InitialStateResult<KState> {
  state: KState;
  /** A kind that settles at start may already be ended. */
  status: "active" | "ended";
  changes: StateChange[];
  messages: OutcomeMessage[];
}

/**
 * Engine-owned code teaching the core how one category of game plays. The core drives
 * it without knowing which kind it is.
 */
export interface Kind<KState> {
  readonly id: KindId;
  /** A kind's code can change independently of the engine (04 §10.2) — manually
   *  maintained semver, the same convention `Campaign.version` already uses. Read by
   *  `SaveEnvelope.kindVersion` (10 §10.2) at the save boundary, nowhere inside `advance`. */
  readonly version: string;
  /** Codes this kind adds to the base set. Each needs a localized message or registry
   *  validation fails. */
  readonly reasonCodes: readonly ReasonCode[];
  /** `${id}.reason.<code>` → default-English message, one entry per `reasonCodes` — the
   *  kind-owned half of `registry/build.ts`'s `kindMessages`, threaded through
   *  `buildValidatedContentRegistry` (04 §12: "validation fails if any registered reason
   *  code has no localized message"). */
  readonly reasonMessages: ReadonlyMap<LocKey, string>;
  /** Events this kind may emit, all under `kind.<id>.*` (05 §9). */
  readonly eventNames: readonly EventName[];

  /** `profileData` is this kind's own cross-game slice (§7.1), already resolved and
   *  migrated by the session store before the pure engine ran (§5, §7.1). Absent for an
   *  anonymous session, for a kind declaring no `profileData` member, and for a replay
   *  whose `NewGameConfig` carries none — a kind that reads it must treat absence as "no
   *  cross-game history", never as an error. */
  initialState(campaign: Campaign, ctx: KindContext, profileData?: unknown): InitialStateResult<KState>;
  /** Takes `ProjectionContext` (§3.1): an engine-owned `LocKey` it emits passes through
   *  `ctx.engineRef` at the point it is produced. */
  availableActions(state: KState, ctx: ProjectionContext): AvailableAction[];
  /** Render the current situation into a generic scene body (§6). Takes `ProjectionContext`
   *  for the same reason. */
  scene(state: KState, ctx: ProjectionContext): SceneBody;

  /** Pure: same `(state, actionId, params, ctx)` → same result. */
  advance(
    state: KState,
    actionId: string,
    params: ActionParams | undefined,
    ctx: KindContext,
  ): AdvanceResult<KState>;

  /** Every engine-owned `LocKey` in the result passes through `ctx.engineRef` (§3.1). */
  project(state: KState, audience: ProjectionAudience, ctx: ProjectionContext): unknown;
  /**
   * `strings` is the registry's built string table — a `LocKey` is only ever a
   * reference, so checking one resolves (or that a node's rendered text only
   * interpolates a declared, visible variable) needs the table itself, not just the
   * opaque `Campaign.content` (`plans/21-w14-story-graph-validation.md`, Decision 1).
   */
  validateCampaign(campaign: Campaign, strings: ReadonlyMap<LocKey, string>): ValidationResult;

  /**
   * Whether a `kindState` arriving from outside the engine is one this kind can run against
   * `campaign` (04 §4, §10.2). The core checks `kindState` for presence only — its shape is
   * the kind's to state — so `deserialize` asks here after its own checks, and the save
   * boundary asks again after any migration. Pure and total over `unknown`: same input, same
   * answer, no throw (a throw is read as `false`). A structural check of every record under
   * the kind's state, not only its top level — fields by type, literal unions by membership,
   * a number's bounds where the kind's code relies on them, fields typed `unknown` unchecked
   * — plus whatever references into `campaign` the kind's other methods index without a
   * guard. Never consulted on a state the engine produced itself.
   */
  validateState(kindState: unknown, campaign: Campaign): boolean;

  /** Cross-version-stable terminal identity — published ids only, never values, so a
   *  balance pass cannot read as a regression (07 §3.3–§3.4). */
  outcome(state: KState): KindOutcome;

  /**
   * How many distinct `terminalId`s (§3.2) a campaign of this kind declares, for progress
   * display (`04-core.md` §7.3). Optional: a kind whose terminal set is not a bounded,
   * countable property of its content omits it, and the core reports no total rather than
   * a wrong one. Pure over content — reads `campaign`, never state, never a profile.
   */
  terminalCount?(campaign: Campaign): number;

  /**
   * Migrates a `KState` produced under an older `version` forward to this one, when the
   * state's own shape changed (10 §10.2). Optional — most version bumps don't change the
   * shape a save references. Invoked only by the save-load boundary (`SessionStore`),
   * never by `advance`; a missing function on a version mismatch fails the load loudly
   * rather than silently proceeding with a state this version wasn't written to read.
   */
  migrateState?(oldState: unknown, fromVersion: string): CommandResult<KState>;

  /**
   * Whether a running `state` can move from campaign `from` to campaign `to`, two published
   * epochs of the same campaign id, and what it becomes (16 §5.4). Called by
   * `Engine.adoptContent` after the target campaign's `migrateState` ran. Optional: **absent
   * means every session of this kind stays pinned** to the epoch it started on. Pure; reads
   * neither the archive, the channel nor the log; draws no randomness. A throw is read as a
   * refusal with `content_incompatible`.
   */
  adoptContent?(state: KState, from: Campaign, to: Campaign): AdoptDecision<KState>;

  /**
   * This kind's cross-game profile slice (04 §7.1). **Absent means the kind owns no
   * profile data at all** — no `KindProfileRecord` is ever written for it, `initialState`
   * never receives a `profileData` argument, and nothing about profiles reaches it. That
   * is the state every kind is in until it declares this member.
   */
  readonly profileData?: KindProfileData;

  /**
   * The result `state` waits on, or null (S184). Optional: absent means the kind never waits
   * on a host. Pure; reads only `state` and `campaign`.
   */
  pendingResult?(state: KState, campaign: Campaign): PendingResult | null;

  /**
   * Accepts or refuses a host's report (S184) with the same purity as `advance`: a refusal sets
   * `error` (`no_pending_result`, `invalid_result` or `stale_result`) and leaves `state`
   * unchanged. Optional: absent means every report is `no_pending_result`.
   */
  acceptResult?(state: KState, report: ResultReport, ctx: KindContext): AdvanceResult<KState>;

  /**
   * Merges included modules and pack attachments into a host campaign's content (04 §10.4).
   * Optional: a kind without it cannot host an include or receive an attachment, and a
   * campaign of that kind that declares either fails with `compose_unsupported`. Called by
   * registry assembly **before** `validateCampaign`, once per host, with every module
   * already composed depth-first — so it only ever merges one level. Pure over content: the
   * result replaces `host.content` in the registry and is what validation and play both see.
   */
  composeContent?(
    host: Campaign,
    modules: readonly ComposedModule[],
    attachments: readonly ComposedAttachment[],
  ): CommandResult<unknown>;
}

/**
 * The kind-owned half of §7.1's cross-game data. Engine-owned code, never a host-supplied
 * port: it decides what a profile records and how a recorded value reads back, and 06 §2's
 * rule admits a host only where it cannot change `serialize()` output.
 */
export interface KindProfileData {
  /** The shape version of this kind's `KindProfileRecord.data`. A positive integer, moving
   *  only when that shape changes. Deliberately not `Kind.version` — a kind's code moves far
   *  more often than its profile slice's shape does. */
  readonly version: number;

  /**
   * Fold one successful action's audit records into this kind's slice. Pure and total —
   * same `(current, campaign, changes)` gives the same result, no I/O, no throw; the store
   * treats a throw as a refused write (§7.1). Must be idempotent: folding the same `changes`
   * twice equals folding them once. `current` is `undefined` the first time this profile
   * records anything for this kind. A result canonically equal to `current` means "nothing
   * to write", and the store skips the write.
   */
  fold(current: unknown, campaign: Campaign, changes: readonly StateChange[]): unknown;

  /**
   * Migrate a slice written under an older `version` (§7.1). Optional, and its absence is a
   * *degradation* rather than a failure: a version mismatch with no migration drops the
   * slice and warns, because a profile is a mirror of games already played and the game is
   * the system of record.
   */
  migrate?(data: unknown, fromVersion: number): CommandResult<unknown>;
}

/** A fixed, engine-owned set. A missing kind is a construction error. */
export type KindRegistry = Readonly<Record<KindId, Kind<unknown>>>;

/**
 * A minimal, cross-version-stable terminal identity — published ids only, never values
 * (`07-replay.md` §3.3). Every kind returns at least this and may widen it with its own
 * published ids (04 §3.2).
 *
 * `terminalId` is a published id, and `terminal` is not derivable from it being non-null —
 * they are two facts, kept separable for a kind that ever ends without naming a terminal.
 */
export interface KindOutcome {
  readonly terminal: boolean;
  readonly terminalId: string | null;
}

// ---------------------------------------------------------------------------
// Generic scene and action surface (§6)
// ---------------------------------------------------------------------------

export interface SceneBody {
  textKey: LocKey;
  /** Rendered, with visible-state params substituted. */
  text: string;
  /** The values substituted into the template, keyed by the placeholder name as written in the
   *  template (scope removed), stringified exactly as interpolated. Absent when the template has
   *  no placeholders, or when the kind does not report them (only story-graph does today). */
  bindings?: Record<string, string>;
}

/**
 * Describes a *verb*, not its parameter space. A kind whose actions carry parameters
 * exposes the domain of those parameters through the projection instead — enumerating
 * them here would be combinatorial for a spatial kind (12 §7).
 */
export interface AvailableAction {
  id: string;
  labelKey: LocKey;
  available: boolean;
  /** Present iff not available. Requirements are shown-but-disabled with a reason, never
   *  hidden — a client that hides them has reimplemented the requirement. */
  reasonKey?: LocKey;
}

export interface Scene {
  gameId: string;
  status: GameStatus;
  body: SceneBody;
  actions: AvailableAction[];
  /** The projection (§9), bundled for convenience. */
  view: PlayerView;
}

// ---------------------------------------------------------------------------
// The pure engine (§4)
// ---------------------------------------------------------------------------

/**
 * What `submitAction` returns. Defined here rather than in `reasons.ts` because it is
 * parameterised on `GameState`; keeping it there would make the two files import each
 * other.
 */
export interface ActionResult extends CommandResult<GameState> {
  changes: StateChange[];
  messages: OutcomeMessage[];
}

export interface NewGameConfig {
  campaignId: string;
  /** Omitted → the store generates one and records it. */
  seed?: string;
  audience?: ProjectionAudience;
  /** §7.1 — the resolved cross-game slice, not the profile itself. The session store reads
   *  the profile, extracts and migrates the slice for this campaign's kind, and writes the
   *  resolved value here; no identity travels, and `ReplayFixture.config` captures it like
   *  any other input. */
  kindProfileData?: unknown;
}

/**
 * Content by epoch (16-content-epochs.md §4; 20-contract.md §4). One key names one content
 * forever (C23), so the engine treats `resolve` as pure.
 */
export type AdoptionResult =
  | { adopted: true; state: GameState }
  | { adopted: false; reason: ReasonCode };

export interface ResolutionArchive {
  /** The registry the epoch `(campaignId, campaignVersion)` was published in, or undefined. */
  resolve(campaignId: string, campaignVersion: string): ContentRegistry | undefined;
  /** Every authored key held by any epoch in this archive — the scope response aliases are
   *  chosen against (20-contract §7). Optional: absent means the construction-time registry's
   *  authored keys. A host archive that restores legacy epochs must supply it. */
  authoredKeys?(): ReadonlySet<LocKey>;
}

/** Kind-agnostic operations over the envelope. Resolves the kind by `state.kindId`,
 *  derives the RNG handle, delegates, and reassembles. */
export interface Engine {
  /** The same `KindRegistry` this engine resolves `state.kindId` against — exposed so a
   *  caller needing kind metadata outside gameplay (`SessionStore`'s `SaveEnvelope`
   *  stamping/migration, W31) reads it off the one `Engine` it already holds, rather than
   *  taking a second, independently-suppliable `kinds` option that could silently
   *  disagree with what this engine actually plays against. */
  readonly kinds: KindRegistry;
  /** The archive this engine resolves every state's content through (`EngineHost.archive`)
   *  — by default one holding only the construction-time registry. Exposed for the same
   *  reason as `kinds`: callers read the epochs the engine actually plays against, never a
   *  second copy (20-contract.md §4). */
  readonly content: ResolutionArchive;
  /** `campaignVersion` absent → the construction-time registry's version for that campaign
   *  (the default epoch); present → that epoch, or `unknown_campaign`. */
  createGame(config: NewGameConfig, campaignVersion?: string): CommandResult<GameState>;
  scene(state: GameState): Scene;
  view(state: GameState, audience: ProjectionAudience): PlayerView;
  availableActions(state: GameState): AvailableAction[];
  submitAction(state: GameState, actionId: string, params?: ActionParams): ActionResult;
  /** Runs the authoritative action path without emitting an externally observable commit. */
  previewAction(state: GameState, actionId: string, params?: ActionParams): ActionResult;
  serialize(state: GameState): string;
  deserialize(data: string): CommandResult<GameState>;
  migrate(data: string): CommandResult<GameState>;
  /** Move a running state onto another published epoch of its campaign, or say why not
   *  (16 §5.4). Never a rejection: a refusal is a value, so the session store can complete
   *  the command it rides on. */
  adoptContent(state: GameState, campaignVersion: string): AdoptionResult;
  /** The result `state` waits on, or null — always null once the game is not active (S184). */
  pendingResult(state: GameState): PendingResult | null;
  /** Applies a trusted host's report, or refuses it, exactly as `submitAction` does an action;
   *  an accepted report appends one `LoggedResult` (S184). */
  reportResult(state: GameState, report: ResultReport): ActionResult;
  /** The same engine, with every event stamped for one command (05-observability.md
   *  §6.1). The session store builds a short-lived decorator per command and swaps it in
   *  here rather than the pure engine ever holding a clock or per-command context itself. */
  withEmitter(emitter: Emitter): Engine;
}
