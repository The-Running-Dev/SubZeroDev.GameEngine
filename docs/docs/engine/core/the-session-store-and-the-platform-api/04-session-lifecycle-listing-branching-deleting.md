---
title: '7.4 Session Lifecycle — Listing, Branching, Deleting'
sidebar_label: '7.4 Session Lifecycle — Listing, Branching, Deleting'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.4 Session Lifecycle — Listing, Branching, Deleting

Four operations a host needs and has had to counterfeit: **list a player's saves**, **branch a
session at a point in its log**, **delete a save**, and **delete a session**. Both existing hosts maintain a private
shadow index of saves because `SaveRecordStore` could be addressed only by a `saveId` the host
had to have remembered — a per-host reimplementation of bookkeeping the store already owns,
which is the same argument 06 §5.2 makes for why `SessionStore` is core-owned in the first
place.

One rule decides all four: **a lifecycle operation manipulates records, never state.** None of
them resolves an action, none reaches a `Kind`, and none may perturb `serialize()` output for
any session it does not create. That is why they belong on the store rather than the engine, and
why none of them appears in the replay input `{ seed, actionLog }`.

#### Listing

```typescript
listSaves(profileId: string): Promise<readonly SaveSummary[]>;
```

**`profileId` is required here, unlike `listCampaigns(profileId?)` (§7.3).** An anonymous save
is reachable only by the `saveId` its maker kept (§7.1, *anonymous by default*); there is no
anonymous population to enumerate, so an optional parameter would have to invent one — either
"every save in the store", which is a cross-player leak, or "none", which is a signature that
lies. A caller with no profile does not call this operation.

**Records with no `profileId` are never returned**, and neither are another profile's. The
filter is on the stored `StoredSaveRecord.profileId` (§7.2), the same field `saveGame` writes.

**The order is total, deterministic, and player-meaningful: `savedAt` descending, then `saveId`
ascending.** Newest first is what a save list is for; `saveId` breaks a tie when a host's
`Clock` resolution puts two saves in the same instant. Both keys are on the record, so the store
sorts and the adapter does not — `listByProfile` (§7.2) may return any order at all.

> **`savedAt` is new on `StoredSaveRecord`, and the sort is why.** `savedAtSeq` was the only
> temporal field available and it could not serve: it counts *actions within one session*, so
> two saves from two sessions routinely share a value, and ordering by it is not a total order
> across a player's saves at all. Without a real stamp the tiebreak falls to a random UUID,
> which is deterministic and meaningless — an order no host could show a player, so no host
> could retire its shadow index, so the operation would not do the one job it exists for.
> `StoredSessionRecord` already carries `createdAt`/`updatedAt` on the same reasoning (§7.2);
> this closes an asymmetry rather than opening a new axis.
>
> **It is `Clock`-stamped (06 §5.4), never `Date.now`**, and it lives on the record rather than
> in `GameState` — the §2 rule, unchanged. It cannot reach a replay because nothing in
> resolution reads it.
>
> **Adapter cost, stated rather than discovered.** An adapter that persists the record as an
> opaque blob widens for free. One with an explicit column mapping — Adventures' Postgres store
> is the case in hand — needs a migration that backfills `savedAt` for existing rows. There is
> no correct value to invent for a save taken before the field existed; backfill them to the
> epoch so they sort last, which is honest about the fact that their real time was never
> recorded.

**A summary is metadata, never content.** No blob, no `SaveEnvelope`, no `GameState`, no
`kindState`, and no campaign title. Resolving `campaignId` to a display name is
`listCampaigns` (§7.3), which already carries the `LocKey` and the table that resolves it; a
second string table here would be the projection boundary crossed twice for one string.

**Degradation matches §7.1's.** An adapter that throws surfaces `storage_failure` like any
other (§7.2). A profile that does not exist is not an error — it lists nothing.

#### Deleting a save

```typescript
deleteSave(profileId: string, saveId: string, expectedSavedAt: string): Promise<void>;
```

**A wrong-profile delete is indistinguishable from a missing save.** Both raise
`unknown_save`, and this is deliberate rather than lazy: a distinct "not yours" code would
confirm that a `saveId` exists to a caller holding no claim on it, which is an existence oracle
over other players' records. One code, no oracle, and a host that wants to log the difference
can — it has both values.

