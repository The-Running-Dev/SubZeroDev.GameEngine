---
title: '7.2 Host Persistence — The Record Store Beneath the Session Store'
sidebar_label: '7.2 Host Persistence — The Record Store Beneath the Session Store'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.2 Host Persistence — The Record Store Beneath the Session Store

§7 says the store keeps host metadata "on the store's record" without naming that record as a
type. It is one now, because a host supplies it: the **session store is core-owned** —
locking, stamping, save-envelope assembly and profile upsert all live here — and what a host
may replace is the narrower job of reading and writing the records underneath.

```typescript
/** Host-owned. Deliberately outside GameState, and never replayed. */
interface StoredSessionRecord {
  sessionId: string;
  blob: string;                  // the canonical serialization (§2), never a live object
  audience: ProjectionAudience;
  attemptCounter: number;        // telemetry stamping only (05 §6) — never compared by an adapter
  revision: number;              // the committed-write counter, below — 0 when first written
  replayCompatible: boolean;
  createdAt: string;             // Clock (06 §5.4), never Date.now
  updatedAt: string;
  profileId?: string;            // §7.1 — round-trips here, never through SaveEnvelope
  initialization?: SessionInitialization; // absent → written before the field existed: unknown
  checkpoints?: readonly SessionCheckpoint[]; // one per entry committed live, in log order; absent → none recorded
}

/** What `createSession` handed `initialState` beyond `{ campaignId, seed }` (§7.1). */
interface SessionInitialization {
  kindProfileData?: unknown;     // absent inside a present wrapper → recorded, and there was none
}

/** One committed log entry's fingerprint, taken where the entry committed (below). */
interface SessionCheckpoint {
  readonly seq: number;          // the entry's actionLog index
  readonly engineVersion: string; // the ENGINE_VERSION that committed it
  readonly state: string;        // "sha-256:" over the canonical state the entry produced, gameId normalized
  readonly events: string;       // "sha-256:" over the EngineEvents its resolution emitted, in order, gameId normalized
}

interface StoredSaveRecord {
  saveId: string;
  campaignId: string;            // host-side routing only; the authority is the embedded GameState
  blob: string;                  // a serialized SaveEnvelope (§10.2)
  savedAt: string;               // Clock (06 §5.4), never Date.now — §7.4's sort key and delete precondition
  savedAtSeq: number;
  audience: ProjectionAudience;
  profileId?: string;
  initialization?: SessionInitialization; // copied from the session record, and back onto it by loadGame
}

interface SessionRecordStore {
  get(sessionId: string): Promise<StoredSessionRecord | undefined>;
  put(record: StoredSessionRecord): Promise<void>;
  /** §7.4. Conditional: remove `sessionId` only while its stored `revision` still matches. */
  delete(sessionId: string, expectedRevision: number): Promise<void>;
}

interface SaveRecordStore {
  get(saveId: string): Promise<StoredSaveRecord | undefined>;
  put(record: StoredSaveRecord): Promise<void>;
  /** §7.4. Every record this adapter holds for one profile, in any order — the store sorts. */
  listByProfile(profileId: string): Promise<readonly StoredSaveRecord[]>;
  /** §7.4. Conditional: remove `saveId` only while its stored `savedAt` still matches. */
  delete(saveId: string, expectedSavedAt: string): Promise<void>;
}

interface SessionPersistence {
  sessions: SessionRecordStore;
  saves: SaveRecordStore;
}
```

**`revision` is what a multi-writer adapter compares; `attemptCounter` never is.** The two
count different things. `attemptCounter` stamps telemetry (05 §6), and `submitAction` advances it
before dispatch, so a rejected submission moves it with no write behind it. `revision` is `0`
when a record is first written by `createSession`, `loadGame` or `branchSession` — an adoption
riding on that first write leaves it at `0`. It rises by exactly one on every accepted
`submitAction` write, whether or not an adoption rides on it, and on every `resumeSession` that
adopts; a rejection, a preview, and a `resumeSession` that adopts nothing never move it.
The rule is stated here so no adapter has to infer one:

> **An adapter that detects concurrent writers accepts a `put` for an existing `sessionId` only
> when its stored `revision` equals the incoming `revision - 1`.** Otherwise it throws a
> `SessionPersistenceConflict`-branded error (below). An adapter that compares `attemptCounter`
> instead refuses every write after a rejected action, and strands the session.
>
> **The same adapter refuses a `put` whose `revision` is above `0` for a `sessionId` it does not
> hold**, with the same brand. The store writes revision `0` for every record it creates, and
> only a deletion (§7.4) or a host's own removal can leave a later revision with nothing under
> it. Accepting that write would let a writer on another instance, still holding the deleted
> record in its cache, bring the session back.

