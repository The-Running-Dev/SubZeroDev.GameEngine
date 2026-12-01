---
title: '7.1 The Profile Store'
sidebar_label: '7.1 The Profile Store'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.1 The Profile Store

Achievements must outlive a game (MVP §5, 03 §7), but nothing durable may sit inside
`GameState`. So the profile is a **second store beside the session store**, at the same
layer — stateful, I/O-doing, and invisible to the pure engine.

```typescript
interface PlayerProfile {
  formatVersion: 3;
  profileId: string;
  achievements: readonly AchievementRecord[];
  terminals: readonly TerminalRecord[];   // §7.3 — the cross-session half of campaign progress
  kindData: readonly KindProfileRecord[]; // below — the kind-owned cross-game slice
}

interface AchievementRecord {
  campaignId: string;            // achievement ids are only unique within a campaign
  achievementId: string;
}

interface TerminalRecord {
  campaignId: string;            // a terminalId is only unique within a campaign (§3.2, §17)
  terminalId: string;            // `KindOutcome.terminalId` — a published id, never a value
}

/** At most one per kind. Ordered by `kindId` ascending, so a profile has one serialization. */
interface KindProfileRecord {
  kindId: string;                // a `KindId` for every kind this build knows; see below
  dataVersion: number;           // the `Kind.profileData.version` this `data` was written under
  data: unknown;                 // opaque to the core, exactly as `GameState.kindState` is (§2)
}

type ProfileWarningCode =
  | "profile_missing" | "profile_corrupt" | "profile_write_failed"
  | "profile_kind_data_unreadable" | "profile_kind_data_rejected";
interface ProfileWarning {
  code: ProfileWarningCode;
  profileId: string;
  kindId?: string;               // present iff the warning is about one `KindProfileRecord`
}

interface ProfileLoadResult { profile: PlayerProfile; warnings: readonly ProfileWarning[]; }
interface ProfileSaveResult { ok: boolean; warnings: readonly ProfileWarning[]; }

interface ProfileStore {
  load(profileId: string): Promise<ProfileLoadResult>;
  save(profile: PlayerProfile): Promise<ProfileSaveResult>;
}
```

Rules, all of them determinism-preserving:

- **Profile identity is a session concern.** `profileId` lives on `CreateSessionConfig`
  and the store's record — never on `NewGameConfig`, never on `GameState`. The pure
  engine has no idea profiles exist. A manual save preserves that association the same
  way: `profileId` round-trips through the store's own save record, never through the
  serialized `SaveEnvelope`, so `loadGame` restores the same profile a `saveGame`'d
  session had.
- **Nothing in resolution reads a profile.** A kind unlocks into its own `kindState`
  (03 §7) and emits an `achievement_unlocked` `StateChange` (§12). *After* a successful
  action, the session store idempotently upserts those records through the
  `ProfileStore`. Profile contents and write outcomes never feed back into `advance`.
- **Anonymous by default.** No `profileId` → no read, no write; achievements persist only
  for that game. Cross-session persistence is opt-in.
- **Degradation is a warning, never a failure.** Missing or corrupt loads return an empty
  `formatVersion: 3` profile plus `profile_missing` / `profile_corrupt`. A failed write
  returns `profile_write_failed` and **does not** roll back the completed game action —
  the game is authoritative, the profile is a mirror.
- **Terminals mirror exactly as achievements do.** After an action whose `AdvanceResult.status`
  is `ended`, the session store reads `Kind.outcome` and idempotently upserts one
  `TerminalRecord` for the `terminalId` it names, on the same write as the achievement upsert.
  A `null` `terminalId` on a terminal outcome records nothing. Nothing in `advance` or
  `project` ever reads one back, so this cannot perturb determinism any more than the
  achievement mirror can.
- **More than one writer merges records; it never replaces them.** §7's `profileId` lock domain
  belongs to one session store instance: each `createSessionStore` call holds its own, so it
  serializes profile upserts only among that store's own sessions. A `ProfileStore` written
  through more than one session store instance — several host processes, or two session stores
  sharing one adapter — must therefore merge every `save` into what it already holds:
  - **Achievements and terminals** are a union. An `AchievementRecord` is identified by
    `(campaignId, achievementId)` and a `TerminalRecord` by `(campaignId, terminalId)`; a record
    another writer stored survives a concurrent `save` that does not carry it, and a record
    already held is kept once, never duplicated.
  - **`kindData`** is replaced record by record, per `kindId`. The incoming record for a
    `kindId` replaces the stored one whole, because a slice is its kind's folded value and only
    the kind can read inside it (*Kind-owned cross-game data*, below). A stored record for a
    `kindId` the `save` does not carry is kept, and the result stays ordered by `kindId` (P5).
    Two writers folding the same `kindId` at once can still lose one fold; this rule does not
    prevent that.

  A `save` that replaces the stored document whole conforms only when one session store instance
  writes each profile. That is the in-memory store's case when a single session store holds it;
  the in-memory store itself replaces, and is not safe to share between two session stores.
  *By instruction — a host adapter's own test proves it; nothing in this package can.*
