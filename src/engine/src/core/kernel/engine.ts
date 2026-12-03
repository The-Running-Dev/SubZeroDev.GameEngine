/**
 * The pure engine — `createEngine` and its `Engine` implementation.
 *
 * Contract: `04-core.md` §§2–5, §12; `06-extensibility.md` §4–§5.1 for `EngineHost` and
 * `IdSource`, which supersede `04-core.md` §4's three-positional-argument snippet (see
 * `plans/09-w3-pure-engine-kernel.md`, Decision 1); `05-observability.md` §§2, 4–5, 9–10
 * for the event emission wired in below (`plans/10-w3a-observability.md`).
 *
 * Scope note (plan 09, Decision 5): `migrate` is a pass-through to `deserialize`, since
 * migration is specified (04 §10.2) but explicitly unexercised by the MVP (`MVP.md` §4).
 */

import type {
  ActionParams,
  ActionResult,
  AdoptDecision,
  AdoptionResult,
  AvailableAction,
  Engine,
  GameState,
  Kind,
  KindContext,
  LoggedAction,
  LoggedContent,
  LoggedEntry,
  LoggedMigration,
  LoggedResult,
  NewGameConfig,
  PendingResult,
  ProjectionContext,
  ResolutionArchive,
  ResultReport,
  Scene,
} from "./types.js";
import { createResponseAliases, linkEngine, registryAuthoredKeys, runningCatalog, type ResponseAliases } from "./aliases.js";
import type { CommandResult, OutcomeMessage, ReasonCode } from "./reasons.js";
import { isEpochEntry, isResultEntry } from "./log.js";
import type { RngHandle, StreamId } from "../determinism/types.js";
import { encodeStreamId, rngHandleFor } from "../determinism/rng.js";
import type { Campaign, ContentRegistry } from "../registry/types.js";
import { ownedRegistry } from "../registry/archive.js";
import type { PlayerView, ProjectionAudience } from "../projection/types.js";
import type { ValidationError } from "../validation/types.js";
import type { EngineHost } from "../composition/types.js";
import { defaultIdSource } from "../composition/defaults.js";
import { canonicalize as canonicalStringify } from "subzerodev-data-json";
import { makeResolutionEmitters, nullEmitter, emitSystemEvent, type ResolutionEmitters } from "../observability/emitter.js";
import { CORE_EVENTS } from "../observability/events.js";

// ---------------------------------------------------------------------------
// Content resolution (20-contract.md §4, C22)
// ---------------------------------------------------------------------------

/** `EngineHost` once `createEngine` has settled which archive and which alias map are in use. */
type ResolvedHost = EngineHost & { readonly archive: ResolutionArchive; readonly aliases: ResponseAliases };

interface ResolvedEpoch {
  readonly registry: ContentRegistry;
  readonly campaign: Campaign;
}

/**
 * The epoch a state names, or undefined. A registry that answers the key but holds the
 * campaign at another version does not resolve it: the state is played against the content
 * it names or not at all (C22).
 */
function resolveEpoch(content: ResolutionArchive, campaignId: string, campaignVersion: string): ResolvedEpoch | undefined {
  const registry = content.resolve(campaignId, campaignVersion);
  const campaign = registry?.campaigns.get(campaignId);
  if (!registry || !campaign || campaign.version !== campaignVersion) return undefined;
  return { registry, campaign };
}

/** The archive an engine uses when its host supplies none: only the construction-time registry. */
function registryArchive(registry: ContentRegistry): ResolutionArchive {
  return {
    resolve: (campaignId, campaignVersion) =>
      registry.campaigns.get(campaignId)?.version === campaignVersion ? registry : undefined,
  };
}

/**
 * Read paths only. `createGame`, `submitAction` and `deserialize` are the only producers of a
 * `GameState` this engine accepts, and each resolves the epoch before returning one, so the
 * non-null assertion holds (the same boundary argument as the comment above `view`).
 */
function epochOf(host: ResolvedHost, state: GameState): ResolvedEpoch {
  return resolveEpoch(host.archive, state.campaignId, state.campaignVersion)!;
}

// ---------------------------------------------------------------------------
// KindContext construction
// ---------------------------------------------------------------------------

/**
 * Every stream derivation — `ctx.rng` and every `ctx.derive(...)` call — traces through
 * `core.rng.stream.derived` (05 §8). Applies uniformly, including read paths: nothing in
 * the core event catalog is read-specific, so there is no reason to special-case them.
 */
