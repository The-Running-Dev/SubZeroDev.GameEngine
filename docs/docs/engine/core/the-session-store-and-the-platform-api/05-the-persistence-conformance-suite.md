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
  | "session.stale-write" | "session.unknown"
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
- **It writes to the store it is given.** A session cannot be deleted, so the suite must be run
  against a disposable store. It deletes the saves it wrote.

Invariants:

- **S1.** A check that throws counts as failed, with the exception's message, and no check's
  throw stops the others. *Enforced by code.*
- **S2.** The suite names every check it ran in the failures, and its checks are exactly those
  listed above. *Enforced by test — a broken adapter per check.*
- **S3.** The root and `/authoring` export none of it, and `/conformance` reaches no CLI module
  (C30). *Enforced by test.*

---