**`delete` is required, and it is the session twin of `SaveRecordStore.delete`.** It removes
`sessionId` only while the stored `revision` equals `expectedRevision`, and the compare and the
removal are one step. A record that is gone, or whose stored `revision` differs, makes it throw
the `SessionPersistenceConflict` brand and remove nothing, never resolve without removing: a
silent no-op looks to the store like a delete that happened. Every adapter implements it,
single-writer ones included, because the store has no other way to remove a session. An adapter
written before this method existed does not type-check against this interface, which is why the
amendment is a minor version under `0.x` (`0.20.0`) and not a patch. It removes the session
record and nothing else; saves are `SaveRecordStore`'s and are never touched by it (§7.4).

**`initialization` is the input a branch cannot recover from the blob.** `createSession` writes
it on every record: `{ kindProfileData }` holding an owned copy of the resolved slice, or `{}`
when the session was anonymous or its profile held no slice for the kind. Later changes to the
object the `ProfileStore` returned therefore cannot reach it. `saveGame` copies it onto the save,
`loadGame` copies it back onto the new session, and a branch inherits its source's. An adapter
stores it and returns it unchanged. **A missing wrapper and an empty one mean different things,
and an adapter must keep them apart.** `{}` says the game was created with no profile data. A
missing field says the record predates this field, so its creation input is unknown. Reading a
missing `kindProfileData` as "none" would branch a profiled game as an anonymous one. The field
sits on the record and not in `GameState`, because it is host input like `profileId`.
`serialize()` output, `GameState.formatVersion` and every fixture are unchanged by it.