function buildKindContext(
  registry: ContentRegistry,
  campaign: Campaign,
  kind: Kind<unknown>,
  seed: string,
  streamId: StreamId,
  seq: number,
  emitters: ResolutionEmitters,
): KindContext {
  const deriveAndTrace = (s: StreamId): RngHandle => {
    emitters.core.emit(CORE_EVENTS.rngStreamDerived.name, CORE_EVENTS.rngStreamDerived.severity, {
      data: { streamId: encodeStreamId(s) },
    });
    return rngHandleFor(seed, s);
  };

  return {
    registry,
    campaign,
    rng: deriveAndTrace(streamId),
    derive: deriveAndTrace,
    seq,
    emit: emitters.forKind(kind.id, kind.eventNames),
  };
}

/**
 * The context for a read-only projection call (`scene`, `availableActions`, `view`) —
 * none of which advance anything. Derived from a `system:"view"` stream, deliberately
 * distinct from the `action` stream so a kind that ever drew randomness while rendering
 * could not collide with the next `submitAction`'s draw at the same seq (plan 09,
 * Decision 3). Gets a real, sink-connected `ResolutionEmitters` like every other
 * resolution — no core *lifecycle* event fires for a read (none is named for one in 05
 * §8), but `core.rng.stream.derived` and any `kind.*` event still reach the sink.
 */
function buildReadContext(host: ResolvedHost, epoch: ResolvedEpoch, kind: Kind<unknown>, state: GameState): ProjectionContext {
  const seq = state.actionLog.length;
  const emitters = makeResolutionEmitters(host.emitter ?? nullEmitter, state.gameId, seq);
  // The only place `engineRef` is attached (20-contract §3.1): a projection context, never the
  // one `initialState`, `advance` or `migrateState` receive (C29).
  return {
    ...buildKindContext(epoch.registry, epoch.campaign, kind, state.seed, { kind: "system", system: "view", seq }, seq, emitters),
    engineRef: host.aliases.engineRef,
  };
}

// ---------------------------------------------------------------------------
// createGame (04 §4)
// ---------------------------------------------------------------------------

/**
 * `config.audience` is never read here, deliberately: `GameState` carries no audience
 * field (04 §9 — one envelope must serve both the `player` and `ai` views), so the pure
 * engine has nothing to do with it. `NewGameConfig` is the base type both this and
 * `CreateSessionConfig` (`session/types.ts`) share; only the session store (W7) has
 * anywhere to remember "this session defaults to the `ai` view" across repeated
 * `getScene`/`getView` calls — see `plans/13-w6-projection.md`.
 */
function createGame(host: ResolvedHost, config: NewGameConfig, campaignVersion?: string): CommandResult<GameState> {
  // No version asked for: the default epoch, the construction-time registry's (20 §4).
  const version = campaignVersion ?? host.registry.campaigns.get(config.campaignId)?.version;
  const epoch = version === undefined ? undefined : resolveEpoch(host.archive, config.campaignId, version);
  if (!epoch) {
    const error: ValidationError = {
      code: "unknown_campaign",
      messageKey: "core.reason.unknown_campaign",
      path: config.campaignId,
    };
    return { ok: false, errors: [error], warnings: [] };
  }
  const { registry, campaign } = epoch;

  const kind = host.kinds[campaign.kindId];
  if (!kind) {
    const error: ValidationError = {
      code: "unknown_kind",
      messageKey: "core.reason.unknown_kind",
      path: campaign.kindId,
    };
    return { ok: false, errors: [error], warnings: [] };
  }

  const ids = host.ids ?? defaultIdSource;
  const gameId = ids.newGameId();
  const seed = config.seed ?? ids.newSeed();

  const emitters = makeResolutionEmitters(host.emitter ?? nullEmitter, gameId, 0);

  // The start stream (`system:"start"`) is distinct from the per-action `action` stream,
  // so a start-of-game random draw can never collide with an action's (04 §4).
  const ctx = buildKindContext(registry, campaign, kind, seed, { kind: "system", system: "start", seq: 0 }, 0, emitters);
  const init = kind.initialState(campaign, ctx, config.kindProfileData);

  // init.changes / init.messages have nowhere to go on CommandResult<GameState> — see
  // plan 09's inline note under createGame. A kind that settles at start and wants its
  // opening messages seen is covered by the client calling scene() immediately after.
  const state: GameState = {
    // A new game's log carries no epoch entry, so it is the original shape (C26).
    formatVersion: UNEPOCHED_FORMAT_VERSION,
    gameId,
    kindId: campaign.kindId,
    campaignId: campaign.id,
    campaignVersion: campaign.version,
    seed,
    status: init.status,
    kindState: init.state,
    actionLog: [],
  };

  emitters.core.emit(CORE_EVENTS.gameCreated.name, CORE_EVENTS.gameCreated.severity, {
    data: { campaignId: campaign.id, campaignVersion: campaign.version, kindId: campaign.kindId },
  });
  if (init.status === "ended") {
    emitters.core.emit(CORE_EVENTS.gameEnded.name, CORE_EVENTS.gameEnded.severity);
  }

  return { ok: true, value: state, errors: [], warnings: [] };
}