**`expectedSavedAt` is a precondition, not a convenience.** The delete removes `saveId` only
while its stored `savedAt` still equals the value the caller observed; otherwise it removes
nothing and raises `concurrent_modification`. The failure it exists for is the one this unit
names: a player opens a save list, a second writer replaces a record, and the delete authorized
against what the player *saw* would otherwise erase a record they never looked at. The stamp is
returned by both `saveGame` (`SaveHandle.savedAt`) and `listSaves`, so every caller already holds
one and no extra round-trip is needed to obtain it.

**The compare and the delete are one step, not two.** `SaveRecordStore.delete` takes the
expected stamp so an adapter can express it as a conditional statement; the store's own
per-`saveId` lock domain (§7) covers the single-instance case. A host running several instances
over one database is again the only party positioned to detect the overwrite, and signals it the
way §7.2 already established — by branding `SessionPersistenceConflict`, which the store maps to
`concurrent_modification`. **No new brand and no new classified failure**: this reuses the one
carve-out §7.2 opened, and the argument that earned it holds here unchanged, because "re-read
the list and try again" is exactly the different, actionable response.

**An adapter that sees the mismatch throws the brand, always.** A delete of a save that is gone,
or whose stored `savedAt` is not the expected one, throws the branded error rather than resolving
without removing anything. A silent no-op looks to the caller like a delete that happened, and
§7.5's `save.delete-conflict` check fails it.

**A refused delete leaves every record untouched** — not merely the addressed one. An
implementation that removes the record and then discovers the mismatch has already failed the
criterion; the condition is evaluated before anything is removed.

#### Deleting a session

```typescript
deleteSession(sessionId: string, profileId?: string): Promise<void>;
```

Until this operation, `createSession`, `loadGame` and `branchSession` each wrote a record that
nothing in the store could remove. A host deleted rows behind the store and called `forget`
(06 §5.2); a host that did not leaked them. `deleteSession` removes one session record, under the
same rules as `deleteSave`, with the differences below stated rather than implied.

**`profileId` must equal the record's, absence included.** A record with a `profileId` is
deleted only by a call that passes that `profileId`. A record without one, an anonymous session
(§7.1), is deleted only by a call that passes none: any holder of the `sessionId` may delete it,
which is how every other operation on a session is authorized, since `getScene`, `submitAction`
and `branchSession` take the id alone. Passing a `profileId` for an anonymous session, passing
none for a profiled one, and passing another profile's are all a mismatch. **A mismatch is
indistinguishable from a missing session**: each raises `unknown_session`, so a caller holding
no claim on a session cannot learn that it exists, as for saves. `profileId` stays a scoping
key, not a credential (*Authorization is host-owned*, below).

> **Why the parameter is optional here and required on `deleteSave`.** An anonymous save is
> reachable by its `saveId`, but no save operation takes a missing profile to mean "the
> anonymous owner", and `listSaves` cannot enumerate one. A session is different: an anonymous
> session is the default (§7.1), and requiring a `profileId` would leave every anonymous session
> undeletable, which is the leak this operation exists to close. The parameter comes last because
> it is optional; the argument order therefore differs from `deleteSave`'s.

**The store supplies the precondition; the caller does not.** `revision` (§7.2) never reaches a
client: no `SessionHandle`, `Scene` or `SessionActionResult` carries it, so a caller has no
stamp to pass, unlike `deleteSave`'s `expectedSavedAt`. The store takes the session lock, reads
the record at least as new as the durable one (the rule `branchSession` and `captureSession`
share, below), checks `profileId` against it, and calls `SessionRecordStore.delete(sessionId,
record.revision)`. The record removed is therefore the record whose ownership was checked. A
writer on another instance that commits between that read and the removal makes the adapter
throw the brand, and the store maps it to `concurrent_modification` and evicts, as for a
refused write (§7.2). A retry re-reads and decides again.

**Saves, branches, the profile and other sessions survive.** A save is a snapshot the player
named, with its own envelope (§10.2), so `loadGame` from a save of a deleted session still
works. A branch is a session of its own that shares only a `gameId` with its source (*Branching*,
below). The profile's achievements and endings (§7.1) are not the session's to take. Deleting a
session removes that one record, its `initialization` and its `checkpoints`, and nothing else.
Cascading would make a delete a multi-record write that no adapter here can promise is atomic,
and a cascade shipped now could not be undone for the saves it removed; one added later is
additive.

