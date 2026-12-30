# Slices

> Canonical delivery ledger for the agent-kit workflow, in the kit's current format. New slices
> are `## S<n>` sections above *Landed*, numbered from S121. The W-numbered units that preceded
> that format have all landed or been cancelled and are retired to rows under *Landed*. Their ids
> are history, kept because plans, tests, issues, changelog entries and merged history cite them.

<!-- human-doc:start path="engine/TODO.md" -->
---
slug: todo
---

# TODO

**Status:** Delivery ledger. All <!-- fact:landed-count -->125<!-- /fact --> W-numbered units have landed or been cancelled, and each
is retired to one row under [Landed](#landed). The <!-- fact:live-slices -->100<!-- /fact --> slices from S121 on are `## S<n>` sections above
*Landed*, in the agent kit's slice format; each reads `Status: todo` until the pull request that
builds it sets `Status: done`. S121–S128 fix the reproduced defects of the 2026-10-03 repository
review, planned in
[`plans/53`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/plans/53-repository-review-2026-10-03-fixes.md).
S129–S135 build content epochs, [`16-content-epochs.md`](16-content-epochs.md). S136–S137 make
every kind refuse undeclared action params, the precondition for session capture
([`08-session-capture.md`](08-session-capture.md)). S138 makes simulation refuse an id it never
issued, the last such precondition, and S139 builds capture. S140 puts what a capturing
host compiles against at the package root
([issue 628](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/628)). S141 publishes
attachments and includes in the portable format, so a host composes a published extension.
S142 makes story-graph and simulation refuse malformed content with a validation error instead
of a crash, the way world-graph already does.
S143 gates publication on the cross-version replay comparison, and S144 refuses a migration
exported for the wrong kind; both come from the 2026-11-09 engine audit. From the same audit,
S145 and S146 refuse a world-graph or simulation save whose records are malformed, not only its
top-level fields, and S147 makes the engine own the content it was built with. S148–S151, also
from that audit, measure what history, concurrency, cache churn and storage cost through the
session store, and record a baseline for the first consumer to set budgets against. S152–S155,
also from that audit, prove a release candidate against the exact consumer revisions named in a
committed record before publication. S156 catches the register up with what Adventures already
proves for that audit's D06 and D07, and records its D11 review policy. S157 makes D06's merge
requirement part of the `ProfileStore` contract. S158 pins the third-party actions every workflow
runs to commit SHAs and has Dependabot keep them current, for that audit's D12. S159 pins
the `docs-template` base image to a digest, the D12 reference the owner chose to pin. S160
records the owner's choice to require a branch to be up to date with `main` before it merges.
S161–S168 build that audit's D10, the documentation front door
([`17-documentation-front-door.md`](17-documentation-front-door.md)). Contract pages are
partitioned into bounded topics, volatile facts are computed, and a checked capability map and
audience pages are added. An outside author's check-play-replay journey runs against the published
package, and the working instructions fit their budgets.
S169–S174 come from two private assessments of the engine, of 2026-11-29 and 2026-11-30. S169
makes a capture at least as new as the stored session, and S170 gives a log this build refuses
its own refusal code. S171 lets the demo play world-graph. S172 proves a saved session continues
exactly like a live one, S173 adds a test-only trace checker, and S174 emits what replay and
persistence cost.
S186 comes from the 2026-12-09 repository review. It runs the session matrix through Adventures'
own Postgres storage and proposes D05's budgets from it for the owner to accept. S187 adds the
capture and replay time that review also asked for, and the size of what a host would retain.
S188 fixes two defects Hollow Moon's Windows pilot found in the packaged campaign,
[issue 738](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/738) and
[issue 739](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/739).
S191 is dropped: the portable campaign schema it would have built already exists in
ServiceContract (2026-12-10).
S208–S211 build content adoption for simulation and world-graph
([`16-content-epochs.md`](16-content-epochs.md) §5.8–§5.10).
S193–S197 build the local stdio MCP server,
[`18-local-mcp-server.md`](18-local-mcp-server.md): the command and its wire, the directory's
owner, persistent profiles, persistent saves with the content they were made under, and the
packaged command checked from a clean install.
S198 keeps documentation links inside the repository, the local copy of
[Docs-Template#76](https://github.com/The-Running-Dev/Docs-Template/issues/76), which the
template fixed in [Docs-Template#77](https://github.com/The-Running-Dev/Docs-Template/pull/77).
S199 makes a refused simulation week name the planned action that caused it, the gap S192's agent
found.
S200 gives a branch the freshness S169 gave a capture.
S201 gives a host a suite to check its `SessionPersistence` adapter against the port, the gap D13's played slice found.
S203–S207 build campaign checks, [`19-campaign-checks.md`](19-campaign-checks.md): findings that
name the files they arose from, the `check` command, its work budget, its data folder checks and
the authoring MCP server.

> **Where a retired unit's full text is.** Every W unit's body — what it delivers, its numbered
> acceptance criteria, its scope, and the programme prose that grouped units together — is in this
> ledger as it stood at
> [`7081402`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/7081402c6dccc277b23250d44a22b022a16fd683/design/30-slices.md).
> Most units also have an execution record under
> [`plans/`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/tree/main/plans). Each row's
> anchor is the unit's id in lower case, so a link ending in `#w90` still lands on W90's row.
>
> The contracts the units were built against are unchanged:
> [`04-core.md`](04-core.md), [`03-story-graph-kind.md`](03-story-graph-kind.md),
> [`10-simulation-kind.md`](10-simulation-kind.md), [`12-world-graph-kind.md`](12-world-graph-kind.md)
> and [`05-observability.md`](05-observability.md). The register of unknowns is
> [`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md).

## Carried Forward

Open items the retired bodies carried that were never sliced. They are moved here so that none is
lost. Unless an entry says it is ready to plan, it needs a contract or design decision first.

The hosted engine edge is no longer carried: it is built, in
[SubZeroDev.Platform](https://github.com/The-Running-Dev/SubZeroDev.Platform)
(`workloads/game-edge` and `workloads/game-service`), and hosted work is planned there.

- **More clients**, such as Discord.
- **Content tooling not yet built.** The visual node editor needs a design decision on where it
  lives, what it emits, and whether authored source or the built campaign is its file format.
  Content balancing tools are unbuilt. AI authoring assistants need a dependency decision, and
  W77's author-facing validator is their precondition.
- **Simulation balance.** Drift rates, scenario economics, `demandBand` thresholds and the
  housing-quality formula are placeholder numbers. Balancing is game-side; the engine owes the
  levers, which [§7.14](10-simulation-kind.md#714-remaining-campaign-physics-524) contracts and
  W117–W119 shipped.
- **The games' own Definitions of Done** live with the games:
  `games/life-in-the-fast-lane.md` and `games/bulgaria-adventure.md` in
  [SubZeroDev.GameOfLife](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife).

## S121 — Hidden Outcomes Stay Hidden

Status: done
Delivers: A player, or a rival AI, reading what an action did sees only what the campaign meant
          them to see. A hidden variable's new value or a hidden message no longer arrives in the
          response, so no client can reveal it.
Touches: `src/engine/src/core/session/store.ts`, `src/engine/src/core/session/types.ts`,
         `20-contract.md` §7 and §12
Depends on: none
Acceptance:
  - S121.1 `submitAction` and `previewAction` return only `StateChange` and `OutcomeMessage`
    records whose `visible` is `true`, on accept and on reject. The whole serialized result
    contains no hidden record's value.
  - S121.2 The gate applies to every audience, `ai` included.
  - S121.3 The profile fold still reads the unfiltered result: an achievement unlocked by a
    `visible: false` change is recorded on the profile, and is absent from the returned changes.
  - S121.4 The MCP `choose` and `preview_action` tools carry the same filtered result. The review's
    probe campaign, a hidden story-graph variable set by a choice, leaks nothing through either.
  - S121.5 The pure engine's `ActionResult` is unchanged and still carries every record.
Out of scope: Filtering inside the engine, `Scene` or `PlayerView` (already projections), and
              the attempt counter and revision (S122).

## S122 — A Rejected Action No Longer Strands a Shared Session

Status: done
Delivers: A host running several engine instances over one database can tell a real collision
          from a rejected move. A player who submits an invalid action, or previews one, can keep
          playing, and a player who loses a genuine race refreshes once and continues from the
          winner's move.
Touches: `src/engine/src/core/session/store.ts`, `src/engine/src/core/session/types.ts`,
         `20-contract.md` §7.2
Depends on: S121
Acceptance:
  - S122.1 `StoredSessionRecord.revision` is `0` when `createSession`, `loadGame` or
    `branchSession` first writes a record, and rises by one on each accepted `submitAction`
    write. A rejected submission leaves it unchanged, so the next valid action commits under an
    adapter that holds §7.2's compare-and-swap rule.
  - S122.2 `previewAction` leaves it unchanged, with the same consequence.
  - S122.3 Two store instances over one compare-and-swap adapter: the losing write raises
    `concurrent_modification`, and its retry re-reads persistence and builds on the winning
    write.
  - S122.4 `storage_failure` restores the cached record and keeps it, without re-reading
    persistence. Every field the refused `put` carried is rolled back.
  - S122.5 A submission already queued behind a conflicted write is refused as well. It is never
    committed as a successor of the refused write.
  - S122.6 A record read from persistence is the store's own copy, so an adapter that returns its
    stored object by reference still compares correctly.
  - S122.7 §7.2 states the rule: compare `revision`, never `attemptCounter`.
Out of scope: Adventures' migration (a `revision` column, its compare-and-swap predicate, and the
              branded conflict). That lands in Adventures after an engine release.

## S123 — A Save Exists Only Once It Is Stored

Status: done
Delivers: A player whose save failed is never shown that save in their list or offered it to
          load, so a save that would vanish on the next restart is never presented as kept.
Touches: `src/engine/src/core/session/store.ts`, `20-contract.md` §7.2
Depends on: S122
Acceptance:
  - S123.1 When `saves.put` throws, `saveGame` raises `storage_failure`, and `listSaves` on the
    same instance does not include the refused save.
  - S123.2 `loadGame` of the refused save's id raises `unknown_save`.
  - S123.3 A fresh store instance over the same adapter agrees with S123.1 and S123.2.
  - S123.4 The session survives the failure: the next `saveGame` is durable, listed, and
    loadable from a fresh instance.
  - S123.5 `createSession`, `loadGame` and `branchSession` already write before caching. This was
    audited and left unchanged. §7.2 states the general rule: a failed write leaves no cache
    trace.
Out of scope: Bounding the save cache (S126/S127, D4).

## S124 — The Engine Owns What It Logs

Status: done
Delivers: A host that reuses or edits its params object after submitting an action can no
          longer rewrite a player's recorded history, so a save replays the game they played.
Touches: `src/engine/src/core/kernel/engine.ts`, `20-contract.md` §4
Depends on: none
Acceptance:
  - S124.1 Mutating the caller's `params` object after `submitAction` or `previewAction`
    leaves the returned state's `serialize()` output and its `actionLog` unchanged.
  - S124.2 `Kind.advance` receives the same copy the `LoggedAction` records, never the
    caller's object.
  - S124.3 Callers that never mutate get byte-identical output, so the determinism and
    replay suites pass unchanged.
  - S124.4 Host-supplied campaigns were audited and left unchanged: the registry holds them
    by reference. Recorded in `90-decisions.md`, *Found by the 2026-10-03 repository review*.
Out of scope: Copying or freezing campaign content (S124.4's entry; D3's content epochs).

## S125 — A Session Plays Only the Kind Its Campaign Was Written For

Status: done
Delivers: A stored session whose kind disagrees with its campaign's is refused when it is
          loaded, rather than handing that campaign's content to the wrong game's rules.
Touches: `src/engine/src/core/kernel/engine.ts`, `20-contract.md` §4, `10-design.md` 05 §8
Depends on: none
Acceptance:
  - S125.1 `deserialize` rejects a state whose `kindId` is registered but is not its
    campaign's `kindId`, with `invalid_state` (`path: "kindId"`), and emits one
    `core.deserialize.rejected` with `reason: "invalid_state"`.
  - S125.2 `migrate` rejects the same state the same way.
  - S125.3 A state whose kind agrees with its campaign still round-trips byte-identically
    with no rejection event.
  - S125.4 The save-envelope path still migrates: `resolveSaveEnvelope`'s own cross-check and
    its migration suite pass unchanged.
  - S125.5 `campaignVersion` is still not compared on the raw path. That gap is recorded in
    `90-decisions.md`, *Content epochs*, and is not fixed here.
Out of scope: Any `campaignVersion` policy (D3, content epochs); kind-owned `kindState`
              validation (S126).

## S126 — A Kind Refuses a State It Cannot Run

Status: done
Delivers: A save or stored session whose game data is the wrong shape is refused when it is
          loaded, rather than being accepted and failing on the first move.
Touches: `src/engine/src/core/kernel/types.ts`, `src/engine/src/core/kernel/engine.ts`,
         `src/engine/src/core/persistence/envelope.ts`, each kind's `validateState.ts`,
         `20-contract.md` §3, §4, §10.2, 03 §8.1, 10 §2, 12 §3, `10-design.md` 05 §8
Depends on: S125
Acceptance:
  - S126.1 `Kind` gains a required `validateState(kindState, campaign): boolean`.
    `deserialize` calls it after its own checks. A `false` or a throw rejects with
    `invalid_state` (`path: "kindState"`) and emits one `core.deserialize.rejected`;
    `migrate` inherits it.
  - S126.2 `resolveSaveEnvelope` asks the kind after both migrations. A refusal is
    `invalid_state` for an unmigrated save and `migration_failed` for a migrated one.
  - S126.3 Story-graph checks every field's type, that `currentNodeId` names a campaign node,
    and that every declared variable is present with its `VarType`; an undeclared variable is
    tolerated.
  - S126.4 Simulation and world-graph check each top-level field's type. Simulation tolerates
    an absent `resolution`, because sessions saved before it existed do not have one.
  - S126.5 Every state each replay corpus fixture passes through round-trips through
    `deserialize`.
Out of scope: Deep validation of simulation and world-graph records (recorded in
              `90-decisions.md`, *Found by the 2026-10-03 repository review*).

## S127 — A Long-Running Host Stops Accumulating Memory

Status: done
Delivers: A host that serves many sessions over a long uptime no longer holds every session,
          save and lock it has ever touched. Lock entries go when their work does, and a host
          with persistence can cap how many sessions stay in memory.
Touches: `src/engine/src/core/session/store.ts`, `src/engine/src/core/composition/types.ts`,
         `20-contract.md` §7.2, `10-design.md` 06 §5.2
Depends on: S126
Acceptance:
  - S127.1 A lock entry is removed when its last queued operation settles, and only while it is
    still the queue's tail. The lock maps are empty after N sequential and N concurrent runs,
    and an operation queued behind a settling one keeps its place.
  - S127.2 `SessionHost.sessionCacheLimit` bounds the session cache, least recently used first,
    when `persistence` is supplied. Omitted, the cache is unbounded. The limit is refused when it
    is not a positive integer, or when `persistence` is absent.
  - S127.3 An evicted session reloads from persistence and continues identically: the same
    scenes and the same stored rows as an unbounded run.
  - S127.4 A session a command is using is never evicted, and concurrent reads of an uncached
    session share one adapter call, so concurrent commands under a limit never conflict.
  - S127.5 With `persistence`, saves are not held in memory: `loadGame`, `deleteSave` and
    `listSaves` read the adapter every time.
Out of scope: Cache, session and blob metrics (recorded in `90-decisions.md`, *Found by the
              2026-10-03 repository review*).

## S128 — The Package Says What It Is Licensed Under

Status: done
Delivers: The published engine package declares its licence and carries the licence text, and
          a pull request that changes only the consumer smoke still runs it.
Touches: `src/engine/package.json`, `src/engine/scripts/stage-license.mjs`,
         `src/engine/scripts/verify-release.mjs`, `.github/workflows/ci.yml`,
         `.github/workflows/release-engine-package.yml`, `agent.md`
Depends on: S127
Acceptance:
  - S128.1 `package.json` declares `"license": "MIT"`, and the packed archive contains
    `package/LICENSE`. The text is the repository root's, copied in for the pack and removed
    after it; the tree tracks one copy.
  - S128.2 The release archive guard rejects an archive without `package/LICENSE`, and the CI
    `engine` job inspects its tarball with that guard rather than an inline copy of its rules.
  - S128.3 The `engine` job's change detector diffs every input it reads: `src/engine`,
    `consumer-smoke`, `LICENSE` and its own workflow. A consumer-smoke-only change runs it.
  - S128.4 `agent.md` points at `npm test` for the suite's size instead of stating a count.
Out of scope: Generating the docs' other volatile facts, one of the review's non-defect
              recommendations (`plans/53-repository-review-2026-10-03-fixes.md` §3).

## S129 — Every Game Plays the Content It Names

Status: done
Delivers: A host can keep more than one published version of a campaign available at once. A
          new game can start on any of them, and every game plays the version it names rather
          than whichever version the host registered under the campaign's name. A stored game
          naming a version the host does not hold is refused when it is loaded, instead of being
          played against the wrong content.
Touches: `src/engine/src/core/kernel/types.ts`, `src/engine/src/core/kernel/engine.ts`,
         `src/engine/src/core/composition/types.ts`, `src/engine/src/index.ts`,
         `20-contract.md` §4, `10-design.md` 06 §4 and Content Epochs §4.1
Depends on: S128
Acceptance:
  - S129.1 `EngineHost` gains `archive?: ResolutionArchive`. Without one, the engine uses an
    archive holding only `registry`. `Engine.content` exposes whichever archive is in use.
    `createEngine` throws when the archive does not resolve every campaign of `registry` at its
    registered version.
  - S129.2 `scene`, `view`, `availableActions`, `submitAction`, `previewAction`, `deserialize`
    and `migrate` take `KindContext.registry` and `KindContext.campaign` from
    `content.resolve(state.campaignId, state.campaignVersion)`. One engine over an archive
    holding two epochs of one campaign, which differ in one node's text, renders each epoch's
    own text for a state on that epoch.
  - S129.3 `createGame(config, campaignVersion?)` starts on the registry's version when no
    version is given and on the named epoch when one is, stamping it as `campaignVersion`. A
    version that does not resolve fails with `unknown_campaign`.
  - S129.4 `deserialize` and `migrate` reject a state whose `(campaignId, campaignVersion)`
    does not resolve with `unknown_campaign` and one `core.deserialize.rejected`. This includes
    a campaign id the registry holds at another version, which closes the gap S125.5 recorded.
  - S129.5 With no archive supplied, every existing test, golden file and replay corpus fixture
    passes unchanged.
  - S129.6 `ResolutionArchive` is exported from the package root as a type.
Out of scope: Adoption and epoch log entries (S130); the reference archive (S131); the session
              store choosing a starting version (S133).

## S130 — A Game Can Move Onto New Content, and Replays Exactly Across It

Status: done
Delivers: A running game can move onto another published version of its campaign as a
          recorded step in its own history, or stay where it is with a stated reason. Replaying
          that history reproduces the game byte for byte. A game that never moves is stored
          exactly as it was before.
Touches: `src/engine/src/core/kernel/types.ts`, `src/engine/src/core/kernel/engine.ts`,
         `src/engine/src/core/kernel/reasons.ts`, `src/engine/src/core/observability/events.ts`,
         `src/engine/src/core/determinism/harness.ts`, `src/engine/src/index.ts`,
         `20-contract.md` §2, §3, §4, §12, §14 and C21–C26, `10-design.md` Content Epochs
         §3 and §5.4
Depends on: S129
Acceptance:
  - S130.1 The `actionLog` element type is `LoggedEntry`, a union of `LoggedAction`,
    `LoggedContent` and `LoggedMigration`. The starting version is derived: the first epoch
    entry's `from`, else `campaignVersion`. An epoch entry consumes a `seq`, so an action
    after one derives its stream from the full log length.
  - S130.2 `Engine.adoptContent(state, to)` runs 16 §5.4's steps 0–8 in order. One test per
    pinned outcome asserts its reason: `session_ended`, `unknown_campaign`,
    `content_kind_changed`, `content_not_adoptable`, `migration_failed`,
    `content_incompatible` for both a refusal and a throw, and `invalid_state`. A pinned result
    carries no state, and the input state is deep-equal to what it was before the call.
  - S130.3 An adoption appends `{ seq, system: "content", from, to }`, sets `campaignVersion`
    to `to` and `formatVersion` to `2`, and emits one `core.content.adopted` with
    `fromVersion` and `toVersion`. A refusal emits one `core.content.pinned` with `reason`.
    `to` equal to the state's own version returns the state unchanged. `AdoptionResult` has no
    changes or messages, and no stream is derived for an adoption (C24).
  - S130.4 `deserialize` rejects with `invalid_state` a `formatVersion: 1` state whose log
    carries an epoch entry, a state whose last epoch entry's `to` is not its
    `campaignVersion`, and a `formatVersion` above `2`. It accepts a version-`2` state that
    satisfies C26, and does not resolve a migration entry's `from`. The PR states the positive
    and negative case counts.
  - S130.5 The §14 harness takes `actionLog: LoggedEntry[]`. It creates the game on the
    starting version and replays each content entry through `adoptContent`, which must adopt.
    A fixture crossing an epoch, built on a test-only kind that declares `adoptContent`,
    serializes byte-identically after every entry across two runs (C21). A content entry that
    now refuses fails the fixture, and so does any migration entry.
  - S130.6 A state with no epoch entry keeps `formatVersion: 1`. Every golden file and replay
    corpus fixture is unchanged.
  - S130.7 `Kind` gains the optional `adoptContent`, and `content_kind_changed`,
    `content_not_adoptable` and `content_incompatible` join the base reason codes with their
    message keys. `LoggedEntry`, `LoggedContent`, `LoggedMigration`, `AdoptionResult` and
    `AdoptDecision` are exported from the package root.
Out of scope: Any shipped kind's `adoptContent` (S132 for story-graph; simulation and
              world-graph stay pinned, per the contract's *Unresolved*); writing migration
              entries (S134).

## S131 — A Host Publishes New Content While Running

Status: done
Delivers: A host can publish a new build of its content without restarting. The engine
          validates every campaign before accepting it, refuses to let one version name stand for
          two different contents, and offers the latest publication to every session that asks.
Touches: a new archive module under `src/engine/src/core/registry/`,
         `src/engine/src/core/kernel/reasons.ts`, `src/engine/src/index.ts`, `20-contract.md`
         §4 and C23, `10-design.md` Content Epochs §3.4, §4.3 and §5.1
Depends on: S130
Acceptance:
  - S131.1 `createContentArchive({ kinds, initial })` resolves every campaign of `initial` at
    its version. It throws when `initial` fails validation.
  - S131.2 `publish` re-runs every campaign's `validateCampaign` against `registry.strings`.
    Any error refuses the publication with those errors; nothing is stored and `latest()` is
    unchanged.
  - S131.3 Content identity is 16 §3.4's digest: 11 §6's campaign digest plus the registry's
    full strings table, sorted by key. A held key whose digest differs is refused with
    `content_version_conflict`, and nothing is stored. A change to one string under an
    unchanged version is such a conflict. An identical republish succeeds and returns no
    epochs; a new key returns its `EpochRef`.
  - S131.4 What the archive serves is a deep-frozen copy: mutating the registry after
    `publish` returns changes nothing `resolve` answers. `migrateState` is kept by reference.
  - S131.5 `latest()` is the last publication that succeeded. `current(scope)` answers that
    publication's version of `scope.campaignId` for any session or profile, and `undefined`
    for a campaign it does not hold.
  - S131.6 An engine whose `archive` is a content archive keeps playing a game created on one
    epoch, unchanged, after a newer epoch of the same campaign is published (C22).
  - S131.7 `content_version_conflict` joins the base reason codes. `createContentArchive`,
    `ContentArchive`, `ContentChannel`, `ContentScope` and `EpochRef` are exported from the
    package root.
Out of scope: A durable archive and eviction, and listing a campaign that first appears in a
              publication (both in the contract's *Unresolved*).

## S132 — A Story Moves Onto Additive Content

Status: done
Delivers: A player partway through a story can be moved onto a newer version of it that only
          adds to what they are playing. They keep their place, their progress and their
          achievements. A version that would strand them where they stand, or drop something
          they carry, leaves them on the version they started.
Touches: a new adoption module under `src/engine/src/kinds/story-graph/`,
         `src/engine/src/kinds/story-graph/kind.ts`, `20-contract.md` 03 §8.1,
         `10-design.md` Content Epochs §5.5
Depends on: S130
Acceptance:
  - S132.1 Story-graph declares `adoptContent`. It adopts a target that adds nodes, choices
    and variables, inserting each variable the target declares and the state lacks at its
    declared initial value and leaving everything else unchanged.
  - S132.2 It refuses with `content_incompatible` each of the following, one test per case: a
    `currentNodeId` the target lacks; a current node that is an ending, auto or random node in
    the target; a current choice node with no available choice once the inserted variables are
    applied; a `visitedCounts` key that names no target node; an unlocked achievement the
    target lacks; a carried variable whose target `VarType` differs; and a variable the source
    declared and the state carries that the target does not declare.
  - S132.3 Availability is judged by the same `showWhen` and requirement evaluation the scene
    uses. A choice gated only by an inserted variable's initial value counts as available
    exactly when the scene would show it as available.
  - S132.4 Every adopted state passes `validateState` against the target campaign. The
    Bureaucracy campaign adopting a copy of itself extended by one node and one variable
    replays through the §14 harness byte-identically.
Out of scope: Simulation and world-graph adoption rules (the contract's *Unresolved*);
              authoring guidance for compatible content.

## S133 — Running Sessions Pick Up New Content

Status: done
Delivers: A player's session moves onto newly published content between their moves: when
          they submit an action or come back to the game. A refusal, or a host that fails to
          answer, never costs them a move. Text they have already been shown never goes
          missing from the session's strings.
Touches: `src/engine/src/core/session/store.ts`, `src/engine/src/core/session/types.ts`,
         `src/engine/src/core/composition/types.ts`, `20-contract.md` §7 and C25 and C27,
         `10-design.md` 06 §4 and Content Epochs §5.2, §5.3 and §5.7
Depends on: S131, S132
Acceptance:
  - S133.1 `SessionHost` gains `content?: ContentChannel`. `createSession` asks it once and
    passes the answer to `createGame`. The new game's log carries no content entry.
  - S133.2 At `submitAction`, after an accepted action commits, the store asks the channel
    under the session lock. A different version is passed to `adoptContent`, and the result is
    persisted in the action's own write. The returned messages come from the old epoch and the
    scene from the new one.
  - S133.3 At `resumeSession`, adoption is persisted in its own write at revision + 1. When
    that write fails with `storage_failure` or `concurrent_modification`, the store restores
    the unadopted state, returns its scene, and the next adoption point offers again.
  - S133.4 A refusal leaves the session pinned and the command completes. A channel that
    throws is read as no offer. Neither is an error result.
  - S133.5 Queries never consult the channel, and neither does `previewAction` or a rejected
    action. A recording channel shows zero calls across them. With no channel, every existing
    session-store test passes unchanged.
  - S133.6 `getStrings` returns the union of the session's live epochs, each key from the
    most recent epoch that defines it. A key the adopted epoch dropped still resolves; a key
    both define resolves to the newer text; a session that never adopted gets exactly its one
    table.
Out of scope: Adoption at `loadGame` and `branchSession` (S134); catalog refresh.

## S134 — Saves and Branches Carry Their Epochs

Status: done
Delivers: A save made on an older version of a campaign loads exactly as it was made when that
          version is still held, then moves forward like any session, and stays replayable.
          Branching a session that moved onto new content replays it through the same moves,
          or says plainly why it cannot.
Touches: `src/engine/src/core/session/store.ts`, `src/engine/src/core/persistence/envelope.ts`,
         `20-contract.md` §7.4, §10.2 and B1, `10-design.md` Content Epochs §3.5, §5.3 and
         §5.6
Depends on: S133
Acceptance:
  - S134.1 A save whose epoch `engine.content` resolves, and whose `kindVersion` is the
    registered kind's, loads on that epoch with no migration and keeps `replayCompatible`.
    `loadGame` then reaches its adoption point and persists the result in the new session's
    first write.
  - S134.2 Any other save takes §10.2's migration path. A migration that changes
    `campaignVersion` on a log that carries an epoch entry appends
    `{ seq, system: "migration", from, to }` and keeps `formatVersion: 2`, so the result passes
    `deserialize` (C26). A migration on a log with no epoch entry appends nothing and keeps
    `formatVersion: 1`. A migration that changes only `kindVersion` appends nothing. Migrating
    the migrated save again appends no second entry.
  - S134.3 `branchSession` replays the retained prefix from the starting version: actions
    through `submitAction`, content entries through `adoptContent`, and then reaches its own
    adoption point. `atActionCount` counts entries of every type. A fork before an adoption
    starts on the old epoch.
  - S134.4 `branchSession` refuses with nothing written: `invalid_state` for a log carrying a
    migration entry, `invalid_state` for a recorded adoption that now refuses, and
    `unknown_campaign` for a starting or adopted version that no longer resolves.
  - S134.5 B1 holds widened: with no offer at its adoption point, `branchSession(S, n)`
    serializes byte-identically to the prefix of `S` across a content entry.
Out of scope: Capture refusing a `replayCompatible: false` session (capture is unbuilt;
              recorded in `90-decisions.md`'s open register).

## S135 — The Replay Oracle Crosses Content Epochs

Status: done
Delivers: A recorded play session that moved onto new content partway through is a regression
          fixture like any other. A later engine version replays its adoptions in place, and
          reports a divergence if the kind would now refuse one.
Touches: `src/engine/src/core/replay/types.ts`, `src/engine/src/core/replay/runner.ts`,
         `src/engine/fixtures/replay/`, `src/engine/src/index.ts`, `10-design.md` 07 §2, §3
         and §6
Depends on: S134
Acceptance:
  - S135.1 `Submission` is `ActionSubmission | AdoptionSubmission`, and `Decision` is
    `ActionDecision | AdoptionDecision`. Every existing fixture and recorded outcome reads,
    and matches, unchanged.
  - S135.2 The runner resolves the fixture's `campaignVersion` and every adopted version
    through the engine's `content` before running. `campaign_withdrawn` still means the
    campaign id is gone; `campaign_version_missing` now means any version the fixture names
    does not resolve. It creates the game with `createGame(config, fixture.campaignVersion)`.
  - S135.3 An adoption runs through `adoptContent`. A refusal records an `AdoptionDecision`
    with `accepted: false` and its reason, and the verdict is `diverged` at that index. An
    adoption counts in `decisions` and never in `acceptedActions`.
  - S135.4 The corpus gains one fixture that crosses an epoch, with its recorded outcome, run
    by the corpus suite against an archive holding both epochs.
Out of scope: Capturing fixtures from hosted sessions (session capture remains carried
              forward).

## S136 — Simulation Refuses Details It Did Not Ask For

Status: done
Delivers: A Life in the Fast Lane player's week holds only what the game asked them for. A client
          can no longer slip extra details into a planned action and have them saved with the
          game, and a session recorded before this change that carries such a detail says plainly
          that it cannot be re-run, instead of failing obscurely.
Touches: `src/engine/src/kinds/simulation/advance.ts`, `src/engine/src/kinds/simulation/reasons.ts`
         and its strings, `src/engine/src/core/session/store.ts`, tests alongside;
         `20-contract.md` 10 §4 and §10, 04 §7.4; `90-decisions.md`
Depends on: none
Acceptance:
  - S136.1 `plan.add` with `{ actionType: "borrow_money", amountCents: 5000, choiceId: "x" }`
    returns `unexpected_params` / `simulation.reason.unexpected_params`, appends nothing to the
    action log, and leaves `serialize(state)` byte-identical.
  - S136.2 A key declared only for another `actionType` is rejected:
    `{ actionType: "operate_business", amountCents: 100 }` returns `unexpected_params`.
  - S136.3 Every declared shape in 10 §4 is accepted with its pre-change outcome: each of
    `borrow_money`, `repay_debt`, `deposit_savings` and `invest` with `amountCents`;
    `respond_to_event` with `choiceId`; `operate_business` with `close`; and any type with or
    without `targetId`. The stored `GameAction.parameters` holds only declared keys.
  - S136.4 `plan.remove` with `{ index: 0, extra: 1 }`, and `plan.clear` or `end_week` with any
    non-empty `params`, return `unexpected_params` and append nothing.
  - S136.5 `unexpected_params` is registered in `SIMULATION_REASON_CODES` with a strings-catalog
    message, and the reason-completeness guard passes. 10 §10's row reads dispatched.
  - S136.6 Every simulation fixture in `src/engine/fixtures/replay/` (`stable-life-`,
    `bulgaria-stable-life-`, `long-horizon-`) replays to its recorded outcome unchanged.
  - S136.7 `kindVersion` stays `1.1.0`. A save serialized before the change loads with
    `replayCompatible` intact and continues play. `90-decisions.md` records why there is no
    bump: the rule changes `advance`, not state shape, and only a log that already carries an
    undeclared key is affected.
  - S136.8 `branchSession` over a log whose retained prefix holds an action the kind now rejects
    throws `SessionStoreError` `invalid_state` with nothing written, as it does for a refused
    adoption, and no longer throws a plain `Error`. 04 §7.4 lists the refusal. A test with a
    hand-built simulation log carrying an undeclared key fails when the fix is reverted.
Out of scope: Checking `targetId` and `choiceId` against content at `plan.add` (08 §9's value
              review, still design work); capture itself, which has no contracted signature.

## S137 — World-Graph Refuses Details It Did Not Ask For

Status: done
Delivers: A Sun Trap player's recorded actions carry only the details each action declares, so a
          recorded world-graph session holds nothing a client chose to tack on.
Touches: `src/engine/src/kinds/world-graph/advance.ts`,
         `src/engine/src/kinds/world-graph/actions/common.ts`,
         `src/engine/src/kinds/world-graph/reasons.ts` and its strings, tests alongside;
         `20-contract.md` 12 §6 and §11
Depends on: S136
Acceptance:
  - S137.1 `build` with `{ definitionId, x, y, rotation, note: "hi" }` returns
    `unexpected_params` / `world-graph.reason.unexpected_params`, appends nothing, and leaves
    `serialize(state)` byte-identical.
  - S137.2 For each action id in 12 §6's table, its declared keys are accepted with the
    pre-change outcome, and one added undeclared key returns `unexpected_params`.
    `assign_staff` accepts its optional `zoneId` and `buildingId` present or absent.
  - S137.3 The key check runs before any value is read: `advance_ticks` with
    `{ ticks: "bad", extra: 1 }` returns `unexpected_params`, not `unknown_action`.
  - S137.4 `unexpected_params` is registered in `WORLD_GRAPH_REASON_CODES` with a
    strings-catalog message, and the reason-completeness guard passes. 12 §11's row reads
    dispatched.
  - S137.5 Every `world-graph-mvp-` fixture replays to its recorded outcome unchanged, and batch
    invariance (12 §5) still holds.
  - S137.6 `kindVersion` stays `1.0.0`. A save serialized before the change loads and continues.
Out of scope: Session capture; any change to how world-graph checks id values, which are already
              checked against content or state.

## S138 — Simulation Refuses Ids It Never Issued

Status: done
Delivers: A Life in the Fast Lane player plans only around what the game put in front of them: a
          job, course, home, item, place, person, opportunity, project, business or answer it
          offered. A client can no longer plan around a name it made up and have that name saved
          with the game, so a recorded week holds nothing the game did not issue itself.
Touches: `src/engine/src/kinds/simulation/advance.ts`, `src/engine/src/kinds/simulation/reasons.ts`
         and its strings, tests alongside; `20-contract.md` 10 §10
Depends on: none
Acceptance:
  - S138.1 `plan.add` with `{ actionType: "apply_for_job", targetId: "job-never-issued" }` returns
    `unknown_target` / `simulation.reason.unknown_target`, appends nothing to the action log, and
    leaves `serialize(state)` byte-identical.
  - S138.2 For each domain in 10 §4's table — job, course, housing, item definition, inventory
    instance, location, NPC, opportunity in state, project, project instance, business, business
    instance — one `plan.add` naming an id outside it returns `unknown_target`, and one naming an
    id inside it is accepted with its pre-change outcome.
  - S138.3 `respond_to_event` whose `targetId` names no pending response returns `unknown_target`;
    one naming a pending response with a `choiceId` outside its `availableChoiceIds` returns
    `unknown_target`; one with a `choiceId` inside them is accepted.
  - S138.4 An id minted by a pending entry is accepted, and stops being accepted when that entry
    leaves the plan: after `shop` is added as `action-<n>`, `sell_item` with
    `targetId: "inv-action-<n>"` is accepted; after that `shop` is removed by `plan.remove`, or the
    plan is emptied by `plan.clear`, the same `sell_item` returns `unknown_target`. The same holds
    for `start_project` → `work_on_project` (`project-action-<n>`) and `start_business` →
    `operate_business` (`business-action-<n>`).
  - S138.5 None of the twelve types without a target — `work`, `work_overtime`,
    `search_for_work`, `negotiate_job_terms`, `eat`, `rest`, `exercise`, `pay_bills`,
    `borrow_money`, `repay_debt`, `deposit_savings`, `invest` — accepts `targetId`:
    `{ actionType: "rest", targetId: "loc-1" }` returns `unexpected_params`. The existing test that
    asserts `rest` stores a `targetId` asserts the rejection instead.
  - S138.6 The check runs last: `{ actionType: "teleport" }` returns `unknown_action`;
    `{ actionType: "apply_for_job", targetId: "job-never-issued", amountCents: 1 }` returns
    `unexpected_params`; and while an event response is pending,
    `{ actionType: "apply_for_job", targetId: "job-never-issued" }` returns
    `event_response_pending`.
  - S138.7 What `plan.add` does not check is unchanged: `{ actionType: "apply_for_job" }` with no
    `targetId` is still accepted, and affordability, requirements, active enrollment and plan
    order are still decided by `end_week` with their pre-change reason codes.
  - S138.8 `unknown_target` is registered in `SIMULATION_REASON_CODES` with a strings-catalog
    message, and the reason-completeness guard passes. 10 §10's row reads dispatched.
  - S138.9 Every simulation fixture in `src/engine/fixtures/replay/` (`stable-life-`,
    `bulgaria-stable-life-`, `long-horizon-`) replays to its recorded outcome unchanged.
  - S138.10 `kindVersion` stays `1.1.0`. A save serialized before the change loads with
    `replayCompatible` intact and continues play. `branchSession` over a hand-built log whose
    retained prefix holds an unissued `targetId` throws `SessionStoreError` `invalid_state` with
    nothing written.
Out of scope: Session capture (S139); checking `amountCents`, `close` or any value that is not an
              id; moving `end_week`'s checks to `plan.add`; story-graph and world-graph, which
              already check ids against content or state.

## S139 — A Host Captures a Played Session as a Replay Fixture

Status: done
Delivers: Whoever runs a hosted game can turn a session someone played into a regression test,
          without asking anyone to play it again and without the test learning who played it. The
          capture reproduces the game exactly, changes nothing about the session, and says
          plainly when a session can no longer be reproduced.
Touches: `src/engine/src/core/composition/types.ts`, `src/engine/src/core/session/store.ts`,
         tests alongside, including one capture-then-run round trip per kind
Depends on: S138
Acceptance:
  - S139.1 For a played story-graph, simulation and world-graph session `S`,
    `captureSession(S, "name")` returns a fixture that `runReplayFixture` runs with no rejected
    submission, and whose `Outcome` (07 §3) equals the one built from `S`'s own state. One of the
    three has adopted a content epoch.
  - S139.2 The fixture's fields are exactly 04 §7.4's: `name` is the argument; `config` is
    `campaignId` and `seed`, plus `kindProfileData` only when the record's `initialization` carries
    it; `campaignVersion` is the starting epoch, not the current one, for a session that adopted;
    `capturedUnder` equals `ENGINE_VERSION`; `submissions` has one entry per log entry, in order,
    an action as `{ actionId, params }` deep-equal to the logged entry and an adoption as
    `{ adopt: <to> }`.
  - S139.3 Captured from a session created with a `profileId` and an `audience`, the fixture's JSON
    contains neither the `profileId`, the `sessionId` nor the `audience`, and no timestamp.
  - S139.4 Capture writes nothing: the persistence adapter records no write, no `StateChange` is
    emitted, and the record's `revision` is unchanged, on success and on each refusal in S139.6.
    Capturing a session the layer has not cached leaves it uncached: the next operation on it reads
    the adapter.
  - S139.5 Two captures of an unchanged session with the same `name` are deep-equal, under a clock
    and an `IdSource` that return a different value on every call.
  - S139.6 Each refusal is a `SessionStoreError` with `operation: "captureSession"` and nothing
    written: an unknown `sessionId` is `unknown_session`; a `replayCompatible: false` session, a
    log with a migration entry, a record that predates `initialization` with a `profileId` whose
    kind declares `profileData`, and a hand-built simulation log holding `rest` with a `targetId`
    are each `invalid_state`; a log whose starting or adopted epoch the archive no longer holds is
    `unknown_campaign`.
  - S139.7 A capture issued while a command on the same session is in flight returns a fixture
    that includes that command's entry.
  - S139.8 Every existing `branchSession` test passes unchanged, and its refusals still carry
    `operation: "branchSession"`.
  - S139.9 `captureSession` is a member of `SessionLayer` and not of `SessionStore`, no MCP tool
    exposes it, and the client API-coverage checklist (09) still has thirteen rows with its build
    gate passing.
Out of scope: When or why a host captures, consent, where a fixture is stored and for how long,
              promotion to the committed corpus and its golden `Outcome` (08 §7), a capture that
              records the submission a session faulted on, and wiring capture into
              SubZeroDev.Adventures.

## S140 — A Host Captures Without the Authoring Subpath

Status: done
Delivers: A host that records played sessions, and the records the engine emits, compiles against
          the package root alone. Checking a captured fixture still takes the authoring subpath, and
          setting up that check is one call that cannot silently lose the withdrawn-campaign
          verdict.
Touches: `src/engine/src/index.ts`, `src/engine/src/authoring.ts`, `src/engine/src/core/replay/runner.ts`,
         `src/engine/src/authoring.test.ts`, `src/engine/src/core/replay/runner.test.ts`,
         `src/engine/src/campaigns/world-graph-mvp.replay.test.ts`
Depends on: S139
Acceptance:
  - S140.1 The package root's type exports include `ReplayFixture`, `Submission`,
    `ActionSubmission`, `AdoptionSubmission`, `EmittedRecord` and `EmittedRecordSink`. The test
    reads the declared exports, the way `authoring.test.ts` reads `/authoring`'s.
  - S140.2 The root exports none of `runReplayFixture`, `buildReplayOutcome`, `findDivergence`,
    `createReplayContext`, `Outcome`, `Decision`, `ActionDecision`, `AdoptionDecision`,
    `ReplayVerdict`, `ReplayResult` and `ReplayRunnerContext`.
  - S140.3 `/authoring` still exports every replay type it exported before, and its committed
    value list gains exactly `createReplayContext`.
  - S140.4 `createReplayContext(engine, registry)` returns a context whose `engine` and
    `registry` are the arguments, whose `kinds` is `engine.kinds` and whose `profileId` is
    `"replay"`. Two calls return different profile stores. A `profiles` or `profileId` passed in
    options is the one returned.
  - S140.5 A context built by the helper replays a committed fixture to `{ kind: "match" }`. Given
    a current registry without the fixture's campaign, and an engine whose archive still holds
    the fixture's versions, it reports `campaign_withdrawn`. The same fixture under a context
    built by hand from `engine.content.resolve(campaignId, fixture.campaignVersion)` runs instead,
    which the test also asserts. That is what the helper's `registry` parameter guards against.
Out of scope: the version bump, which is the next release candidate's (`0.14.0`, additive);
              dropping Adventures' locally derived types, which follows its next engine submodule
              bump; moving the runner itself to the root.

## S141 — A Campaign Publishes Its Attachments

Status: done
Delivers: Someone who writes a side quest for a campaign they do not own can publish it as
          content, and a host plays it with no source checkout, no merge code of its own, and no
          build step. Every host derives the same version for the result, so a publication means
          the same game wherever it runs.
Touches: `src/engine/src/core/validation/tiered.ts`, `src/engine/src/core/kernel/reasons.ts`,
         `src/engine/src/portable/format.ts`, `src/engine/src/portable/digest.ts`,
         `src/engine/src/index.ts`, `src/engine/src/authoring.ts`, tests alongside
Depends on: S140
Acceptance:
  - S141.1 `buildValidatedContentRegistry(built, kinds)` and the same call with `[]` as the third
    argument each return a registry deep-equal to the one built before this slice, for every
    committed campaign set.
  - S141.2 With one story-graph attachment on host `h` at authored version `1.2.0`, `h`'s registry
    version is `1.2.0+att.<h12>`, where `<h12>` is the first 12 hex digits of `canonicalDigest`
    over the one-element list of that attachment. The module's version is unchanged, and so is
    every campaign no attachment reaches.
  - S141.3 A host authored as `1.2.0+build.7` is stamped `1.2.0+build.7.att.<h12>`.
  - S141.4 An attachment on module `m`, which host `h` includes, stamps both `m` and `h`, and `h`'s
    digest covers that attachment. `h`'s include pin on `m`'s authored version still passes.
    Swapping the order of two attachments on one host changes its stamped version.
  - S141.5 An authored version of `1.0.0+att`, `1.0.0+att.1` or `1.0.0+x.att` fails the registry
    build with `reserved_version_identifier` at Tier 1, through `buildValidatedContentRegistry`
    and through `buildValidatedPackRegistry`, with or without attachments. `1.0.0-att`,
    `1.0.0+attic` and `1.0.0+x-att` build.
  - S141.6 `reserved_version_identifier` is in `BASE_REASON_CODES` with a core message, and the
    reason-code coverage gate passes.
  - S141.7 `toPortable` writes a story-graph campaign's includes, and `fromPortable` reads them
    back deep-equal. `toPortable` of a simulation campaign with an include throws. A portable
    campaign without `includes` reads back with no `includes` member.
  - S141.8 `digestManifestResolution(entries)`, with `undefined` and with `[]` as the second
    argument, equals the value before this slice for the same entries. With one attachment it
    differs, and reordering two attachments changes it again.
  - S141.9 A host campaign, a hidden module campaign and one attachment, taken through
    `toPortable`, a manifest, `fromPortable` and `buildValidatedContentRegistry`, play from the
    host's choice node through the attached choice, into the module, and out through its exit
    to the host node it is bound to. The module's achievement unlocks under its composed id.
  - S141.10 The package root and `/authoring` each export the types `PortableStoryGraphInclude`
    and `PortableCampaignAttachment`. Each subpath's committed value list is unchanged.
Out of scope: The closed portable schema in SubZeroDev.ServiceContract; republishing
              getting-started's extension as a module in SubZeroDev.Adventures.Content; retiring
              Adventures' extension merge and `+ext` versions; the version bump (`0.15.0`); more
              than one choice from one attachment.

## S142 — Malformed Content Is Refused, Not a Crash

Status: done
Delivers: A host that loads a broken or corrupted story-graph or simulation campaign gets a
          validation error naming the campaign and where its content is wrong, the way a broken
          world-graph campaign already does. Today the same campaign crashes the registry build,
          and a host fetching published content has nothing to show its author.
Touches: `src/engine/src/kinds/story-graph/campaign.ts`, `validate.ts`, `compose.ts`, `reasons.ts`
         and its strings, and every story-graph module that reads `campaign.content`;
         `src/engine/src/kinds/simulation/campaign.ts`, `validate.ts`, `reasons.ts` and its
         strings, and every simulation module that reads `campaign.content`;
         `src/engine/src/portable/format.ts`; tests alongside; `20-contract.md` 03 §8.3, §11 and
         10 §10, §14; `90-decisions.md` §3
Depends on: none
Acceptance:
  - S142.1 Each of `null`, `{}`, `"x"` and `[]` as the `content` of one story-graph campaign makes
    `buildValidatedContentRegistry` return Tier 1 `invalid_story_graph_content` at path `content`,
    not throw. The same four inputs on a simulation campaign return `invalid_simulation_content`.
    All eight throw `TypeError` before this slice.
  - S142.2 Each top-level story-graph field missing or of the wrong container type returns
    `invalid_story_graph_content` at `content.<field>`, one case per field: `variables` or `nodes`
    not a plain object, `achievements` not an array, `startNodeId` not a string. Each of
    `SimulationCampaign`'s 19 required definition arrays (`jobs` through `businesses`), missing
    or not an array, returns `invalid_simulation_content` at `content.<field>`. That is 23 cases,
    and no other validator runs once one of them fails.
  - S142.3 Content whose containers pass but whose entries would make a validator throw returns
    the kind's root code at `content` and does not throw. The tested inputs are a story-graph
    `nodes: { a: null }` and a simulation `jobs: [null]`.
  - S142.4 `storyGraphKind.validateCampaign` called directly on a campaign whose `kindId` is
    `"simulation"` returns `invalid_kind` at `kindId`, and `simulationKind.validateCampaign` does
    the same for `"story-graph"`.
  - S142.5 Story-graph `composeContent` does not throw on a malformed host or module. A host with
    includes whose content is `null` returns `invalid_story_graph_content` at `content`. An
    included module whose content is `null` returns it at a path naming that include's alias.
  - S142.6 `storyGraphContent(value: unknown): StoryGraphCampaign` is in
    `kinds/story-graph/campaign.ts`, and `simulationContent(value: unknown): SimulationCampaign`
    is in `kinds/simulation/campaign.ts`. Each carries the same documented boundary comment as
    world-graph's `worldGraphContent`. Outside `*.test.ts`, `content as StoryGraphCampaign` and
    `content as SimulationCampaign` have 0 matches under `src/engine/src/`. There are 24 before
    this slice. Every other read of `campaign.content` in either kind goes through its accessor.
    Neither accessor is exported, and the committed value lists of the package root and
    `/authoring` are unchanged.
  - S142.7 `fromPortable` does not throw on a story-graph portable campaign whose `content` is
    `null` or `{}`, or whose `nodes` is `"x"`. Passing its result to
    `buildValidatedContentRegistry` returns `invalid_story_graph_content`. Well-formed content
    still comes back with null-prototype `nodes` and `variables`, and the existing hardening
    tests pass unchanged. The signatures of `fromPortable` and `toPortable` are unchanged.
  - S142.8 `invalid_story_graph_content` and `invalid_kind` are in `STORY_GRAPH_REASON_CODES`, and
    `invalid_simulation_content` and `invalid_kind` are in `SIMULATION_REASON_CODES`, each with
    a strings-catalog message. The reason-completeness guard passes. 03 §8.3 and 10 §10 list
    the new codes at Tier 1, and 03 §11 and 10 §14 state the shape rule.
  - S142.9 With the shape check reverted, so that the cast is `validateCampaign`'s first line
    again, the S142.1 tests fail. The pull request states this.
  - S142.10 Every committed campaign set builds a registry deep-equal to the one before this
    slice, with the same warnings. Every fixture in `src/engine/fixtures/replay/` replays to its
    recorded outcome unchanged. Simulation `kindVersion` stays `1.1.0`, and story-graph's kind
    version stays `1.0.0`.
  - S142.11 The register entry in `90-decisions.md` §3 for the unguarded
    `campaign.content as <KindCampaign>` casts reads resolved by S142.
Out of scope: World-graph, which W45 already guards; author-facing codes for nested shapes below
              the top-level containers; `validateState` and save-envelope shape; casts in test
              files; the version bump.

## S143 — A Release Publishes Only What Replays Like the Last One

Status: done
Delivers: A maintainer who pushes a release tag gets a published package only if every replay
          fixture the newest published release committed still plays to its recorded outcome on
          the candidate, or the candidate names each one whose change it intends. Today the
          cross-version comparison runs beside publication, not before it, so a divergent
          candidate still publishes. The comparison also passes without comparing anything when
          its baseline is missing. A validation run shows the same comparison, against the
          baseline the prospective tag would use, before any tag exists.
Touches: `build/Invoke-EngineRelease.ps1`, `build/Test-ReplayOracle.ps1`,
         `src/engine/scripts/verify-release.mjs` and `verify-release.test.ts`,
         `.github/workflows/release-engine-package.yml`, `.github/workflows/ci.yml`,
         `src/engine/fixtures/replay-acknowledgements.json` (new),
         `docs/docs/guide/engine-package.md`, `10-design.md` 07 §7 and §8, `90-decisions.md`
Depends on: none
Acceptance:
  - S143.1 The release workflow runs a `Replay` stage of `build/Invoke-EngineRelease.ps1` in both
    publish and validate mode, after "Verify engine" and before "Pack clean package". The
    Publish step keeps its implicit `success()` condition, so a failed Replay stage leaves it
    unrun. The release job's checkout fetches full history and every tag.
  - S143.2 The baseline is the newest `v*` tag at or below the candidate tag in version order
    whose version the package registry reports as published. A tag that was never published is
    passed over, and the stage lists each one it passed over. The candidate tag is the Mode
    stage's `tag` output: the pushed tag in publish mode; the dispatched tag, or `v` and the
    manifest's version, in validate mode. With `v0.15.0` the newest published version, candidate
    `v0.16.0` resolves `v0.15.0`, and so does a validation run naming `v0.15.0` itself: it
    previews the comparison the next release will make. Candidate `v0.11.0` resolves `v0.8.0`,
    passing over the unpublished `v0.10.0`. When the registry cannot be asked, the stage exits 2
    and resolves nothing; it never falls back to the newest tag. The stage prints the baseline
    and writes it to the job summary.
  - S143.3 Each of these fails the Replay stage with a non-zero exit and a message naming the
    case: no published `v*` tag at or below the candidate; a baseline with no `src/engine/fixtures/replay/`; a
    baseline that yields zero fixture/outcome pairs; a `git show` of a baseline file failing.
    The first three exit 0 before this slice. No parameter or variable bypasses any of them.
  - S143.4 The oracle runs every `*.replay.test.ts` under `src/engine/src/campaigns/`, found by
    discovery, not listed by hand. Against `v0.15.0` it compares 26 pairs across five suites.
    Before this slice it compares 22 across three, omitting `bulgaria-stable-life` and
    `long-horizon`.
  - S143.5 A baseline pair fails the stage if the candidate's fixture or outcome bytes differ from
    it, or the candidate lacks it, unless `src/engine/fixtures/replay-acknowledgements.json`
    names it. That file is `{ "baseline": "<tag>", "fixtures": { "<fixture name>": "<reason>" } }`.
    Its entries count only when `baseline` equals the resolved baseline. An acknowledged pair the
    candidate still holds is compared against the candidate's own outcome, and the job summary
    lists it with its reason. An entry for a pair that has not changed fails the stage, so the
    file holds no stale approvals. As committed by this slice, the file names `v0.15.0` and no
    fixtures.
  - S143.6 The job summary gives the number of pairs compared in each suite, and lists each
    candidate fixture absent from the baseline as "not in baseline". Against `v0.10.0` that list
    is `bureaucracy-epoch-crossing` alone.
  - S143.7 Baseline resolution and the pair classification of S143.5 live in
    `scripts/verify-release.mjs` and are unit-tested there. One case each: unchanged, changed,
    missing and new pairs; an acknowledgement that counts; one ignored for naming another
    baseline; one rejected as stale; and every S143.3 case.
  - S143.8 Validate mode's Negatives stage proves the Replay stage rejects each of these with
    exit 1 and a "Rejected as expected" summary line: a baseline whose recorded outcome for one
    pair the candidate does not replay; a baseline with no pairs; a candidate with one outcome
    rewritten and no acknowledgement; and the same rewrite acknowledged against a different
    baseline. Each baseline is a temporary copy of the candidate's own commit, so a case fails
    only for the change it makes, whatever the real acknowledgements approve.
  - S143.9 With S143.3's checks reverted to exit 0, the empty-baseline negative fails the
    Negatives stage. The pull request states this.
  - S143.10 The `replay` job in `.github/workflows/ci.yml` is deleted, and
    `build/Test-ReplayOracle.ps1` has one caller, the Replay stage. The release workflow's
    `pull_request` paths gain `build/Test-ReplayOracle.ps1`, `src/engine/fixtures/replay/**`
    and `src/engine/fixtures/replay-acknowledgements.json`.
  - S143.11 A validate-mode run of this branch passes, and every existing guard and negative
    still fires: tag, clean tree, registry, archive digest, packed consumer. The archive the
    consumer used is still re-checked against its recorded digest before Publish.
  - S143.12 The release instructions in `docs/docs/guide/engine-package.md` state the
    prerequisite, how the baseline is chosen, how to acknowledge an intended change, and how to
    recover a tag whose Replay stage failed. 07 §8 states that the release-tag comparison gates
    publication, and 07 §7 names the acknowledgement file as the release-time half of its
    workflow. `90-decisions.md` records why there is no bypass.
Out of scope: A new replay or outcome format; regenerating fixtures; the downstream candidate
              matrix (audit D08); the path-filtered core/kinds trigger of 07 §8; gameplay changes;
              the version bump.

## S144 — A Migration for the Wrong Kind Is Refused When It Is Exported

Status: done
Delivers: An author who exports a campaign with a migration written for a different kind gets an
          error at export, naming the campaign and the shape it expected. Today a story-graph
          migration on a simulation campaign exports cleanly. It fails only when a player's save
          loads, as `migration.steps is not iterable`, long after the document was published.
Touches: `src/engine/src/portable/format.ts`, `format.test.ts`; `20-contract.md` 04 §19
Depends on: none
Acceptance:
  - S144.1 `toPortable` of the stable-life campaign with `{ fromVersion: "1", nodeMap: { old: "new" } }`
    throws before returning. The message starts `toPortable:`, names the campaign id, and says a
    simulation migration needs a `steps` array. Before this slice the export succeeds, and the
    hydrated migration throws `TypeError` on load.
  - S144.2 `toPortable` throws, naming the campaign id, for a story-graph campaign given a
    migration with a `steps` member, and for a simulation campaign given a migration whose
    `steps` is not an array or that also carries `nodeMap` or `endingMap`. One test per case.
  - S144.3 A world-graph campaign given any migration still throws its existing message.
  - S144.4 A story-graph `{ fromVersion }` with both maps omitted, and a simulation
    `{ fromVersion, steps: [] }`, each export, pass through `fromPortable`, and the reattached
    `migrateState` runs on a save from `fromVersion`. The existing migration tests pass
    unchanged.
  - S144.5 An export without a migration is unchanged, and every portable campaign the existing
    tests build has the same `digestPortableCampaign` value as before. `toPortable`'s signature
    and the `PortableMigration` and `SimulationMigration` types are unchanged, and no wire member
    is added.
  - S144.6 With the shape check removed, the S144.1 and S144.2 tests fail. The pull request
    states this.
  - S144.7 04 §19 states which migration shape each kind's arm accepts and that `toPortable`
    throws on any other. The `toPortable` doc comment says the same.
Out of scope: Validating a migration inside fetched JSON in `fromPortable`; checking step contents
              beyond `steps` being an array; redesigning migrations; save semantics; a
              format-version bump; the version bump.

## S145 — A Corrupted World-Graph Save Is Refused When It Loads

Status: done
Delivers: A host that loads a world-graph save whose guests, buildings, map or finances are
          damaged gets `invalid_state` before play begins, and the session it already holds is
          untouched. Today such a save passes because only the top-level fields are checked, and
          it fails later inside a tick as a crash or a `NaN`. The check is built so that a field
          added to the state cannot go unchecked without the build failing.
Touches: `src/engine/src/kinds/shape.ts` (new, internal); `src/engine/src/kinds/world-graph/
         validateState.ts` and its test; `src/engine/src/core/kernel/types.ts` (the
         `validateState` doc comment); `20-contract.md` 04 §3 and 12 §3; `90-decisions.md` §3
Depends on: none
Acceptance:
  - S145.1 `kinds/shape.ts` holds the shape-table checker both kinds use. A record's table is typed
    `{ readonly [K in keyof T]-?: Check<T[K]> }`, so omitting a field of the interface, or naming
    one it does not have, is a compile error. The pull request shows the `tsc` error from a table
    with one field deleted. The module adds no dependency, and the committed value lists of the
    package root and `/authoring` are unchanged.
  - S145.2 `validateWorldGraphState` checks every record type under `WorldGraphKindState` through
    a table: `WorldMap` and its cells, zones and scenery, `Building`, `ConstructionSite`, `Queue`,
    `Guest`, `Staff`, `StaffTask`, `Finances`, `Loan`, `Incident`, `ObjectiveProgress`,
    `FailureProgress`, `Alert`, `WorldResolution`, `WorldCounters`, `Position` and the
    `ContentReference` entries. Strings, numbers and booleans are checked by type, every
    string-literal union by membership, and `Rotation` by its four values. A field the type marks
    optional may be absent. A field typed `unknown` is not checked.
  - S145.3 A number is bounded only where world-graph code depends on the bound: an id ordinal,
    a count, an index or a tick is a non-negative integer. 12 §3 lists every bounded field and
    the code that relies on it, and each has a negative test.
  - S145.4 Each of these returns `invalid_state` at `kindState` from `deserialize`, one test each:
    `guests: [null]`, a building with no `id`, a guest whose `lifecycle` is not a
    `GuestLifecycle`, `map: {}`, a `finances` field that is a string, a `Loan` whose
    `startedAtTick` is fractional, and a `Position` with `x: "1"`. All seven pass before this slice. The test file
    states the positive and negative counts.
  - S145.5 A refused save leaves the session store as it was: `loadGame` of one of S145.4's saves
    under an id the store already holds returns the refusal, and that session's `serialize()`
    is byte-identical before and after.
  - S145.6 Every save the engine produces passes. Both committed world-graph saves in
    `src/engine/fixtures/saves/` load, and so does every world-graph state the compatibility sweep
    loads from `src/engine/fixtures/compat/v0.10.0/`. The final state of every world-graph replay fixture in
    `src/engine/fixtures/replay/` round-trips through `serialize` and `deserialize`. Every
    world-graph replay fixture replays to its recorded outcome unchanged.
  - S145.7 With the nested checks removed, so the validator is the top-level check again, the
    S145.4 tests fail. The pull request states this.
  - S145.8 The `validateState` doc comment and 04 §3 say a kind checks the records under its
    state, not only the top level. 12 §3 replaces "at the top level only" with what is checked,
    what is not (fields typed `unknown`, and whether an id resolves against the campaign), and
    that the trust boundary is the save a host did not produce. The developer guide is updated.
Out of scope: Simulation, which is S146; story-graph, which already checks its state against its
              campaign; checking that an id in state resolves against the campaign, which is
              recorded in the open register; checksums or signing; schema generation; historical
              world-graph state versions, since every field has existed since W46; changing any
              valid state; the version bump.

## S146 — A Corrupted Simulation Save Is Refused When It Loads

Status: done
Delivers: A host that loads a simulation save whose player, economy, world or pending events are
          damaged gets `invalid_state` before play begins, and the session it already holds is
          untouched. Today a save with an empty `player` or a `null` opportunity passes the
          top-level check and fails inside `end_week`. Every record is checked through the same
          compiler-enforced tables as world-graph, and older saves still load.
Touches: `src/engine/src/kinds/simulation/validateState.ts` and its test; `src/engine/src/kinds/
         shape.ts`, if the simulation records need a check it lacks; `20-contract.md` 10 §2;
         `90-decisions.md` §3
Depends on: S145
Acceptance:
  - S146.1 `validateSimulationState` checks every record type under `SimulationKindState` through
    an S145.1 table: the calendar, economy, world and its locations, job market, contests and
    event chains, modifiers and status effects, opportunities, scheduled events, pending event
    responses, goals and their notes, the resolution, NPCs and agents, the plan and its actions,
    and every record under `ActorState`. That is each of the 43 interfaces in
    `kinds/simulation/state.ts`, `actor.ts` and `plan.ts` that `SimulationKindState` reaches.
    Types and string-literal unions are checked as S145.2 states. A field typed `unknown`, such
    as `Opportunity.terms` or `ScheduledEvent.payload`, is not checked.
  - S146.2 A number is bounded only where simulation code depends on the bound: a week, a count,
    an index or an id ordinal is a non-negative integer, and money and rates are integers, as 10
    §2 states. 10 §2 lists every bounded field and the code that relies on it, and each has a
    negative test.
  - S146.3 A field may be absent only if the type marks it optional, or if 10 §2 names it as an
    absence a supported save may carry. `resolution` is one such absence, from before W57. Each
    named absence cites the save version that lacks it and has a test that loads a state without
    it.
  - S146.4 Each of these returns `invalid_state` at `kindState` from `deserialize`, one test each:
    `player: {}`, `economy: {}`, `activeOpportunities: [null]`, a scheduled event with no `id`, a
    `calendar.currentWeek` of `-1`, a fractional money amount in the player's finances, a plan action
    whose `type` is not an `ActionType`, and a goal whose `status` is not one of its union. All
    eight pass before this slice. The test file states the positive and negative counts.
  - S146.5 A refused save leaves the session store as it was, tested as S145.5 states.
  - S146.6 Every save the engine produces passes. Both committed simulation saves in
    `src/engine/fixtures/saves/` load, and so does every simulation state the compatibility
    sweep loads from `src/engine/fixtures/compat/v0.10.0/`. The final state of every simulation replay fixture round-trips
    through `serialize` and `deserialize`, and every one replays to its recorded outcome
    unchanged. Simulation `kindVersion` stays `1.1.0`.
  - S146.7 With the nested checks removed, the S146.4 tests fail. The pull request states this.
  - S146.8 10 §2 replaces "at the top level only" with what is checked, every named absence, and
    what is not checked. The register entry in `90-decisions.md` §3, *Simulation and world-graph
    check their `kindState` at the top level only*, reads resolved by S145 and S146, and a new
    register entry records that ids in state are not checked against the campaign, with the
    condition for revisiting it. The developer guide is updated.
Out of scope: World-graph, which is S145; checking ids against the campaign; checking fields typed
              `unknown`; checksums or signing; schema generation; a general schema framework;
              migrating or repairing a malformed save; changing any valid state; the version bump.

## S147 — The Engine Owns the Content It Was Built With

Status: done
Delivers: A host that builds an engine and then changes one of its own campaign objects, its
          nested content or its strings cannot change how a running session plays. Today the
          engine keeps the host's objects by reference, so a stray write to a campaign after
          construction reaches every live session with no validation. A write to the content the
          engine exposes is refused rather than taking effect. Archived content already works
          this way, and the default epoch now matches it.
Touches: `src/engine/src/core/kernel/engine.ts`; `src/engine/src/core/registry/archive.ts`, to
         share its copy-and-freeze helpers without exporting them from the package; tests
         alongside; `20-contract.md` 04 §4 and §10.1; `10-design.md` 16 §4.3; `90-decisions.md` §3
Depends on: none
Acceptance:
  - S147.1 `createEngine` builds its default-epoch registry from a copy of `host.registry`, made
    by the same copy-and-freeze path `ContentArchive.publish` uses: each campaign's data is
    structurally cloned and deep-frozen, `migrateState` is kept by reference, and the campaign,
    strings and provenance maps refuse mutation. The default archive resolves to that copy. The
    host's registry and its objects are neither frozen nor otherwise changed.
  - S147.2 After `createEngine`, each of these leaves the next `scene`, `availableActions` and
    `submitAction` result byte-identical to an engine whose host made no change, for a story-graph,
    a simulation and a world-graph campaign: replacing a top-level field of a source campaign's
    `content`, mutating an object nested inside it, deleting a campaign from the source map, and
    setting a key in the source `strings` map. Each test fails before this slice.
  - S147.3 A write through `engine.content` is refused or has no effect. `set`, `delete` and
    `clear` on the resolved registry's maps throw, and assigning to a field of a resolved
    campaign's `content` throws in strict mode. Each has a test.
  - S147.4 Every shipped campaign of all three kinds survives the copy. Its `migrateState`, where
    it has one, is the same function, and a migration test through the engine passes. Every kind
    runs against frozen content: the full suite passes, and no kind writes to its campaign.
  - S147.5 Nothing observable changes for a host that never mutates. Every campaign's
    `campaignVersion` and epoch digest is the same as before, every fixture in
    `src/engine/fixtures/replay/` replays to its recorded outcome, and archive `publish`,
    `restore` and `adoptContent` tests pass unchanged. No signature, type or package export
    changes.
  - S147.6 The pull request records the construction cost of the copy for the largest shipped
    campaign set: `createEngine` time with and without it, median of 20 runs, on the machine
    named.
  - S147.7 With the copy removed, so the default registry is the host's objects again, the
    S147.2 tests fail. The pull request states this.
  - S147.8 04 §4 says `createEngine` copies and freezes the default epoch's content, and 04 §10.1
    says the registry a builder returns is still the host's, unfrozen. 16 §4.3 no longer tells a
    host to publish through the archive to get the guarantee. The register entry in
    `90-decisions.md` §3, *The content registry holds the host's campaign objects by reference*,
    reads resolved for the default epoch by S147. The developer guide is updated.
Out of scope: Freezing or copying the host's own objects in place; `buildContentRegistry` and the
              other builders, which still return the host's objects; epoch identity; durable
              storage; authoring redesign; a copy that drops functions other than `migrateState`;
              the version bump.

## S148 — A Session's History Has a Measured Cost

Status: done
Delivers: The first measurement of what a session costs as its history grows, taken through the
          session store a host actually calls rather than the kernel alone. Today the only
          benchmark times one world-graph `advanceTicks` call: it never runs the session store
          or persistence and never grows a history. The register lists growth paths that are
          known and unmeasured: every accepted action copies the whole action log, every stored
          session is a full serialized blob, and content epochs are retained. A run now reports,
          per kind and per history length, command latency, blob growth, persistence I/O and
          heap, with engine time reported apart from store and storage time.
Touches: `src/engine/scripts/` (a new `bench-session.ts` CLI, its workload and instrumented
         persistence modules, tests alongside); `src/engine/package.json` (a `bench:session`
         script only); `src/engine/benchmarks/README.md`
Depends on: none
Acceptance:
  - S148.1 `npm run bench:session` drives `createInMemorySessionStore` through `createSession`,
    `submitAction` and `saveGame`, with an in-memory `SessionPersistence` that counts every call
    to `sessions.get`, `sessions.put`, `saves.get`, `saves.put`, `saves.listByProfile` and
    `saves.delete`, records the byte length of every blob it stores, and times each call. Nothing
    under `src/engine/src/` changes, and no package export is added.
  - S148.2 The workload matrix is versioned in a fixture module, and each row is validated before
    anything is timed. It has a history-growth row per kind: the long-horizon simulation win
    fixture played to its terminal; a world-graph campaign built from the existing benchmark
    fixture's source, advanced one tick per action to at least 1,000 accepted actions; and the
    Bulgaria bureaucracy story played to its terminal. It has a density row per world-graph map
    size the existing benchmark covers. A row is selected with `--scenario <id>`.
  - S148.3 Each accepted action is one sample, labelled with its history length. A row reports raw
    samples and nearest-rank p50, p95 and p99 of command latency for each history bucket the
    matrix names, so that growth with history is visible and not averaged away.
  - S148.4 Engine time is reported apart from store and storage time. The same action sequence is
    replayed through `engine.submitAction` alone, with no session store, and that latency is
    reported beside the store's. The adapter's own time is reported separately from both.
  - S148.5 A row reports the stored blob's size after each action, its growth per action, the
    total bytes written, and the count of each adapter call. Heap used is sampled after a forced
    collection at each history bucket, when the run is started with `--expose-gc`; without the
    flag the result says heap was not measured, rather than reporting a number taken without it.
  - S148.6 The result is versioned JSON with the provenance the world-graph benchmark records:
    commit, dirty status, harness and lockfile digests, exact arguments, seed, Node and V8
    versions and flags, OS, architecture, CPU, logical CPUs and memory. It states
    `limitsEstablished: false`.
  - S148.7 Determinism holds. Every row's final serialized state has the same SHA-256 across
    warm-ups, measured runs and the engine-only replay, and the run fails rather than reporting
    if any differs. A test asserts this for one short row of each kind, with no elapsed-time
    threshold.
  - S148.8 The CLI rejects unknown, duplicate, missing and invalid arguments before building any
    fixture, as `bench-world-graph.ts` does. A test covers each.
  - S148.9 `benchmarks/README.md` documents the session benchmark beside the world-graph one: what
    it runs, what is and is not timed, how to read the JSON, and that no result is a supported
    limit.
Out of scope: Concurrency and cache churn, which is S149; a host's own persistence adapter, which
              is S150; a recorded result, which is S151; any optimisation, including the action-log
              copy; budgets or a CI performance gate.

## S149 — Many Sessions and a Bounded Cache Have a Measured Cost

Status: done
Delivers: What a host pays to keep many sessions live, and what `sessionCacheLimit` costs when it
          is set below the number of active sessions. S127 bounded the cache and made eviction
          correct, but nothing measures eviction, reload, or the time a command waits behind
          another on the same session. A cache full of pinned sessions stays over its limit until
          a command releases one; that excess has never been observed.
Touches: `src/engine/scripts/` (the S148 session benchmark and its tests);
         `src/engine/benchmarks/README.md`
Depends on: S148
Acceptance:
  - S149.1 A concurrency row runs K sessions at once, for each K the matrix names, each submitting
    its own action sequence, with `Promise.all` over the store's commands. It reports per-command
    latency, p50, p95 and p99, and total throughput.
  - S149.2 Queueing is reported apart from execution. Where two commands target the same session,
    the time a command waits for that session's lock is reported separately from the time it
    holds the lock.
  - S149.3 A cache-churn row sets `sessionCacheLimit` below the number of active sessions, for
    each ratio the matrix names, and reports evictions, adapter reloads, and the latency of a
    command that reloads against one that hits the cache.
  - S149.4 Transient pinned-session excess is exercised and reported. With N commands in flight on
    N distinct sessions under a limit L below N, no session is reloaded while its command runs,
    so the cache held all N; the run reports N − L as the excess and the heap sampled while they
    were in flight. Once every command has settled, a probe of the N sessions, most recently used
    first, reloads exactly N − L of them, which shows the cache returned to its limit. The README
    describes the excess as the store's documented behaviour, not a defect.
  - S149.5 Every evicted and reloaded session reaches the same final serialized state as an
    unbounded run of the same sequence, compared by SHA-256, and the run fails if any differs.
  - S149.6 Heap per cached session is reported at each cache size the matrix names, under the
    `--expose-gc` rule of S148.5.
  - S149.7 Cache occupancy is inferred from the persistence adapter's reads, as S149.4 does, not
    read through a new store method. If a criterion cannot be met that way, the slice stops and
    asks for a contract amendment rather than adding one.
Out of scope: Multiple processes or hosts; network transport; a host's own adapter, which is S150;
              changing the cache policy or the pinning rule.

## S150 — A Host Runs the Same Matrix Against Its Own Storage

Status: done
Delivers: A host measures its real storage with the engine's matrix, rather than inferring it from
          an in-memory adapter. SubZeroDev.Adventures, the first host with durable storage, runs
          sessions on Postgres; it can now point the session benchmark at its own adapter from its
          submodule checkout and report the same JSON.
Touches: `src/engine/scripts/` (the S148 session benchmark and its tests);
         `src/engine/benchmarks/README.md`
Depends on: S149
Acceptance:
  - S150.1 `--persistence <module>` loads a module whose default export is a factory returning a
    `SessionPersistence`, or a promise of one. Without the flag, the instrumented in-memory
    adapter of S148.1 is used.
  - S150.2 A host's adapter is wrapped in the same instrumentation, so its call counts, bytes and
    adapter time are reported exactly as the in-memory adapter's are.
  - S150.3 The result names the adapter: the module path as given and a SHA-256 of the module
    file. A run with a host adapter states that its storage time is the host's, not the
    engine's.
  - S150.4 A module that does not exist, has no default export, or whose factory does not return
    an object with `sessions` and `saves`, is refused before any fixture is built. A test covers
    each.
  - S150.5 A test runs one short row of each kind through a test adapter loaded by the flag, and
    its final state digests equal the in-memory adapter's.
  - S150.6 The README shows how a host runs the matrix from its submodule checkout with its own
    adapter. The script is not shipped in the package (`files` is `dist` only), so the flag adds
    no package export.
Out of scope: Shipping a Postgres adapter, or any adapter, in the engine; a new dependency;
              connection setup, which is the host's factory's job.

## S151 — A Recorded Baseline the Host Owner Can Set Budgets Against

Status: done
Delivers: A recorded run of the full matrix, committed with its raw evidence, so the owner of the
          first consumer can set budgets and a supported configuration against real numbers. The
          engine records no budget itself: D05 stays open until that owner does.
Touches: `src/engine/benchmarks/results/` (a result JSON and its README section);
         `90-decisions.md` §2
Depends on: S150
Acceptance:
  - S151.1 The full matrix of S148 and S149 runs from a clean commit on the named development
    machine: Intel Core i7-11850H, Windows 11 Enterprise 10.0.26200, Node v26.12.1, run with
    `--expose-gc`. The raw JSON is committed under `benchmarks/results/` with its provenance.
  - S151.2 The results README states the command that produced the run, summarises each row's
    p50, p95 and p99 by history bucket, blob growth per action, adapter I/O, heap per cached
    session and the most pinned-session excess observed, and states that no limit is
    established.
  - S151.3 A second run from the same commit is compared with the first. Every final-state digest
    matches; the README states how far the timings moved between the two, and nothing is
    claimed beyond that spread.
  - S151.4 Any growth path the run shows to be superlinear is named in the register in
    `90-decisions.md` §2 with its measured cost, the action-log copy among them if it shows.
    None is optimised in this slice.
  - S151.5 The register entry *No supported operating envelope* records that budgets and a
    supported configuration are the first consumer's owner's to set against this baseline, and
    that D05 stays open until they are recorded or a bounded failed-target result is.
Out of scope: Setting budgets; a CI regression gate, since this machine is not a controlled
              environment; any optimisation, including the action-log copy and history
              compaction; promising a frame rate; extrapolating the world-graph tick benchmark.

## S152 — A Release Names the Candidate and the Consumers It Was Proven Against

Status: done
Delivers: A committed record, `release/consumer-matrix.json`, that binds one engine version to
          its candidate commit, its archive digest, and the exact consumer revisions it must be
          proven against, each marked required or optional with a reason. Publication refuses a
          tag that the record does not describe. Today the release workflow proves the archive
          against one packed consumer that lives in this repository; the companion runs that
          `RELEASE.md` cites were gathered by hand, and nothing in the workflow checks that they
          used the archive being published. The same slice moves `packages: write` out of the
          job that builds and tests the candidate, so that no later consumer run shares a job
          with the publish credential.
Touches: `release/consumer-matrix.json` (new, at the repository root so it is outside the
         `src/engine/` tree the candidate fixes); `src/engine/scripts/verify-release.mjs` (a
         `matrix` subcommand) and its tests; `build/Invoke-EngineRelease.ps1`;
         `.github/workflows/release-engine-package.yml`; `RELEASE.md` (the tag rule)
Depends on: none
Acceptance:
  - S152.1 `release/consumer-matrix.json` is versioned JSON naming the package, the version, the
    candidate commit and the archive SHA-256, and a list of consumer entries. Each entry has an
    id, a repository, a full commit SHA, `required` or `optional`, a single-line reason, the
    commands it runs, and how it consumes the engine: `archive` or `source-pin`. The engine's
    own packed consumer is the first required entry, with this repository as its repository.
  - S152.2 `node scripts/verify-release.mjs matrix --record <path>` rejects a malformed record
    with every problem named: a missing field, a SHA that is not 40 hex characters, a digest that
    is not 64, a duplicate id, an optional entry with no reason, an entry with no commands, and
    an unknown consumption mode. A test covers each, and a valid record passes.
  - S152.3 A record whose version differs from `src/engine/package.json` is *not prepared*. A
    validation run reports that and passes, so the first validation run of a new candidate can
    produce the archive digest the record needs. A publish run fails on it.
  - S152.4 A publish run fails unless all of these hold: the record's version equals the tag's;
    the `src/engine` tree at the tagged commit equals the `src/engine` tree at the record's
    candidate commit, compared as `git rev-parse <commit>:src/engine`; and the digest of the
    archive the run packed equals the record's. The tag therefore sits on the commit that carries
    the record, and `RELEASE.md`'s rule that the tag sits on the candidate commit is replaced by
    this tree comparison.
  - S152.5 The Negatives stage adds three rejections, run on every validation run: a record whose
    digest differs from the packed archive's, a record for another version presented as
    prepared, and a candidate commit whose `src/engine` tree differs from the tagged commit's.
    Each must exit 1, as the existing negatives must.
  - S152.6 The `release` job holds `packages: read` only, which its Registry and Replay stages
    still need. It uploads the verified archive and its digest as a workflow artifact. A new
    `publish` job holds `packages: write`, runs only in publish mode, downloads that artifact,
    re-checks its digest against the record, and publishes that archive without packing again.
    A validation run skips the job, as it skips the Publish step today.
Out of scope: Running any companion consumer (S153, S154); changing what the existing packed
              consumer checks; a new registry or a token beyond the workflow's own; changing
              `.claude/release-candidate-<version>.json`, which stays the per-gate record.

## S153 — A Consumer Runs Against the Exact Candidate Archive

Status: done
Delivers: A runner that checks out a consumer at the revision the record names, proves the
          consumer is about to use the candidate archive and nothing else, runs the consumer's own
          commands, and writes a result bound to that archive's digest; and an aggregator that
          turns the results into one verdict that blocks publication. A consumer's green run
          against some other engine build can no longer stand in for a proof of this one.
Touches: `src/engine/scripts/` (a consumer runner and a matrix aggregator, tests alongside);
         `.github/workflows/release-engine-package.yml` (a matrix job and an aggregator job)
Depends on: S152
Acceptance:
  - S153.1 Each record entry other than the engine's own runs in its own job with
    `permissions: contents: read`, no secrets, and no token passed to checkout. Every companion
    is a public repository, so none is needed, and no consumer code runs in a job that holds a
    registry credential.
  - S153.2 For an `archive` entry the runner fails, before installing anything, unless the
    tarball the consumer vendors has the record's SHA-256. It never overwrites the consumer's
    tarball with the candidate's, because the proof is that the consumer's own revision already
    names this archive. After `npm ci` it fails unless the installed package's files equal the
    archive's.
  - S153.3 The runner runs the entry's commands in order and records each one's exit code and
    duration. Afterwards it fails if the checkout has any change, tracked or untracked outside
    ignored paths. A command that silently regenerates a golden transcript therefore fails the
    entry, rather than passing against a fixture it has just rewritten.
  - S153.4 Each result is JSON naming the entry id, repository, revision, consumption mode,
    archive digest, Node version and runner image, and each command's outcome.
  - S153.5 The aggregator runs whether or not the matrix jobs passed. It fails if a required
    entry failed or produced no result, or if any result names a different archive digest or
    revision from the record's. It lists each optional entry as not run with its reason, and
    never as passed. It writes `consumer-matrix.json` and a summary table to the run.
  - S153.6 The `publish` job needs the aggregator, so a failed required entry blocks publication
    through the same gate S143 built for the replay comparison, and no other green job can
    satisfy it.
  - S153.7 The aggregator's verdict is unit-tested for a passing set, a failed required entry, a
    missing result, a digest mismatch, a revision mismatch and an optional entry. The runner is
    tested against a temporary git repository holding a minimal consumer: one case passes; one
    vendors another tarball; one dirties the tree in a command.
Out of scope: The companion entries themselves (S154); running optional entries; changing any
              companion repository; caching consumer installs.

## S154 — ServiceContract, Platform and Adventures Are in the Matrix

Status: done
Delivers: The three companions in the record, run against owner-prepared candidate revisions, with
          an incompatible artifact–contract pair proven to fail. Each companion's owner prepares
          a candidate revision in that repository, with pins bumped, `engineVersion` set and any
          golden-transcript change reviewed as a semantic diff in that repository's own pull
          request. The record names those commits. Nothing here writes to a companion
          repository.
Touches: `release/consumer-matrix.json`; `src/engine/scripts/` (the runner's companion setup and
         the pair negative, tests alongside); `.github/workflows/release-engine-package.yml`;
         `release/results/` (the retained validation result)
Depends on: S153
Acceptance:
  - S154.1 **ServiceContract** is a required `archive` entry. It runs `verify.yml`'s typecheck,
    build and test commands at the recorded revision.
  - S154.2 **Platform's game service** is a required `archive` entry, run with the Postgres
    service its `build.yml` uses. It runs the replay, golden, durable-replay, conformance and
    suite commands, and the isolation job's commands as a second required entry. It fails unless
    the ServiceContract tarball Platform vendors has the version of the recorded ServiceContract
    revision, and the engine version that contract declares is the candidate's.
  - S154.3 **Adventures** is a required `source-pin` entry. The runner fails unless the `engine`
    submodule commit at the recorded Adventures revision equals the record's candidate commit.
    It runs typecheck and unit tests, and the server job's `verify:contract`, migrate and test
    commands against a Postgres 17 service. Its result says that it built the engine from the
    pinned source and did not install the archive.
  - S154.4 Adventures' browser, offline and visual tests are optional entries. Their reason says
    that they are Chromium screenshot and interaction tests, which prove no engine claim and no
    browser support. Platform's `adventures-proof` job is optional too, because it runs
    Adventures without the candidate's engine. Neither is run.
  - S154.5 The incompatible-pair negative runs on every validation run with a prepared record. A
    temporary copy of the ServiceContract checkout with its `engineVersion` rewritten to another
    version must fail with `EngineVersionMismatch` named in the output, which is ServiceContract's
    own refusal. With the record not prepared, the result says the negative did not run, and
    does not count it as passed.
  - S154.6 One `workflow_dispatch` validation run against owner-prepared candidate revisions
    passes every required entry. Its aggregated result is retained as
    `release/results/consumer-matrix-<version>.json`, with the run URL, the archive digest and
    each entry's revision. Nothing is published.
Out of scope: Opening, merging or editing the companion pull requests, which are their owners';
              Platform's `g3-composition` job; regenerating any golden transcript; a registry
              install of any companion; a new MCP or auth framework; production deploy.

## S155 — The Release Procedure States What the Matrix Proves

Status: done
Delivers: The release procedure and the package guide stating which runtime and type-resolution
          claims the matrix proves, and which it does not, so a reader is not left to infer
          support from a green run. Node 24 or later and ESM only are package claims. Bundler
          resolution is proven by the engine's packed consumer; NodeNext by the ServiceContract
          and Platform typechecks. No browser is claimed, because the matrix runs no browser.
Touches: `RELEASE.md`; `docs/docs/guide/engine-package.md`; `10-design.md` (07-replay §8);
         `90-decisions.md` §2
Depends on: S154
Acceptance:
  - S155.1 `RELEASE.md`'s checklist gains the steps the matrix adds, in order: owners prepare
    candidate revisions; the first validation run produces the digest; the record is completed
    in the evidence commit; a second validation run passes the matrix; the tag goes on the
    commit that carries the record. It names `release/consumer-matrix.json` as the identity
    record and the retained result as the evidence.
  - S155.2 The package guide states each runtime and type claim beside the entry that proves it,
    and states that no browser support is claimed. Its *Companion Consumption* section is
    corrected where it names a superseded version as the latest.
  - S155.3 07-replay §8 *Where This Runs* states that the consumer matrix runs after the replay
    comparison and before publication, in jobs without the publish credential.
  - S155.4 The 2026-11-09 audit's D08 is recorded as closed in the register, with the retained
    result as its evidence.
Out of scope: Claiming browser support; running the optional entries; a release.

## S156 — The Register Says What Adventures Already Proves

Status: done
Delivers: The register and decision log caught up with what the first durable host built and how
          this repository is reviewed, as planned in plan 55 for drafts D06, D07 and D11 of the
          2026-11-09 engine audit. The durable-archive entry names Adventures as the first host that
          persists publications, and narrows what stays open to what it has not proven. Profile
          writes from more than one host instance get an entry of their own. The review policy
          for high-risk changes is recorded as a decision.
Touches: `90-decisions.md` §2 and the decision log
Depends on: none
Acceptance:
  - S156.1 *The durable archive is unspecified* records that its revisit trigger fired: plan 54
    (Adventures#92–#94, merged by 2026-10-30) persists immutable epochs behind a publication
    manifest, hydrates them verified by digest, and retains an epoch until a deletion has purged
    everything naming it. It states what remains open and that the host owns it: the outcome for
    a missing or tampered epoch, a backup restore that brings back records and their epochs
    together, and a recovery runbook.
  - S156.2 *Found by the 2026-11-09 engine audit* gains an entry for D06. It records that the
    `ProfileStore` port is whole-profile `load` and `save` and says nothing about more than one
    writer. It records that Adventures writes one row per achievement, insert-only, so concurrent
    unlocks union rather than overwrite. It records that no two-instance test proves this, and
    that the contract does not require it of a second host.
  - S156.3 A decision-log entry records the review policy behind ruleset `Main`: zero required
    approvals for a single maintainer, which high-risk changes are, what review they carry
    instead, and that automated review is not counted as independent.
  - S156.4 The audit subsection's preamble lists every draft the register took up, and where.
Out of scope: Amending `20-contract.md`'s `ProfileStore` rules; changing repository settings,
              including `strict_required_status_checks_policy`; any Adventures change.

## S157 — A Profile Store With More Than One Writer Merges

Status: done
Delivers: The `ProfileStore` contract states what S156 registered for D06 of the 2026-11-09
          engine audit: a store written through more than one host instance keeps achievement and
          terminal records as a union, so a second durable host cannot implement `save` as a
          replace and still conform. The owner approved the amendment on 2026-12-01.
Touches: `20-contract.md` §7.1; `90-decisions.md` §2 and the decision log; the developer guide
Depends on: S156
Acceptance:
  - S157.1 §7.1's rules gain one bullet. It says the `profileId` lock domain belongs to one
    session store instance. It says a store written through more than one session store instance
    unions achievement and terminal records by their keys, without duplicates. It says that store
    replaces `kindData` per `kindId` record, keeps records the save does not carry, and keeps P5
    order, and why it does not merge inside a slice. It says a whole-document replace conforms
    only with one session store instance per profile, and that the rule is enforced by
    instruction.
  - S157.2 The D06 register entry records that the requirement is now contract. It keeps open what
    the contract cannot prove: the host's two-instance test, and a fold lost to a concurrent
    writer on `kindData`.
  - S157.3 A decision-log entry records the amendment, the `kindData` exclusion, and the
    alternatives rejected.
  - S157.4 The developer guide's profile rules state the requirement, and the guide is restamped.
Out of scope: Any code change, including to the in-memory store, which has one writer; a
              conflict brand or reason code for profiles; any Adventures change.

## S158 — Every Third-Party Action Is Pinned to a Commit

Status: done
Delivers: D12 of the 2026-11-09 engine audit, for third-party code. Every workflow named its
          actions by a major tag, which the action's owner can move to any commit; a moved tag
          changes what CI and the release run without a change here. Each third-party action is
          now pinned to the commit its current major tag names, and Dependabot proposes the next
          pin.
Touches: `.github/workflows/`; `.github/dependabot.yml`; `90-decisions.md`'s decision log
Depends on: S157
Acceptance:
  - S158.1 Every `uses:` that names an `actions/*`, `docker/*` or `anthropics/*` action names a
    40-character commit SHA, followed by a `# vX.Y.Z` comment naming the release it is.
  - S158.2 Each pinned SHA is the commit that the action's current major tag pointed at when it
    was pinned, so the pin changes no behaviour.
  - S158.3 `actions/checkout` is on one major version in every workflow.
  - S158.4 `.github/dependabot.yml` covers the `github-actions` ecosystem weekly. Minor and patch
    updates are grouped into one pull request; a major update gets its own.
  - S158.5 The Claude review job is skipped on Dependabot's pull requests, which receive no
    Actions secrets and could not run it.
  - S158.6 A decision-log entry records the pins, the references left on tags, and why.
  - S158.7 `engine / Result`, `docs / Build` and the host-image smoke pass on the pull request.
    The release workflow's pins are proven by its next validation run, not here.
Out of scope: The owner's own `The-Running-Dev/GitHub-ActionTemplates` references and the
              `docs-template` base image, which stay on tags until the owner decides; the
              `node` and `dotnet` base images in `Dockerfile`; Dependabot for any other
              ecosystem; `strict_required_status_checks_policy`.

## S159 — The Docs Base Image Is Pinned to a Digest

Status: done
Delivers: The rest of D12 that the owner chose to take. The host image's docs stage and
          `docs/Dockerfile` built on `docs-template:latest`, which moves with every template
          release, so the image this repository publishes as immutable could not be rebuilt from
          its own commit. Both now name one release and its digest.
Touches: `Dockerfile`; `docs/Dockerfile`; `90-decisions.md`'s decision log
Depends on: S158
Acceptance:
  - S159.1 `Dockerfile`'s docs stage and `docs/Dockerfile`'s `BASE_IMAGE` default name the same
    `ghcr.io/the-running-dev/docs-template:<version>@sha256:<digest>` reference, and neither names
    `:latest`.
  - S159.2 The pinned digest is the one `:latest` named when it was pinned, so the pin changes no
    behaviour.
  - S159.3 A comment at each reference says a template release reaches the build only through a
    pull request that bumps both.
  - S159.4 A decision-log entry records the pin, the references left on tags, and why the bump
    is manual.
  - S159.5 `engine / Result`, `docs / Build` and the host-image smoke pass on the pull request.
Out of scope: The owner's `The-Running-Dev/GitHub-ActionTemplates@v1` references, which stay on
              their major tag; the `node` and `dotnet` base images; Dependabot's `docker`
              ecosystem; `strict_required_status_checks_policy`.

## S160 — The Required Checks Prove the Merged Result

Status: done
Delivers: The repository setting S156's D11 entry left as a separate decision. The two required
          checks proved a pull request's branch, not the branch merged with the `main` it would
          land on, so two pull requests that each passed alone could break `main` together.
          Ruleset `Main` now requires a branch to be up to date with `main` before it merges.
Touches: ruleset `Main` (repository setting); `90-decisions.md`'s decision log
Depends on: S159
Acceptance:
  - S160.1 Ruleset `Main`'s `required_status_checks` rule has `strict_required_status_checks_policy`
    set to `true`. Its other rules and parameters, and the two required contexts, are unchanged.
  - S160.2 A decision-log entry records the setting, the cost, how a pull request that has fallen
    behind is merged, and the alternatives.
  - S160.3 This pull request merges under the new setting.
Out of scope: A merge queue; changing the kit's merge script; the required check contexts.

## S161 — The Core Contract Is Read One Topic at a Time

Status: done
Delivers: The first half of D10's partition item. The core contract's generated page is 214 KB,
          so one answer costs reading most of it. Its block is now generated as one topic page
          per section, split again where a section is over budget, behind an index page at the
          old address that keeps every old anchor resolving, and the sidebar lists the topics.
          This slice carries D10's riskiest assumptions: that the index pages' anchors and the
          rewritten links pass the production build's anchor check, and that `docs/sidebar.ts`
          can import a generated topic list.
Touches: `build/ConvertTo-HumanDocumentation.ps1`; `build/Test-Documentation.ps1`; the `04-core`
         start marker in `design/20-contract.md`; `docs/sidebar.ts`; generated
         `docs/docs/engine/04-core.md`, `docs/docs/engine/core/`, `docs/docs/engine/topics.md` and
         `docs/sidebar.topics.json`
Depends on: S160
Acceptance:
  - S161.1 A block whose start marker carries `partition="h2"` generates one topic page per `##`
    section at `docs/docs/engine/<name>/<NN>-<slug>.md`, named as D10 §3.2 states. A block
    without the attribute generates exactly the page it generates today.
  - S161.2 The marker shown inside the fenced example in the D10 block of `design/10-design.md`
    is not treated as a block, and `docs/docs/engine/17-documentation-front-door.md` is unchanged.
  - S161.3 The `04-core` block carries the attribute. A topic over 64 KB is split again at its
    next heading level, so §7 is generated as its `###` subsections, and no file under
    `docs/docs/engine/core/` is over 64 KB.
  - S161.4 The generator fails, naming the page and the heading, when two topics of one page
    slug the same, and when a topic is over 64 KB with no deeper heading. Each failure is
    produced once by a temporary edit, reverted before commit, with its error text in the pull
    request.
  - S161.5 `docs/docs/engine/04-core.md` holds the block's preamble, a topic table, and one line
    per heading of every level in the block. Each line carries an inline `<a id>` equal to the
    heading's original anchor and links that heading on its topic page.
  - S161.6 Each heading keeps its `§N.M` number on its topic page. The only change to
    `design/20-contract.md` is the start marker.
  - S161.7 A link in a generated engine page whose anchor moved to a topic is rewritten to the
    topic page, in all three forms: intra-page `#x`, relative `04-core.md#x` and site-absolute
    `/docs/engine/core#x`. A link in an authored page is not rewritten, and the gate reports each
    one as a Warning naming the file, the line and the new target.
  - S161.8 `docs/docs/engine/topics.md` lists every topic with its section number, title, size in
    KB, and canonical file with line range. The lines in that range of `design/20-contract.md`
    are that topic's canonical text.
  - S161.9 `docs/sidebar.ts` imports the generated topic list, and the core contract's entry is
    a category whose link is its index page and whose items are its topics. If a JSON import
    does not load in the production build, the generated file is a `.ts` module instead, and
    D10's open question *JSON in `sidebar.ts`* records which form held.
  - S161.10 `-Check` fails when a generated file of this slice differs from what the generator
    would write. Running the generator twice writes the same bytes.
  - S161.11 The production Docusaurus build passes with its anchor check at `'throw'`, and
    `/docs/engine/core#74-session-lifecycle--listing-branching-deleting` resolves to the index
    page's `<a id>`. `engine / Result` and `docs / Build` pass.
Out of scope: Partitioning `10-simulation-kind` or `12-world-graph-kind`; the page budget as a
              gate rule; updating the authored links that now warn; fact and example spans; the
              capability map.

## S162 — Every Contract Page Fits One Read

Status: done
Delivers: The rest of D10's partition item. The simulation and world-graph contracts are
          partitioned the same way as the core. A page budget in the documentation gate keeps
          every generated engine page within one read, and the two registers are exempt by name,
          each with its reason.
Touches: the `10-simulation-kind` and `12-world-graph-kind` start markers in
         `design/20-contract.md`; `.config/DocumentationRules.psd1`; `build/Test-Documentation.ps1`;
         generated pages under `docs/docs/engine/`; `docs/sidebar.topics.json`
Depends on: S161
Acceptance:
  - S162.1 The `10-simulation-kind` and `12-world-graph-kind` blocks carry `partition="h2"`. Their
    topics are under `docs/docs/engine/simulation-kind/` and `docs/docs/engine/world-graph-kind/`,
    their index pages stay at the old paths, and both appear in `topics.md` and the sidebar.
  - S162.2 `.config/DocumentationRules.psd1` has `SizeBudgets` with `docs/docs/engine/**/*.md` at
    64 KB and severity Error. It names `TODO.md` and `OPEN-QUESTIONS.md` as exemptions, each with
    its reason.
  - S162.3 The gate fails at Error on a non-exempt engine page over budget, naming it and its
    size, and on an exemption with no reason. Each failure is produced once by a temporary
    edit, reverted before commit, with its error text in the pull request.
  - S162.4 On the merged tree, every non-exempt file under `docs/docs/engine/` is 64 KB or
    smaller.
  - S162.5 `./build/Test-Documentation.ps1`, `engine / Result` and `docs / Build` pass.
Out of scope: Partitioning `03-story-graph-kind`, `TODO` or `OPEN-QUESTIONS`; the `CLAUDE.md` and
              `agent.md` budgets; updating the authored links that warn.

## S163 — Volatile Facts Are Computed, Not Copied

Status: done
Delivers: D10's volatile-facts item. The package version, the kinds, the ledger counts and the
          consumers that passed are copied into prose by hand and drift when a release lands.
          Marked fact spans now hold them. The generator writes each one from the tree, and the
          drift check fails when one is stale.
Touches: `build/ConvertTo-HumanDocumentation.ps1`; `README.md`; `docs/docs/guide/engine-package.md`;
         the TODO block's status paragraph in `design/30-slices.md`; generated
         `docs/src/pages/index.md` and `docs/docs/engine/TODO.md`
Depends on: S162
Acceptance:
  - S163.1 Before it extracts any block, the generator's default run rewrites the content of
    every `<!-- fact:NAME -->…<!-- /fact -->` span in the Markdown files the gate scans. That
    includes the canonical `design/` files, `README.md`, `CLAUDE.md`, `agent.md` and the guide.
  - S163.2 The fact table holds `package-version`, `kinds`, `landed-count`, `live-slices` and
    `consumers`. Each is computed from the source D10 §3.4 names, in PowerShell alone and without
    the network.
  - S163.3 `-Check` fails, naming the file and the line, on a span whose content differs from what
    the generator would write and on a span whose name the table does not hold. Each failure is
    produced once by a temporary edit, reverted before commit, with its error text in the pull
    request.
  - S163.4 `README.md`'s statement of the latest published version and
    `docs/docs/guide/engine-package.md`'s *latest published version* sentence are
    `package-version` spans. Each of the other four facts is used by at least one span.
  - S163.5 The built site shows no span marker as text, on an authored page or on a generated
    engine page.
  - S163.6 Running the generator twice writes the same bytes. `./build/Test-Documentation.ps1`,
    `engine / Result` and `docs / Build` pass.
Out of scope: Facts that need the network or a test run, such as required checks and test counts;
              export-list facts (D10 §10); example spans, which arrive with the first example in
              S167.

## S164 — The Capability Map Says What Exists, and on What Evidence

Status: done
Delivers: D10's capability-map and audience items. A reader can see what the engine does and on
          which rung of evidence each capability stands: planned, implemented, exercised by a
          consumer, or externally playtested. Every citation is checked by the documentation
          gate, and each audience has a page to start from. The guide's hand-written *What exists
          today* section, which has already rotted, gives way to the map.
Touches: `.config/Capabilities.psd1` (new); `build/Test-Documentation.ps1`;
         `build/ConvertTo-HumanDocumentation.ps1`; `docs/sidebar.ts`; `docs/docs/index.md`;
         `docs/docs/guide.md`; generated `docs/docs/capabilities.md` and `docs/docs/start/`
Depends on: S163
Acceptance:
  - S164.1 `.config/Capabilities.psd1` holds an `Audiences` table with `player`, `author`,
    `implementer` and `history`, each with a `Title`, a `Summary` and a `Start` list. It also
    holds a `Capabilities` table whose rows have the fields of D10 §3.1 and no status field.
  - S164.2 The gate enforces every rule in D10 §3.1's field table at Error. The committed file
    passes. Each of these temporary edits, reverted before commit, makes the gate fail, with the
    count and error text in the pull request:
    - an `Implemented` path that does not exist;
    - a `Name` absent from its file;
    - a consumer entry whose status is not `passed`;
    - a `Results` file with no such entry;
    - a `Contract` or `Planned` anchor that does not resolve;
    - a row with no evidence;
    - a duplicate `Id`;
    - an unknown `Area` or `Audience`.
  - S164.3 The generator writes `docs/docs/capabilities.md` with one table per `Area`. Each row
    shows the derived status first, then the contract link and the four evidence columns. A
    consumer citation prints the record's `version` and the entry's `repository` and `commit`.
  - S164.4 The generator writes `docs/docs/start/<audience>.md` for each audience. Each page has
    that audience's `Summary`, its `Start` links and its capability rows. The `history` page
    instead lists the decision log, the landed ledger, the changelog and `plans/`. `-Check`
    drift-checks all five pages.
  - S164.5 Every `Area` has at least one row. Every row's `Playtested` column is empty, and no
    `simulation` or `world-graph` row cites a consumer (premise P2).
  - S164.6 The guide's *What exists today* section is a link to `/docs/capabilities` and a
    sentence on how status is derived. None of its prose states any capability's status.
  - S164.7 The sidebar's Orientation category lists the map and the four audience pages, and
    `docs/docs/index.md` links them.
  - S164.8 `./build/Test-Documentation.ps1`, `engine / Result` and `docs / Build` pass.
Out of scope: The playtest record's format (D10 §10); rows for the two `/authoring` exports, which
              land with them; any change under `src/engine/`.

## S165 — An Author Can Check Their Own Campaign

Status: done
Delivers: The first of the two exports D10's author journey needs. The Tier-3 reachability check
          was a repository script that knew two committed campaigns. It is now in the package,
          under the determinism guard, on `/authoring`, so an author holding only the published
          package can find an unreachable ending in their own campaign. The script becomes a thin
          command line over it.
Touches: `src/engine/src/authoring/reachability.ts` (new) and its test; `src/engine/src/authoring.ts`;
         `src/engine/scripts/validate-campaign.ts`; `.config/Capabilities.psd1`
Depends on: S164
Acceptance:
  - S165.1 `@the-running-dev/game-engine/authoring` exports `checkCampaignReachability`,
    `reportHasFailures` and the types `ReachabilityStatus`, `EndingCheck`,
    `ChoiceRequirementCheck` and `CampaignCheckReport`, with the signatures of contract §19. The
    package root's exports are unchanged.
  - S165.2 The search lives in `src/engine/src/authoring/reachability.ts`, inside the
    determinism guard's lint scope. Its caps of 20,000 states (50,000 since S188) and 200 turns are not exported. It
    deduplicates by node, variables, visits and achievements, and respects `SETTLE_STEPS`.
  - S165.3 `src/engine/scripts/validate-campaign.ts` holds no search of its own. For each
    committed campaign, `npm run validate-campaign -- <id>` prints the same verdicts as before
    the move, with both outputs in the pull request.
  - S165.4 Tests show each of the following:
    - Checking one campaign twice gives deep-equal reports in the same order.
    - An unreachable ending is reported `unreachable`, and `reportHasFailures` is true.
    - A choice requirement no reached state satisfies is reported `unsatisfiable`.
    - A search that hits a cap reports `bounded: true`, its affected verdicts are `unknown`,
      and `reportHasFailures` is false.
    - A campaign of another kind throws an `Error` whose message starts
      `checkCampaignReachability:` and names its `kindId`.
  - S165.5 No module that `buildValidatedContentRegistry` imports, directly or through others,
    imports the reachability module.
  - S165.6 A `Capabilities.psd1` row in `Area` `authoring` cites contract §19 and the new tests,
    and the gate passes.
  - S165.7 `engine / Result`, including the package check, and `docs / Build` pass.
Out of scope: `createPlaytest`; the example and the journey page; publishing a release; a check
              for another kind; judging choices never visible in a reached state (D10 §10).

## S166 — An Author Can Play, Record and Replay Their Own Campaign

Status: done
Delivers: The second export the author journey needs. An author could play only committed
          campaigns, and recording and replaying a session meant reading the session API and the
          replay runner end to end. One call on `/authoring` now gives them a text client over
          their own campaigns, a recorder, and a replay that serves as their own regression test.
Touches: `src/engine/src/authoring/playtest.ts` (new) and its test; `src/engine/src/authoring.ts`;
         `.config/Capabilities.psd1`
Depends on: S165
Acceptance:
  - S166.1 `@the-running-dev/game-engine/authoring` exports `createPlaytest` and the types
    `Playtest` and `PlaytestRecord`, with the signatures of contract §19.
  - S166.2 `createPlaytest` registers all three kinds and builds through
    `buildValidatedContentRegistry`. It composes `createEngine` with `createSessionLayer` over no
    persistence. Its `client` is a `TextClient`. It does not call `checkCampaignReachability`.
  - S166.3 Tests show each of the following:
    - A session played to an ending, recorded and replayed gives a passing verdict.
    - The same record replayed by a playtest over an edited campaign gives a verdict that is not
      a pass.
    - An invalid campaign set returns `ok: false` with the registry build's errors.
    - `record` on an unknown session rejects with `captureSession`'s error unchanged.
    - `record` of a fixture that cannot run rejects with an `Error` whose message starts
      `createPlaytest.record:`.
    - `replay` of a record whose campaign is absent resolves to the runner's verdict and does not
      throw.
    - Two playtests share no state.
  - S166.4 `playtest.ts` is inside the determinism guard's lint scope and persists nothing.
  - S166.5 A `Capabilities.psd1` row in `Area` `authoring` cites contract §19 and the new tests,
    and the gate passes.
  - S166.6 `engine / Result`, including the package check, and `docs / Build` pass.
Out of scope: The example and the journey page; a command-line or `bin` entry; persistence;
              publishing a release.

## S167 — An Outside Author Has a Path From Campaign to Regression Test

Status: done
Delivers: D10's author journey. An example campaign uses only the published entry points. It is
          run against both the built package and the packed archive, so it fails CI when the
          public surface stops supporting it. A journey page teaches the six steps, and its code
          is inlined from the example, so the page cannot drift from code that runs.
Touches: `src/engine/examples/first-campaign/` (new); the engine package's typecheck and lint
         configuration; `build/Test-EnginePackage.ps1`; `consumer-smoke/`;
         `build/ConvertTo-HumanDocumentation.ps1`; `docs/docs/guide/first-campaign.md` (new);
         `docs/sidebar.ts`; `.config/Capabilities.psd1`
Depends on: S166
Acceptance:
  - S167.1 The example in `src/engine/examples/first-campaign/` authors a small story-graph
    campaign, then builds it, checks it, and plays it to an ending. It records the session and
    replays the record, and it exits non-zero when any step fails. Its imports name only
    `@the-running-dev/game-engine` and `@the-running-dev/game-engine/authoring`, or files inside
    its own folder.
  - S167.2 `npm run typecheck` and `npm run lint` cover the example.
  - S167.3 `build/Test-EnginePackage.ps1` runs the example twice: against the built package
    through its self-reference, and against the packed archive in `consumer-smoke/`. A failure
    in either run fails the script, and so `engine / Result`. A temporary throw in the example,
    reverted before commit, shows this, with its output in the pull request.
  - S167.4 The generator rewrites `<!-- example:<path>#<region> -->…<!-- /example -->` spans,
    inlining the named `#region` of a file under `src/engine/examples/`, fenced with that file's
    language. `-Check` fails on a stale span and on a span naming a missing file or region. Each
    failure is produced once by a temporary edit, reverted before commit, with its error text in
    the pull request.
  - S167.5 `docs/docs/guide/first-campaign.md` teaches D10 §5's six steps in order. Every code
    block on it is an example span. It names the first package version that carries the two
    exports.
  - S167.6 The sidebar lists the page, and it is first in the `author` audience's `Start` list.
  - S167.7 `./build/Test-Documentation.ps1`, `engine / Result` and `docs / Build` pass.
Out of scope: Publishing the release that carries the exports; a journey for another kind; a
              command-line entry; the playtest record's format.

## S168 — The Working Instructions Fit Their Budgets

Status: done
Delivers: D10's last item, and D10 closes. `CLAUDE.md` (38.6 KB) is loaded into every session,
          and `agent.md` (14.4 KB) is read before every change, so their size is a cost on every
          task. Each is cut to its budget by moving narrative and history to the files that own
          them, and the gate holds them there. With every partition in place, the authored links
          that still name a moved anchor are updated.
Touches: `CLAUDE.md`; `agent.md`; `.config/DocumentationRules.psd1`; `design/90-decisions.md`;
         the D10 block in `design/10-design.md`; `README.md` and `docs/docs/guide/` where they
         link moved anchors; `docs/docs/guide.md`; generated pages
Depends on: S167
Acceptance:
  - S168.1 `SizeBudgets` adds `CLAUDE.md` at 16 KB and `agent.md` at 8 KB, at severity Error,
    and both files are within them. A temporary edit over either budget, reverted before commit,
    makes the gate fail, with its error text in the pull request.
  - S168.2 Every section removed from either file is moved to a single named home: a
    decision-log entry, a guide page, or the kit's shared rules where it already lives. The file
    links that home in its place. The pull request lists each moved section and its new home.
  - S168.3 `./build/Test-Documentation.ps1` reports no moved-anchor Warning.
  - S168.4 The D10 block's document status names S161–S168 as the slices that built it, and the
    register entry *The documentation front door is too expensive* records the same. The guide's
    *designed, not built* line for the front door is updated, and the guide is restamped.
  - S168.5 `./build/Test-Documentation.ps1`, `engine / Result` and `docs / Build` pass.
Out of scope: Rewording the rules that stay; the kit's shared files; D13; D05.

## S169 — A Capture Sees What Another Store Committed

Status: done
Delivers: The 2026-11-29 assessment's F2. Two session layers that share one persistence can
          disagree about a session: a capture from a layer that has the session cached copies its
          cached record, even when another layer has committed newer history since. The fixture
          then silently omits actions the stored session holds. With persistence configured,
          capture now reads the stored record under the session lock and takes whichever record
          has the higher `revision`, so a capture is never older than what was durable when it
          began.
Touches: `src/engine/src/core/session/store.ts` and `store.test.ts`; `design/20-contract.md` §7.4
         *Capturing a session*; `design/90-decisions.md`; generated pages
Depends on: none
Acceptance:
  - S169.1 When the layer has persistence, `captureSession` reads the stored record inside
    `runExclusive` on the session's lock. When the stored record's `revision` is higher than the
    cached record's, the capture copies the stored record; otherwise it copies the cached one.
    Without persistence, capture is unchanged.
  - S169.2 Capture still writes no cache entry and does not refresh the LRU position (the S139
    decision *capture reads the record without caching or pinning it*). A test shows a capture of
    an uncached session leaves it uncached, and a capture that took the stored record leaves the
    cached record as it was.
  - S169.3 A persistence throw during that read is `storage_failure` under `"captureSession"`,
    and a miss in both the cache and persistence is `unknown_session`, as today.
  - S169.4 A test runs two layers over one persistence. Layer B loads the session, layer A
    submits one more action and commits, and B's `captureSession` includes A's submission. With
    S169.1 reverted, the same test fails, and the pull request shows the failure.
  - S169.5 `20-contract.md` §7.4 *Capturing a session* states the freshness rule: a capture is at
    least as new as the durable record when its lock was taken. A decision-log entry supersedes
    the S139 cache-first read for capture only, naming the owner's 2026-12-03 choice.
  - S169.6 `engine / Result` and `docs / Build` pass.
Out of scope: `branchSession`'s source read, which is cache-first the same way (register, *A branch
              may read a stale source*); `getSession` and `holdSession`; any change to `revision`.

## S170 — History This Build Refuses Has Its Own Refusal

Status: done
Delivers: The 2026-11-29 assessment's F3. A save written by an older package can load and continue
          while `branchSession` and `captureSession` refuse it with `invalid_state`, the same code
          they use for a migrated or non-replay-compatible session. The session still reads
          `replayCompatible: true`, so a host cannot tell "this lineage cannot be branched" from
          "this log carries an action the kind now refuses". That case gets its own code,
          `history_not_replayable`, so a host can explain it and an operator can count it.
Touches: `src/engine/src/core/session/store.ts`, `types.ts` and their tests; the reason-code list
         and its `core.reason.*` string; a new save fixture under the committed save fixtures;
         `design/20-contract.md` §7.2, §7.4 and §12; `design/90-decisions.md`; generated pages
Depends on: S169
Acceptance:
  - S170.1 `SessionStoreErrorCode` and `BASE_REASON_CODES` gain `"history_not_replayable"`, in the
    session lifecycle group beside `"invalid_fork_point"`, with a shipped
    `core.reason.history_not_replayable` string. Registry construction rejects an override of it
    like any other protected key.
  - S170.2 `branchSession` raises `history_not_replayable` instead of `invalid_state` when an action
    in the retained prefix is one the kind now refuses, and `captureSession` raises it when a logged
    action is. Every other `invalid_state` row in the §7.4 table is unchanged.
  - S170.3 A committed world-graph save, produced by the published `0.13.0` package with an action
    that carries a key the kind no longer declares, loads and continues under this build. The pull
    request names the command that produced it. A test shows the save loads, accepts a further
    action, and reads `replayCompatible: true`.
  - S170.4 On that save, `branchSession` and `captureSession` both raise `history_not_replayable`
    and write nothing. With S170.2 reverted, the test fails on the code, and the pull request shows
    it.
  - S170.5 The §7.4 error-semantics table, the `SessionStoreErrorCode` union in §7.2 and
    `BASE_REASON_CODES` in §12 carry the new code. A decision-log entry records the owner's
    2026-12-03 choice and why the code is not `invalid_state` with a detail field.
  - S170.6 `engine / Result` and `docs / Build` pass.
Out of scope: A content entry that no longer adopts, which stays `invalid_state` (07 §6's
              divergence, a separate cause); migrating such a log; changing what `continue` accepts.

## S171 — The Demo Plays World-Graph

Status: done
Delivers: The 2026-11-29 assessment's F5. `npm run demo` registers only story-graph and simulation,
          and passes every parameter as a string, so world-graph, the kind with the least played
          evidence, cannot be played from the repository's own harness at all. The demo registers
          the world-graph reference campaign and parses typed parameters, and a test drives it.
Touches: `src/engine/scripts/demo-cli.ts` and a new test beside it
Depends on: none
Acceptance:
  - S171.1 The demo registers the world-graph kind and the `world-graph-mvp` campaign beside the
    two it plays today, and lists it in its campaign menu.
  - S171.2 `key=value` parameters parse a value as a number when it is a finite decimal, as a
    boolean when it is `true` or `false`, and as a string otherwise. A malformed token is reported
    to the player rather than dropped silently.
  - S171.3 A test run by `npm test` drives the demo's command handling, not a terminal, through:
    start `world-graph-mvp`, hire staff with typed parameters, advance ticks, save, load, and one
    further action. Each step is accepted, and the loaded session's projection equals the saved
    one's.
  - S171.4 The two existing campaigns still play: the same test starts each and submits one
    accepted action.
  - S171.5 `engine / Result` and `docs / Build` pass.
Out of scope: A world-graph text renderer beyond what `TextClient` already prints; new campaigns;
              the browser client.

## S172 — A Saved Session Continues Exactly Like a Live One

Status: done
Delivers: Experiment 1 of the 2026-11-30 research findings. The store's tests show a session
          survives a restart, but nothing compares a live session against the same session saved,
          loaded into a fresh layer and continued, for every kind, through an action that draws
          from the RNG. A test now does, so a field lost by save or load fails a test rather than
          a player's run.
Touches: `src/engine/src/core/session/continuation-parity.test.ts` (new); test fixtures only
Depends on: none
Acceptance:
  - S172.1 For each of `story-graph`, `simulation` and `world-graph`, the test plays one campaign to
    a midpoint, saves, loads the save into a second layer with no shared cache, and submits the
    same suffix to the live session and the loaded one. The suffix includes at least one action
    that draws from the RNG.
  - S172.2 After the suffix, the two sessions' serialized state, projection and events, with
    `gameId`, `seq` and timestamps normalized, are equal.
  - S172.3 A committed save that needs migration loads, keeps its gameplay facts (the fields the
    migration names), continues through one action, and reads `replayCompatible: false`.
  - S172.4 Removing one field from what save writes, reverted before commit, fails S172.2 for at
    least one kind, and the pull request shows the failure.
  - S172.5 `engine / Result` and `docs / Build` pass.
Out of scope: Durable adapter recovery (register, *Durable adapter recovery is unproven*); a
              property-based search over suffixes; performance.

## S173 — A Trace Checker Names the First Bad Step

Status: done
Delivers: Experiment 2 of the 2026-11-30 research findings. Determinism is proven by replaying and
          comparing outcomes, which says that two runs differ but not where a run first broke a
          rule. A test-only checker reads an emitted trace and walks it against two small models:
          world-graph's stage invariant and the session lifecycle. It accepts a known-good trace
          and names the first transition a mutated one gets wrong.
Touches: `src/engine/scripts/trace-check.ts` (new) and its test; `src/engine/src/core/persistence/envelope.ts`
         and `src/engine/src/core/session/store.ts` (`core.migration.applied` on a migrating load)
Depends on: S174
Acceptance:
  - S173.1 The checker takes a sequence of emitted records and returns either `ok` or the index,
    record name and rule of the first invalid transition. It lives under `scripts/`, so it is in no
    package entry point and not in the packed archive.
  - S173.2 The world-graph model checks that a stage never decreases and that a tick advance is
    the only event that moves `tick`.
  - S173.3 The session lifecycle model covers create, an accepted action, a rejected attempt that
    changes nothing, save, load, a migration that marks the lineage non-replay-compatible, adoption
    and end, and refuses an action after end.
  - S173.4 Traces recorded from the committed replay fixtures check `ok`. For each model, a test
    mutates one record of a good trace (a reordered pair, a dropped migration, an action after end)
    and the checker names that record's index.
  - S173.5 `engine / Result` and `docs / Build` pass.
Out of scope: A general model checker or TLA+; checking traces in production; kinds other than
              world-graph for kind invariants.

## S174 — A Host Can See What Replay and Persistence Cost

Status: done
Delivers: Recommendation 4 of the 2026-11-29 assessment. A host running sessions durably has no
          record of how long a log has grown, what a replay or a save costs, or which version a
          capture took. The session layer emits `session.*` records for them, through the
          emitter it already stamps, so an operator can watch them without reading game state.
Touches: `src/engine/src/core/session/store.ts`, `events.ts` (new) and their tests;
         `design/10-design.md` 05 §8 and the `session.*` row of §3.1; `design/90-decisions.md`; generated pages
Depends on: S169, S170
Acceptance:
  - S174.1 05 gains a *Session events* table, beside §8 *Core events*, with these records, each
    `scope: "system"`, and none carrying a seed, a profile id or player text (§3.2):
    - `session.replay.completed`: `operation`, `entries`, `durationMs`;
    - `session.replay.refused`: `operation`, `reason`;
    - `session.save.written`: `bytes`, `actionCount`;
    - `session.load.completed`: `replayCompatible`;
    - `session.capture.completed`: `revision`, `entries`, and whether the stored record was newer
      than the cached one (S169).
  - S174.2 `durationMs` is the difference between two readings of the layer's `Clock`, never
    `Date.now`, and no session record enters game state, a save or a fixture.
  - S174.3 Tests show each record emitted once per operation with the listed fields, and a
    `branchSession` refused with `history_not_replayable` emitting `session.replay.refused` with
    that reason.
  - S174.4 A capture still replays on a silent engine emitter (S139): the replay's own engine
    events are not emitted, only `session.capture.completed`.
  - S174.5 `engine / Result` and `docs / Build` pass.
Out of scope: Archive restore time, which a host measures around `ContentArchive.restore` because
              the archive holds no clock (register); `core.content.pinned`, which already records
              adoption refusals; checkpoint and event digests; dashboards.

## S175 — The Packed Consumer Is Credited Only for the Archive It Installed

Status: done
Delivers: Issue #700. Every archive entry of the consumer matrix names the digest it installed and
          fails unless that is the record's, except the engine's own packed consumer, which the
          verdict credits from the release job's success alone. In the v0.15.0 validation run that
          job had packed a later engine than the candidate, so the row passed on an archive nobody
          published. Now the packed consumer reports the SHA-256 of the archive it installed, and
          the verdict credits it only when that digest is the record's. A validation run between
          releases, whose engine has moved past the record's candidate, therefore fails this row:
          that is what such a run proved. The retained v0.15.0 result names the publish run that
          did install the published bytes.
Touches: `consumer-smoke/install-engine.mjs`; `build/Invoke-EngineRelease.ps1` (Consumer and
         Negatives); `.github/workflows/release-engine-package.yml` (the release job's outputs, the
         `consumer-matrix` job); `src/engine/scripts/aggregate-consumers.mjs` and its tests;
         `release/results/consumer-matrix-0.15.0.json`; `RELEASE.md`; `design/10-design.md`
         07-replay §8; `design/90-decisions.md` (the D08 register entry); generated pages
Depends on: none
Acceptance:
  - S175.1 The Consumer stage records the SHA-256 of the exact file it hands to `npm install`,
    hashed from that file before the install, prints it in the run log and exposes it as a
    release job output.
  - S175.2 The aggregator receives that digest beside the release job's result. The
    `consumer-smoke` entry passes only when the job succeeded and the digest equals the record's
    `archiveSha256`; its detail names the digest it was credited for.
  - S175.3 Unit tests over the aggregator: a matching digest passes the row; a different digest
    fails it, naming both digests; an absent digest fails it as missing evidence, whatever the
    release job's result. Each failing case rejects the verdict with exit 1. The counts of
    passing and failing cases are stated.
  - S175.4 The release job's Negatives stage gains a case that runs the aggregator against this
    candidate's record with the installed digest replaced, and fails unless the aggregator exits
    1 naming the `consumer-smoke` digest. The publish job already needs the verdict, so a
    rejected row leaves publication unrun.
  - S175.5 The slice's own validation run names the record's digest and the run's installed
    digest on the `consumer-smoke` row, and publish is not run. The verdict takes the release
    mode: in `publish`, or with no mode, the row fails; in `validate` it reads `would-refuse`
    and the verdict passes, so a pull request between releases is not left with a failed check
    the merge script refuses. The Negatives stage proves both, with `--mode publish` rejecting
    the replaced digest and `--mode validate` reporting it without failing.
  - S175.6 The retained v0.15.0 result keeps run 46702173657, its note and
    `releaseJobPackedArchiveSha256` `2dee41e1…` unchanged. Its `consumer-smoke` entry gains the
    evidence of publish run
    [45878037211](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/45878037211):
    its URL and the digest `e3da18dd…` its Archive stage recorded before the smoke and re-checked
    after it, equal to the record's. The entry's detail says the validation run's smoke installed
    `2dee41e1…`, not the record's archive.
  - S175.7 `RELEASE.md` and 07-replay §8 state that the packed consumer binds to the record's
    archive by digest like every other archive entry, that a publish run fails it on any other
    archive, and that a validation run between releases reports it without failing. The D08 register entry names the publish run as the packed consumer's 0.15.0
    evidence.
  - S175.8 `engine / Result` and `docs / Build` pass.
Out of scope: Checkpoint and event digests (#699); how companion entries bind; packing the
              record's candidate instead of the checkout in a validation run; republishing
              0.15.0; making `consumer-matrix` a required check.

## S176 — A Captured Session Names the First Step Replay Stopped Matching

Status: done
Delivers: Issue #699, adopted for captures (owner, 2026-12-03). The `Outcome` oracle says whether a
          fixture still plays the same, across versions. It cannot say where a replay stopped
          matching what was played, and capture cannot either: it rebuilds the fixture by
          replaying the log, so any fingerprint it took would already be replay output. The session
          layer now records, as each log entry commits, a digest of the state it produced and of
          the engine events it emitted, on the stored session record. Capture copies them into
          the fixture, and an `/authoring` comparison replays the fixture on the same engine
          version and names the first entry whose state or events differ. The verdict is unchanged.
Touches: `src/engine/src/core/session/store.ts` and `types.ts` (record the digests on every
         committed log entry; copy them on capture and branch); `src/engine/src/core/replay/types.ts`
         and `runner.ts` (the optional fixture field and the comparison) and their tests; the
         `/authoring` entry point; `design/20-contract.md` §7.2 (`StoredSessionRecord`), §7.4
         (*Capturing a session*) and the replay runner's shapes (the amendment lands in this
         slice's pull request, as S169's and S170's did); `design/10-design.md` 07 §2, §3.4 and §6
         and 08 §2–§4; `design/90-decisions.md`; generated pages
Depends on: none
Acceptance:
  - S176.1 Every committed log entry (an accepted action, and an adoption, including one that
    commits in an action's own write) appends one checkpoint to the stored session record:
    `seq`, the `ENGINE_VERSION` that committed it, `state` and `events`. A rejected attempt, a
    preview and a read append nothing.
  - S176.2 `state` is `sha-256:` over the canonical serialization of the state the entry
    produced, with `gameId` normalized. `events` is `sha-256:` over the canonical encoding of the
    engine events that entry's resolution emitted, in emission order, with `gameId` normalized:
    `EngineEvent`s, not stamped `EmittedRecord`s, so no host timestamp, span or attempt enters
    either digest. The encoding reuses `subzerodev-data-json`'s `canonicalize` and `sha256Hex`,
    the recipe `portable/digest.ts` already uses.
  - S176.3 `captureSession` copies the checkpoints of the entries it retains into the fixture's
    optional `checkpoints` field, in log order. A record with none, or one whose checkpoints
    begin after its first entry (written before this slice, or by an adapter that dropped the
    field), captures as before with only what it holds; capture never refuses for a missing
    checkpoint. `branchSession` copies the source's checkpoints up to the fork point. A session
    made by `loadGame` starts with none, because the save envelope does not change.
  - S176.4 The `/authoring` comparison replays a fixture and compares each checkpoint whose
    engine version equals the running `ENGINE_VERSION`. It returns `equal`, `differs` with the
    submission `index`, `seq`, which digest (`state` or `events`) and both values, or
    `not_comparable` when no checkpoint was recorded under this version. Checkpoints from another
    version are counted as skipped, never compared: 07 §3.4 still holds across versions.
    `runReplayFixture`'s verdict ignores checkpoints entirely.
  - S176.5 Tests: two identical runs of each committed replay fixture's session, through the
    store, record equal checkpoints, and the comparison reads `equal`. A controlled mutation,
    reverted before commit, that changes one RNG draw's use in one kind names that entry with
    `state`. A mutation that changes only an emitted event's data names that entry with
    `events`. A fixture whose checkpoints carry another version reads `not_comparable`. A record
    with no checkpoints captures without the field. The pull request states each count.
  - S176.6 08 states what a checkpoint discloses: a digest of state the fixture's own seed and
    submissions already reproduce, so it adds nothing a fixture does not already reveal; it
    carries no timing and no identity, and a fixture stays personal data until promotion (08 §4,
    §7). 07 says how to run the comparison and read each result, and that it is a diagnostic
    beside the verdict, not a second oracle.
  - S176.7 `engine / Result` and `docs / Build` pass.
Out of scope: Comparing bytes or digests across engine versions (07 §3.4); digests in golden
              files or the determinism harness; digests in the save envelope; changing any
              `ReplayVerdict`; checkpoints in `EmittedRecord`s; recomputing checkpoints for
              records written before this slice.

## S177 — Hollow Moon's First Route Is Characterized Before the Engine Owns It

Status: done
Delivers: Issue #698, criterion 1. Before the engine takes over Hollow Moon's journey, the game's
          own rules for its first route are written down as a transcript the engine must later
          reproduce. A script runs Hollow Moon's `campaign.ts` at a pinned commit and records what
          happens from Briarhaven, over the Old Road, into the Hanged Tollkeeper's secret encounter
          and through the Debt-Fang reward, and what happens when a wave is lost. No engine code
          changes, so this slice does not wait for the brief amendment the others wait for.
Touches: `src/engine/scripts/characterize-hollow-moon.ts` and its test; the committed transcript
         under `src/engine/fixtures/hollow-moon/`; `design/90-decisions.md`
Depends on: none
Acceptance:
  - S177.1 The script takes the path of a Hollow Moon checkout, refuses unless its `HEAD` is the
    pinned commit, and loads `outputs/moonstone-mvp/src/campaign.ts` with Node's own type
    stripping. It adds no dependency and never writes to that checkout. The transcript records
    the repository, the commit and the file's SHA-256.
  - S177.2 The victory route, from a fresh journey: travel to `road`, resolve its one wave, begin
    the `toll` secret, resolve its one wave. After every step the transcript holds the whole
    journey state: location, visited set, pending encounter and wave, turn, health and maximum
    health, level, experience, gold, inventory in order, equipment, cleared encounters, won
    secrets, defeat flag and `rngSeed`. The rewards it must show: road 22 gold and 24 experience;
    toll 28 gold and 30 experience, `arming`, the `debtfang` relic and a `potion`.
  - S177.3 The refusals, each with the game's own message: travel while an encounter is pending;
    travel to an unconnected location; beginning `toll` before the road is cleared; beginning it
    again once it is won. A consumable used at full health, and one used after a wave below full
    health, with the health it restores.
  - S177.4 The defeat path: a road wave resolved at zero health sets the defeat flag, and every
    later travel, secret and wave refuses.
  - S177.5 The random stream: the route draws nothing, so `rngSeed` is still 73921 at the end of
    both paths. The transcript also records the first eight values the game's generator produces
    from 73921, so the cutover in S182 is measured rather than assumed.
  - S177.6 A test runs the script against a stored copy of the transcript and fails on any
    difference. A controlled edit to the copy, reverted before commit, is caught. The pull
    request states the count of recorded steps and refusals.
  - S177.7 `engine / Result` and `docs / Build` pass.
Out of scope: Any engine change; the rest of the map; the arena; changing Hollow Moon.

## S178 — A Story-Graph Choice Can Take Declared, Bounded Parameters

Status: done
Delivers: Issue #698, criterion 3's typed actions. Today every story-graph choice refuses any
          parameter. A choice may now declare the values a player supplies with it, each an
          integer, a boolean or one of a fixed set of strings, and an integer's bounds may be a
          constant or the current value of a declared variable. A new consequence writes a
          supplied value into a variable. The same declarations later describe the bounded result
          a trusted host reports (S184), so a player's values and a host's are checked by one
          rule. Every existing campaign declares no parameters and plays exactly as before.
Touches: `src/engine/src/kinds/story-graph/` (`campaign.ts`, `advance.ts`, `validate.ts`,
         `view.ts`, `reasons.ts`) and their tests; `design/20-contract.md` 03 §4, §5, §8.2 step 0,
         §8.3, §9 and §11 (the amendment lands in this slice's pull request); `design/10-design.md` if
         the authoring section names choice shape; `design/90-decisions.md`; generated pages
Depends on: none
Acceptance:
  - S178.1 `Choice` gains optional `params`: a map from name to `{ type: "int", min, max }`,
    `{ type: "bool" }` or `{ type: "enum", values }`. An integer bound is a number or
    `{ var }` naming a declared integer variable, read at submission.
  - S178.2 Step 0 of `submitChoice` still refuses any key the choice does not declare with
    `unexpected_params`. A declared parameter that is missing, of the wrong type, not finite,
    not an integer, outside its bounds or not one of its values is refused with the new
    additive code `invalid_param`, and nothing is committed.
  - S178.3 A new consequence `{ op: "set_param", var, param }` writes a parameter's value; the
    existing clamping to the variable's static bounds then applies as it does to every
    consequence. A `set_param` naming an undeclared parameter, or a parameter whose type cannot
    be stored in the variable, fails campaign validation with a named code.
  - S178.4 The view projects each available choice's declared parameters with their bounds
    resolved, because `AvailableAction` carries no parameter schema. A choice with none
    projects nothing new, so every existing view and golden is byte-identical.
  - S178.5 Tests: each refusal above, by code; a bound read from a variable moving with that
    variable; replay of a logged parameterized choice reaching the same state. The pull request
    states the counts.
  - S178.6 `engine / Result` and `docs / Build` pass.
Out of scope: Parameters on any other kind; comparing one variable with another in a `Condition`
              (20-contract §18 stays closed); arithmetic consequences.

## S179 — A Story-Graph Node Can Branch on State Without a Player Choice

Status: done
Delivers: Issue #698, criterion 3's validation. A story-graph campaign can only branch where the
          player chooses or on a random roll. A new branch node picks its first arm whose
          condition holds, applies that arm's consequences and moves on, inside the same settle
          that already follows `auto` nodes. This is how Hollow Moon decides, with no new
          condition operator, whether a reported wave was the last, whether the player has
          levelled up, and whether a healed value must be capped at the current maximum.
Touches: `src/engine/src/kinds/story-graph/` (`nodes.ts`, `settle.ts`, `validate.ts`, `scene.ts`)
         and their tests; `design/20-contract.md` 03 §3, §8.2 and §11 (the amendment lands in this
         slice's pull request); `design/90-decisions.md`; generated pages
Depends on: none
Acceptance:
  - S179.1 `BranchNode { type: "branch", branches: { when, effects?, goto }[], otherwise }`
    joins `Node`. `when` is the existing `Condition`; `otherwise` is a required
    `{ effects?, goto }`.
  - S179.2 Settle resolves a branch node without a choice: the first arm whose `when` holds, or
    `otherwise`, applies its consequences and moves to its `goto`. Each branch node counts
    against `SETTLE_STEPS`, so a cycle of branches trips `settle_guard_tripped` as a cycle of
    `auto` nodes does.
  - S179.3 Validation rejects a branch node with no arms, and an arm or `otherwise` pointing at
    an unknown node, each with a named code. Reachability analysis follows every arm.
  - S179.4 Tests: arm order; `otherwise`; consequences applied before the next node settles; the
    guard; every existing campaign's goldens unchanged. The pull request states the counts.
  - S179.5 `engine / Result` and `docs / Build` pass.
Out of scope: New `Condition` operators; branch nodes in any other kind.

## S180 — A Choice Resolution Is Accepted Once per Run

Status: dropped (2026-12-03, host-only results; replaced by S184 and S185)
Delivers: Superseded before it started. It keyed a once-only receipt on a choice every client is
          offered, so an MCP agent could have supplied its own wave result, which the amended
          00 §4 rules out. S184 carries the result through an input only the host holds, and S185
          accepts it once. Its criteria S180.1–S180.5 are retired with it.
Out of scope: Everything; see S184 and S185.

## S184 — A Trusted Host Reports an Encounter Result No Client Can Submit

Status: done
Delivers: Issue #698, criterion 4, under the amended 00 §4. A campaign can stop at an encounter
          the application runs itself, such as an arena wave, and wait for that application to
          say how it ended. Only the application hosting the engine can report the result; a
          browser, text or MCP client, human or AI, has no way to submit one. The engine checks
          the result against the bounds the campaign declares, decides what it means, and
          records it so replay reproduces the game.
Touches: `src/engine/src/core/kernel/` (`types.ts`, `log.ts`, `engine.ts`, `reasons.ts`),
         `src/engine/src/core/persistence/envelope.ts`, `src/engine/src/core/session/`
         (`types.ts`, `store.ts`, `checkpoints.ts`), `src/engine/src/core/replay/runner.ts`,
         `src/engine/src/core/determinism/harness.ts`, `src/engine/src/index.ts`,
         `src/engine/src/kinds/story-graph/` (`nodes.ts`, `campaign.ts`, `state.ts`,
         `settle.ts`, `advance.ts`, `validate.ts`, `validateState.ts`, `view.ts`, `reasons.ts`,
         `kind.ts`) and their tests; `design/20-contract.md` §2, §3, §4, §10.2, §12 and 03 §3,
         §8, §9 and §11, and `design/10-design.md`'s session-layer block (the amendment lands in
         this slice's pull request); `design/90-decisions.md`; generated pages
Depends on: S178
Acceptance:
  - S184.1 The contract gains `ResultReport { resultId, ticket, values }` and
    `PendingResult { resultId, ticket, values }`, whose `values` are S178's declarations with
    their bounds resolved. `LoggedResult { seq, system: "result", report }` joins `LoggedEntry`.
    `Kind` gains optional `pendingResult(state)` and `acceptResult(state, report, ctx)`, the
    latter returning an `AdvanceResult`. `Engine` gains `pendingResult(state)` and
    `reportResult(state, report)`, the latter returning an `ActionResult`. `SessionLayer` gains
    `pendingResult(sessionId)` and `reportResult(sessionId, report)`. `SessionStore` gains
    nothing, so no MCP tool can reach a report and the coverage checklist (09 §4) is unchanged.
  - S184.2 A story-graph choice node may declare `awaits: { result, values, effects?, goto }`,
    with `values` written as S178's declarations and `effects` able to `set_param` from them.
    Validation rejects an `awaits` with no values, one whose `goto` names an unknown node, and a
    `set_param` naming a value it does not declare, each with a named code. Reachability
    follows `goto`.
  - S184.3 Every transition onto an awaiting node, including a choice that leads from the node
    back to itself, adds one to a ticket in kind state. `pendingResult` returns the result id,
    the current ticket and the resolved declarations, or null when the current node awaits
    nothing. The node's player choices stay offered while it waits, and its view shows which
    result it awaits.
  - S184.4 A report naming the awaited result and the current ticket, with values inside the
    declarations, applies `effects`, moves to `goto`, settles, and appends one `LoggedResult`
    in the same commit. Each refusal changes nothing and logs nothing: a node that awaits
    nothing, or awaits a different result, is `no_pending_result`; a value missing, undeclared,
    of the wrong type or out of bounds is `invalid_result`; any other ticket is
    `stale_result`. A kind without `acceptResult` refuses with `no_pending_result`. All three
    codes are additive.
  - S184.5 No client path reaches a report. Submitting the result id as an action, with or
    without values, is refused as an action the scene does not offer, with the existing code,
    and a test enumerating every `SessionStore` member finds none that calls `acceptResult`.
  - S184.6 Replay, serialization, branching, capture, checkpoints and the determinism harness
    carry `LoggedResult`: a session with accepted reports replays from its seed and log to the
    same canonical state and the same checkpoint digests. A state whose log carries a result is
    `formatVersion: 3`, which an engine that predates this slice refuses rather than misreads.
    A log without one serializes byte-identically, so every existing golden, save and fixture
    is unchanged.
  - S184.7 Tests: each refusal by code; a report for a ticket a player choice has moved on is
    `stale_result`; a resumed session accepts the report it was waiting on; replay of a log
    with results. The pull request states the counts.
  - S184.8 `engine / Result` and `docs / Build` pass.
  - S184.9 A campaign's start node may itself await a result. The first state then carries
    ticket 1, and `pendingResult` returns it before any action. A start node that awaits
    nothing leaves the ticket at 0. A test covers a report accepted at the start node, and the
    same report refused with `no_pending_result` once a player action has moved the session
    off that node.
Out of scope: Remembering an accepted result for a retry (S185); host results in other kinds;
              what makes a host trusted, which stays a host's deployment decision; the arena.

## S185 — A Host Result Is Accepted Once, Even When the Host Retries

Status: done
Delivers: Issue #698, criterion 4's duplicates. A host may send the same report twice: a retry
          after a timeout, or a reload mid-request. The engine remembers the last result it
          accepted, across a save and reload, and tells the host whether a second report is the
          same result again, which is safe to ignore, or a different result for a step already
          settled, which is a host defect. Either way the result is applied once.
Touches: `src/engine/src/kinds/story-graph/` (`state.ts`, `advance.ts`, `validateState.ts`,
         `adopt.ts`, `reasons.ts`) and their tests; `design/20-contract.md` 03 §8.1, §8.3 and §11
         (the amendment lands in this slice's pull request); `design/90-decisions.md`; generated
         pages
Depends on: S184
Acceptance:
  - S185.1 `StoryGraphKindState` gains optional `lastResult: { ticket, values }`, written in the
    commit that accepts a report and absent until the first one, so every existing state, save
    and golden is byte-identical. `validateState` checks its shape and that its ticket is not
    ahead of the current one; content adoption carries it unchanged.
  - S185.2 A report whose ticket equals `lastResult.ticket` is refused before any other check:
    with equal values as `already_accepted`, with different values as `conflicting_result`.
    Both change nothing and log nothing, and both codes are additive.
  - S185.3 Tests: a retry after a save and reload is `already_accepted`; a different result for
    the accepted ticket is `conflicting_result`; a report for a ticket abandoned without a result
    stays `stale_result`; the reward is applied exactly once in each case; a session whose host
    retried replays to the same state as one that did not. The pull request states the counts.
  - S185.4 `engine / Result` and `docs / Build` pass.
Out of scope: Host retry policy; any clock or timeout in the engine; remembering more than the
              last accepted result; receipts in other kinds.

## S181 — Hollow Moon's Journey Is an Engine-Owned Story-Graph Campaign

Status: done
Delivers: Issue #698, criteria 2, 3 and the replay half of 5. The engine ships a `hollow-moon`
          story-graph campaign for the first route only: Briarhaven, the Old Road, the Hanged
          Tollkeeper and the Debt-Fang reward. It keeps every authored id and every number from
          the game: locations, secret, items, relic, gold, experience, health and the level curve.
          The application runs the arena and reports each wave's remaining health through the
          input only it holds; the engine decides what that means and owns everything else. The
          campaign reproduces the S177 transcript.
Touches: `src/engine/src/campaigns/hollow-moon.ts`, its registration and its string table, and
         their tests; `src/engine/src/campaigns/replay-corpus.ts`; the demo client if it lists
         campaigns; `design/20-contract.md` (the campaign's entry in the shipped-content list);
         `design/10-design.md` (the campaign, and what the host reports); `design/90-decisions.md`;
         generated pages
Depends on: S177, S178, S179, S184, S185
Acceptance:
  - S181.5 A fixture added to the replay corpus plays the route with one retried and one
    abandoned wave, and replays to the same canonical state.
  - S181.6 `engine / Result` and `docs / Build` pass.
  - S181.7 Kind `story-graph`, campaign id `hollow-moon`, versioned like every campaign. Its
    variables hold location, visited flags, pending encounter and wave, health and maximum,
    level, experience, gold, one count per item, equipment, cleared encounters, the won secret
    and the journey turn. Equipment and location are enums with the game's ids. No variable
    holds a run or step: the ticket S184 keeps is the engine's.
  - S181.8 Player actions: travel to each connected location; begin the `toll` secret; abandon
    the pending wave, which keeps the encounter pending and re-enters its awaiting node, so the
    wave is owed under a new ticket; use a `potion`. Each is offered only where the game allows
    it, and refused with a reason code where the game refuses it. No player action resolves a
    wave: a pending wave is an awaiting node whose result `wave` declares `hp` from 0 to the
    current maximum health, and only `reportResult` supplies it.
  - S181.9 A wave reported at zero health ends the journey at the `fallen` ending. A report for
    the last wave applies gold, experience, levels, the reward, the relic and a `potion` in the
    commit that accepts it. Defeating the Hanged Tollkeeper ends the pilot at the `debt-fang`
    ending, because the rest of the map is not in this campaign.
  - S181.10 A test plays the S177 victory route, refusals and defeat path through the session
    layer, each player step as an action and each wave as a report, and compares every recorded
    value; every one matches, and the random stream is never drawn. The one difference is
    `wave-after-death`, which the game resolves and the engine refuses with `no_pending_result`
    because the journey has ended; the pull request states it.
Out of scope: The rest of the map, shops, rest, equipment changes and discoveries; the arena and
              its inputs; changing Hollow Moon.

## S182 — A Pre-Engine Hollow Moon Save Imports as a Recorded Baseline

Status: done
Delivers: Issue #698, criterion 5's import. A player who already has a journey saved by the game
          before the engine owned it keeps it. Hollow Moon reads that save and reports the
          journey's values through the same host-only input that reports a wave, so no browser,
          text or MCP client can hand itself an imported journey. The report is logged, so replay
          reproduces the imported state from the seed and the log. The engine's random stream
          starts fresh from the session seed: the game's own `rngSeed` is not carried, because the
          route draws nothing from it. Translating the game's save file into the report is Hollow
          Moon's code, not the engine's.
Touches: `src/engine/src/campaigns/hollow-moon.ts` and its tests; `design/10-design.md` (the
         baseline, what the host reports, and its replay eligibility); `design/90-decisions.md`;
         generated pages
Depends on: S181, S184, S185
Acceptance:
  - S182.2 An imported session replays from its log to the same canonical state, and is
    replay-compatible exactly as a session that never imported is.
  - S182.3 The decision record states the cutover: the game's `rngSeed` is discarded, the
    engine's stream starts from the session seed, and no route behaviour changes, because S177
    measured zero draws. Any later content that draws must start from the engine stream.
  - S182.5 `engine / Result` and `docs / Build` pass.
  - S182.6 A new session's start node awaits result `import` (S184.9). Its values cover every
    value in S181.7 that a game save can hold on the first route, each bounded as S178 requires
    and limited to the route's ids, so a location or pending encounter outside the route is out
    of bounds and refused with `invalid_result`. The import stays pending only until a player
    action moves the session off the start node. A session that never imports plays exactly as
    S181 ships it, with no extra step, so S181.10 passes unchanged.
  - S182.7 After an accepted import the session continues from the imported location, health,
    level, experience, gold, items, equipment and cleared encounters. An imported pending wave is
    owed under a new ticket, and the host reports it as it reports any wave.
  - S182.8 Tests: importing each S177 checkpoint of the victory route, then continuing, ends with
    the same journey variables as playing from the start; an out-of-route import is
    `invalid_result`; an import after the session has left the start node is
    `no_pending_result`; a client submitting the import as an action is refused as S184.5
    requires; a retried import is `already_accepted`, applied once. The pull request states the
    counts.
Out of scope: Reading the game's save file; saves from beyond the first route; a new public
              interface for imports, since the import is an S184 result.

## S183 — The Windows Pilot Has an Exact, Hashed Engine Candidate

Status: done
Depends on: S181, S182
Delivers: Issue #698, criterion 6. Hollow Moon's Windows pilot (HollowMoon #11) needs one exact
          engine build to pin. The release workflow, in its validation mode that publishes
          nothing, packs the candidate; a record states its archive SHA-256, engine version, the
          `hollow-moon` campaign id and version, and the Hollow Moon revisions it was checked
          against. Publishing the package is the owner's call and is not part of this slice.
Touches: `release/` (the pilot record); the release workflow only if its validation mode cannot
         already emit the digest; `RELEASE.md`; `design/90-decisions.md`
Depends on: S181, S182
Acceptance:
  - S183.1 A validation run of the release workflow on the merged candidate packs it and reports
    the archive's SHA-256; the record names that run.
  - S183.2 The record holds the engine version, archive SHA-256, campaign id and version, the
    S177 transcript's Hollow Moon commit, and each Hollow Moon revision the candidate was checked
    against, with the result.
  - S183.3 Nothing is published. If the owner then publishes, the published archive's digest is
    compared with the record's, and a difference is stated, not overwritten.
  - S183.4 `engine / Result` and `docs / Build` pass.
Out of scope: Publishing; Hollow Moon's own adoption of the candidate (HollowMoon #11).

## S186 — A Host's Durable Storage Is Measured, and Budgets Are Proposed From It

Status: done
Delivers: GE-05 of the 2026-12-09 repository review. S151's baseline measured only the in-memory
          adapter. This runs the same matrix through Adventures' own Postgres `SessionPersistence`,
          from Linux Node 24 beside Postgres 17 as Adventures' CI runs it. It commits the raw
          evidence with an in-memory run from the same environment, and proposes D05 budgets and a
          supported configuration from it for the owner to accept. It also records what Adventures
          already proves of durable recovery and concurrent profile writes, and which owner
          decisions remain.
Touches: `src/engine/benchmarks/adapters/adventures-postgres/` (measurement only, not packaged);
         `src/engine/benchmarks/results/`; `src/engine/benchmarks/README.md`;
         `design/90-decisions.md`
Depends on: S150, S151
Acceptance:
  - S186.1 A factory loaded by `--persistence` runs Adventures' `server/src/persistence.ts`,
    copied with only its two import specifiers rewritten, against a database with Adventures'
    migrations applied. The run names that file's SHA-256 and the commit that last changed it.
  - S186.2 The full matrix runs from a clean commit through that adapter and through the
    in-memory adapter, in one environment. Every final-state digest, byte count and call count
    equals S151's.
  - S186.3 The results README states the configuration, the storage cost of each row against the
    in-memory run, and that no limit is established. A run whose client a transport stall
    distorted is reported with the probe that diagnosed it, and no figure is taken from it.
  - S186.4 A session-layer cost that appeared since S151 is attributed with a same-machine rerun of
    S151's commit, and registered, not optimised.
  - S186.5 The decision log proposes budgets and a supported configuration from these
    measurements, and lists each owner decision still needed. D05 stays open until the owner
    records them.
  - S186.6 The register records Adventures' two-instance profile test and recovery tests against
    D06 and *Durable adapter recovery is unproven*, and what stays host-owned.
  - S186.7 `engine / Result` and `docs / Build` pass.
Out of scope: Setting budgets; shipping an adapter in the package; a new dependency; optimising the
              checkpoint digest or the whole-blob write; fault injection around a commit; D13's
              consumer; Hollow Moon #11 and #12; an MCP smoke, since no host calls the MCP tools.

## S187 — Capture and Replay Are Timed Beside the Commands

Status: done
Delivers: GE-05 of the 2026-12-09 repository review also asked for capture and replay time and
          for retention. S186 measured neither. Each session row now captures its played session
          through `captureSession` and replays the fixture through the oracle, both timed, and
          reports the fixture's size. The Linux in-memory and Postgres runs are repeated with them.
          How long a host keeps fixtures stays the owner's decision.
Touches: `src/engine/scripts/session-bench.ts`; `src/engine/scripts/bench-session.ts`;
         `src/engine/scripts/session-bench.test.ts`; `src/engine/scripts/session-bench-host.test.ts`;
         `src/engine/benchmarks/README.md`; `src/engine/benchmarks/results/`;
         `design/90-decisions.md`
Depends on: S139, S176, S186
Acceptance:
  - S187.1 After a row's last action and save, its session is captured through the session
    layer's `captureSession`. The capture is timed with the adapter calls and time inside it, and
    a capture that writes anything fails the run.
  - S187.2 The fixture replays through `buildReplayOutcome` on a fresh engine to the store's final
    status and accepted-action count, and `compareCheckpoints` finds every recorded checkpoint
    equal. Both are timed. A fixture whose digest differs between runs fails the run.
  - S187.3 Each row reports the fixture's bytes and checkpoints. The results README records a
    Linux in-memory and a Postgres run, and the decision log lists retention among the owner's
    decisions.
  - S187.4 `engine / Result` and `docs / Build` pass.
Out of scope: A retention policy; optimising capture, replay or the checkpoint digest; timing
              `branchSession`; changing the matrix's rows.

## S188 — Hollow Moon's Journey Is Projected, and a Wave's Draught Heals From the Arena's Health

Status: done
Delivers: Two defects the Windows pilot found in `hollow-moon` 1.1.0. The projection showed only
          six stats, so a host read the journey's place, equipment and cleared encounters from
          `kindState` (issue 738). A draught taken mid-wave healed from the engine's health, which
          stays at its value before the wave until the wave is reported, so it was refused at the
          engine's maximum while the knight was hurt in the arena (issue 739). The campaign, at
          `1.2.0`, makes those journey variables visible, and a wave's draught takes the arena's
          health as the parameter `hp`. No kind or contract type changes. Tier 3's state cap
          rises to 50,000, so the search still reaches `debt-fang` with the larger wave fan-out.
Touches: `src/engine/src/campaigns/hollow-moon.ts` and its tests;
         `src/engine/campaigns/hollow-moon.campaign.json`; `src/engine/scripts/export-hollow-moon.test.ts`;
         `src/engine/fixtures/replay/hollow-moon-*.fixture.json`;
         `src/engine/fixtures/replay-acknowledgements.json`;
         `src/engine/src/authoring/reachability.ts` and its test; `design/20-contract.md`;
         `design/90-decisions.md`
Depends on: S178, S181, S183, S184
Acceptance:
  - S188.1 `location`, `weapon`, `armor`, the five `item_*` counts, `cleared_road` and `won_toll`
    are visible, with labels, and the player view's `stats` carries them beside the six before.
    `location` stays `road` after the Tollkeeper is won, because the toll is a secret on the road.
  - S188.2 On `road-wave` and `toll-wave`, `use-potion` declares `hp`, an `int` from 1 to
    `max_hp`, sets `hp` from it and heals 45, capped at `max_hp`. It is refused only without a
    draught (`requirement_unmet`) or without a valid `hp` (`invalid_param`). The view's
    `choiceParams` names it.
  - S188.3 At `hp` equal to `max_hp` the draught is accepted, `item_potion` is unchanged, and the
    wave is owed under a new ticket. Outside a wave `use-potion` takes no parameter and is refused
    at maximum health, as before.
  - S188.4 The campaign's version is `1.2.0`; the packed file, its digest test and the two replay
    fixtures' `campaignVersion` follow it, and both fixtures replay to their committed outcomes.
    Both fixtures are acknowledged against `v0.16.0`, the release that first published them, so
    the release guard's cross-version replay passes.
  - S188.5 Tier 3 explores at most 50,000 states and proves both `fallen` and `debt-fang`
    reachable on the packaged campaign.
  - S188.6 `engine / Result` and `docs / Build` pass.
Out of scope: Publishing a release; Hollow Moon adopting `1.2.0`; a kind change that would refuse
              a draught at the arena's maximum; projecting the visited flags or the pending
              encounter.

## S189 — Hollow Moon's Whole Journey Is Engine Content

Status: done
Delivers: `hollow-moon` 1.2.0 carried only the pilot route, Briarhaven to the Hanged Tollkeeper,
          so Hollow Moon's complete journey and its hidden encounters could not be played on the
          engine (issue 741). The campaign now carries the game's whole journey at the revision
          S177 characterizes: thirteen places, the three moon-seal lairs that open the Hollow Keep,
          the four secrets, the five searchable discoveries, the smith's shop, rest, equipment and
          relics, with the game's ids and numbers. The Tollkeeper no longer ends the session; the
          Hollow King's last wave ends it at `king-fallen`. The version stays `1.2.0`, which no
          release has published. No kind or contract type changes.
Touches: `src/engine/src/campaigns/hollow-moon.ts` and its tests;
         `src/engine/scripts/characterize-hollow-moon.ts` and its test;
         `src/engine/fixtures/hollow-moon/characterization.json`;
         `src/engine/campaigns/hollow-moon.campaign.json`;
         `src/engine/fixtures/replay/hollow-moon-*`; `src/engine/fixtures/replay-acknowledgements.json`;
         `src/engine/src/authoring/reachability.test.ts`; `design/20-contract.md`;
         `design/90-decisions.md`
Depends on: S177, S181, S182, S184, S188
Acceptance:
  - S189.1 The S177 transcript carries a `journey` path from a new game to the Hollow King's fall
    that visits all thirteen places and wins all four secrets with no refusal, recorded from the
    game at the pinned commit; the characterization's step and refusal counts follow it.
  - S189.2 The engine replays every transcript path through the session layer to the game's
    states, the journey to `king-fallen`, and every refusal the transcript records as a refusal.
  - S189.3 A secret is offered where the game's `secretKnown` and `beginSecret` offer it: the toll
    once the road is cleared, the others once their place is cleared and searched, the bell only
    after the toll, and none once won. The Hollow Keep opens on the three seals.
  - S189.4 `import` takes every journey variable but `max_hp`, bounded to the journey's ids, and
    each journey checkpoint but the last imports and plays on to `king-fallen`.
  - S189.5 Both Hollow Moon replay fixtures are re-recorded: the route goes on from the Tollkeeper
    along the journey to `king-fallen`, and the import reports the journey at the King's last
    wave. Both are acknowledged against `v0.16.0`, so the release guard's cross-version replay
    passes.
  - S189.6 Tier 3 proves `fallen` reachable and reports `king-fallen` `unknown` within its
    50,000-state cap, with no failures; the journey transcript is the proof that the King falls.
  - S189.7 `engine / Result` and `docs / Build` pass.
Out of scope: The Wick Coast chapter after the King, which is on an unmerged Hollow Moon branch;
              publishing a release; Hollow Moon adopting `1.2.0`; raising Tier 3's cap until it
              proves `king-fallen`.

## S190 — Hollow Moon's Wick Coast Is Engine Content

Status: done
Delivers: Hollow Moon's Wick Coast chapter, merged after the King (its pull request 9), could not
          be played on the engine, which ended the journey at the King's fall (issue 744). The
          campaign now carries the coast at the merged commit: the Drowned Ferry, Brine Kiln,
          Whitecap Ossuary and the Widowlight Beacon, the ferry's two discoveries, the salt-fired
          mail and the keeper's wickblade, with the game's ids and numbers. The King's fall unlocks
          the achievement `king-fallen`, opens the coast road and leaves the March open; the
          beacon's last wave ends the journey at `beacon-lit`, its one win. The beacon opens once
          the kiln and the ossuary are cleared. The version goes to `1.3.0`. No kind or contract
          type changes.
Touches: `src/engine/src/campaigns/hollow-moon.ts` and its tests;
         `src/engine/scripts/characterize-hollow-moon.ts` and its test;
         `src/engine/fixtures/hollow-moon/characterization.json`;
         `src/engine/campaigns/hollow-moon.campaign.json` and its test;
         `src/engine/fixtures/replay/hollow-moon-*`; `src/engine/fixtures/replay-acknowledgements.json`;
         `src/engine/src/authoring/reachability.test.ts`; `design/20-contract.md`;
         `design/90-decisions.md`
Depends on: S177, S189
Acceptance:
  - S190.1 The S177 characterization is pinned to Hollow Moon's merged commit `2dc34fa`, and its
    `journey` path goes on past the King along the coast to the beacon's last wave, with no
    refusal; a new `beacon-without-wick` refusal records the beacon closed before the ossuary is
    cleared, and the King's fall no longer refuses the road back into the March.
  - S190.2 The engine replays every transcript path through the session layer to the game's
    states, the journey to `beacon-lit`, and every refusal the transcript records as a refusal.
  - S190.3 The King's fall unlocks `king-fallen` and leaves the session active; the coast road is
    refused while the King lives, and the beacon until the kiln and the ossuary are cleared.
  - S190.4 `import` takes the coast's variables, and each journey checkpoint but the last imports
    and plays on to `beacon-lit`; a save after the King's fall imports active, with
    `king-fallen` unlocked.
  - S190.5 Both Hollow Moon replay fixtures are re-recorded to `beacon-lit` and acknowledged
    against `v0.17.0`, so the release guard's cross-version replay passes.
  - S190.6 Tier 3 proves `fallen` reachable and reports `beacon-lit` `unknown` within its
    50,000-state cap, with no failures; the journey transcript is the proof that the beacon is lit.
  - S190.7 `engine / Result` and `docs / Build` pass.
Out of scope: publishing a release; Hollow Moon adopting `1.3.0`; the game's journey timer, which
              S189 already leaves to the host.

## S191 — A Portable Campaign Has a Published JSON Schema

Status: dropped (2026-12-10, ServiceContract already builds this schema; see 90-decisions)
Delivers: An editor or a model writing a portable campaign document has nothing to check it
          against before the engine reads it. The package ships a JSON Schema for the document at
          format version 2, derived from the `Portable*` types, so a file can be validated before
          `fromPortable` sees it. The schema is a pre-check: `fromPortable` and the validator stay
          the authority, and a document the schema accepts can still be refused.
Touches: a schema script under `src/engine/scripts/` and its test; the schema file under
         `src/engine/`; `src/engine/package.json`; `design/20-contract.md`;
         `design/90-decisions.md`
Depends on: none
Acceptance:
  - S191.1 Before any code, a decision entry chooses how the schema is produced and how the tests
    validate against it, a dependency or hand-written, and names the alternatives rejected.
  - S191.2 The schema accepts `campaigns/hollow-moon.campaign.json` and the `toPortable` document
    of every campaign builder the package exports, with the count stated.
  - S191.3 It rejects a document with a missing required field, a wrong `formatVersion`, an
    unknown kind and a field of the wrong type, each a committed negative fixture, with the count
    stated.
  - S191.4 A check fails when the `Portable*` types change and the committed schema does not.
  - S191.5 The package exports the schema at a documented path, and the packed-consumer smoke
    resolves it from the installed archive.
  - S191.6 `engine / Result` and `docs / Build` pass.
Out of scope: what a schema cannot express (references between ids, reachability); schemas for
              saves or packs; validating against the schema inside the engine; publishing a
              release.

## S192 — An Agent Plays Every Kind to an Ending Through the MCP Tools Alone

Status: done
Delivers: The brief puts agents first (the 2026-12-10 MCP-first entry in 90-decisions) and claims
          that a game played through MCP refuses illegal moves with a typed reason and replays byte
          for byte. The tools are tested one by one, and one run plays a story to its end by always
          taking the first offered action, but nothing shows that an agent can play from what the
          tools tell it and nothing else. A test agent that starts knowing only the tools plays a
          story-graph, a simulation and a world-graph campaign to an ending. It finds the campaign,
          the actions, the values an action takes and every player-facing string in the tools'
          own results. A move the game refuses comes back with a typed reason and changes nothing,
          and each session the agent played replays to the same state byte for byte. No tool,
          argument or contract type changes. If the tools' results do not tell an agent enough to
          reach an ending in some kind, the slice stops there and records the gap in the open
          register as a contract question, rather than widening a type.
Touches: a new agent-journey test and a test-only agent under `src/engine/src/mcp/`;
         `design/90-decisions.md`
Depends on: none
Acceptance:
  - S192.1 The agent imports only the MCP module and type-only declarations, and a test fails if
    its source imports a campaign builder, a kind module or the session store. It takes every
    campaign id, action id and value it submits from an earlier tool result in the same run.
  - S192.2 From a fixed seed, the agent plays the Bulgaria Bureaucracy campaign to an ended
    scene, choosing among the offered available actions by a rule seeded from that seed, and
    every string key on every scene and view it receives resolves through `get_strings`.
  - S192.3 From a fixed seed, the agent plays Stable Life to an ended scene, taking every planned
    action type from the action types the simulation view offers, with every string key
    resolved.
  - S192.4 From a fixed seed, the agent plays the world-graph MVP to an ended scene, win or
    failure, taking every value it submits from the world-graph view, with every string key
    resolved.
  - S192.5 In each of the three runs, `choose` with an action id no scene offered returns
    `ok: false` with a code from the core's registered reasons. In the Stable Life run, an
    action type the view does not offer is also refused with a registered code. After each
    refusal, `get_scene` and `get_state` return what they returned before it.
  - S192.6 Each run's session, captured on the host side, replays to a canonical state that
    serializes byte for byte the same as the live session's. Two runs from the same seed produce
    byte-identical JSON for every tool result, in order.
  - S192.7 `engine / Result` and `docs / Build` pass.
Out of scope: a transport, stdio or HTTP (Platform's game service serves these tools over HTTP;
              a local stdio server is in the open register, *Found by planning S192*); results
              only a host reports, such as Hollow Moon's waves; new tools or tool arguments; a
              language model as the agent; publishing a release.

## S193 — An Agent Plays a Local Campaign File Over Stdio

Status: done
Delivers: The engine's tools have no transport of their own, so playing a campaign through MCP
          means running Platform's hosted service. A person points any MCP client at
          `game-engine mcp` with one or more campaign files and plays. Each file is checked
          against the pinned campaign schema before the engine converts it, and a bad file
          refuses the start with a diagnostic naming that file, before any tool is served. The
          thirteen tools are served over stdio on exactly the two specified protocol revisions.
          A malformed argument, a store failure and a refused move each come back on their own
          channel. The tools' descriptors ship as a JSON file a client or a contract repository
          can read. In this slice a run's profiles and saves live in memory and end with it; the
          data directory is created but nothing is written into it. S194–S196 make it the
          directory's own.
Touches: `src/engine/src/cli/main.ts`; `src/engine/src/cli/mcp/` (`startup`, `wire`, `arguments`,
         `campaign-schema`); `src/engine/mcp/tools.json`;
         `src/engine/schemas/content-contract/v2/` (`campaign.json`, `campaign.pin.json`);
         the base reason codes and their shipped strings; `src/engine/package.json` and its lock
         file; `consumer-smoke/install-engine.mjs`; `design/00-brief.md`; the design and guide
         sentences that count the engine's runtime dependencies; `design/90-decisions.md`
Depends on: none
Acceptance:
  - S193.1 A real SDK client completes a handshake with
    `game-engine mcp --data <temp> --campaign campaigns/hollow-moon.campaign.json` on `2025-11-25`
    and on `2025-06-18`. Offers of `2025-03-26` and `2024-11-05` are each answered with
    `2025-11-25`. A test asserts the server's supported set equals exactly those two revisions.
  - S193.2 `ping` returns an empty result. `resources/list`, `prompts/list` and any other method
    outside `initialize`, `ping`, `tools/list` and `tools/call` return method-not-found.
  - S193.3 `tools/list` returns thirteen tools, sorted by name, equal as JSON to the `tools` of
    `mcp/tools.json`. Each input schema is `type: "object"` with `additionalProperties: false` and
    no `$ref` or `$id`. A test fails if the names differ, as a set, from `McpTools`' keys.
    `start_game` accepts `campaignId`, `seed` and `profileId`, and `audience` or
    `kindProfileData` is `invalid_arguments`.
  - S193.4 On both revisions, a call whose arguments fail its schema returns `isError: true` and
    `{ code: "invalid_arguments", paths }`, with the paths RFC 6901, sorted and unique. A spy on
    the store counts zero calls. A thrown `SessionStoreError` returns `isError: true` and
    `{ code, operation }`. A `choose` or `preview_action` returning `ok: false` is a normal result
    carrying the whole `SessionActionResult`. `list_saves` returns `{ saves }`, and `delete_save`
    returns `{}`. Every `structuredContent` is an object mirrored by exactly one text block holding
    the same JSON.
  - S193.5 An unknown tool, a malformed request and an injected internal fault each return a
    JSON-RPC error. Its message contains neither the call's argument values nor the exception's
    text, and the detail is on stderr.
  - S193.6 `profileId` values `"\ud800"` and `"\ud801"` return `invalid_arguments` at
    `/profileId` with zero store calls, and so does an ill-formed `saveId` at `/saveId` and
    `campaignId` at `/campaignId`. `"�"` plays and saves under its own profile.
  - S193.7 `start_game` and `list_campaigns` with no `profileId` use `--profile`'s value, else
    `"local"`. An explicit `""` is used as given. No other tool is defaulted.
  - S193.8 `branch_session` with `atActionCount` `-1` and `0.5` reaches the store and returns
    `isError: true` with `invalid_fork_point`.
  - S193.9 One start names Hollow Moon and four bad files: one with `formatVersion` 999, one with
    a missing start node, two sharing one campaign id, and one malformed JSON. It exits 5 with a
    stderr diagnostic per bad file, and no tool is served. The SHA-256 of the vendored schema
    equals the pin record's, and a test fails on a one-byte change.
  - S193.10 A missing `--data`, no `--campaign`, a repeated `--data` or `--profile`, an unknown
    flag and a flag missing its value each exit 2. A start refused at its inputs leaves an absent
    `--data` path absent.
  - S193.11 A whole session's stdout is parsed line by line: the handshake, the tool list, play
    to a save, and one refused move. Every line is a JSON-RPC frame, and nothing else is written
    to stdout (C32).
  - S193.12 An import-graph walk over the built `dist/index.js` and `dist/authoring.js` reaches no
    `dist/cli/` module, no `@modelcontextprotocol/*`, no `ajv`, and no `node:` module the root did
    not import before this slice (C30). `package.json` maps `bin` `game-engine` to
    `dist/cli/main.js` and exports `./mcp/tools.json`, with no `./server` or `./cli` subpath.
  - S193.13 `invalid_arguments` is a registered base reason code with a shipped `core.reason.*`
    string. The brief's *Portable* evidence sentence names three runtime dependencies, two of
    them reachable only from the `bin`. Its open-register entry is closed with a decision entry,
    and every document that counts the engine's runtime dependencies, and
    `consumer-smoke/install-engine.mjs`, agrees.
  - S193.14 `engine / Result` and `docs / Build` pass.
Out of scope: writing anything into the data directory, and the lock (S194–S196); the packed
              tarball and the clean-consumer run (S197); `outputSchema`; macOS; ServiceContract
              and Platform parity; publishing a release.

## S194 — One Process Owns a Local Data Directory

Status: done
Delivers: Two runs pointed at one directory could each write it, and a crashed run must not leave
          the next one locked out. The first start gives the directory a permanent identity, and
          each start makes the process its only owner. A second start on the same directory,
          through any path that reaches it, is refused while the first lives, and it succeeds as
          soon as the first exits, even after a crash, with nothing to clean up. A directory
          holding data that has lost its identity is refused rather than given a new one. A
          refused start leaves the directory as it found it.
Touches: `src/engine/src/cli/local/` (`directory`, `lock`); `src/engine/src/cli/mcp/startup.ts`;
         their tests
Depends on: S193
Acceptance:
  - S194.1 A first start on an empty directory writes `layout.json` as
    `{ layoutVersion: 1, directoryId }`, with 32 lowercase hex digits. A later start leaves it
    byte-identical. Two first starts racing create one `layout.json`, and both read the same
    `directoryId`.
  - S194.2 With a live owner, a second start exits 4. Its stderr names the holder's `pid`, `host`,
    `startedAt` and `engineVersion`. After the owner exits cleanly, and after it is killed, the
    next start serves with no manual step.
  - S194.3 Two processes racing for a dead owner's directory leave exactly one serving, and the
    other exits 4.
  - S194.4 On Windows, a second start through another case of the path, its 8.3 short name, a
    `\\?\` prefix, a junction to it and a substituted drive letter each exits 4 while the owner
    lives.
  - S194.5 With a live owner, moving `layout.json` aside makes a second start exit 3 without
    writing a new one. A directory that holds any of `holder.json`, `epochs/`, `saves/` or
    `profiles/`, but no `layout.json`, exits 3 the same way. An unknown `layoutVersion`, an
    unreadable `layout.json`, and a symbolic link or junction below the root each exit 3.
  - S194.6 An absent `holder.json` is published no-clobber with a random `ownerToken`. Two
    contenders that both read it as absent are driven through that interleaving: exactly one
    publishes and serves, and the other exits 3. A record from this scope and this `directoryId`
    is replaced. A record naming another host, another network namespace on Linux, or another
    `directoryId`, and an unreadable record, each exit 3.
  - S194.7 A clean exit removes `holder.json` only when its `ownerToken` is still the process's
    own. A stale release after another process reacquired the directory removes nothing.
  - S194.8 A start refused at step 2, at step 4 and at step 5 runs over a directory holding a stale
    holder and leftover `tmp/` files. Each leaves every pre-existing file except that holder
    byte-identical, `tmp/` included.
  - S194.9 On macOS the command exits 7 before touching `--data`, tested through the platform
    check.
  - S194.10 S194.2, S194.3 and S194.5–S194.8 run on the Windows and the Linux legs of
    `engine / Result`, and S194.4 on the Windows leg. `engine / Result` and `docs / Build` pass.
Out of scope: a macOS lock (open register); profile, save and epoch files (S195, S196); a
              `--break-lock` flag or any other override; publishing a release.

## S195 — A Player's Profile Survives a Restart

Status: done
Delivers: Progress a player earns across sessions, such as unlocks and counters, is lost when the
          process exits. Profiles persist in the data directory under any id a client chooses,
          the default included. A missing or damaged profile loads empty with its warning, and a
          damaged file is set aside, never deleted. A write that fails warns and leaves the action
          standing, as the profile contract already requires of every host.
Touches: `src/engine/src/cli/local/` (`profiles`, `directory`); `profile-store.ts`, extracting
         `decodePlayerProfile`; `src/engine/src/cli/mcp/startup.ts`; their tests
Depends on: S194
Acceptance:
  - S195.1 The default profile and an explicit profile each carry their state across a restart.
    Each is stored as `profiles/<h(profileId)>.json` embedding its `profileId`.
  - S195.2 A missing profile loads as an empty format-3 profile with `profile_missing`. A
    malformed one loads empty with `profile_corrupt` and a stderr diagnostic, and the bad bytes
    are preserved under `.corrupt-<n>.json` before anything is written in their place. So is a
    file whose embedded `profileId` differs from the one asked for, and one whose embedded id is
    not well-formed UTF-16.
  - S195.3 An injected write failure returns `profile_write_failed`, and the action it followed
    stands.
  - S195.4 `"�"` round-trips its own profile across a restart, separate from every other
    id. `""`, `"a/b"`, `"CON"`, and two ids differing only in case each get their own file, and
    every filename has the same length.
  - S195.5 Profile files at `formatVersion` 1 and 2 load through `decodePlayerProfile`, which the
    in-memory store also uses. The in-memory store's existing tests pass unchanged.
  - S195.6 A write interrupted between the temp file and the rename leaves the old profile
    intact. The next start sweeps the leftover `tmp/` file after its last refusal check.
  - S195.7 `engine / Result` and `docs / Build` pass.
Out of scope: saves and epochs (S196); more than one writer per profile; publishing a release.

## S196 — Saves, and the Content They Were Made Under, Survive a Restart

Status: done
Delivers: A save made through the local command is gone when the process exits, and nothing
          would stop a campaign file edited under an old version from silently replaying a
          different history. Saves persist in the data directory. Each one records the exact
          content it was made under, which is kept write-once beside it. A later start loads and
          branches it byte for byte, even when that campaign is no longer named. A start whose
          named file conflicts with what a save was made under is refused. A save whose recorded
          content does not match its own history is refused rather than loaded.
Touches: `src/engine/src/cli/local/` (`epochs`, `saves`); `src/engine/src/cli/mcp/startup.ts`,
         steps 6–8; their tests and fixtures
Depends on: S195
Acceptance:
  - S196.1 A run plays Hollow Moon 1.3.0, chooses `travel-road`, and saves. After a restart,
    `list_saves` lists the save under its profile. `load_game` loads it, and branching at action
    count 1 serializes byte-identically to the same branch taken before the restart. A session id
    the first run never saved is `unknown_session` after the restart.
  - S196.2 Each active epoch is written once to `epochs/<h(campaignId, campaignVersion)>.json`,
    and a second write with equal bytes is a no-op. Every epoch a save references is on disk
    before the save file is published. A save file is `{ localFormat: 1, record, epochs }`, with
    `epochs` sorted and without duplicates.
  - S196.3 The input is edited: `campaign.content.nodes.start.choices[0].effects[2].by` goes from
    1 to 7, and the start is repeated. With the epoch file present, the start exits 6 naming the
    input file, the key and both digests, and the epoch file is unchanged. With it removed, the
    start exits 6 at the save check, before any content is substituted.
  - S196.4 A restart names only another campaign. The old id is absent from `list_campaigns` and
    refused by `start_game`. Its save still loads by save id and branches at action count 1
    byte-identically.
  - S196.5 With the epoch file removed and the edited input named, the save's `epochs` is replaced
    with `[]`, then with a genuine reference to another campaign's epoch. Each is corrupt: it is
    absent from `list_saves` with a stderr diagnostic, `load_game` refuses it with
    `storage_failure`, and no branch reaches `journey_turn` 7. Editing only the save's outer
    `campaignId` behaves the same.
  - S196.6 A save of an archived campaign whose kind version differs from the running kind's
    refuses with `unknown_campaign`.
  - S196.7 The restore table is closed. A digest that does not match its form, a
    `protected_string_key`, and an injected unknown integrity reason each exit 6 naming the cause.
    An `unsupported` epoch lets the start continue, and its saves refuse to load with a diagnostic
    saying *unsupported by this build*.
  - S196.8 A missing epoch file whose key and digest a named input still matches is written back
    after the last refusal check, and stderr says so.
  - S196.9 A record with no `profileId`, a record whose audience is not `player`, and a file with
    an unknown `localFormat` each refuse with `storage_failure` and are never relabelled. After
    `--profile` changes, old saves stay listed under their own profile.
  - S196.10 `delete_save` through the wrong profile refuses. A mismatched `expectedSavedAt`
    returns `concurrent_modification`. Of two racing conditional deletes of one save, at most one
    succeeds.
  - S196.11 A start refused at step 6 and one refused at step 7 run over a directory with a stale
    holder and leftover `tmp/` files. Each leaves every pre-existing file except that holder
    byte-identical.
  - S196.12 A save write interrupted before its rename leaves the previous save file intact.
  - S196.13 `engine / Result` and `docs / Build` pass.
Out of scope: a distinct code for *held but not loadable* (open register); migrating or branching
              across a migration of archived content; persisting sessions; publishing a release.

## S197 — The Packaged Command Runs From a Clean Install

Status: done
Delivers: The command works from the repository, but nothing yet shows it works for someone who
          only installs the package. The packed package is checked for the command, its
          descriptors and its schema. A clean consumer on Windows and on Linux installs it and
          plays a whole save-restart-load journey through a real MCP client, run from a folder
          that is not the package's. Release validation runs these checks without publishing.
Touches: `consumer-smoke/`; the packing checks under `src/engine/scripts/`;
         `.github/workflows/ci.yml` and `release-engine-package.yml`; `src/engine/README.md`;
         the developer guide
Depends on: S196
Acceptance:
  - S197.1 In the packed tarball, the `game-engine` `bin` resolves to `dist/cli/main.js`, which
    begins with `#!/usr/bin/env node`. The packed schema's SHA-256 equals the pin record's. The
    packed `mcp/tools.json` is byte-equal to the repository's, and the `./mcp/tools.json` export
    resolves to it. A one-byte change to either file fails the check.
  - S197.2 The import-graph walk of S193.12 runs over the packed `dist/` and reaches no CLI
    module, SDK or Ajv.
  - S197.3 On Node 24, on Windows and on Linux, a clean consumer installs the tarball. From an
    unrelated working directory, it drives the installed command through a real SDK client:
    initialize, list thirteen tools, play, save, exit, restart, load, branch and delete.
  - S197.4 The release workflow's validation runs S197.1–S197.3 without publishing, and
    publishing is unchanged.
  - S197.5 The package README shows how a client configures the command: `game-engine`, then
    `mcp`, `--data` and one or more `--campaign`.
  - S197.6 `engine / Result` and `docs / Build` pass.
Out of scope: publishing a release; macOS; the ServiceContract and Platform parity work (open
              register); registry authentication beyond the user's own.

## S198 — A Documentation Link Stays Inside the Repository

Status: done
Delivers: The documentation gate stops accepting a relative link that climbs out of the
          repository. Today such a link passes whenever its target exists on the machine running
          the check, so the result depends on that machine and not on the repository. It is
          now refused even when the target exists. This is the local copy of
          [Docs-Template#76](https://github.com/The-Running-Dev/Docs-Template/issues/76), from
          the automated review of
          [PR #3](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/3#discussion_r3660516002).
Touches: `build/Test-Documentation.ps1`, a new `build/Test-DocumentationLink.ps1`,
         `.github/workflows/ci.yml`
Depends on: none
Acceptance:
  - S198.1 A relative link whose decoded target resolves outside the repository root is reported
    as a `MarkdownLink` error saying the target resolves outside the repository root. This
    happens before the existence check, so the error is reported even when the target exists.
  - S198.2 A link that leaves and re-enters the root still passes when its target exists. So do
    ordinary in-repository links. A missing in-repository target keeps its "does not exist"
    error.
  - S198.3 The confinement compares path segments, not string prefixes: a sibling folder whose
    name starts with the root's name counts as outside. A percent-encoded `..%2F` climb is
    caught after decoding.
  - S198.4 `build/Test-DocumentationLink.ps1` lifts the link check from the gate by syntax tree,
    the way `Test-SpanParser.ps1` does, and asserts S198.1–S198.3 against a temporary fixture.
    It fails with the confinement reverted, and the CI `powershell` job runs it.
  - S198.5 `build/Test-Documentation.ps1` still passes over the whole repository. No existing
    link climbs out of it.
Out of scope: the upstream template's own fix (Docs-Template#76); the moved-anchor suggestion
              pass, which proposes rewrites and never accepts a link; site-absolute and external
              links, which this gate does not resolve.

## S199 — A Refused Week Names the Planned Action That Caused It

Status: done
Delivers: A player or agent whose simulation week is refused learns which planned action to fix.
          Today the refusal gives only the reason, so a client planning several actions has to
          preview `end_week` after each add to find the culprit.
Touches: `design/20-contract.md` (Simulation Kind §4, §10), `kinds/simulation/advance.ts`,
         `mcp/tools-only-agent.ts`, their tests
Depends on: S138, S192
Acceptance:
  - S199.1 `end_week` on a plan holding a targeted action with no target, between two that resolve,
    refuses with `details` naming that action's zero-based plan index and its type. The code, the
    message and the unchanged state are as before.
  - S199.2 The same `details` accompany a refusal for time, for money and for a `custom` action, and
    name the action that could not run, not the ones that resolved before it.
  - S199.3 `plan_empty` and `event_response_pending` carry no `details`.
  - S199.4 Through the MCP tools alone, `choose` and `preview_action` return the same `details`,
    removing the action at that index lets the week resolve, and S192's agent repairs its plan from
    the named index instead of assuming the last add.
  - S199.5 `engine / Result` and `docs / Build` pass.
Out of scope: refusing a targeted type without its target at `plan.add`, which would break replay of
              logs that hold one (the 2026-12-16 decision); rival actions, which are skipped and
              never refuse a week.

## S200 — A Branch Sees What Another Store Committed

Status: done
Delivers: A player whose game is served by more than one host can branch at the action they just
          took. Today a host that cached the session before another host committed to it refuses
          that fork point, because it reads the source from its own cache.
Touches: `src/engine/src/core/session/store.ts` and `store.test.ts`; `design/20-contract.md` §7.4
         *Branching*; `design/90-decisions.md`; the guide and generated pages
Depends on: S169
Acceptance:
  - S200.1 Two layers share one persistence. Layer B caches the session, layer A commits one more
    action, and B branches at that action; the branch's blob equals the source's stored blob. With
    the fix reverted the test fails. A cached record at the stored revision is the one branched.
  - S200.2 A branch leaves the source's row and B's cached record as they were. Branching an
    uncached session reads its row once and leaves it uncached.
  - S200.3 A persistence throw is `storage_failure` and a miss in both is `unknown_session`, both
    under `"session"` as before, and neither writes anything.
  - S200.4 Without persistence a branch is unchanged, and `captureSession` keeps every S169
    criterion through the same read.
  - S200.5 `engine / Result` and `docs / Build` pass.
Out of scope: refreshing a stale cache entry for `getScene` or any other read; a branch or capture
              of a session whose row another host deleted (the S169 decision); any change to
              `revision`.

## S201 — The persistence conformance suite

Status: done
Delivers: `checkSessionPersistence(persistence)` on a new `@the-running-dev/game-engine/conformance` subpath: twelve checks over a session record and a save record, returning the failed ones, with no test-framework dependency (contract §7.5, owner decision 2026-12-16).
Touches: `src/engine/src/conformance.ts`, `src/engine/src/conformance/`, `package.json` exports, the package-surface checks, `consumer-smoke/`, contract §7.4–§7.5, the decisions log.
Depends on: S196.
Acceptance:
  - S201.1 The in-memory store, the file store, and adapters that reorder keys, return optional fields as `undefined`, or resolve a delete of a save already gone, return `[]`; two runs over one store do too.
  - S201.2 For each of seventeen broken adapters the suite returns exactly the checks it breaks, and together they reject all twelve. With the suite's compare reverted the test fails.
  - S201.3 An adapter that throws fails every check with the exception's message.
  - S201.4 `/conformance` exports exactly the suite and its two types, the root and `/authoring` export none, and its graph reaches no CLI module, SDK or Ajv.
  - S201.5 The packed tarball's consumer smoke passes a conforming adapter and names a checkpoint-dropping one.
  - S201.6 `engine / Result` and `docs / Build` pass.
Out of scope: Platform dropping checkpoints and Adventures' silent delete, which are those repositories' own changes; deleting sessions; a suite for the other ports.

## S202 — A session can be deleted

Status: done
Delivers: `deleteSession(sessionId, profileId?)` on the session store, the required conditional `SessionRecordStore.delete`, the `delete_session` MCP tool, the text client command and two conformance checks (contract §7.2, §7.4, §7.5; plan 56).
Touches: `src/engine/src/core/session/`, `src/engine/src/conformance/`, `src/engine/src/mcp/`, `src/engine/src/cli/`, `src/engine/src/clients/text/`, `src/engine/mcp/tools.json`, the benchmark's adapter, `consumer-smoke/`, `10-design.md` 09 §4, the decisions log.
Depends on: S196, S200, S201.
Acceptance:
  - S202.1 With and without persistence, a deleted session's every operation is `unknown_session`, a command queued behind the delete included; its saves still load and its branches still play.
  - S202.2 A `profileId` that differs from the record's, absence included, is indistinguishable from a missing session.
  - S202.3 A write another instance commits between the store's read and the adapter's delete is `concurrent_modification` and removes nothing; an adapter that throws is `storage_failure`.
  - S202.4 Another instance's delete is not undone by a cached writer, and its `branchSession` and `captureSession` refuse.
  - S202.5 `checkSessionPersistence` gains `session.delete` and `session.delete-conflict`, rejects adapters that break them, and deletes the sessions it wrote.
  - S202.6 The packed consumer smoke passes a conforming adapter, names a non-deleting one, and drives `delete_session` over the MCP host.
  - S202.7 `engine / Result` and `docs / Build` pass.
Out of scope: Platform and Adventures adopting `deleteSession`, which are those repositories' changes; retention or expiry; deleting profiles; the `0.20.0` candidate, which is its own assignment.

## S203 — A Refused Start Names Every File Behind Each Problem

Status: done
Delivers: An author whose campaign files are refused at startup sees every problem the whole set
          has, each tied to the files it arose from, so a loop between two campaigns is no longer
          reported as a missing campaign.
Touches: `src/engine/src/core/registry/compose.ts`, `src/engine/src/core/validation/tiered.ts`,
         a new checker module under `src/engine/src/cli/check/`,
         `src/engine/src/cli/mcp/startup.ts`, contract §13.5
Depends on: none
Acceptance:
  - S203.1 For A includes B and B includes A, `game-engine mcp` exits `5`, and stderr names
    `include_cycle` with both files and prints no `include_missing`.
  - S203.2 A includes a valid module B, and A and an unrelated C use the same missing string key.
    The findings are one naming A and B with `campaignId` A, and one naming C with `campaignId` C.
  - S203.3 Warnings carry `inputs` and `campaignId` by the same rules as errors.
  - S203.4 A missing include target names the host, a string conflict names every file whose own
    strings hold the key, and a finding the build cannot tie to campaigns names every file.
  - S203.5 No file is built alone to attribute a finding, and the signatures and results of
    `buildValidatedContentRegistry` and `buildValidatedPackRegistry` are unchanged.
  - S203.6 Every file set the existing tests accept or refuse is still accepted or refused, with
    the same exit code.
  - S203.7 `engine / Result` and `docs / Build` pass.
Out of scope: The `check` command; a file that includes a duplicated id still reporting
              `include_missing`; any change to what `mcp` accepts.

## S204 — An Author Checks Campaign Files From a Shell

Status: done
Delivers: An author or their agent runs one command over their campaign files and gets back, as
          data, everything wrong with them and which endings cannot be reached, without writing
          any code.
Touches: `src/engine/src/cli/check/`, `src/engine/src/cli/main.ts`, the package-surface checks,
         `consumer-smoke/`, `docs/docs/guide/engine-package.md`, contract §13.5–§13.6
Depends on: S203
Acceptance:
  - S204.1 `game-engine check --campaign <file>` on a sound campaign writes one `CheckReport` with
    `reportVersion: 1`, `ok: true` and `complete: true` to stdout, nothing else, and exits `0`.
  - S204.2 Over one unreadable file, one that is not JSON and one that breaks the schema, one run
    reports all three, exits `5` and reports no campaigns. The schema finding's `code` is the
    failing keyword and its `path` the JSON pointer.
  - S204.3 A story-graph campaign with an unreachable ending exits `8`. A campaign that includes a
    module is searched as composed. A `simulation` or `world-graph` campaign has
    `reachability: null`.
  - S204.4 The packaged `hollow-moon` file gives `ok: true` and `complete: false`: it exits `0`,
    and `9` with `--require-complete`.
  - S204.5 A `bounded` search whose reported endings are all reachable, with no `unknown` verdict,
    gives `complete: false`.
  - S204.6 A missing `--campaign`, a missing value or an unknown argument exits `2`. Each row of
    §13.6 that this slice can produce takes precedence in the table's order.
  - S204.7 The command writes no file. The root, `/authoring` and `/conformance` graphs still
    reach no CLI module, SDK or Ajv, and the packed consumer smoke runs the command.
  - S204.8 `engine / Result` and `docs / Build` pass.
Out of scope: The work budget (S205); `--data` (S206); `check-mcp` (S207); a human-readable
              output; reachability for other kinds.

## S205 — A Check's Search Always Stops

Status: done
Delivers: An author checking large campaigns gets an answer after a fixed amount of search, told
          plainly which verdicts were not proven.
Touches: `src/engine/src/authoring/reachability.ts`, `src/engine/src/cli/check/`, the decisions
         log, contract §13.5
Depends on: S204
Acceptance:
  - S205.1 One budget covers all campaigns of a run, searched in id order. A unit is charged
    before each operation §13.5 lists.
  - S205.2 A campaign whose choices are all hidden or unsatisfiable spends the budget.
  - S205.3 With a budget injected small enough to run out, that campaign and every later one is
    `bounded`, `complete` is false, and a later campaign lists its declared endings as `unknown`
    and no choice requirement.
  - S205.4 The same files twice give byte-identical reports.
  - S205.5 `checkCampaignReachability` returns what it returned before, for every campaign in the
    repository.
  - S205.6 The budget figure is recorded in the decisions log with the measurement it came from,
    and no campaign in the repository that the library's caps let finish is stopped by it.
  - S205.7 `engine / Result` and `docs / Build` pass.
Out of scope: A time limit or a worker thread; bounding the schema check or composition; changing
              the library's caps so that `hollow-moon` finishes.

## S206 — A Check Says Whether a Data Folder Would Load

Status: done
Delivers: An author can ask whether their campaign files still agree with the saves in an existing
          data folder before starting the server, without the question changing the folder.
Touches: `src/engine/src/cli/check/`, `src/engine/src/cli/local/`, contract §13.6
Depends on: S204
Acceptance:
  - S206.1 For a directory `mcp` accepts, `check --data <dir>` exits `0` and every file in it is
    byte-identical afterwards, with no file added.
  - S206.2 A directory that does not exist passes and is not created.
  - S206.3 An unknown `layoutVersion`, an unreadable or missing `layout.json` over data, or a link
    below the root exits `3`. Refused epoch or save evidence exits `6`. An unsupported platform
    exits `7`. Each is a finding naming the directory.
  - S206.4 With a file error, the exit is `5` and the epoch and save checks do not run.
  - S206.5 A directory held by a running server is checked, not refused: neither the lock nor
    `holder.json` is tested.
  - S206.6 `engine / Result` and `docs / Build` pass.
Out of scope: Repairing or migrating a folder; testing the lock; `--data` on `check-mcp`.

## S207 — An Agent With No Shell Checks Its Campaign

Status: done
Delivers: An agent connected only over MCP can fetch the campaign format, send the campaigns it
          wrote and read back what is wrong with them.
Touches: a new server module under `src/engine/src/cli/check/`, `src/engine/src/cli/main.ts`,
         `consumer-smoke/`, `docs/docs/guide/engine-package.md`, contract §13.7
Depends on: S205
Acceptance:
  - S207.1 `game-engine check-mcp` lists exactly `check_campaign` and `get_campaign_schema`, over
    the protocol revisions of §13.3. Any argument exits `2`.
  - S207.2 `check_campaign` returns the report `check` returns for the same documents, input
    labels aside, for a sound set, a failing set and a set that exhausts the budget.
  - S207.3 A `null`, an array or a string among `campaigns` is a schema finding in a normal result.
    A missing or empty `campaigns` is `invalid_arguments`.
  - S207.4 `get_campaign_schema` returns the pinned `content-contract/v2/campaign.json`.
  - S207.5 A full session's stdout is JSON-RPC frames only, and no file is written.
  - S207.6 The gameplay server's tool list and `mcp/tools.json` are unchanged, and the packed
    consumer smoke drives `check_campaign`.
  - S207.7 `engine / Result` and `docs / Build` pass.
Out of scope: Reading campaigns from paths; a tool on the gameplay server; serving the schema one
              kind at a time; releasing the version that carries these commands.

## S208 — A Running Life Takes Retuned Terms

Status: todo
Delivers: A player partway through a simulation game picks up a publication's new rent and pay,
          keeps what they negotiated and everything they earned, and is left on the old content
          when the new one no longer has something their game uses.
Touches: `src/engine/src/kinds/simulation/` (a new adoption module and the kind assembly);
         contract 10 §17; design 16 §5.8 and §5.9
Depends on: none
Acceptance:
  - S208.1 A game renting at 10000 cents a week adopts a version charging 12000 and holds 12000
    in `housing.weeklyCostCents`; utilities and transport behave the same. Cash, deposit, arrears
    and eviction stage are unchanged.
  - S208.2 Base pay retuned from 40000 to 45000 gives an unraised job 45000. A job negotiated to
    42000 keeps 42000. `employerId` follows the target's job.
  - S208.3 S208.1 and S208.2 give the same results for a rival's actor as for the player's.
  - S208.4 A `startingEffects` entry the game still holds as authored takes the target's value by
    effect id. An effect granted in play is unchanged.
  - S208.5 A target that no longer defines an id the state holds, in any collection including
    history, offers and seeded records, pins `content_incompatible` and returns the state
    unchanged. So does a queued plan action naming a removed id or choice.
  - S208.6 A target whose scenario week limit is at or before the current week pins
    `content_incompatible`.
  - S208.7 A renamed housing id remapped by the campaign's migration keeps its old weekly cost.
  - S208.8 Adopting a campaign onto itself under a new version returns an equal `kindState`, and
    two runs over the same inputs serialize identically.
  - S208.9 A session that adopts after an action replays byte for byte through the determinism
    harness, and a branch taken after the adoption reaches the same state.
Out of scope: Dropping offers or seeding new NPCs and goals (S209); a `kindState` field marking
              player-moved values; the single `fromVersion` of a published migration.

## S209 — A Running Life Gains What Was Added

Status: todo
Delivers: A player partway through a simulation game meets newly added people and goals, and a
          withdrawn offer quietly disappears instead of holding the game on old content.
Touches: the adoption module of S208
Depends on: S208
Acceptance:
  - S209.1 A new NPC appears in `world.npcs` seeded as at game creation; `currentRole` and
    `availability` follow the target for existing ones.
  - S209.2 A removed NPC with no relationship and only its starting memories is dropped. One with
    either of them pins `content_incompatible`.
  - S209.3 A goal added to the scenario starts fresh for the player and each rival. A removed
    `active` goal is dropped. A removed `completed` or `failed` goal pins.
  - S209.4 A job opening for a removed job and a removed opportunity are dropped. A surviving
    opportunity takes the target's `kind`, `targetId` and `terms` and keeps `expiresAtWeek`.
  - S209.5 A pending event response takes the target's choice ids. A removed event pins.
  - S209.6 A removed headline leaves the pool. A removed chain definition pins, and a surviving
    chain takes the target's scope.
  - S209.7 A queued plan action naming a dropped offer or removed choice pins, and the plan is
    never edited.
Out of scope: Adding or removing rivals; regranting starting cash, inventory or location; new
              migration domains.

## S210 — A Running Park Takes Retuned Rules

Status: todo
Delivers: A player partway through a world-graph game picks up new prices, products, limits and
          objectives, while their money, stock and buildings stay as they are.
Touches: `src/engine/src/kinds/world-graph/` (a new adoption module and the kind assembly);
         contract 12 §18; design 16 §5.8 and §5.10
Depends on: none
Acceptance:
  - S210.1 A price at the old default of 500 becomes the new default of 600. A price the player
    set to 700 stays, and is clamped to the nearer bound when the new band excludes it.
  - S210.2 A product added to a service building enters at its default price and `initialUnits`;
    one removed from the building loses its price and stock entries.
  - S210.3 Stock above a new capacity is clamped to it. A product made unlimited holds `null`,
    and one made finite holds `initialUnits`.
  - S210.4 Guest meters are clamped to new ranges, a gained meter starts at the midpoint of its
    initial range rounded down, and a lost meter is removed. A guest whose building or product is
    gone is reset to wait.
  - S210.5 Objective and failure sets follow the scenario, `target` takes the new value, and a
    `met` objective stays met. Scenario additions and removals apply to `unlockedContent` and
    `activePolicyIds` while changes made in play stand.
  - S210.6 A removed id the state holds, a changed operation kind, a changed `startScenarioId` or
    `mapId`, and a time limit at or before the current tick each pin `content_incompatible`.
  - S210.7 A target that changes the map, scenery placements or a placed building's footprint
    pins `content_incompatible`, until S211.
  - S210.8 `finances`, `counters`, `tick` and `nextEntityOrdinal` are unchanged, no randomness is
    drawn, and an adopting session replays byte for byte through the determinism harness.
Out of scope: Rebuilding the map (S211); building the target's added scenario buildings.

## S211 — A Running Park Takes a Redrawn Map

Status: todo
Delivers: A player partway through a world-graph game sees a publication's redrawn map under the
          park they built, or keeps the old map when the park no longer fits.
Touches: the adoption module of S210, the existing placement checks
Depends on: S210
Acceptance:
  - S211.1 Terrain, paths, zones, spawn points, exits and size equal the target's map, and
    `map.revision` rises by one.
  - S211.2 A scenery placement that matches keeps its id. A new one takes the next ordinal.
  - S211.3 Every building and construction site keeps id and position, takes the target's
    footprint, and passes the placement check in entity-id order; any failure pins.
  - S211.4 A construction site with 30 of 100 work done, retuned to 50, has 20 remaining; retuned
    to 20 it has 0 and completes on the next tick, not during adoption.
  - S211.5 A guest or staff member on a cell that is now unwalkable or inside a footprint, or a
    staff zone that is gone, pins `content_incompatible`.
  - S211.6 Every path is cleared, staff tasks are dropped as `assign_staff` drops them, an exit
    that is gone resets the guest to wait, and the next tick finds new paths.
Out of scope: Moving buildings, guests or staff to make them fit; a published world-graph
              migration.

## S212 — A Simulation Week Does What Its Content Says

Status: done
Delivers: A player sees what a week will cost before ending it, and jobs, food, rent, checks,
          rewards and debt do what the campaign declares (contract §7.15, §7.16, §9).
Touches: the simulation kind
Depends on: none
Acceptance:
  - S212.1 The view's `planning` carries entry validity, planned and remaining time, options and a
    forecast, computed by the functions `end_week` uses.
  - S212.2 A hire records the tier reached, and the overdue total equals the arrears.
  - S212.3 Each opt-in field changes the week, and a campaign without it behaves as before.
  - S212.4 Tier 1 rejects a malformed value of each field.
  - S212.5 A condition on a skill never gained evaluates instead of throwing.
  - S212.6 No roll decides whether a strict week is refused.
  - S212.7 Under `employmentRules` a week is paid by the job held at its start.
  - S212.8 A campaign that opts into nothing replays and continues its saves as before.
  - S212.9 A job or course whose time was not committed cannot be worked or attended.
  - S212.10 The forecast's money figures equal what the week then does where nothing is uncertain.
  - S212.11 Under `"strict"` a plan may name what an earlier entry creates, and no made-up id.
  - S212.12 Under `rewards: "all"` a malformed reward from any source is refused at load.
  - S212.13 A promotion on total time employed happens the week it did at `d8712e7`, and saves written
    then continue identically.
  - S212.14 A course gives no credit for a week that did not start with its hours committed.
  - S212.15 Thresholds and time effects claim time before the job, and the job before courses.
  - S212.16 A portable campaign with every new field passes the pinned schema and `game-engine
    check`, and plays as the built one; a misspelled or misvalued field is refused.
  - S212.17 A missed promotion and a failed maintenance check each say so, and nothing is called
    uncertain that can go only one way.
  - S212.18 A job whose hours did not fit pays nothing, and an accepted offer never pays for the week
    it was accepted in.
  - S212.19 The forecast lists what will not fit next week and what the week wears.
  - S212.20 A course completing in the week any reward awards its credential yields one credential
    per level, each with its own id.
  - S212.21 The forecast keeps an unusable item apart from a stored breakage, and each matches what
    the week then does.
  - S212.22 A home or item is reachable only where every location left on the way permits `travel`.
Out of scope: Rivals' trait effects; enforcing `unlockedBy`; random item breakage.

## S213 — The Plan View Shows the Map, the Next Job and the Course

Status: done
Delivers: A player sees what reaching any place costs and what can be done there, what a job still
          asks for, and whether a course is going to fail, with no rule worked out in a client.
Touches: the simulation kind's view
Depends on: S212
Acceptance:
  - S213.1 Every other location is listed with its cheapest route, and planning that route costs what
    was shown.
  - S213.2 An available destination's options equal the options shown once the route is planned,
    also where a condition reads the plan itself.
  - S213.3 A destination out of reach gives a reason, and the time short where it is time. Nothing
    there is available.
  - S213.4 An option this place does not list names every place a route leads to that does, and says
    whether each can be reached now, with the destination's own reason.
  - S213.5 Every job lists its requirements with the current and needed values, posted or not.
  - S213.6 No requirement reveals a value the view withholds.
  - S213.7 An active course shows the weeks left, the class and study this week needs, and the rules
    it is at risk of failing.
  - S213.8 A course is called certain to fail exactly when no way of attending the rest passes it.
  - S213.9 Each planned entry shows its visible changes and the time left after it.
  - S213.10 A change is stated as fact only if every roll leaves it so. An entry that draws shows both
    results apart, and the week does exactly one of them.
  - S213.11 An entry after a draw keeps apart what rests on that draw.
  - S213.12 Looking at the plan spends no roll and changes no state.
  - S213.13 A course with no miss to spare is at risk while classes remain, one that completes this
    week is not, and `weekOutcome` is what the week then does.
Out of scope: A multi-stop travel action; how many of an item a requirement still needs; naming the
              event behind a change.

## S214 — An Event Can Act Before It Asks

Status: done
Delivers: A theft takes its money when it happens, the player's answer can only soften it, and the
          player sees what each answer brings before choosing.
Touches: the simulation kind's events and view
Depends on: S213
Acceptance:
  - S214.1 The event takes what it can of its amount as it fires, never below zero cash, and an
    answer gives back no more than was taken less what the campaign keeps lost.
  - S214.2 Nothing earned, spent, saved or lost to another event in between moves that amount.
  - S214.3 An answer is applied once.
  - S214.4 Goals, failure and the week limit are judged with the loss settled, and a game that has
    ended holds no such response.
  - S214.5 A choice shows its fee, its sure effects and its possible results apart. The week then does
    exactly one of the results.
  - S214.6 Every outcome that conditions or weights leave open is shown, and none that cannot be.
  - S214.7 A save at any point continues to the same game, and one made before this rule settles once.
  - S214.8 A campaign without `corrections` plays and saves as before.
  - S214.9 An event that fires more than once in a week asks once for each firing. Each has its own
    id, loss, preview, roll and answer, whatever order they are answered in.
  - S214.10 The same seed and actions give the same ids. A save that holds several responses under
    one id loses none of them, and a recording made without `corrections` plays as recorded.
  - S214.11 An answer's preview calls an effect sure only where nothing before the week's end can
    change it, and an application or an answer says when its odds may still move.
  - S214.12 A preview lists the degrees a check can come to and no other, and states the rolls that
    pass, where bounds, margins or charisma are not whole.
Out of scope: Settling a choice the player never got to make; announcing an answer's rewards other
              than cash and needs.

## S215 — Lend Only What Recent Pay Supports

Status: done
Delivers: A player can owe a share of what they have lately been paid, sees how much is left before
          asking, and cannot live on loans without working.
Touches: the simulation kind's borrowing, saved finances and view; the campaign schema
Depends on: S214
Acceptance:
  - S215.1 A player with no pay is refused, with a reason of its own, unless the campaign lends a base.
  - S215.2 A new job gives no credit until it has paid.
  - S215.3 Only the last weeks count, and a week without pay counts as nothing.
  - S215.4 Borrowing and repaying in one plan are judged in order, and the view follows them.
  - S215.5 A debt past the limit is not called in, and nothing more is lent until it is under it.
  - S215.6 The base is added to the share of pay.
  - S215.7 A campaign without the rule plays, saves and shows what it did.
  - S215.8 A malformed rule is refused when the campaign loads.
  - S215.9 The limit is exact to the cent for any accepted rule and record, and stops at the largest
    amount a balance can hold.
  - S215.10 The view's remaining credit is accepted, and one cent more is refused.
  - S215.11 A rule, a saved wage or, under the rule, a job's wage outside the safe integer range is
    refused.
  - S215.12 Saves, reloads and replays agree through loans, repayment and expiring wages, and a save
    from before the rule loads without credit.
  - S215.13 Overtime counts. Severance, business income and event rewards do not.
  - S215.14 A campaign without the rule accepts and refuses the loans it did.
Out of scope: Credit scores, repayment schedules and lenders of different kinds.

## S216 — A Rival Races the Player

Status: done
Delivers: A player races a rival that works, studies, is promoted and can win by the player's
          rules (contract §7.18).
Touches: the simulation kind
Depends on: S212
Acceptance:
  - S216.1 Without `rivalRules` a campaign's rivals behave and are shaped as before.
  - S216.2 A rival's week leaves the player's unchanged where nothing is contested.
  - S216.3 The same seed and inputs replay identically, and a saved game continues exactly.
  - S216.4 A position a rival holds is refused to the player.
  - S216.5 The view carries a rival's public progress and nothing private.
  - S216.6 A planning depth no save can hold, and an advantage out of range, are refused.
Out of scope: `rivalInformationAccess`; rival businesses and projects beyond S101.

## S217 — Savings Come Back Out

Status: done
Delivers: A player can put money by, take it out again and win with it, and is told before a bill
          finds too little cash (contract §7.19).
Touches: the simulation kind's finances, conditions and view
Depends on: S216
Acceptance:
  - S217.1 Money put by comes back out whole, for the action's time.
  - S217.2 More than is saved is refused with a reason of its own, and nothing new is shown where no
    place lets savings out.
  - S217.3 Cash and savings together meet a goal that asks for both.
  - S217.4 A debt the goal rules out still prevents the win.
  - S217.5 A bill never draws on savings. The forecast names the shortfall, and withdrawing it clears it.
  - S217.6 The warning says whether savings would be enough.
  - S217.7 Running costs count towards it, owed or overdrawn.
  - S217.8 A theft takes cash and never savings.
  - S217.9 A bill left unpaid beside savings says that savings are not used.
  - S217.10 An overdrawn balance is part of what the forecast says to withdraw.
  - S217.11 Withdrawing exactly that clears the warning, and a cent less does not.
  - S217.12 A running cost that overdraws says so too, and savings stay put.
  - S217.13 What is charged and owed is unchanged.
Out of scope: Interest; automatic transfers.

## S218 — A Raise Has a Wait and a Ceiling

Status: done
Delivers: A player can ask for a raise every few weeks, on performance and charisma, up to a share
          above the job's own wage (contract §7.20).
Touches: the simulation kind's career and view; the campaign schema
Depends on: S217
Acceptance:
  - S218.1 One request is heard in the wait, won or lost.
  - S218.2 A second in the same plan is refused before the week ends.
  - S218.3 Raises stop exactly at the ceiling and are then refused.
  - S218.4 Neither a new job nor being hired back clears the wait or lifts the ceiling.
  - S218.5 The wait outlasts being out of work.
  - S218.6 The chance shown is the two figures weighed, from 5 to 95.
  - S218.7 The plan shows both results, and that the wait starts either way.
  - S218.8 Replanning the request does not change how it comes out.
  - S218.9 The ceiling is exact for any wage a job can name.
  - S218.10 Without the rule nothing is recorded, shown or refused.
  - S218.11 A raise that rounds to nothing is refused as that, and the ceiling is named only at it.
  - S218.12 A ceiling no wage record could hold is refused.
  - S218.13 A request turned down says so.
  - S218.14 A promotion that pays less than the raises had brought says so.
Out of scope: Negotiating a first wage; other terms than pay.

## S219 — Work Is Scored by the Job

Status: done
Delivers: How well a player does at work follows attendance, skill, energy and stress; poor work is
          warned for, by name, and can be recovered from (contract §7.21).
Touches: the simulation kind's employment and view; the campaign schema
Depends on: S218
Acceptance:
  - S219.1 Each factor counts by its weight, and a negative one by how low it is.
  - S219.2 The same work done tired and stressed is worth less.
  - S219.3 A gap to the target is always closed in the end.
  - S219.4 A score below the minimum warns, says why, and ends in dismissal.
  - S219.5 Passing the minimum clears the warnings.
  - S219.6 A week that improves but is still short adds no warning and clears none.
  - S219.7 A job's own rule warns in its own words.
  - S219.8 A poor score holds back a promotion a good one earns.
  - S219.9 A job without factors, and a campaign without the rule, move as they did.
  - S219.10 A factor that cannot be scored is refused.
  - S219.11 Weights too large to add up exactly are refused, and the largest accepted save and load.
  - S219.12 Leaving a job and being hired back clears neither its warnings nor its score.
  - S219.13 Someone dismissed and hired back starts from the score they left with and can recover.
  - S219.14 A promotion keeps the old job's standing, and without the rule none is kept.
  - S219.15 The view shows how near each dismissal is before the week that brings it.
  - S219.16 Warnings, dismissal and lost pay name their causes, in a last week and beside a rival too.
  - S219.17 A game lost in the week of a warning still says why.
  - S219.18 A week worked, or without pay due, does not say pay was lost.
  - S219.19 A promotion only a poor score holds back says so.
  - S219.20 A promotion into a job left with warnings starts clean, with the score that earned it.
  - S219.21 A warning rule without words of its own is refused.
  - S219.22 A promotion never leads to a dismissal in its first week, even where no warning is allowed.
  - S219.23 A promoted player who goes on failing is dismissed as soon as a newcomer.
  - S219.24 Hours that never fit the week do not hold a post for good.
  - S219.25 A promotion with no chance is not one the score held back.
  - S219.26 A low attendance that comes back without a warning is said too.
  - S219.27 With no key in common, every line of the performance view keeps its key.
  - S219.28 The engine's warning and dismissal lines take their aliases, and a campaign's own do not.
  - S219.29 A campaign that wrote its own words under a key the engine has since taken keeps them.
  - S219.30 The text client and the MCP tools say the same, and no save or log holds an alias.
  - S219.31 A place taken and a reward's lasting effect are described under their aliases too.
Out of scope: Scoring housing; coworkers' opinions as a rule of their own.

## S220 — One Game, Whichever Way It Is Played

Status: done
Delivers: A game played through the engine, the text client or the MCP tools is the same game to the
          byte, and a scene can name where the player is.
Touches: tests; the simulation kind's scene
Depends on: S219
Acceptance:
  - S220.1 The three agree on every view, refusal and saved byte.
  - S220.2 A save with the new fields plays on as if never saved.
  - S220.3 The scene names the place where the campaign's template asks for it.
  - S220.4 A rival's save with the new fields loads and plays on as if never saved.
  - S220.5 A save is refused where one of those fields is malformed on a rival.
  - S220.6 A goal on cash and savings is read from the rival, not from the player.
  - S220.7 What a rival's own job and savings tell it does not reach the player.
  - S220.8 A promotion lost and another taken instead leaves one job, one record and one place each.
  - S220.9 Neither side takes out savings to pay for an answer it cannot give.
  - S220.10 A rival plans the same week whether its raise is granted or refused.
  - S220.11 A rival held up by an answer it cannot give is judged on its job, keeps its savings and does not win.
  - S220.12 A week a rival is held up brings no raise nearer, clears no warning and raises no score.
Out of scope: The game's own text client, which the game's repository owns.

## Landed

Ordered by id. *Criteria* is the range of numbered acceptance
criteria; units sliced before criteria were numbered show a dash. *Merge* is the merge commit of
the last pull request listed.

| Slice | Name | Pull requests | Criteria | Merge |
|---|---|---|---|---|
| <a id="w0"></a>W0 | CI and Documentation Gates | [#3](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/3), [#6](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/6) | — | [`98ccee9`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/98ccee99813d61b514f1048b87cce45dadb91776) |
| <a id="w1"></a>W1 | Core Contract Types and Module Skeleton | [#17](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/17) | — | [`f7d8f59`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/f7d8f598ef7e6591aa2184285bf5bc25a4525345) |
| <a id="w2"></a>W2 | RNG Handle and Stream Derivation | [#22](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/22) | — | [`9f90eae`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/9f90eae1d8a00b95286da3ef99a64d128e7007dc) |
| <a id="w3"></a>W3 | Pure Engine Kernel | [#33](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/33) | — | [`7a46e57`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/7a46e5720c45d9b1c57d1958f875302ee6499ac9) |
| <a id="w3a"></a>W3a | Observability: Emitter, Events, and Sinks | [#34](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/34) | — | [`4567e43`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/4567e432a8eae80d2b0fb30f11427759875d1240) |
| <a id="w4"></a>W4 | Registry, Authoring Builder, Localization | [#35](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/35) | — | [`a7e9dc3`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/a7e9dc3e1d60ad6ab792011c0ea424fbadc1e1ab) |
| <a id="w5"></a>W5 | Tiered Validation | [#36](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/36) | — | [`71ff9e8`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/71ff9e8858acc5de41aa099793e043021985ac30) |
| <a id="w6"></a>W6 | Projection | [#37](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/37) | — | [`b4d2af9`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/b4d2af9575694a3bd1246b88c784ce48849af9e8) |
| <a id="w7"></a>W7 | Session Store | [#38](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/38) | — | [`10b4ce9`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/10b4ce9f96836741651399c0b332023fc1530317) |
| <a id="w8"></a>W8 | Profile Store | [#39](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/39) | — | [`d9af5d8`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/d9af5d8dbd0bc88829c8d43571aee92b874b2536) |
| <a id="w9"></a>W9 | Variables and Consequences | [#41](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/41) | — | [`9359a12`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/9359a12d86014b8d6cbd9648ebbf07dfdfabba01) |
| <a id="w10"></a>W10 | Conditions and Requirements | [#43](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/43) | — | [`388f2dd`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/388f2dd4a2515cc414d30d2bb419c214acdfbbe4) |
| <a id="w11"></a>W11 | Nodes, Turn, and Settle | [#44](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/44) | — | [`6d85917`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/6d8591728194881e34c1c6b53147b42cc20dbe0f) |
| <a id="w12"></a>W12 | Scene, Actions, Projection, Reason Codes | [#47](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/47) | — | [`9eb400a`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/9eb400ac9da2083fec4f17d699aad7cb74bff07f) |
| <a id="w13"></a>W13 | Endings and Achievements | [#51](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/51) | — | [`0fb7cff`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/0fb7cffe499b914c29250b8b817e5e348f2b0595) |
| <a id="w14"></a>W14 | Story-Graph Validation | [#55](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/55) | — | [`231683f`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/231683ffc50ef31e190c48612dfb7007f7e8f0dd) |
| <a id="w15"></a>W15 | The Bureaucracy Campaign and Broken Fixtures | [#60](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/60) | — | [`75fc64a`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/75fc64a4887a026c6b5e46641540013f8f94aa58) |
| <a id="w16"></a>W16 | Text Client | [#63](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/63) | — | [`5d6e418`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/5d6e418ba435482262adf3fddecfbaf1cb0e44b3) |
| <a id="w17"></a>W17 | MCP Server | [#66](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/66) | — | [`74d81b7`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/74d81b7912b574c83ed0bc9ac3716a1b1dcd53ed) |
| <a id="w18"></a>W18 | Determinism Harness | [#70](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/70) | — | [`bf106d6`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/bf106d657295c4cc3c3d958c420f3be08a1dfd61) |
| <a id="w19"></a>W19 | MVP Acceptance | [#71](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/71) | — | [`dcb7803`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/dcb78038cbe8bb8e002f0651c9551b47ff874bb5) |
| <a id="w20"></a>W20 | Engine Versioning and Release Tags | [#73](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/73) | — | [`e26fa9d`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/e26fa9dbc9e1a2814443bfff952a15562b608dc8) |
| <a id="w21"></a>W21 | Replay Oracle: Outcome and the Runner | [#73](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/73) | — | [`e26fa9d`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/e26fa9dbc9e1a2814443bfff952a15562b608dc8) |
| <a id="w22"></a>W22 | Replay Oracle: The Corpus | [#73](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/73) | — | [`e26fa9d`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/e26fa9dbc9e1a2814443bfff952a15562b608dc8) |
| <a id="w23"></a>W23 | Replay Oracle: CI Wiring | [#73](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/73) | — | [`e26fa9d`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/e26fa9dbc9e1a2814443bfff952a15562b608dc8) |
| <a id="w24"></a>W24 | Core Spec Reconciliation | [#77](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/77) | — | [`f203325`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/f20332518331a6bd1714dcbd44156db7ad592d65) |
| <a id="w25"></a>W25 | Simulation Kind Seam Reconciliation | [#80](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/80) | — | [`399391b`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/399391b8e12a393fe11ec2aa4f67252168507b29) |
| <a id="w26"></a>W26 | Toolchain Upgrade | [#82](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/82) | — | [`0d3cbb1`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/0d3cbb1f693113ab65dcf360fbf7d4f95d277206) |
| <a id="w27"></a>W27 | Bulgaria Adventure: The Driving Arc | [#86](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/86) | — | [`25a9411`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/25a9411e3afea417e3235d439dc5b7853605e98a) |
| <a id="w28"></a>W28 | Bulgaria Adventure: The Return Arc | [#87](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/87) | — | [`c186f4d`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/c186f4d02b3ccfe3fa5a77d650890b058b5973db) |
| <a id="w29"></a>W29 | Bulgaria Adventure: The Inheritance Arc | [#88](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/88) | — | [`265a1ca`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/265a1ca95ba0766405341bca20d04aad86d9c049) |
| <a id="w30"></a>W30 | Bulgaria Adventure: The Enterprise Arc | [#89](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/89) | — | [`d8d8821`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/d8d8821e6d8ae8965bedf9cea45d65036dbd2c66) |
| <a id="w31"></a>W31 | Save Migration | [#92](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/92) | — | [`588567d`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/588567d2d4ff84f7b38a904b62c586b315122f07) |
| <a id="w32"></a>W32 | Simulation Kind: State Types | [#94](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/94) | — | [`fc1b29b`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/fc1b29b06a034ece06eab2735cdeb263cf9d5368) |
| <a id="w33"></a>W33 | Simulation Kind: Actor State | [#95](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/95) | — | [`2f0b7ea`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/2f0b7ea3a3079d7ba38b5c97f5a7a1713ae59cc0) |
| <a id="w34"></a>W34 | Simulation Kind: Content Definition Types | [#96](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/96) | — | [`9f157cb`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/9f157cbdb768863601e4e462b7ce291b3d4db5de) |
| <a id="w35"></a>W35 | Simulation Kind: Resolution and Systems | [#97](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/97) | — | [`f1d7a21`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/f1d7a21cc2cd1bc29d777c9ebf11086cdd722fb6) |
| <a id="w36"></a>W36 | Simulation Kind: State, Variables, and the Plan | [#98](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/98) | — | [`4c80b05`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/4c80b054e344576504af40affe3d27d17c957ff3) |
| <a id="w37"></a>W37 | Simulation Kind: The Week | [#99](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/99) | — | [`0815702`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/08157023d778a792fab225f3a827b0d3d63922e7) |
| <a id="w38"></a>W38 | Simulation Kind: Content-Definition Types | [#100](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/100) | — | [`bdd07d6`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/bdd07d6ba14a08cc10ed01847c384c144641468c) |
| <a id="w39"></a>W39 | Simulation Kind: Wiring the "Stable Life" Vertical Slice | [#101](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/101) | — | [`1206daf`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/1206dafcbaf1556bba56e4b12ab27a58c3b45d0b) |
| <a id="w40"></a>W40 | Simulation Kind: The "Stable Life" Scenario, Validation, and Corpus | [#102](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/102) | — | [`9fdf77c`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/9fdf77c63773ea0bc0ffc288fbba0995ee04c3ff) |
| <a id="w41"></a>W41 | Engine Consumer Boundary | [#108](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/108) | — | [`db9c62a`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/db9c62aec509ed083179a73ae2ec49b1b53d3d26) |
| <a id="w42"></a>W42 | World-Graph Runtime State Contract | [#116](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/116) | — | [`5f5f8f5`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/5f5f8f542f619e70b2a15d8952998e48d12766d1) |
| <a id="w43"></a>W43 | World-Graph Content Definition Contract | [#119](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/119), [#121](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/121) | — | [`4ab8b0a`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/4ab8b0a73928a3320491c79afbd58837ca9e647a) |
| <a id="w44"></a>W44 | World-Graph Resolution Contract | [#120](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/120) | — | [`5eca57b`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/5eca57b9dc50b939fe55d7ef7a06edac9f38c346) |
| <a id="w45"></a>W45 | World-Graph Kind Skeleton and Immediate Actions | [#125](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/125) | — | [`c6662bb`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/c6662bb6b638e70348a133f8c028b2e18f26963c) |
| <a id="w46"></a>W46 | World-Graph Deterministic Tick Pipeline | [#128](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/128) | — | [`6301a49`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/6301a497cc956c4e47df584c7b0b9d3c0455b71c) |
| <a id="w47"></a>W47 | World-Graph MVP Vertical Slice | [#131](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/131) | — | [`2390750`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/23907505b64042b9dbc744ba4edac0c53122c673) |
| <a id="w48"></a>W48 | Preview/Client Parity | [#133](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/133) | — | [`c81227d`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/c81227dca661e028cd8b50ab7fbcffe9be09c2f6) |
| <a id="w49"></a>W49 | World-Graph Validation, Scenario and Replay Guard | [#134](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/134), [#138](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/138) | — | [`6e3d38e`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/6e3d38e77d0e34686dc4e0956b2ff01da9b8af3d) |
| <a id="w50"></a>W50 | Simulation Kind: Projection and Client Parity | [#166](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/166) | W50.1–W50.8 | [`bb97138`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/bb971389a7fa888d1937d8390b2a24872dbbf0d9) |
| <a id="w51"></a>W51 | Simulation Kind: Derived Values, Modifiers, and Effects | [#194](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/194), [#204](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/204) | W51.1–W51.6 | [`6b573d3`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/6b573d314bde4ce5c8466da49457a44f7b63bca5) |
| <a id="w52"></a>W52 | Simulation Kind: The Scenario Campaign and Full Validation | [#227](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/227) | W52.1–W52.6 | [`a9b7307`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/a9b73078a0db1e69f9351a3c305fc9a25a2bdf96) |
| <a id="w53"></a>W53 | Simulation Kind: Employment and Income | [#228](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/228) | W53.1–W53.6 | [`4034606`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/403460677a6f3f4c4e5644e69f8a7040c07a1e92) |
| <a id="w54"></a>W54 | Simulation Kind: Education and Skills | [#230](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/230) | W54.1–W54.6 | [`bd163f9`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/bd163f91c58412013084c3829306a63d0d346f5d) |
| <a id="w55"></a>W55 | Simulation Kind: Housing, Debt, and Reconciliation | [#232](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/232) | W55.1–W55.6 | [`1e63ce5`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/1e63ce57e924724399f6077ced701fbef876ccd2) |
| <a id="w56"></a>W56 | Simulation Kind: Possessions, Places, and People | [#236](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/236) | W56.1–W56.6 | [`e20cfdb`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/e20cfdbd5318ed08ea333695ba927de7cee26136) |
| <a id="w57"></a>W57 | Simulation Kind: Events, Opportunities, Headlines, and Achievements | [#265](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/265) | W57.1–W57.7 | [`9d69704`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/9d69704dc45197fab7632aebc6654d16050d221d) |
| <a id="w58"></a>W58 | Content Pack Resolution and Content Identity | [#238](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/238) | W58.1–W58.8 | [`1dda794`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/1dda794480d671c4ae59f177e1304a6d719dd952) |
| <a id="w59"></a>W59 | Experiment Gates and the `ExperimentSource` Port | [#239](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/239) | W59.1–W59.6 | [`fffe42e`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/fffe42e79641b1ad9994eb7ca2bad9a8d77e2606) |
| <a id="w60"></a>W60 | A Second Locale, End to End | [#240](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/240) | W60.1–W60.5 | [`214a6cc`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/214a6cc7f51b19893299654060c8f53c1df081a3) |
| <a id="w61"></a>W61 | Public Playable Web Demo | [#183](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/183), [#184](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/184) | W61.1–W61.10 | [`cd75c37`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/cd75c3783bd8afd75cacae6a699e6ae4906f2488) |
| <a id="w62"></a>W62 | Platform Static Host Image | [#264](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/264) | W62.1–W62.9 | [`6013c69`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/6013c69fe0174374bd1182aa66c46cc3a70a224b) |
| <a id="w63"></a>W63 | Absurd Game Interface | [#188](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/188), [#190](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/190) | W63.1–W63.10 | [`a94da4b`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/a94da4bf5eb5bdbd108c4e9b64abb6f1322592a3) |
| <a id="w64"></a>W64 | Replayable Story Campaign Expansion | [#189](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/189), [#191](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/191) | W64.1–W64.13 | [`c1db016`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/c1db0160acb047a70fb93612d7951256e2d58fe8) |
| <a id="w65"></a>W65 | Browser Test Harness for the Site | [#201](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/201) | W65.1–W65.8 | [`8e9378d`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/8e9378d82c52f692b3ce6acae798137f289f6bab) |
| <a id="w66"></a>W66 | The Play Surface on a Phone | [#205](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/205) | W66.1–W66.12 | [`a115098`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/a115098a131b3d5a511048bfc27391325d937c9b) |
| <a id="w67"></a>W67 | Restore the Story-Graph Regression Evidence | [#261](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/261) | W67.1–W67.7 | [`ce90041`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/ce900416b948ed268b236f67584066878f778acc) |
| <a id="w68"></a>W68 | Make the Browser Save Adapter Actually Restore | Cancelled — [#271](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/271) | W68.1–W68.7 | — |
| <a id="w69"></a>W69 | Consume the Reusable Landing-Page Package | [#272](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/272) | W69.1–W69.8 | [`38b7c34`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/38b7c34eaddf2c35d8fbbaa7c5d8e3da30451e6d) |
| <a id="w70"></a>W70 | Gate `/play/`'s Startup Request Surface | Cancelled — [#271](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/271) | W70.1–W70.6 | — |
| <a id="w71"></a>W71 | The Bulgaria Culture Pack: Mechanism and Voice | [#314](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/314) | W71.1–W71.6 | [`f0d1fee`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/f0d1fee3ef28b4d4eab3bd9033795cf7de8cd6d9) |
| <a id="w72"></a>W72 | The Bulgaria Culture Pack: The Full Setting | [#317](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/317) | W72.1–W72.5 | [`66075df`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/66075df095bc61d3cb9528ce0caaabdf11cdd547) |
| <a id="w73"></a>W73 | Tier 3 Validation as an Author-Facing Check | [#319](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/319) | W73.1–W73.6 | [`1bdb5b6`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/1bdb5b6a40e56fe70ba8faebd3f1e7b33b23ddf5) |
| <a id="w74"></a>W74 | Campaign Content Ownership: The Authoring Seam | [#298](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/298), [#299](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/299), [#332](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/332) | W74.1–W74.8 | [`cbbe0cd`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/cbbe0cde444788050e0a9def90b7fd9bf450b607) |
| <a id="w74a"></a>W74a | The Bureaucracy Fixture, Frozen Byte-for-Byte | [#333](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/333) | W74a.1–W74a.5 | [`7cb09a0`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/7cb09a07a51514deef178b4273481d8a34dd8e74) |
| <a id="w74b"></a>W74b | Retire the Engine's Own Play Surface | [#335](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/335) | W74b.1–W74b.6 | [`5c26ab0`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/5c26ab0530b4746b69938735c8c80710feebb7ff) |
| <a id="w74c"></a>W74c | The Breaking Ownership Release | [#336](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/336) | W74c.1–W74c.7 | [`3fee866`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/3fee866fbaac51b90b9f7a297f320f1062a71456) |
| <a id="w75"></a>W75 | Classified Persistence Conflicts | [#311](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/311) | W75.1–W75.7 | [`6f5adb4`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/6f5adb47531fb1929d0e03c98b573cf3abb7fe0c) |
| <a id="w76"></a>W76 | A Folded Registry Keeps Its Resolution | [#337](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/337) | W76.1–W76.10 | [`b1cd9be`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/b1cd9bed82fb32daf31707d144d84f8e2164066a) |
| <a id="w77"></a>W77 | Tier 1 and Tier 2 as an Author-Facing Check | [#338](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/338) | W77.1–W77.7 | [`6dd7b4f`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/6dd7b4f4453b5856a3f9e43e5a52931921b63dd6) |
| <a id="w78"></a>W78 | Localization Coverage and String Extraction | [#340](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/340) | W78.1–W78.6 | [`77e35c7`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/77e35c7761864a2b05585dd6b282d2b4c89b5b65) |
| <a id="w79"></a>W79 | What Changed Between Two Resolutions | [#342](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/342) | W79.1–W79.6 | [`b6f8bb2`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/b6f8bb288452b804022f070026f84d13f6b4a98f) |
| <a id="w80"></a>W80 | Seeing a Story Graph | [#343](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/343) | W80.1–W80.6 | [`1ba588e`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/1ba588e30eb0140a02754f804bf85125fd6c16d9) |
| <a id="w81"></a>W81 | Construction Finishes What `build` Starts | [#345](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/345) | W81.1–W81.10 | [`b589b6c`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/b589b6c58f5c10b28dddd5579686b63c8ed7d79b) |
| <a id="w82"></a>W82 | A Kiosk That Ran Out Can Be Refilled | [#347](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/347) | W82.1–W82.8 | [`aa56f77`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/aa56f7799d3a8d311d9b8f2378c85d61a3414cf0) |
| <a id="w83"></a>W83 | Buildings Get Dirty, Wear Out, and Break | [#348](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/348) | W83.1–W83.7 | [`04c1baf`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/04c1baf19f93f740e01b54a38925e7edbabe3dcd) |
| <a id="w84"></a>W84 | Incidents That Happen On Their Own | [#360](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/360) | W84.1–W84.9 | [`8fdded3`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/8fdded3afdacf133fbdf8d23dd32d07e17082125) |
| <a id="w85"></a>W85 | The Resort Tells You What Needs Attention | [#361](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/361) | W85.1–W85.10 | [`3ea878e`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/3ea878e0d318f498646620a28f6b59f268606f10) |
| <a id="w86"></a>W86 | The Story-Graph Kind Says Why | [#362](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/362) | W86.1–W86.7 | [`450935c`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/450935cc1b0a24b09a98b5d9476890e36192a1e4) |
| <a id="w87"></a>W87 | The World-Graph Kind Says What Its Ticks Did | [#363](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/363) | W87.1–W87.7 | [`24641e0`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/24641e0e625b3d96d41c5b73640d8be9a35dd9b0) |
| <a id="w88"></a>W88 | The Simulation Kind Nobody Outside the Package Can Use | [#367](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/367) | W88.1–W88.6 | [`8115478`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/8115478aa9caefa5d53596c32f3348e6167601c0) |
| <a id="w89"></a>W89 | A Game-Length Life | [#376](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/376) | W89.1–W89.8 | [`71e7364`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/71e7364c85cb68e0115a95b9c960263dbb0ed9bb) |
| <a id="w90"></a>W90 | Canonical and Public Truth | [#377](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/377) | — | [`274fa6e`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/274fa6e492defd5634a6c35972b47a199802366d) |
| <a id="w91"></a>W91 | Reproducible Package and Release Gate | [#379](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/379) | — | [`63a0c12`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/63a0c1231f582f2b05632a11a37188e3b8fd1537) |
| <a id="w92"></a>W92 | Local and CI Gate Health | [#378](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/378) | — | [`fab72b1`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/fab72b1cd3fed40d71d80fd7144863543b2d5fcb) |
| <a id="w93"></a>W93 | World-Graph Spatial and Audit Correctness | [#398](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/398) | W93.1–W93.6 | [`f0735fc`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/f0735fc59fcfd879911771fefdeb1f41cc90f252) |
| <a id="w94"></a>W94 | Simulation Resolution Correctness | [#400](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/400) | W94.1–W94.7 | [`e103de6`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/e103de63996c6005aaae3f251e8c5267010ac72e) |
| <a id="w95"></a>W95 | Effect and Audit Semantics | [#403](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/403), [#404](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/404) | W95.1–W95.7 | [`6c1fb4f`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/6c1fb4f6c5043e912cf72e8660cb0ccef653098a) |
| <a id="w96"></a>W96 | Mechanical Regression Boundaries | [#408](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/408) | W96.1–W96.7 | [`bb62ffe`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/bb62ffe83ac920ceeb8db7ce16e6d4516f8336e7) |
| <a id="w97"></a>W97 | Immutable Projections and Shared Pipelines | [#409](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/409) | W97.1–W97.6 | [`b9ecdc2`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/b9ecdc274c0bf093dc235b4e08776bd666f6a6fe) |
| <a id="w98"></a>W98 | Catalog and Projection Completeness | [#414](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/414) | W98.1–W98.7 | [`d7ca8eb`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/d7ca8eb9886cd9cfe0b38e7780d73d18d9730c5f) |
| <a id="w99"></a>W99 | Session Lifecycle Operations | [#416](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/416) | W99.1–W99.8 | [`51ad81a`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/51ad81af88a16d84b24ce8b6e77b7e80ac575e14) |
| <a id="w100"></a>W100 | Campaign-Tunable Weekly Rules | [#419](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/419) | W100.1–W100.7 | [`3d496b3`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/3d496b3fdb8e705f31632980890f9bf42884bf77) |
| <a id="w101"></a>W101 | Projects, Businesses, and Rival Scarcity | [#421](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/421) | W101.1–W101.8 | [`b595fe2`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/b595fe2e7e7e92e9c3e62715998b2a7fe89bfa22) |
| <a id="w102"></a>W102 | Profile Chains and Simulation Save Migration | [#423](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/423) | W102.1–W102.8 | [`6e4a7bb`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/6e4a7bb855ac3559953594104d71cc7f4f304390) |
| <a id="w103"></a>W103 | Companion Contracts and Ownership Reconciliation | [#424](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/424), [#427](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/427), [#451](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/451) | W103.1–W103.8 | [`e52e7a1`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/e52e7a104311c3afa431d412f3ef8f778d402ba1) |
| <a id="w104"></a>W104 | Release 0.11 Compatibility Sweep | [#447](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/447), [#448](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/448) | W104.1–W104.7 | [`9ece598`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/9ece598028240b7541ad6fc16a1041a2fb669f48) |
| <a id="w105"></a>W105 | Documentation and Landing Publication Review | [#455](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/455) | W105.1–W105.7 | [`9439b99`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/9439b99a2c9f2d2263a0c2ce03c0b73a3b883180) |
| <a id="w106"></a>W106 | Tracker Evidence Closure | [#456](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/456) | W106.1–W106.7 | [`865f827`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/865f827b050eb92ca1894a8e89e743ae5112e41b) |
| <a id="w107"></a>W107 | 0.11 Release Candidate Verification | [#460](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/460), [#461](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/461) | W107.1–W107.7 | [`a84d9c9`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/a84d9c99824b7cc9ca4f7735961a3a4fdf7b814d) |
| <a id="w108"></a>W108 | Publish 0.11 Readiness | [#471](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/471), [#474](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/474), [#475](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/475) | W108.1–W108.6 | [`651a2a4`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/651a2a4ea87a3d8fb0dab70d0a7337d7e8b8270c) |
| <a id="w109"></a>W109 | A Uniform That Makes Its Wearer More Employable | [#478](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/478) | W109.1–W109.6 | [`a2850f4`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/a2850f40d24f516243a71055375b5937c746bbd4) |
| <a id="w110"></a>W110 | An NPC Who Already Remembers You | [#479](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/479) | W110.1–W110.4 | [`85f59c5`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/85f59c55f19c35e1841469bf607a9e150bb2b824) |
| <a id="w111"></a>W111 | Conditions That Can Ask "Do You Own One?" | [#481](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/481) | W111.1–W111.6 | [`ef8abff`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/ef8abffdf7aff049a26f20cf36cfeaa58a95c217) |
| <a id="w112"></a>W112 | A Car That Costs Money to Run | [#490](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/490) | W112.1–W112.6 | [`a431ed2`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/a431ed2c29e3a3d8f71b838b35b4a5dba8b4b9ab) |
| <a id="w113"></a>W113 | Utilities and Transport on the Weekly Bill | [#491](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/491) | W113.1–W113.7 | [`aadb482`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/aadb482a493a0e2e75b3c402370f83846243096d) |
| <a id="w114"></a>W114 | The NPCs Are Actually There | [#495](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/495) | W114.1–W114.5 | [`7d8850d`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/7d8850df21d99d6b224d38fea6b9cd720e3d3e38) |
| <a id="w115"></a>W115 | A Resort a Client Can Actually Draw | [#518](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/518) | W115.1–W115.11 | [`8e13420`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/8e13420fb16c3ee765ac209c66d2939c91b484a8) |
| <a id="w116"></a>W116 | A Campaign Cannot Ask About a Field Its Collection Lacks | [#538](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/538) | W116.1–W116.8 | [`7fc2237`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/7fc2237aa0d80df87c284409a182ff41b3eff93d) |
| <a id="w117"></a>W117 | Two Campaigns, One Lever, Different Weeks | [#542](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/542) | W117.1–W117.7 | [`19442c4`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/19442c4ae46d5842011a629a900eb3449a61e344) |
| <a id="w118"></a>W118 | The Week's Own Rules Belong to the Campaign | [#544](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/544) | W118.1–W118.7 | [`c187ee6`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/c187ee6fc655c6b2f22634a745518d48218031a2) |
| <a id="w119"></a>W119 | Every Fixed Action Price Is the Campaign's | [#548](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/548) | W119.1–W119.7 | [`5435b74`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/5435b742b52f9bcaf69455a6da7fe1e93d8ff2ac) |
| <a id="w120"></a>W120 | One Campaign Can Include Another | [#568](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/568) | W120.1–W120.10 | [`7081402`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/7081402c6dccc277b23250d44a22b022a16fd683) |

<!-- human-doc:end -->