// ---------------------------------------------------------------------------
// submitAction (04 §4)
// ---------------------------------------------------------------------------

function submitAction(
  host: ResolvedHost,
  state: GameState,
  actionId: string,
  params?: ActionParams,
): ActionResult {
  const seq = state.actionLog.length;
  const emitters = makeResolutionEmitters(host.emitter ?? nullEmitter, state.gameId, seq);
  // The engine owns what it logs (04 §4): a caller mutating its params object afterwards
  // must not rewrite history. `ActionParams` is flat primitives, so a shallow copy is whole.
  const ownedParams: ActionParams | undefined = params === undefined ? undefined : { ...params };

  /**
   * Every rejection path emits `core.action.rejected` (05 §8). `includeActionId` is the
   * "only if it resolved" rule: `false` for the three core-level checks below, since none
   * of them ever asked the kind whether the id means anything; for the kind's own
   * rejection it is `true` unless the code is `unknown_action` — the one code that means
   * the kind didn't recognize the id either (05 §8's callout).
   */
  function reject(error: ValidationError, includeActionId: boolean, messages: OutcomeMessage[] = []): ActionResult {
    emitters.core.emit(CORE_EVENTS.actionRejected.name, CORE_EVENTS.actionRejected.severity, {
      reason: error.code,
      ...(includeActionId ? { data: { actionId } } : {}),
    });
    return { ok: false, errors: [error], warnings: [], changes: [], messages };
  }

  if (state.status !== "active") {
    return reject({ code: "session_ended", messageKey: "core.reason.session_ended" }, false);
  }

  const kind = host.kinds[state.kindId];
  if (!kind) {
    // Defensive: a GameState produced by this engine's own createGame/submitAction/
    // deserialize always has a kindId present in `host.kinds` (each of those validates
    // it). Only reachable via a hand-built or cross-version state — exactly what a
    // foreign deserialize could hand back.
    return reject({ code: "unknown_kind", messageKey: "core.reason.unknown_kind", path: state.kindId }, false);
  }

  const epoch = resolveEpoch(host.archive, state.campaignId, state.campaignVersion);
  if (!epoch) {
    // Defensive, same reasoning as the kind check above: reachable only via a foreign or
    // hand-built state (deserialize rejects this at the boundary too, but a state can
    // still be constructed directly in tests or by a future caller).
    return reject(
      { code: "unknown_campaign", messageKey: "core.reason.unknown_campaign", path: state.campaignId },
      false,
    );
  }

  const ctx = buildKindContext(epoch.registry, epoch.campaign, kind, state.seed, { kind: "action", seq }, seq, emitters);
  const result = kind.advance(state.kindState, actionId, ownedParams, ctx);

  if (result.error) {
    return reject(result.error, result.error.code !== "unknown_action", result.messages);
  }

  emitters.core.emit(CORE_EVENTS.actionAccepted.name, CORE_EVENTS.actionAccepted.severity, { data: { actionId } });
  if (result.status === "ended") {
    emitters.core.emit(CORE_EVENTS.gameEnded.name, CORE_EVENTS.gameEnded.severity);
  }

  // exactOptionalPropertyTypes: omit `params` entirely rather than assign it `undefined`.
  const loggedAction: LoggedAction =
    ownedParams === undefined ? { seq, actionId } : { seq, actionId, params: ownedParams };

  const newState: GameState = {
    ...state,
    kindState: result.state,
    status: result.status,
    actionLog: [...state.actionLog, loggedAction],
  };

  return { ok: true, value: newState, errors: [], warnings: [], changes: result.changes, messages: result.messages };
}

// ---------------------------------------------------------------------------
// Host-reported results (S184)
// ---------------------------------------------------------------------------