**After the delete, the store behaves as if the session never existed.** The cached record is
dropped once the adapter's delete resolves, as `forget` drops it. A command queued behind the
delete on the session lock, and every later operation addressing the `sessionId`, raises
`unknown_session`. Without `persistence` the store's own map is the only record, and the
compare is the store's, under the same lock.

**Another instance may still hold the record in its cache.** Its reads (`getScene`, `getView`,
`getStrings`, and a `resumeSession` that adopts nothing) can serve the deleted session until that
instance evicts it, which is the staleness any cache over shared persistence already has. Its
writes cannot land: an adapter that detects concurrent writers refuses a later revision with
nothing stored under it (§7.2), the store evicts, and the next operation there finds no record.
`branchSession` and `captureSession` read persistence first and refuse (below). A single-writer
adapter makes no such promise, as it makes none for a stale write.

**A refused delete leaves every record untouched**, as `deleteSave`'s does. The ownership check
runs before the adapter is called, and the adapter's compare before it removes anything.

#### Branching

```typescript
branchSession(sessionId: string, atActionCount: number): Promise<SessionHandle>;
```

`atActionCount` is **the number of logged actions the branch retains**, so `0` branches at
creation and `actionLog.length` branches at the present. Valid range is `[0, actionLog.length]`
inclusive; anything outside it raises `invalid_fork_point` and writes nothing. A count is used
rather than a `LoggedAction.seq` because the two coincide only while a log is gap-free, and a
count states the intended meaning — *how much of this game* — without depending on that.
**It counts log entries of every type** (§2): a content entry is part of how much of this game
there is, so a fork may fall either side of an adoption, and one taken before it starts on the
old epoch.

