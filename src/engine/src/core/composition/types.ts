/**
 * Composition — the two host roots and the ports a host may supply.
 *
 * Contract: `06-extensibility.md` §4–§5.
 *
 * The rule that decides what may be a port: **a host may supply anything that cannot
 * change `serialize()` output.** That makes the determinism boundary the trust boundary.
 * `gameId` and `seed` come from `IdSource` because they are *inputs*; entity ids inside
 * `kindState` may not, because they are serialized (12 §9).
 *
 * Kinds are not ports — they stay engine-owned (architecture N2).
 */

import type { ContentRegistry } from "../registry/types.js";
import type { ContentChannel } from "../registry/archive.js";
import type { Engine, KindRegistry, PendingResult, ResolutionArchive, ResultReport } from "../kernel/types.js";
import type { Emitter } from "../observability/types.js";
import type { ProfileStore, SessionActionResult, SessionPersistence, SessionStore } from "../session/types.js";
import type { EmittedRecordSink } from "../observability/types.js";
import type { ReplayFixture } from "../replay/types.js";

/**
 * Supplies the identity the core does not generate itself. The default is random, so a
 * byte-identical cross-client comparison must fix it — a counting source is part of the
 * fixture, not an afterthought (09 §1).
 */
export interface IdSource {
  newGameId(): string;
  newSeed(): string;
}

/**
 * Supplies the session id and save id the session layer does not generate itself. A
 * second port beside `IdSource` rather than a widening of it: `IdSource` supplies
 * `gameId` and `seed`, which are serialized inputs, and a session id or save id never
 * enters `GameState` — it is store metadata (`session/store.ts`'s own `mintId` doc
 * comment). The default is random, unchanged from today's `crypto.randomUUID()`; a
 * counting source is part of the byte-identity fixture, the same reasoning as `IdSource`.
 */
export interface RecordIdSource {
  newSessionId(): string;
  newSaveId(): string;
}

/**
 * Wall-clock, supplied only above the pure core. Nothing inside `advance` may read it;
 * the determinism guard bans `Date.now` in source to keep that structural.
 */
export interface Clock {
  /** ISO-8601. Used for session-store record timestamps and `EmittedRecord.emittedAt`
   *  (05 §6) — the one place the platform reads a clock, and a named one. */
  now(): string;
}

/**
 * Resolves an A/B or feature-flag assignment, at session-creation time, for whichever
 * content pack selection needs it (`11-content-packs.md` §5a). Boundary-only, like `Clock`
 * — the core never receives this port and its result never enters `GameState`; what varies
 * is only which content a kind is handed, at a stage the pure engine never observes.
 *
 * `null` means "not enrolled," and is a different value from any legal variant — so a
 * gate's `assignments[gate.experimentId] === gate.variant` comparison (`registry/packs.ts`
 * `applyExperimentGates`) can never be true for it, which is what makes "no
 * `ExperimentSource` supplied" safe by construction (06 §5.5).
 */
export interface ExperimentSource {
  /** A stable variant for one experiment, or `null` if `bucketKey` is not enrolled. */
  resolve(experimentId: string, bucketKey: string): string | null;
}

/**
 * Composition root for the pure engine. Every port is supplied once, at construction,
 * and never swapped afterwards — replacing a store mid-session would make every
 * invariant in `04-core.md` conditional on when it was asked.
 */
export interface EngineHost {
  readonly kinds: KindRegistry;
  readonly registry: ContentRegistry;
  readonly ids?: IdSource;
  readonly emitter?: Emitter;
  /** Every epoch this engine can play (20-contract.md §4). Omitted → an archive holding only
   *  `registry`. Must resolve every campaign of `registry` at its registered version. */
  readonly archive?: ResolutionArchive;
  /** 16 §5.7. Omitted → `"colliding"`: an engine key is aliased in a response only when an
   *  authored key in the archive equals it. `"all"` aliases every engine-owned reference, and
   *  is for tests. Cannot change `serialize()`, since no alias reaches state (C29). */
  readonly aliasEngineKeys?: "colliding" | "all";
}

/** Composition root for the session layer — the only place a clock appears. */
export interface SessionHost {
  readonly engine: Engine;
  readonly registry: ContentRegistry;
  readonly persistence?: SessionPersistence;
  readonly profiles?: ProfileStore;
  readonly clock?: Clock;
  readonly recordSink?: EmittedRecordSink;
  /** Resolved, enrolled assignments for event attribution only. Candidate packs and the
   *  `ExperimentSource` that produced this map stay above the session seam (06 §5.5).
   *  Omitted → no experiment attribution. */
  readonly experiments?: Readonly<Record<string, string>>;
  /** Omitted → the session layer mints session and save ids as it does today
   *  (`crypto.randomUUID()`, unseamed). Supplied → the session layer calls it instead. */
  readonly recordIds?: RecordIdSource;
  /** §5.2. With `persistence`, the most sessions held in memory, evicted least recently
   *  used first. Omitted → unbounded. A positive integer, and refused without `persistence`. */
  readonly sessionCacheLimit?: number;
  /** 16 §4.2, §5.3. The version each session should be on, asked under the session lock at
   *  `createSession` and at every adoption point. Omitted → no session is ever offered
   *  content, and every operation behaves as it did before content epochs. */
  readonly content?: ContentChannel;
}

/**
 * What `createSessionLayer` returns: the store a client drives, plus the one operation only the
 * host that owns persistence may call (§5.2). A host that hands clients the store passes it as
 * `SessionStore`, so `forget` is out of their reach and the coverage checklist (09 §4) stays
 * one-to-one.
 */
export interface SessionLayer extends SessionStore {
  /** Drops `sessionId` from the in-memory cache without a write (§5.2). Waits for every command
   *  holding the session and any persistence read in flight for it first; a read that began
   *  before the call is returned to its caller but not cached. Never changes `serialize()`. */
  forget(sessionId: string): Promise<void>;
  /** 20-contract.md, "Capturing a session". `sessionId`'s whole log as a `ReplayFixture` named
   *  `name`: a replay through `branchSession`'s gates, refused under `"captureSession"` where a
   *  branch would be, that writes, caches and emits nothing. */
  captureSession(sessionId: string, name: string): Promise<ReplayFixture>;
  /** S184. The encounter result `sessionId`'s game is waiting on, or `null` when it waits on
   *  none or the session's game has ended. Reads only. */
  pendingResult(sessionId: string): Promise<PendingResult | null>;
  /** S184, the host-only input. Commits `report` as `submitAction` commits an action — same
   *  lock, attempt counter, checkpoints, adoption and profile writes — or refuses it with
   *  `no_pending_result`, `stale_result` or `invalid_result` and writes nothing. On
   *  `SessionLayer` alone, so a host that hands clients the `SessionStore` keeps it from them. */
  reportResult(sessionId: string, report: ResultReport): Promise<SessionActionResult>;
}