- **Kind-owned data mirrors the same way, and reads back as an input.** A kind that declares
  `Kind.profileData` (§3) gets one `KindProfileRecord`; the store folds it forward after a
  successful action, and hands it back through `NewGameConfig.kindProfileData` (§5) when a new
  session for that profile starts. Both halves keep the two rules above intact — the write is
  after resolution, and the read is before it. *Kind-owned cross-game data*, below, is the
  whole of it.

**`formatVersion` has moved twice, and both migrations are total, which is why both are stated
here rather than seamed as functions.** A version-1 profile reads as
`{ ...profile, formatVersion: 3, terminals: [], kindData: [] }`; a version-2 profile reads as
`{ ...profile, formatVersion: 3, kindData: [] }`. No field is renamed, removed or re-typed at
either step, so neither can fail. **The `ProfileStore` implementation owns this migration** —
it is the one part a host adapter must reproduce, because the adapter is what reads the stored
document, and it needs no kind registry to do it. The per-kind `dataVersion` migration below is
the opposite, and is core-owned for the same reason inverted.

A player who finished games under version 1 starts at `discovered: 0` for those campaigns and
re-earns the count by finishing again. That loss is accepted deliberately: the alternative is
reconstructing terminals from stored session blobs, which would mean deserializing every save a
profile ever touched to recover a number that exists only to decorate a shelf. The 2 → 3 step
loses nothing, because no version-2 profile ever held kind data.

> **`formatVersion: 3` is a literal type, and the break is deliberate.** A host constructing a
> `PlayerProfile` fails to compile rather than writing a `2` document this build then migrates
> on every load. This is durable player data; a loud break at the one place that constructs it
> is cheaper than a silent per-load rewrite nobody notices.

#### Kind-owned cross-game data

A kind's own state cannot outlive a game — that is `GameState`'s whole shape (§2). Some of it
is *meant* to: `simulation`'s `"profile"`-scoped event chains
([`10-simulation-kind.md`](../../10-simulation-kind.md) §2.2) exist precisely to advance across games
a player has already finished. This is where that lives, and the core never learns what it is.

**Ownership.** `KindProfileRecord.data` is owned end to end by the kind whose `kindId` it names.
The core stores it, sizes it, versions it and hands it back; it never reads inside it, never
merges it, never validates its contents, and never declares a type for it. The only code that
interprets a slice is that kind's own `Kind.profileData` (§3), engine-owned per architecture N2
and [`06-extensibility.md`](../../06-extensibility.md) §7. **No kind's type appears in the core** as a
result — not `simulation`'s, and not any later kind's.

**Writing — the third mirror.** After a successful `submitAction` on a profiled session, and on
the same profile-keyed write as the achievement and terminal upserts (§7's `profileId` lock
domain), the store calls `kind.profileData.fold(current, campaign, changes)` with the record's
current `data` (or `undefined`) and that action's `AdvanceResult.changes`. The returned value
replaces `data`, and `dataVersion` is stamped to `kind.profileData.version`. Three outcomes,
and only the first writes:

- **A different value** — written, in `kindId` order, on the same `ProfileStore.save` as the
  other two mirrors.
- **A canonically equal value** — no write. This is what makes `fold`'s idempotence observable
  rather than merely claimed: reapplying a transition the profile already holds produces the
  same bytes, the store skips the save, and no duplicate entry, event, achievement or reward
  can follow from it.
- **A throw, or a result the canonical serializer rejects** (`canonicalStringify`,
  `src/engine/src/core/persistence/canonical.ts` — non-finite numbers, `bigint`, an `undefined`
  in a value position) — refused. The previous `data` is retained untouched and one
  `profile_kind_data_rejected` warning names the kind. `fold` is content-adjacent code and is
  invoked defensively for exactly the reason `resolveSaveEnvelope` already invokes
  `migrateState` defensively.

**Size is validated, and the limit is on the slice.** The canonical serialization of a folded
`data` must not exceed **65 536 bytes**. Over it, the write is refused exactly as a throw is:
prior `data` retained, `profile_kind_data_rejected` warned. The cap is per record rather than
per profile, so one kind cannot starve another; and it is checked on the *write* rather than the
read, so a profile can never become unloadable because a limit tightened. A kind whose slice
approaches this has designed an unbounded accumulator and needs a different shape, not a larger
number.