> **There is a working reference implementation, and it is not quite this.**
> [Issue #266](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/266) records
> Adventures forking by replaying a stored log to an `atSeq` and writing a
> `StoredSessionRecord` **straight through `persistence.sessions.put`**, past the store — which
> leaves the store's own in-memory session cache unaware of the session it just created, and
> mints the new id with `randomUUID()` rather than through a port. Both are why this is a store
> operation rather than a documented recipe.
>
> Callers converting from it change one thing: `atSeq: n` becomes `atActionCount: n + 1` for a
> dense log, which every log this engine writes is. Stated because the two signatures accept the
> same type and differ by one — the failure mode is a fork one action short, which replays
> cleanly and is wrong.

**The branch is replayed, not copied.** The store creates a game from the source's
`{ gameId, seed, campaignId }` and its recorded `initialization.kindProfileData` (§7.1, §7.2) at
its **starting** version (§2) and replays the retained prefix
through the ordinary path — an action through `submitAction`, a content entry through
`adoptContent`, which must adopt. Then the branch reaches its own adoption point (§7). Before it
mints the branch's session id, the store resolves the starting version and every retained
content entry's `to` through `engine.content.resolve`, requiring an exact version match, so a
withdrawn epoch is `unknown_campaign` rather than a late `invalid_state`
(`90-decisions.md`, 2026-10-09, S134).
Starting from the source's current `campaignVersion` instead would replay a prefix against
content it was never played on. Truncating the source's blob would leave `kindState` at the present while the log
claimed the fork point — a state no sequence of actions produces, and one that would serialize
to something replay could never reach.

> **The branch retains the source's `gameId` and mints only a new `sessionId`. This is the
> load-bearing decision of the operation.**
>
> `gameId` is an envelope field (§2) and therefore in `serialize()` output, so minting a new one
> would make "the branch serializes byte-identically through the fork point" false by
> construction — the assertion would have to compare a serialization with `gameId` normalized
> out, which is precisely the normalization 06 §5.1 records the `IdSource` port as having
> removed. Retaining it makes the claim literal, and a literal claim is one a golden file can
> hold.
>
> **What this costs, stated plainly: `gameId` identifies a lineage, not a playthrough.** Two
> live sessions can share one. Nothing in the core is affected — the engine never parses,
> compares, or derives from the value (06 §3) — and the two places that could have been are
> not: the §7.1 profile upsert is idempotent on `(campaignId, achievementId)` and
> `(campaignId, terminalId)`, so a branch re-earning an achievement its parent already recorded
> writes the same row twice and changes nothing; and a replay fixture (07 §2) holds
> `{ config, actionLog }`, which addresses the lineage's inputs and never a session at all.
>
> **The new `sessionId` comes from `RecordIdSource.newSessionId()` (06 §5.7), not `IdSource`.**
> That is the port whose values never enter `GameState`, which is exactly what a branch needs a
> fresh one of. The unit's own wording says `IdSource`; it means this, and the distinction
> matters because minting from `IdSource` is what would have produced the new `gameId` this
> decision rejects.

**The source session and every save it made are untouched** — not re-stamped, not re-serialized,
not re-locked beyond the read. That read waits its turn on the source's session lock, so it
sees the last committed record and never a write still in flight (§7.2). A branch is a new
record; it is never a mutation of an old one.

**A branch's source is at least as new as the durable record when its lock was taken.** This is
capture's rule, under *Capturing a session* below, and the two share one read: with persistence,
the stored record is taken when its `revision` is higher than the cached record's. A stored
record that is absent while one is cached means the session was deleted (*Deleting a session*,
above), so the source is `unknown_session`, the cached record is dropped, and nothing is written. A layer sharing
persistence with another can therefore branch at an action the other committed. The read caches
nothing, leaves a stale cached record as it was, and is not a use that `sessionCacheLimit` counts.
A source that cannot be read is
`storage_failure` or `unknown_session` under `"session"`, the operation every command addressing a
session reports, and nothing is written.

**`profileId` and `initialization` are inherited from the source record**, because a branch is
the same player's game started from the same input. An anonymous session branches to an
anonymous one.

**A source whose initialization is unknown branches only where no profile could have seeded
it.** A record written before `initialization` existed carries no wrapper (§7.2). If it has no
`profileId`, or its kind declares no `profileData`, `initialState` received no profile data, and
the branch replays with `{}`. Otherwise the input is lost: the store raises `invalid_state`
before it mints an id or writes anything. Seeding from the profile as it is now, or from
nothing, would produce a branch that silently differs from its prefix.

**A session that is not replay-compatible cannot be branched.** A `StoredSessionRecord` with
`replayCompatible: false` has passed through a migrated load (§10.2), and its log is no longer
guaranteed to regenerate its state — which is the entire mechanism a branch depends on. It
raises `invalid_state` and writes nothing. A source whose log carries a migration entry (§2) is
refused the same way; the entry implies the flag, and makes the refusal readable from the state
where it exists. Failing here is the sticky-forward rule doing its
job: the alternative is a branch that silently diverges from the game it claims to continue.

**A retained action the kind now refuses is refused too, under its own code.** A kind narrows what it
accepts without a `kindVersion` bump when no valid save changes (§3's declaration; 90-decisions,
2026-11-01), so a log written by an older build can still hold an entry carrying an undeclared
key, or — for `simulation` — naming an id the kind never issued (10 §4, `unknown_target`).
Re-running it rejects that entry; the store raises `history_not_replayable` and writes nothing.
The code is its own (S170) so a host can tell a log written before a kind narrowed its params
from a lineage that can never be branched; the session itself still loads, continues and reads
`replayCompatible: true`. A fork point before the entry retains none of it, and branches.

#### Reproducing a stored session from its log

**Reconstructing a session's blob from `{ seed, actionLog }` requires `IdSource.newGameId`
pinned to the original `gameId`.** This is stated because it is the one non-obvious step and
because it has been rediscovered once already: `gameId` is an *input* to the envelope, not a
derived value, so a reconstruction run under a fresh `IdSource` differs from the original in
that field and in nothing else — a difference small enough to be mistaken for a normalization
problem and large enough to fail a byte comparison. 07 §5 named the port for exactly this, and
the runner's counting `IdSource` is the same mechanism applied to fixtures.

The obligation is checkable in both directions, and both belong in the proof: reconstruction
under a pinned `newGameId` is byte-identical to the stored blob, and reconstruction under any
other id is observably different. A test that asserts only the first cannot tell a correct
pinning from an engine that ignores `gameId` altogether.

#### Capturing a session

```typescript
interface SessionLayer extends SessionStore {   // 06 §4 — host-only, never handed to a client
  forget(sessionId: string): Promise<void>;
  captureSession(sessionId: string, name: string): Promise<ReplayFixture>;
  pendingResult(sessionId: string): Promise<PendingResult | null>;               // §4, S184
  reportResult(sessionId: string, report: ResultReport): Promise<SessionActionResult>; // §4, S184
}
```

**Capture is a whole-log branch that writes nothing and returns its input.** It holds the session
on its own queue, as `branchSession` holds its source. It admits the session through the same
gates and replays the whole log from the starting epoch, exactly as a branch at
`atActionCount = actionLog.length` would. Then it returns the input to that replay instead of
writing a session from it:

| Fixture field | Taken from |
|---|---|
| `name` | the caller's `name`, unchanged |
| `config` | `{ campaignId, seed }`, plus `kindProfileData` from the record's `initialization` where it is present (§7.2). Nothing else: no `audience`, no `profileId`, no `sessionId` |
| `campaignVersion` | the starting epoch, as `branchSession` resolves it (16 §5.6) |
| `capturedUnder` | the running `ENGINE_VERSION` |
| `submissions` | one per log entry, in order: an action entry becomes `{ actionId, params }` copied verbatim, a content entry becomes an `AdoptionSubmission` to its `to`, a result entry becomes a `ResultSubmission` carrying its report (S184) |
| `checkpoints` | the record's checkpoints for the entries retained, in log order, copied as recorded (§7.2). Omitted when the record holds none |

**Capture copies checkpoints; it never takes them.** Its replay rebuilds the state from the log,
so a digest of that replay would agree with any later replay by construction and could name
nothing. The fixture therefore carries what the session recorded live, and only that. A record
with none, or with checkpoints for only some entries, captures as before with what it holds:
capture never refuses for a missing checkpoint.

**A capture is at least as new as the durable record when its lock was taken.** With persistence,
capture reads the stored record under the session's lock and takes it when its `revision` is
higher than the cached record's; otherwise it takes the cached one. A stored record that is
absent while one is cached means the session was deleted, and capture raises `unknown_session`. A
layer sharing persistence with another therefore cannot capture a session without the other's
committed submissions, or capture one the other deleted.
Without persistence the cache is the only record. Either way capture caches nothing and leaves the
cached record as it was. A throw from that read is `storage_failure`, and a session neither the
cache nor persistence holds is `unknown_session`, both under `"captureSession"`.

Every refusal is `branchSession`'s, for the same reason; capture adds none of its own. The replay and its gates
are one implementation shared by both operations, not two that agree. `invalid_fork_point` cannot
arise, since capture takes no fork point. A fault-triggered capture is still a capture of the log,
so the submission that faulted is not in it (08 §5).

**`name` must not identify anyone.** The store passes it through and cannot check it. Deriving it
from the session id, the profile or the account would undo §3.1 of 08 through the one field no
kind judges. That rule is the host's to keep (08 §8).

#### Authorization is host-owned, and `SessionStore` stays caller-agnostic

**`profileId` on these operations is a scoping key, not a credential.** The store treats it as
an assertion already established and never as one it verifies: it has no notion of a caller, no
session token, no tenancy, and no way to distinguish a host passing a profile it authenticated
from one passing a profile it read off a query string. Authenticating a caller and proving the
`profileId` is theirs is the host's job, entirely, on both existing hosts and any future one.

This is 06 §2's rule read the only way it can be. Authorization cannot change `serialize()`
output, so it is outside the determinism boundary and therefore outside the engine — and a
`SessionStore` that grew an identity model would be a store that could refuse a replay, which is
the one thing it must never be able to do.

> **The deferred trigger, named so it is not rediscovered as a gap.** This decision holds while
> every host owns its own front door. It reopens when the hosting/NEaaS layer
> (`SubZeroDev.Platform`) serves *multiple tenants from one store instance*, because at that
> point "the host authenticated this caller" stops being one statement and becomes a claim the
> store is the only party positioned to scope. That is a contract amendment when it arrives, not
> a defect now; it is
> [issue #281](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/281) in
> `90-decisions.md` §2, *Found by the first downstream host*.

#### Error semantics

Every code is a registered `ReasonCode` with a shipped `core.reason.*` string (§12), raised as
`SessionStoreError` (§7.2). Two codes are new, `invalid_fork_point` and
`history_not_replayable` (S170); the rest are the existing vocabulary doing what it already does.
`deleteSession` adds rows and no code. The `branchSession` and `captureSession` rows for
`unknown_session` now also cover a source that another instance deleted.

| Raised by | Code | When | Retryable | Caller does |
|---|---|---|---|---|
| `listSaves` | `storage_failure` | the adapter threw | Yes | retry; the list is not authoritative state |
| `deleteSave` | `unknown_save` | no such `saveId`, **or** it belongs to another profile | No | drop it from the list; it is not the caller's |
| `deleteSave` | `concurrent_modification` | stored `savedAt` ≠ `expectedSavedAt` | Yes, after re-reading | re-run `listSaves` and re-confirm before deleting |
| `deleteSave` | `storage_failure` | the adapter threw | Yes | retry; nothing was removed |
| `deleteSession` | `unknown_session` | no such `sessionId`, **or** the `profileId` passed does not equal the record's: another profile's, one passed for an anonymous session, or none passed for a profiled one | No | drop it from the list; it is not the caller's |
| `deleteSession` | `concurrent_modification` | another instance wrote or deleted the session between the store's read and the adapter's delete | Yes | retry; the store re-reads. A host showing the session may refresh it first |
| `deleteSession` | `storage_failure` | the adapter threw | Yes | retry; nothing was removed |
| `branchSession` | `unknown_session` | no such `sessionId` | No | the session is gone |
| `branchSession` | `invalid_fork_point` | `atActionCount` outside `[0, actionLog.length]` | No | **new** — correct the count |
| `branchSession` | `invalid_state` | the source is `replayCompatible: false`, or its log carries a migration entry | No | branching this lineage is impossible, not delayed |
| `branchSession` | `invalid_state` | the source record predates `initialization`, has a `profileId`, and its kind declares `profileData` | No | the creation input is lost; branching this lineage is impossible |
| `branchSession` | `history_not_replayable` | an action in the retained prefix is one the kind now refuses — logged before the kind declared its params (§3), it carries a key the kind no longer accepts, or it names an id the kind never issued (10 §4) | No | **new** — the log cannot regenerate its state under this build; branch before that entry. The session still loads and continues |
| `branchSession` | `invalid_state` | a content entry in the retained prefix no longer adopts | No | the kind's compatibility rule changed under a recorded adoption — 07 §6's divergence, one layer down |
| `branchSession` | `unknown_campaign` | an epoch the retained prefix plays on — its starting version or one it adopted — no longer resolves | No | the content was withdrawn (07 §6's `unrunnable`, one layer down) |
| `captureSession` | `unknown_session` | no such `sessionId` | No | the session is gone; nothing to capture |
| `captureSession` | `invalid_state` | the session is `replayCompatible: false`, or its log carries a migration entry | No | this session cannot become a fixture |
| `captureSession` | `invalid_state` | the record predates `initialization`, has a `profileId`, and its kind declares `profileData` | No | the creation input is lost; this session cannot become a fixture |
| `captureSession` | `history_not_replayable` | a logged action is one the kind now refuses | No | **new** — the log cannot regenerate its state under this build; capture under the build that wrote it, or not at all |
| `captureSession` | `invalid_state` | a logged content entry no longer adopts | No | the kind's compatibility rule changed under a recorded adoption; this session cannot become a fixture |
| `captureSession` | `unknown_campaign` | an epoch the log plays on no longer resolves | No | the content was withdrawn; the fixture would be `unrunnable` (07 §6) |

`invalid_fork_point` and `history_not_replayable` join `SessionStoreErrorCode`, each with its
`core.reason.*` string registered with the rest (§12); registry construction rejects an override
of either like any other protected core key. A content entry that no longer adopts stays
`invalid_state`: it is 07 §6's divergence, a different cause from an action refused under params
the kind has since narrowed.

#### Invariants

Each is written to become an assertion. The **session store** maintains all of them; none is
delegated to an adapter, which is the point of drawing the seam at `SessionPersistence`
(06 §5.2).

- **L1.** `listSaves(p)` returns every `StoredSaveRecord` whose `profileId === p`, and no other
  record. *Enforced by code.*
- **L2.** `listSaves` output is sorted by `savedAt` descending, then `saveId` ascending, and the
  order is total — no two distinct records compare equal. *Enforced by code.*
- **L3.** A `SaveSummary` carries no field that is not on `StoredSaveRecord`, and never `blob`.
  *Enforced by the type; a widening is a contract amendment.*
- **D1.** `deleteSave` removes exactly one record on success and exactly zero on any failure.
  *Enforced by code.*
- **D2.** A `deleteSave` whose `expectedSavedAt` does not match the stored value removes nothing
  and raises `concurrent_modification`. *Enforced by code, and by the persistence conformance
  suite (§7.5) deterministically reproducing the interleaving.*
- **D3.** A `deleteSave` for another profile's `saveId` is indistinguishable in its result from
  one for a `saveId` that does not exist. *Enforced by code.*
- **E1.** `deleteSession` removes exactly the addressed session record on success and nothing on
  any failure. No save, profile record or other session record is written or removed on either
  path. *Enforced by code, and by the persistence conformance suite (§7.5) for the adapter's
  half.*
- **E2.** A `deleteSession` whose `profileId` does not equal the record's, absence included, is
  indistinguishable in its result from one for a `sessionId` that does not exist. *Enforced by
  code.*
- **E3.** A `deleteSession` the adapter refuses with the brand removes nothing, raises
  `concurrent_modification`, and leaves the session uncached. *Enforced by code, and by the
  suite reproducing the interleaving deterministically.*
- **E4.** After a `deleteSession` resolves, every `SessionStore` and `SessionLayer` operation on
  that store addressing the `sessionId` raises `unknown_session`, and every save the session made
  still loads. *Enforced by code.*
- **B1.** For a session `S` and any `n` in `[0, |S.actionLog|]`, the branch produced by
  `branchSession(S, n)` with no content offer at its adoption point serializes byte-identically
  to `S` replayed to `n` from its starting epoch — `gameId` included, because it is retained. At
  `n = |S.actionLog|` it equals `serialize(S)` exactly, which is the cheapest form of the
  assertion and the one a golden file should hold. An offer that adopts appends exactly one
  content entry to that serialization and changes nothing before it. *Enforced by code.*
- **B2.** `branchSession` performs no write against the source session's record, and no write of
  any kind on any failure path. *Enforced by code.*
- **B3.** A branch's `sessionId` is distinct from every other session's; its `gameId` equals its
  source's. *Enforced by code.*
- **B4.** A branch's result depends on its source's recorded `initialization` and never on the
  source's profile as it is now. Changing that profile after `createSession`, or mutating the
  object the `ProfileStore` returned, leaves B1 holding. *Enforced by code.*
- **F1.** `captureSession` writes nothing: no record, no cache entry, no `StateChange`, on success
  or failure. *Enforced by code.*
- **F2.** For a session `S` that captures, the fixture's submissions correspond one-to-one, in
  order, with `S.actionLog`, and running it through 07's runner rejects none of them. The capture
  replay is the replay `branchSession(S, |S.actionLog|)` performs, so B1 is what makes the fixture
  reproduce `S`. *Enforced by code and by a capture-then-run round-trip test per kind.*
- **F3.** A fixture carries no `profileId`, `sessionId`, `audience`, timestamp, or host metadata;
  `config` has no key outside `{ campaignId, seed, kindProfileData }`. *Enforced by code;
  a widening is a contract amendment to 08 §3.1.*
- **F4.** Two captures of the same unchanged session under the same build with the same `name`
  return equal fixtures. *Enforced by code — nothing a clock or `IdSource` supplies reaches the
  fixture; the clock and trace ids stamp only the emitted `session.*` record (05 §8.1).*
- **A1.** No lifecycle operation reads or writes a `Kind`, and none appears in
  `{ seed, actionLog }`. *Enforced by instruction and by the determinism harness (§14) — a
  lifecycle operation that perturbed replay would fail an existing fixture.*
- **A2.** `SessionStore` never verifies a `profileId`. *Enforced by instruction: there is no
  credential parameter for it to verify with, which is the structural half of the guarantee.*

#### The coverage checklist moves to fourteen

`listSaves`, `branchSession` and `deleteSave` are three store operations, so 09 §4's checklist
gained three rows and three MCP tools — `list_saves`, `branch_session`, `delete_save` — and the
one-to-one mapping that makes *"no AI-specific path"* (§13) checkable by counting was preserved
at thirteen. `deleteSession` is a fourth, so the checklist gains row 14 and the MCP tool
`delete_session` (§13.2), and the count is fourteen. 09 §4 states the rule this follows: a client never works around a missing
operation, and a row added there without an operation here is the signal that logic has leaked
upward. This is the sanctioned direction — the operation first, the row second.

**`@subzerodev/service-contract` is kept in step by a gate, not by discipline.** Its generation
step fails the build when a `SessionStore` method has no corresponding row, so these four
operations produce four rows there or the build stops. That gate is the reason this section can
state a count and be believed — the alternative, a checklist maintained by remembering to
maintain it, is the arrangement 09 §4 already calls checkable *by counting* precisely because
nothing is left to memory.

---