function isResultValue(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

/** The report's own shape: what a host typed, before the kind judges what it means. */
function isWellFormedReport(v: unknown): v is ResultReport {
  if (!isPlainObject(v)) return false;
  if (typeof v["resultId"] !== "string") return false;
  if (typeof v["ticket"] !== "number" || !Number.isInteger(v["ticket"]) || v["ticket"] < 0) return false;
  const values = v["values"];
  return isPlainObject(values) && Object.values(values).every(isResultValue);
}

function pendingResult(host: ResolvedHost, state: GameState): PendingResult | null {
  if (state.status !== "active") return null;
  const kind = host.kinds[state.kindId];
  if (!kind?.pendingResult) return null;
  return kind.pendingResult(state.kindState, epochOf(host, state).campaign);
}

/**
 * The host's counterpart of `submitAction` (S184): the same purity, the same commit, a
 * `LoggedResult` in place of a `LoggedAction`. Refusals emit nothing — a report is not an
 * action, and `core.action.rejected` would name an id no client submitted. An accepted report
 * moves the log to `formatVersion: 3`.
 */
function reportResult(host: ResolvedHost, state: GameState, report: ResultReport): ActionResult {
  const seq = state.actionLog.length;
  const emitters = makeResolutionEmitters(host.emitter ?? nullEmitter, state.gameId, seq);
  const refuse = (code: ReasonCode): ActionResult => ({
    ok: false,
    errors: [{ code, messageKey: `core.reason.${code}` }],
    warnings: [],
    changes: [],
    messages: [],
  });

  if (!isWellFormedReport(report)) return refuse("invalid_result");
  // The engine owns what it logs, as `submitAction` owns its params.
  const owned: ResultReport = { resultId: report.resultId, ticket: report.ticket, values: { ...report.values } };

  const kind = host.kinds[state.kindId];
  if (!kind?.acceptResult) return refuse("no_pending_result");
  const epoch = resolveEpoch(host.archive, state.campaignId, state.campaignVersion);
  if (!epoch) return refuse("unknown_campaign");

  // S185: a game that is not active is still asked, silently, so a retry of the result that
  // ended it is told apart (`already_accepted`) — but nothing it would accept is committed.
  const active = state.status === "active";
  const ctx = buildKindContext(
    epoch.registry,
    epoch.campaign,
    kind,
    state.seed,
    { kind: "system", system: "result", seq },
    seq,
    active ? emitters : makeResolutionEmitters(nullEmitter, state.gameId, seq),
  );
  const result = kind.acceptResult(state.kindState, owned, ctx);
  if (result.error) {
    return { ok: false, errors: [result.error], warnings: [], changes: [], messages: result.messages };
  }
  if (!active) return refuse("no_pending_result");
  if (result.status === "ended") {
    emitters.core.emit(CORE_EVENTS.gameEnded.name, CORE_EVENTS.gameEnded.severity);
  }

  const entry: LoggedResult = { seq, system: "result", report: owned };
  const newState: GameState = {
    ...state,
    formatVersion: RESULT_FORMAT_VERSION,
    kindState: result.state,
    status: result.status,
    actionLog: [...state.actionLog, entry],
  };
  return { ok: true, value: newState, errors: [], warnings: [], changes: result.changes, messages: result.messages };
}

/**
 * Runs the exact submission path while suppressing its observational channel. The caller may
 * inspect the prospective state to project a result, but must not persist it; this function
 * never mutates its input and the null emitter prevents a preview from looking committed.
 */
function previewAction(
  host: ResolvedHost,
  state: GameState,
  actionId: string,
  params?: ActionParams,
): ActionResult {
  return submitAction({ ...host, emitter: nullEmitter }, state, actionId, params);
}

// ---------------------------------------------------------------------------
// Read-only projections: scene, availableActions, view (04 §6, §9)
// ---------------------------------------------------------------------------

// The non-null assertions below are safe: createGame and submitAction only ever produce
// a GameState whose campaignId/kindId resolve against this same host, and deserializeState
// checks resolvability too (not just shape) before returning ok:true. None of these three
// methods can report an error — Engine.scene/availableActions/view return bare values, not
// a CommandResult — so the guarantee has to live at the boundary instead.

/**
 * The copy boundary (04 §9.1). Projections are an API boundary, not a reference into the
 * authoritative state tree: a kind may legitimately reuse a state value while projecting —
 * §9.1 explicitly permits aliasing, and all three shipped kinds do it — so the kernel
 * neutralizes it here instead of asking each kind to avoid it.
 *
 * Every core surface carrying a `kind.project` result to a caller goes through this one
 * function, which is what makes the rule the kernel's rather than an instruction each future
 * kind must re-obey. Two surfaces qualify: `view` and `scene`, whose `view` field §6 declares
 * to *be* the §9 projection. `availableActions` is outside the rule — `AvailableAction` is a
 * flat record of primitives and carries no projection.
 *
 * `structuredClone` throws on a value that is not structurally cloneable, which is the stated
 * obligation on a kind and the failure mode worth having: a kind returning a function or a
 * live class instance fails at its first `view()` rather than silently handing out a
 * reference into the state tree.
 */
function copyProjection(projected: PlayerView): PlayerView {
  return structuredClone(projected);
}

function view(host: ResolvedHost, state: GameState, audience: ProjectionAudience): PlayerView {
  const kind = host.kinds[state.kindId]!;
  const ctx = buildReadContext(host, epochOf(host, state), kind, state);
  return copyProjection({
    gameId: state.gameId,
    status: state.status,
    kindView: kind.project(state.kindState, audience, ctx),
  });
}

function availableActions(host: ResolvedHost, state: GameState): AvailableAction[] {
  const kind = host.kinds[state.kindId]!;
  const ctx = buildReadContext(host, epochOf(host, state), kind, state);
  return kind.availableActions(state.kindState, ctx);
}

function scene(host: ResolvedHost, state: GameState): Scene {
  const kind = host.kinds[state.kindId]!;
  // One read context for the whole call — body, actions, and the bundled view all share
  // it, so there is exactly one ordinal sequence (and one core.rng.stream.derived) per
  // scene() call rather than a second one sneaking in via a nested view() call.
  const ctx = buildReadContext(host, epochOf(host, state), kind, state);
  return {
    gameId: state.gameId,
    status: state.status,
    body: kind.scene(state.kindState, ctx),
    actions: kind.availableActions(state.kindState, ctx),
    // Scene.view has no audience parameter, so it's hardcoded to "player" here — nothing
    // connects this to NewGameConfig.audience (GameState carries no audience field; see
    // createGame's own comment). Built inline from the same ctx rather than via
    // view(host, state, "player"), which would build a second, independent one — but
    // through the same copyProjection as view(), since §6 declares this field to *be* the
    // §9 projection and §9.1's boundary binds both surfaces, not just the one named `view`.
    view: copyProjection({
      gameId: state.gameId,
      status: state.status,
      kindView: kind.project(state.kindState, "player", ctx),
    }),
  };
}

// ---------------------------------------------------------------------------
// Serialize, deserialize, migrate (04 §10, §10.2)
// ---------------------------------------------------------------------------

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * The three envelope shapes (04 §2, §10.2; 16 §3.3; S184). `3` exactly when the log carries a
 * host's result, else `2` exactly when it carries an epoch entry, else `1` — so a game that
 * never adopts and never waits on a host serializes byte-identically to one written before
 * either existed (C26), and an engine that predates results refuses a log it would misread.
 */
const UNEPOCHED_FORMAT_VERSION = 1;
const EPOCHED_FORMAT_VERSION = 2;
const RESULT_FORMAT_VERSION = 3;

function formatVersionFor(actionLog: readonly LoggedEntry[]): number {
  if (actionLog.some(isResultEntry)) return RESULT_FORMAT_VERSION;
  return actionLog.some(isEpochEntry) ? EPOCHED_FORMAT_VERSION : UNEPOCHED_FORMAT_VERSION;
}

const VALID_KIND_IDS: readonly string[] = ["story-graph", "simulation", "world-graph"];
const VALID_STATUSES: readonly string[] = ["active", "ended", "abandoned"];

function isValidLoggedAction(v: Record<string, unknown>): v is Record<string, unknown> & LoggedAction {
  if (typeof v["actionId"] !== "string") return false;
  if ("params" in v) {
    const params = v["params"];
    if (!isPlainObject(params)) return false;
    for (const value of Object.values(params)) {
      if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") return false;
    }
  }
  return true;
}

/** A `LoggedContent` or `LoggedMigration` (16 §3.1, §3.5): an epoch transition, no action. */
function isValidEpochEntry(v: Record<string, unknown>): v is Record<string, unknown> & (LoggedContent | LoggedMigration) {
  if ("actionId" in v || "params" in v) return false;
  if (v["system"] !== "content" && v["system"] !== "migration") return false;
  return typeof v["from"] === "string" && typeof v["to"] === "string";
}

/** A `LoggedResult` (S184): a report the kind accepted, no action and no epoch. */
function isValidResultEntry(v: Record<string, unknown>): v is Record<string, unknown> & LoggedResult {
  if ("actionId" in v || "params" in v || "from" in v || "to" in v) return false;
  return isWellFormedReport(v["report"]);
}

function isValidLoggedEntry(v: unknown): v is LoggedEntry {
  if (!isPlainObject(v)) return false;
  // "0-based, monotonic" (kernel/types.ts) rules out negatives and fractions here; the
  // 0-based-monotonic-across-the-whole-log check lives in isValidActionLog below, since
  // it needs the array, not just one entry.
  if (typeof v["seq"] !== "number" || !Number.isInteger(v["seq"]) || v["seq"] < 0) return false;
  if (!("system" in v)) return isValidLoggedAction(v);
  return v["system"] === "result" ? isValidResultEntry(v) : isValidEpochEntry(v);
}

/**
 * `submitAction` and `adoptContent` always append at `state.actionLog.length` (04 §4), so a
 * log they produced is always exactly `[0, 1, 2, ..., length-1]` across every entry type.
 * Enforcing that shape on the way in is what keeps a deserialized log from handing a later
 * `submitAction` a duplicate or gapped `seq`.
 */
function isValidActionLog(v: unknown): v is LoggedEntry[] {
  if (!Array.isArray(v)) return false;
  return v.every((entry, index) => isValidLoggedEntry(entry) && entry.seq === index);
}

/**
 * C26: `formatVersion` is the one `formatVersionFor` the log names, and the last epoch entry's
 * `to`, if any, is `campaignVersion`. An older engine reads a `2` or `3` as an unknown version,
 * which is the right answer for it; this one reads all three and refuses a stamp the log
 * contradicts. A
 * migration entry's `from` is not resolved — it names an epoch this host could not run, which
 * is why the migration happened (04 §4).
 */
function isConsistentEpochStamp(formatVersion: unknown, campaignVersion: string, actionLog: readonly LoggedEntry[]): boolean {
  if (formatVersion !== formatVersionFor(actionLog)) return false;
  const epochs = actionLog.filter(isEpochEntry);
  const last = epochs[epochs.length - 1];
  return last === undefined || last.to === campaignVersion;
}

/**
 * Hand-written structural check — no schema library; the package has zero runtime
 * dependencies (`TODO.md`, dev-dependency-advisories note) and this unit doesn't add one.
 * `kindState` is checked only for presence: it is `unknown` to the core by design (04 §2),
 * and its shape is the kind's to judge (`isAcceptedKindState` below).
 */
/** Exported for `persistence/envelope.ts` — a `SaveEnvelope`'s `state` field needs the
 *  same deep shape check `deserialize` runs, not a second, drifting reimplementation. */
export function isValidGameStateShape(v: unknown): v is GameState {
  if (!isPlainObject(v)) return false;
  if (
    v["formatVersion"] !== UNEPOCHED_FORMAT_VERSION &&
    v["formatVersion"] !== EPOCHED_FORMAT_VERSION &&
    v["formatVersion"] !== RESULT_FORMAT_VERSION
  ) {
    return false;
  }
  if (typeof v["gameId"] !== "string") return false;
  if (typeof v["kindId"] !== "string" || !VALID_KIND_IDS.includes(v["kindId"])) return false;
  if (typeof v["campaignId"] !== "string") return false;
  if (typeof v["campaignVersion"] !== "string") return false;
  if (typeof v["seed"] !== "string") return false;
  if (typeof v["status"] !== "string" || !VALID_STATUSES.includes(v["status"])) return false;
  if (!("kindState" in v)) return false;
  if (!isValidActionLog(v["actionLog"])) return false;
  if (!isConsistentEpochStamp(v["formatVersion"], v["campaignVersion"], v["actionLog"])) return false;
  return true;
}

/**
 * `Kind.validateState`, read as total: a throw is a refusal, so `deserialize` keeps its
 * never-throws guarantee whatever a kind's check does with a hostile document (04 §4).
 * Exported for `persistence/envelope.ts`, which asks the same question after migrating.
 */
export function isAcceptedKindState(kind: Kind<unknown>, kindState: unknown, campaign: Campaign): boolean {
  try {
    return kind.validateState(kindState, campaign) === true;
  } catch {
    return false;
  }
}

/**
 * No `host`, no emission — deliberately. `Engine.serialize(state): string` is the one
 * place 04 §4 commits to a bare `f(state): string`, and 04 §1's "no I/O" for the pure
 * engine is the same reasoning that keeps a clock and an `IdSource` out of it. Consulting
 * `host.emitter` here would be a host-port dependency this function was never given, even
 * though the emitted event couldn't have changed the returned string. `core.serialize.
 * completed` stays defined in `CORE_EVENTS` with no call site — see the comment there.
 */
function serializeState(state: GameState): string {
  return canonicalStringify(state);
}

/**
 * Shape-valid is not enough: a foreign or stale save can name a `campaignId`/`kindId`
 * this host doesn't have, and every other engine method assumes a `GameState` it's
 * handed already resolves against `host` (see the comment above `view`/`scene`/
 * `availableActions`). Checked here, once, at the boundary, rather than defended against
 * on every later call.
 */
function deserializeState(host: ResolvedHost, data: string): CommandResult<GameState> {
  const sink = host.emitter ?? nullEmitter;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    parsed = undefined;
  }

  if (!isValidGameStateShape(parsed)) {
    emitSystemEvent(sink, CORE_EVENTS.deserializeRejected.name, CORE_EVENTS.deserializeRejected.severity, {
      reason: "invalid_state",
    });
    const error: ValidationError = { code: "invalid_state", messageKey: "core.reason.invalid_state" };
    return { ok: false, errors: [error], warnings: [] };
  }

  // The epoch the state names, not whatever this host registered under the id (C22): a
  // campaign held only at another version refuses here rather than playing the wrong content.
  const epoch = resolveEpoch(host.archive, parsed.campaignId, parsed.campaignVersion);
  if (!epoch) {
    emitSystemEvent(sink, CORE_EVENTS.deserializeRejected.name, CORE_EVENTS.deserializeRejected.severity, {
      reason: "unknown_campaign",
    });
    const error: ValidationError = {
      code: "unknown_campaign",
      messageKey: "core.reason.unknown_campaign",
      path: parsed.campaignId,
    };
    return { ok: false, errors: [error], warnings: [] };
  }

  if (!host.kinds[parsed.kindId]) {
    emitSystemEvent(sink, CORE_EVENTS.deserializeRejected.name, CORE_EVENTS.deserializeRejected.severity, {
      reason: "unknown_kind",
    });
    const error: ValidationError = { code: "unknown_kind", messageKey: "core.reason.unknown_kind", path: parsed.kindId };
    return { ok: false, errors: [error], warnings: [] };
  }

  // Both ids resolve, but to each other? A state naming one kind and a campaign of another
  // would hand that campaign's content to the wrong kind's `advance` (04 §4).
  const campaign = epoch.campaign;
  const campaignKindId = campaign.kindId;
  if (parsed.kindId !== campaignKindId) {
    emitSystemEvent(sink, CORE_EVENTS.deserializeRejected.name, CORE_EVENTS.deserializeRejected.severity, {
      reason: "invalid_state",
    });
    const error: ValidationError = {
      code: "invalid_state",
      messageKey: "core.reason.invalid_state",
      path: "kindId",
      details: { kindId: parsed.kindId, campaignKindId },
    };
    return { ok: false, errors: [error], warnings: [] };
  }

  const kind = host.kinds[parsed.kindId]!;
  if (!isAcceptedKindState(kind, parsed.kindState, campaign)) {
    emitSystemEvent(sink, CORE_EVENTS.deserializeRejected.name, CORE_EVENTS.deserializeRejected.severity, {
      reason: "invalid_state",
    });
    const error: ValidationError = { code: "invalid_state", messageKey: "core.reason.invalid_state", path: "kindState" };
    return { ok: false, errors: [error], warnings: [] };
  }

  return { ok: true, value: parsed, errors: [], warnings: [] };
}