**Version is validated, and a mismatch degrades.** On load, for each record whose `kindId` is
registered:

- `dataVersion === kind.profileData.version` — used as-is.
- `dataVersion < …` — `kind.profileData.migrate` runs and its result is used. A missing
  `migrate`, a failed one, or one that throws drops the slice for this session and warns
  `profile_kind_data_unreadable`.
- `dataVersion > …` — an older build reading a newer profile. The slice is not read, and the
  same warning is raised.

**A dropped slice is not a deleted one.** The record stays in the profile byte for byte, so the
build that can read it still can; the kind simply starts that session with no cross-game
history, which is the same degradation a missing profile already gets.

**Migration order, and why it is this way round.** The profile's own `formatVersion` migration
runs first, then the per-record `dataVersion` migration. Same reasoning as §10.2's
kind-then-campaign order: the envelope's shape is a precondition for addressing the payload
inside it. The split of *who* runs each is the load-bearing part — `formatVersion` is the
adapter's, because the adapter is what reads the stored document and it needs nothing else;
`dataVersion` is the core session store's, because it needs the kind registry, and a host port
must never hold one.

**Unknown kinds are preserved, never dropped.** A `KindProfileRecord` whose `kindId` names no
kind in this build's registry is carried through load and save unchanged: not migrated, not
sized, not handed to any kind, not counted against anything. `kindId` is typed `string` rather
than `KindId` for exactly this reason — a closed union would make such a record fail shape
validation and condemn the whole profile as `profile_corrupt`. The case is real and
one-directional: a host running a subset of kinds, or an older build, must not erase a player's
progress in a kind it happens not to have.

**Reading — once, at `createSession`, and nowhere else.** When `createSession` is given a
`profileId` and the campaign's kind declares `profileData`, the store loads the profile,
resolves the record for that `kindId`, migrates it, and passes the result as
`NewGameConfig.kindProfileData` (§5) — before the pure engine runs. `resumeSession`, `loadGame`
and `branchSession` **do not** re-seed: the kind already put whatever it kept into `kindState`
at `initialState`, and re-reading a profile that has moved on since would make a resumed session
differ from the one that was saved. An anonymous session reads nothing, so it seeds nothing.

**A branch replays the recorded value, never the profile.** `branchSession` runs `initialState`
again (§7.4), so it needs the exact `kindProfileData` the source was created with. The store
keeps an owned copy of it on the record as `initialization` (§7.2) and passes that copy to the
branch. Reading the profile again would seed the branch from data the source never saw. Passing
nothing would seed it as an anonymous game. Either way the branch would diverge from its prefix
at the first state.

#### Invariants

Each is written to become an assertion. The **session store** maintains P1–P6; P7 and P8 are
obligations on a kind that declares `profileData`, and the store cannot enforce them for it —
which is why they are stated here rather than assumed, and why the kind conformance tests are
where they are checked.

- **P1.** Nothing a profile holds is readable from `advance`, `project`, `scene`,
  `availableActions` or `outcome`. The only route in is `initialState`'s third argument.
  *Enforced by the seam's own shape: no other member is given one.*
- **P2.** `serialize()` output for a session created with `profileId` set and `kindProfileData`
  absent is byte-identical to one created anonymously with the same `NewGameConfig`.
  *Enforced by code, and by the determinism harness (§14).*
- **P3.** A `KindProfileRecord` whose `kindId` is unregistered in this build survives a
  load-modify-save round trip byte-identically. *Enforced by code.*
- **P4.** No `ProfileStore` failure, refused fold, dropped slice, or size rejection changes
  `AdvanceResult`, `GameState`, or whether `submitAction` succeeded. Every one of them surfaces
  as a `ValidationWarning` and nothing else. *Enforced by code — the same guarantee
  `profile_write_failed` has held since W8.*
- **P5.** `PlayerProfile.kindData` holds at most one record per `kindId`, ordered by `kindId`
  ascending, so one profile has exactly one canonical serialization. *Enforced by code.*
- **P6.** A profile write happens only when the folded slice's canonical serialization differs
  from the stored one. *Enforced by code — this is what makes P8 observable.*
- **P7.** `fold` is pure: no I/O, no ambient clock, no randomness, and the same
  `(current, campaign, changes)` always returns the same value. *Enforced by
  `src/engine/eslint.config.js`'s determinism guard for the mechanical half, by instruction for
  the rest.*
- **P8.** `fold` is idempotent: `fold(fold(c, k, ch), k, ch)` is canonically equal to
  `fold(c, k, ch)`. *Enforced by a kind conformance test, and made observable in the store by
  P6 — a non-idempotent fold shows up as a second write with no second action.*
