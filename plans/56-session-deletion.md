# 56 — S202: Session Deletion

**Status:** built as S202. The contract (20-contract §7.4) supersedes §2 below: the caller passes no
revision, and the signature is `deleteSession(sessionId, profileId?)`.
**Depends on:** S196 (saves survive a restart), S200 (a branch sees what another store committed),
S201 (the persistence conformance suite). **Package effect:** additive, so `0.20.0` or a patch,
the owner's call at the cut.

## 1. Why

`SessionStore` can create, resume, branch and save a session and can delete a *save*
([20-contract §7.4](../design/20-contract.md)), but nothing removes a *session*. Every
`createSession`, `loadGame` and `branchSession` leaves a record that only a host's own side
channel can delete. S201 wrote this down as out of scope, and its conformance suite says so: "a
session cannot be deleted, so the suite must be run against a disposable store" (§7.5).
Adventures' silent delete is the symptom on the consumer side; this slice owns the engine half.

## 2. Proposed contract (to be amended into §7.2 and §7.4, then frozen for the slice)

```typescript
// SessionStore
deleteSession(profileId: string, sessionId: string, expectedRevision: number): Promise<void>;

// SessionRecordStore
delete(sessionId: string, expectedRevision: number): Promise<void>;
```

Mirrors `deleteSave` so there is one delete idiom, not two:

- **Precondition, not convenience.** `expectedRevision` is the stored `revision` the caller last
  saw. The compare and the delete are one adapter step. A mismatch throws the
  `SessionPersistenceConflict` brand and removes nothing; the store maps it to
  `concurrent_modification`. This is the one place `revision` is compared for a delete, and §7.2's
  sentence that `attemptCounter` is never compared stays true.
- **A wrong-profile delete is indistinguishable from a missing session** (`unknown_session`), as
  for saves, so a probing client cannot confirm a session exists.
- **An anonymous session has no owner to check.** See open question 1.
- **A refused delete leaves every record untouched.**
- **Saves and branches survive.** A save is a snapshot the player named; a branch is a session
  of its own. Deleting a session removes that session record and nothing else.
  See open question 2.
- **Core stays free of timing.** No new clock reads: nothing here is stamped.

Surface: a store method, an MCP tool `delete_session` (09 §4's checklist gains a row), a text
client command, the per-kind store coverage, and an error-table row set beside `deleteSave`'s.

## 3. Open questions for the owner (the slice cannot start until these are decided)

1. **Who may delete an anonymous session?** One with no `profileId` has no owner. Options:
   (a) refuse unless the caller passes the session id with no profile (any holder of the id may
   delete it; ids are unguessable capabilities already, as `getScene` assumes); (b) forbid it
   and leave anonymous sessions to host cleanup. Recommend (a): it matches how every other
   session query authorizes today, and (b) leaves the leak this slice exists to close.
2. **Do a session's saves and branches go with it?** Recommend no: independent records,
   documented. Cascading would make a delete a multi-record write that no adapter can promise is
   atomic. Cost of reversing: a later cascade is additive; a cascade shipped now cannot be
   undone for deleted saves.
3. **Version.** Additive adapter method means every existing adapter must implement `delete`.
   That is a breaking change for hosts implementing `SessionRecordStore` (Platform, Adventures),
   so `0.20.0`, not a patch. Alternative: make `delete` optional and have `deleteSession` throw
   `unsupported` without it. Recommend required, with the conformance suite as the adoption lever.

## 4. Acceptance (draft S202.n)

1. In-memory and file store: a delete with the stored revision removes exactly one record; a
   second delete of it is `unknown_session`.
2. A stale `expectedRevision` throws the brand and removes nothing, and the record remains
   resumable.
3. Wrong-profile and missing are indistinguishable in result.
4. A refused delete leaves the saves, the profile and every other session untouched.
5. A deleted session's `resumeSession`, `getScene` and `branchSession` are `unknown_session`;
   a save made from it still loads.
6. `checkSessionPersistence` gains `session.delete` and `session.delete-conflict`, rejects
   adapters that no-op, delete the wrong record, ignore the precondition or cascade, and its
   "must be run against a disposable store" caveat is reworded to the suite deleting what it wrote.
7. The MCP tool, client command and coverage checklist match; the packed consumer smoke
   passes a conforming adapter and names a non-deleting one.
8. `engine / Result` and `docs / Build` pass.

## 5. Order of work

1. Contract amendment (§7.2, §7.4, error table, §7.5 checks) and the 09 checklist row: the
   owner signs off before any code. Human pages regenerated, guide re-stamped.
2. Store, in-memory and file adapters, then the suite checks and broken adapters.
3. MCP tool and text client command; consumer smoke; package-surface check.
4. Slice entry in `design/30-slices.md`, decision-log entry, and a 0.20.0 candidate afterwards
   through the `RELEASE.md` procedure, which is its own assignment.

## 6. Out of scope

Platform and Adventures adopting `deleteSession` or the suite (their repositories, after the
release); retention or expiry policy; deleting profiles; a suite for other ports.