// ---------------------------------------------------------------------------
// adoptContent (16 §5.4)
// ---------------------------------------------------------------------------

/**
 * `Campaign.migrateState` and `Kind.adoptContent` are content- and kind-owned code, so a
 * throw degrades to the step's own refusal rather than escaping — the same treatment
 * `persistence/envelope.ts` gives a load-time migration. Adoption must never fail the
 * command it rides on (C25).
 */
function migrateForAdoption(target: Campaign, kindState: unknown, fromVersion: string): { ok: true; kindState: unknown } | { ok: false } {
  if (!target.migrateState) return { ok: true, kindState };
  try {
    const result = target.migrateState(kindState, fromVersion);
    if (!result.ok || result.value === undefined) return { ok: false };
    return { ok: true, kindState: result.value };
  } catch {
    return { ok: false };
  }
}

function judgeAdoption(kind: Kind<unknown>, kindState: unknown, from: Campaign, to: Campaign): AdoptDecision<unknown> {
  try {
    return kind.adoptContent!(kindState, from, to);
  } catch {
    return { adopt: false, reason: "content_incompatible" };
  }
}

/**
 * 16 §5.4, steps 0–8. Adoption is not play (C24): it derives no stream, so the kind's context
 * is never built, and it returns no `StateChange` or `OutcomeMessage`. Every refusal leaves the
 * input untouched and emits `core.content.pinned`; an adoption emits `core.content.adopted`.
 */