**`checkpoints` records what each entry produced where it was produced.** Every log entry the
store commits appends one in the same write: an accepted `submitAction`, an adoption that commits
in an action's own write (its own checkpoint, after the action's), and one `resumeSession`,
`loadGame` or `branchSession` commits. A rejected attempt, a preview and a read append nothing.
`state` is `"sha-256:" + sha256Hex(canonicalize(state))` over the state the entry produced, and
`events` the same over the `EngineEvent`s that entry's own resolution emitted, in emission order;
both replace `gameId` with `""` first, since a replay pins a different one (§7.4). These are
engine events, not the clock-stamped `EmittedRecord`s a host sink receives (05 §6), so no
timestamp, span or attempt enters either digest. The recipe is `portable/digest.ts`'s, from
`subzerodev-data-json`. An entry whose events cannot be canonicalized (a non-finite number in a
kind's event data) gets no checkpoint, and its commit is never refused for that.

**Checkpoints are history, so only a live commit writes one.** `branchSession` copies its
source's for the entries it retains. `loadGame` starts with none, because the save envelope does
not carry them (§10.2). A record written before this field, or by an adapter that drops it, has
none or only some. Every reader takes what is there: no operation refuses for a missing
checkpoint, and none is ever recomputed. An adapter stores the field and returns it unchanged.
A checkpoint is comparable only under the `engineVersion` that took it (07 §3.4).

**Omitted → in-memory, which is the MVP default.** Without `persistence` the store's own maps
are the storage. With it, the store caches sessions and consults `persistence` only on a miss,
bounded by the host's `sessionCacheLimit` when one is set (`10-design.md` 06 §5.2). It holds no
saves at all: `loadGame`, `deleteSave` and `listSaves` read the adapter every time. A
`deleteSession` removes the session from both: from the adapter first, then from the cache. Either way a
host adapter is a durability layer, not a replacement for the store's bookkeeping.

**`campaignId` on the save record is host-side routing, nothing more.** A host that lists "your
saves for this campaign" needs it without deserializing every envelope. It is a *copy* of what
the embedded `GameState` already says, and §10.2's cross-checks at load read the embedded value,
not this one — so a divergent copy can misroute a listing but can never load the wrong game.

> **`saveId` is the lookup key on `SaveRecordStore`.** `get(saveId)` and `put(record)` address
> the same record, so an adapter that stores under any other key silently makes every save
> unretrievable — the write succeeds, the read misses, and nothing fails loudly. Stated because
> it is exactly the defect the first adapter shipped with.

**Where `sessionId` and `saveId` come from.** Both are minted by the session layer, and both are
seamed: `RecordIdSource` ([`06-extensibility.md`](../../06-extensibility.md) §5.7) is supplied on
`SessionHost` and, when present, replaces the layer's own `crypto.randomUUID()` at exactly the
three call sites that mint one — `createSession`, `loadGame`, and `saveGame`. It is a port
separate from `IdSource` (06 §5.1) because these two ids are the ones that never enter
`GameState`: they key the records above, which is host metadata by construction, whereas
`gameId` and `seed` are serialized replay inputs. Omitted, behaviour is byte-identical to the
unseamed minting it replaced — which is what makes it additive rather than a change to §7.

**Failures are `SessionStoreError`, not `CommandResult`.** None of `SessionStore`'s methods
carry an error channel — `SessionHandle`, `SaveHandle` and `Scene` have nowhere to put one — so
these stay exceptions. What they are not is opaque:

```typescript
type SessionStoreErrorCode =
  | "unknown_session" | "unknown_save" | "storage_failure"   // this section
  | "concurrent_modification"                                // this section, below
  | "invalid_fork_point" | "history_not_replayable"         // §7.4, branching and capture
  | "unknown_campaign" | "invalid_state" | "unknown_kind"    // §12, the kernel's own
  | "save_requires_migration" | "migration_failed";          // §12, the save boundary's

class SessionStoreError extends Error {
  readonly operation: string;
  readonly code: SessionStoreErrorCode;
}
```

Every member is a registered `ReasonCode` (§12) with a shipped `core.reason.*` string, so a
client renders `code` through the string table like any other rejection and never reads
`message`. That is what makes these safe to surface: a demo showing "could not be saved
locally" is rendering `storage_failure`, not string-matching English (09 §3).

**An adapter throwing is `storage_failure`, with exactly one classified exception.** The store
catches whatever a host implementation raises and re-raises `storage_failure`, so a Postgres
timeout and a `localStorage` quota error stay indistinguishable to a client — a client can do
nothing different about either, and a host's own exception type leaking through the store would
put an unbounded vocabulary on the other side of the boundary.

The exception is **`concurrent_modification`**, and it exists because §7's two lock domains stop
at the process edge. Per-`sessionId` locking orders operations *within one store instance*; a
host running several instances over one database has sessions that no lock here serializes, and
that host is the only party positioned to detect the overwrite. It signals one by **branding**
an exception rather than by raising a type of its own:

```typescript
const SESSION_PERSISTENCE_CONFLICT = "SessionPersistenceConflict";

interface SessionPersistenceConflict extends Error {
  readonly name: typeof SESSION_PERSISTENCE_CONFLICT;
}
```

**The brand is a string on `name`, deliberately, and not an `instanceof` check** — a host may
resolve a duplicated copy of this package, across which class identity does not survive.

Two rules bound the carve-out, and they are what keep the paragraph above intact rather than
merely qualified. **The vocabulary stays closed**: one brand, one code, and every other adapter
exception still maps to `storage_failure` with no path by which a host adds a third outcome.
And **a classified failure must be one the caller can act on differently** —
`concurrent_modification` earns its place because "re-read the session and retry" is a real and
different response, which is exactly what a timeout and a quota error do not have. A later code
needs both arguments made here; a brand invented downstream is not a contract.

> **A failed write leaves no trace in the store's cache, whatever the failure.** A record a
> command creates (a session from `createSession`, `loadGame` or `branchSession`, or a save
> from `saveGame`) is published to the cache only after its write resolves. A save that
> persistence refused is never listed or loadable, from this instance or any other. The
> paragraph below is the same rule for a record that already exists.
>
> **No read sees a write that has not committed.** An operation that changes an existing session
> record (an accepted `submitAction`, or a `resumeSession` that adopts) builds the next record as
> a separate value and writes that. It applies the value to the cached record only after the
> write resolves. While the write is pending, `getView`, `getScene`, `serialize` and the other
> reads that take no session lock still return the last committed record. So does the source
> snapshot `branchSession` takes on the source's lock (§7.4). Restoring on failure is not
> enough. A read that ran while the write was pending would already have returned a state that
> persistence then refused, and a branch taken in that window would have copied it.
>
> **A rejected write leaves the store at its persistence.** This failure is actionable — the
> shipped `core.reason.concurrent_modification` string tells a player the session changed
> elsewhere and to refresh — so a refused value must never reach the cache. With the rule above
> it never does, and the next read serves the last committed state. `storage_failure` keeps the
> cached record, because the cache was right and only the write failed.
>
> **On `concurrent_modification` the store also evicts.** The conflict means another writer
> committed, so the cached record is itself stale, and only a fresh read from persistence lets
> the retry build on the winner's write. A command already queued on the session lock holds the
> same record, still at the stale `revision`, so the adapter refuses its write too.
