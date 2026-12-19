---
title: '7.5 The Persistence Conformance Suite'
sidebar_label: '7.5 The Persistence Conformance Suite'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.5 The Persistence Conformance Suite

An adapter that drops a field conforms to every check the engine has run against the store, so a
host cannot learn from the engine that its adapter loses data. The suite checks the adapter itself.
It is published on its own subpath, `@the-running-dev/game-engine/conformance`: not the root, which
a runtime host bundles, and not `/authoring`, which is for content.

```typescript
// @the-running-dev/game-engine/conformance
type PersistenceCheck =
  | "session.fields" | "session.initialization" | "session.checkpoints" | "session.update"
  | "session.stale-write" | "session.unknown" | "session.delete" | "session.delete-conflict"
  | "save.fields" | "save.initialization" | "save.unknown" | "save.list"
  | "save.delete" | "save.delete-conflict";

interface PersistenceCheckFailure { readonly check: PersistenceCheck; readonly message: string }

checkSessionPersistence(persistence: SessionPersistence): Promise<readonly PersistenceCheckFailure[]>;
```

It returns the failed checks, and the empty list means the adapter passed. It has no test-framework
dependency, so a host calls it from its own test runner and asserts on the list. It plays a real
session of the Hollow Moon campaign for its records, so the blob and the checkpoints are ones the
engine wrote, and it gives every check its own ids and profile.

- **Records compare structurally.** Key order is ignored and a property set to `undefined` counts
  as absent. Every other difference fails the check and names the first path that differs.
- **A stale session write is either refused with the brand or accepted.** When the adapter
  refuses it, the stored record equals the winner's. When it accepts it, the stored record equals
  the loser's. A silent ignore, an unbranded refusal and a write followed by a throw each fail.
- **A missing `initialization` and `{}` are different values** (§7.2). A save's is stored as given.
- **An unknown id returns `undefined`**, and listing an unknown profile returns `[]`.
- **A save is listed exactly once, under its own profile only.** The player saves it writes carry
  a `profileId`, as the store's saves do.
- **A stale delete throws the brand and removes nothing**, and the replaced record stays.
- **A session delete at the stored revision removes that record and nothing else.** `get` then
  returns `undefined` for it, and a second session and a save under the same profile, written
  first, are unchanged. A delete that resolves without removing, removes another record, or
  removes a save fails `session.delete`. So does a `put` at a later revision after the delete
  that resolves without storing it: like a stale write, it must be refused with the brand or
  accepted.
- **A session delete at a stale revision, or of a session that is gone, throws the brand and
  removes nothing** (`session.delete-conflict`). The record at the newer revision stays and equals
  what was written. An unbranded throw, a silent no-op and a removal followed by a throw each fail.
- **It writes to the store it is given, and removes what it wrote.** It deletes every session and
  save it wrote, through the adapter's own `delete` methods. An adapter whose `delete` fails
  leaves those records behind, so a host still runs the suite against a store it can discard.

Invariants:

- **S1.** A check that throws counts as failed, with the exception's message, and no check's
  throw stops the others. *Enforced by code.*
- **S2.** The suite names every check it ran in the failures, and its checks are exactly those
  listed above. *Enforced by test — a broken adapter per check.*
- **S3.** The root and `/authoring` export none of it, and `/conformance` reaches no CLI module
  (C30). *Enforced by test.*

---