function adoptContent(host: ResolvedHost, state: GameState, to: string): AdoptionResult {
  // Step 0: idempotent. Nothing moved, so nothing is logged and nothing is emitted.
  if (to === state.campaignVersion) return { adopted: true, state };

  const seq = state.actionLog.length;
  const emitters = makeResolutionEmitters(host.emitter ?? nullEmitter, state.gameId, seq);
  const data = { fromVersion: state.campaignVersion, toVersion: to };
  function pinned(reason: ReasonCode): AdoptionResult {
    emitters.core.emit(CORE_EVENTS.contentPinned.name, CORE_EVENTS.contentPinned.severity, { reason, data });
    return { adopted: false, reason };
  }

  if (state.status !== "active") return pinned("session_ended");
  // The source resolves for every state this engine produced or accepted (deserialize checked
  // it); a hand-built state that names an unheld epoch pins rather than throwing.
  const from = resolveEpoch(host.archive, state.campaignId, state.campaignVersion);
  const target = resolveEpoch(host.archive, state.campaignId, to);
  if (!from || !target) return pinned("unknown_campaign");
  if (target.campaign.kindId !== state.kindId) return pinned("content_kind_changed");
  const kind = host.kinds[state.kindId];
  if (!kind?.adoptContent) return pinned("content_not_adoptable");

  const migrated = migrateForAdoption(target.campaign, state.kindState, from.campaign.version);
  if (!migrated.ok) return pinned("migration_failed");

  const decision = judgeAdoption(kind, migrated.kindState, from.campaign, target.campaign);
  if (!decision.adopt) return pinned(decision.reason);
  if (!isAcceptedKindState(kind, decision.state, target.campaign)) return pinned("invalid_state");

  const entry: LoggedContent = { seq, system: "content", from: state.campaignVersion, to };
  const actionLog = [...state.actionLog, entry];
  const adopted: GameState = {
    ...state,
    formatVersion: formatVersionFor(actionLog),
    campaignVersion: to,
    kindState: decision.state,
    actionLog,
  };
  emitters.core.emit(CORE_EVENTS.contentAdopted.name, CORE_EVENTS.contentAdopted.severity, { data });
  return { adopted: true, state: adopted };
}

function migrateState(host: ResolvedHost, data: string): CommandResult<GameState> {
  // Migration mechanism is specified (04-core.md §10.2) but unexercised by the MVP
  // (MVP.md §4): exactly one formatVersion exists, so there is nothing to migrate from
  // yet. See plans/09-w3-pure-engine-kernel.md, Decision 5.
  return deserializeState(host, data);
}

// ---------------------------------------------------------------------------
// createEngine (06 §4)
// ---------------------------------------------------------------------------

export function createEngine(host: EngineHost): Engine {
  // 05 §9: engine construction rejects a kind declaring an event name outside its own
  // `kind.<kindId>.*` namespace. Only whichever kinds are actually present at runtime are
  // checked — `host.kinds`'s type is a closed Record over all three KindIds, but the MVP
  // legitimately registers only `story-graph` (plan 09's engine.test.ts note).
  for (const kind of Object.values(host.kinds)) {
    const prefix = `kind.${kind.id}.`;
    for (const name of kind.eventNames) {
      if (!name.startsWith(prefix)) {
        throw new Error(
          `createEngine: kind "${kind.id}" declares event name "${name}" outside its own ` +
            `"${prefix}" namespace (05-observability.md §9)`,
        );
      }
    }
  }

  // The construction-time registry is the default epoch (20-contract.md §4), so it is copied
  // and frozen once, here, the way `ContentArchive.publish` stores an epoch: a host writing to
  // its own registry, campaigns or strings afterwards must not change which content a key
  // names (C23), which version `createGame` starts on, or how a running session plays (S147).
  const registry = ownedRegistry(host.registry);
  // An archive that cannot resolve the default epoch would leave `createGame` with nothing to
  // start on — a construction error, the treatment a missing kind gets.
  const archive = host.archive ?? registryArchive(registry);
  for (const campaign of registry.campaigns.values()) {
    if (!resolveEpoch(archive, campaign.id, campaign.version)) {
      throw new Error(
        `createEngine: the archive does not resolve campaign "${campaign.id}" at its registered ` +
          `version "${campaign.version}" (20-contract.md §4)`,
      );
    }
  }
  // 16 §5.7: one map for every response surface. The scope is the archive's authored keys, read
  // per call since `restore` can widen it; an archive that does not report them falls back to
  // the construction-time registry's.
  const catalog = runningCatalog(host.kinds);
  const constructionKeys = registryAuthoredKeys(registry, catalog);
  const aliases = createResponseAliases(
    host.aliasEngineKeys ?? "colliding",
    catalog,
    () => archive.authoredKeys?.() ?? constructionKeys,
  );
  const resolved: ResolvedHost = { ...host, registry, archive, aliases };

  return linkEngine({
    kinds: resolved.kinds,
    content: archive,
    createGame: (config, campaignVersion) => createGame(resolved, config, campaignVersion),
    scene: (state) => scene(resolved, state),
    view: (state, audience) => view(resolved, state, audience),
    availableActions: (state) => availableActions(resolved, state),
    submitAction: (state, actionId, params) => submitAction(resolved, state, actionId, params),
    previewAction: (state, actionId, params) => previewAction(resolved, state, actionId, params),
    serialize: (state) => serializeState(state),
    deserialize: (data) => deserializeState(resolved, data),
    migrate: (data) => migrateState(resolved, data),
    adoptContent: (state, campaignVersion) => adoptContent(resolved, state, campaignVersion),
    pendingResult: (state) => pendingResult(resolved, state),
    reportResult: (state, report) => reportResult(resolved, state, report),
    // 05-observability.md §6.1: reconstructing over the new emitter is cheap and pure —
    // createEngine does no I/O, only the construction checks above, which are idempotent
    // over the same host. The resolved host carries the archive, so `content` survives.
    withEmitter: (emitter) => createEngine({ ...resolved, emitter }),
  }, aliases);
}
