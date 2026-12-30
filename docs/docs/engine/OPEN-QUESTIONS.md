---
sidebar_label: Open Questions
slug: open-questions
---

# Open Questions & Known Concerns

<!-- Generated from design/90-decisions.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

**Document status:** Living register. Captures unknowns, gaps, and deferred decisions so
they are *planned, not rediscovered as bugs* — the project's working convention.

> **Scope.** A single place to see what is *not* settled. Full entries for concerns first
> surfaced here; pointers for items that already live in another doc — this register
> **indexes, it does not duplicate** (duplication is itself a drift surface).
>
> - The finalized MVP contracts: [`03-story-graph-kind.md`](03-story-graph-kind.md) ·
>   [`04-core.md`](04-core.md)
> - The task list: [`TODO.md`](TODO.md) · the MVP target: [`MVP.md`](MVP.md)

## 1. MVP-Relevant Gaps — All Resolved

Every gap that blocked the story-graph MVP has been decided and written into the
contracts. Kept here as a **decision log**: what the question was, what won, and where the
answer now lives — so a later reader finds the reasoning without re-opening the argument.

| # | The gap | Resolved as | Lives in |
|---|---|---|---|
| 1.1 | `PlayerProfile` was defined only in the simulation kind, but the MVP DoD requires cross-session achievements | A **`ProfileStore` beside the session store**. `profileId` on `CreateSessionConfig`, never on `NewGameConfig` or `GameState`; records keyed `campaignId + achievementId`; the store upserts *after* a successful action; no `profileId` → anonymous, no read or write; missing/corrupt loads empty with a warning; a failed write never rolls back the game action | [`04-core.md`](04-core.md) §7.1 · [`03`](03-story-graph-kind.md) §7 |
| 1.2 | Base reason codes had no player-facing strings | The **core ships default-English messages** under a reserved `core.reason.*` namespace. Registry merge **rejects overrides** — a campaign cannot restyle an engine-level error. Validation fails if any registered code lacks a message | [`04-core.md`](04-core.md) §12 |
| 1.3 | The authoring → registry build step was prose, not a type | A **typed source/runtime split**: `AuthoredText`, per-kind `…CampaignSource`, a pure builder returning `BuiltCampaign`. Parsing and file I/O live in an outer adapter. One locale (English) for the MVP | [`04-core.md`](04-core.md) §10.1 · [`03`](03-story-graph-kind.md) §1 |
| 1.4 | Could a campaign settle straight to an ending at turn 0? | **Valid**, and it plays. Validation emits a Tier 2 `no_reachable_choice` — warns the author without banning vignettes or single-scene fixtures | [`04-core.md`](04-core.md) §11 · [`03`](03-story-graph-kind.md) §11 |
| 1.5 | `Kind.initialState` returned a bare `KState`, so a start that settled to an ending was recorded `active` | `initialState` returns **`InitialStateResult<KState>`** — `AdvanceResult` minus `error`, since a pre-validated campaign cannot fail to start. The core takes `status` from it and never inspects `kindState` | [`04-core.md`](04-core.md) §3, §4 |
| 1.6 | `params` were written to the replay log but never handed to the kind | **`Kind.advance` receives `params`.** The story-graph kind declares none and rejects a non-empty object with `unexpected_params` — never silently ignored | [`04-core.md`](04-core.md) §3 · [`03`](03-story-graph-kind.md) §8.2 |
| 1.7 | The story-graph kind declared no reason codes, and hidden-choice rejection was undefined | Three added codes (`not_a_choice_node`, `unexpected_params`, `settle_guard_tripped`) plus base reuse. **A `showWhen`-hidden choice returns `unknown_action`** — identical to a nonexistent id, so a probing client cannot confirm a secret path exists | [`03`](03-story-graph-kind.md) §8.3 |
| 1.8 | `GameState.formatVersion` and `SaveEnvelope.saveFormatVersion` both versioned "the format" | **Both kept, distinction documented.** `Engine.serialize`/`deserialize` round-trip a bare envelope with no wrapper — the golden files compare exactly that string — so the envelope needs its own stamp | [`04-core.md`](04-core.md) §2, §10.2 |

> **Nothing MVP-blocking is currently open.** When the next gap appears, add it here as a
> full entry, and move it into this table once decided.

## 2. Deferred by Decision — Post-MVP (Indexed; Live Elsewhere)

Settled as out of MVP scope. Listed so they resurface deliberately, not by accident.

- **No customer, alternative, or monetization thesis — deferred, and now recorded as deferred
  rather than merely absent.** The brief states what the platform is, who plays it, and what it
  refuses to do; it says nothing about who would buy it, what they would otherwise use, or how it
  would earn. That silence is deliberate, not an oversight. This repository ships a deterministic
  engine, its specifications, and its authoring tools; the commercial layer is a different
  repository —
  [SubZeroDev.Platform](https://github.com/The-Running-Dev/SubZeroDev.Platform), the deferred
  hosting / NEaaS layer. Stating a monetization thesis here would put product strategy in the
  document that owns *engine* scope, and every reader of the non-goals would then have to work out
  which of the two they bind. **Owner:** the repository owner
  ([@The-Running-Dev](https://github.com/The-Running-Dev)); this is a product decision, and no
  specification pass settles it on their behalf. **Revisit when** Platform work actually starts —
  the first point at which a named customer, a named alternative, and a price have somewhere to
  live that is not this repository.
- **Package visibility, decided: public.** `src/engine/package.json` carries no `"private"`
  field and publishes to `npm.pkg.github.com`; [Engine Package](/docs/guide/engine-package)
  states the choice is deliberate. `plans/39-world-graph-kind-programme.md` and
  `plans/40-w41-engine-consumer-boundary.md` both specified private GitHub Packages at the
  time they were written and are annotated in place ("What shipped did not honour this") —
  left as historical record of the original plan rather than rewritten, since a plan
  document records intent at the time, not current fact. This is the final answer;
  [issue #302](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/302) tracked
  deciding it and is closed by this entry.
- **The no-engine-API browser smoke — retired, not reassigned.** `design/15-platform-static-host.md`
  §6 and `13-playable-web-demo.md` §6 named a browser production smoke proving `/play/` made no
  engine API request and no request outside the same-origin `campaigns/` files; W69 removed the
  route and the smoke together, leaving open whether the property moved to a replacement owner
  (`10-design.md` §6, *CI, Publication, and Deployment Boundary*, mirroring §4's disposition for
  the Node-only-import property) or retired outright. It retires: §4's property survived because
  it is still true of the package [SubZeroDev.Adventures](https://github.com/The-Running-Dev/SubZeroDev.Adventures)
  bundles, and that repository's `scripts/verify-build.mjs` asserts it there. This property is not
  still true anywhere — Adventures is deliberately a hosted Fastify API with Postgres persistence
  and accounts, the opposite of "no backend, no engine API, same-origin files only." There is no
  surviving host to assert it over, so no replacement check is created.
  [Issue #273](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/273) tracked
  deciding it and is closed by this entry.
- **Provisional simulation numbers** — drift rates, scenario economics, `demandBand`
  thresholds, housing-quality formula. **Balancing them is the game's work, not the
  engine's** (`20-contract.md`'s *Reused, not re-derived*; [12 §15](world-graph-kind/15-validation.md#15-validation)).
  What the engine owes is the levers: need drift, the late fee, the eviction ladder,
  performance drift and every action's time cost and restore amount are still `const`s no
  campaign can reach ([TODO.md](TODO.md) P3). Tracked as
  [issue #524](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/524), which
  supersedes [issue #267](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/267).
  **Levers resolved by W117–W119
  ([PR #542](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/542),
  [#544](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/544),
  [#548](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/548)), recorded
  2026-11-29.** Every number named above is now an optional campaign field
  (`20-contract.md`, simulation §7.14, *Remaining Campaign Physics*), and #524 closed as
  completed. What stays open is the balancing itself, which is the game's, and one engine
  gap the levers did not cover: `economy.sectorDemand` is initialised empty and no system
  writes it, so the projection's demand bands never move.
  Two of the four have no running input at all: the housing-quality formula is contracted
  and never computed, and `sectorDemand` never moves (`design/90-decisions.md`, the 2026-09-27
  `/align` entry on #267).
- **`end_week`'s `plan_empty` gate — resolved by W100, closed as done.** W100
  ([PR #419](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/419)) added
  `SimulationCampaign.emptyPlanPolicy` (§7.11). While it is `"forbid"` and the plan holds no
  action, `availableActions` reports `end_week` unavailable
  (`src/engine/src/kinds/simulation/available.ts`) and `end_week` is rejected with
  `plan_empty`, state unchanged (`src/engine/src/kinds/simulation/advance.ts`). An absent policy
  keeps the 0.10 behaviour. The entry as it stood before W100, kept as history: *declared but
  not wired — W50.4.* §10 names
  `plan_empty` for "`end_week` with nothing planned, where the campaign forbids it," and
  `availableActions` (`src/engine/src/kinds/simulation/available.ts`) always returns
  `end_week` with `available: true`. `SimulationCampaign` declares no toggle to condition a
  disablement branch on, and `stable-life` never forbids an empty plan, so wiring the gate
  now would be dead code exercised by no scenario. **Revisit when** a campaign actually
  needs to forbid an empty-plan `end_week` — the natural home is a new
  `SimulationCampaign`/`ScenarioDefinition` field, decided against that concrete need.
- **`packages/` vs `src/engine/` naming, and companion delivery — decided for W41.** The
  simulation docs (`games/05-text-client.md` header, `games/04` §20) describe an
  aspirational `packages/` monorepo; the built package is `src/engine/`
  ([Engine Package](/docs/guide/engine-package)). Keep the built layout. W41 in
  [`plans/39`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/plans/39-world-graph-kind-programme.md)
  makes it a private GitHub Packages npm artefact named
  `@the-running-dev/game-engine`, with one root export, declarations, exact semver
  consumption and a packed-tarball consumer smoke test. A sibling `file:` link is allowed
  only as local convenience, never CI or release evidence; Git dependencies are rejected
  because they expose repository layout and build side effects as the delivery contract.
  **Revisit when** a second independently versioned package actually exists and makes a
  monorepo/workspace layout useful rather than aspirational.
- **`packVersion` is duplicated per pack file, not shared engine code.** The 2026-08-18 W71
  decision above makes a pack's `version` a content digest rather than a hand-written number,
  but the function that computes it (`packVersion` in
  `src/engine/src/campaigns/stable-life-packs.ts`) is local and unexported — each pack file
  must call its own copy, and `ContentPack.version` stays a plain `string` the type system
  does not check (`10-design.md` §6). The guarantee the decision was meant to
  make self-enforcing is currently enforced by convention again, one level down. W79's
  `campaignContentDigest` (`src/engine/scripts/diff-resolution.ts`) is now a second,
  independent copy of the same idea — a canonical digest over a campaign's content fields
  excluding the ones stamped after the fact — with its own field list (it excludes
  `campaign.version`, which `packVersion` includes, since W79 diffs already-resolved
  campaigns whose `version` is the resolution stamp itself). **Revisit when** a second pack
  is authored outside `stable-life-packs.ts` — that is the concrete case for promoting
  `packVersion` to an exported engine helper that both call, rather than doing it
  speculatively ahead of a second caller.
- **`history` in the simulation kind's state** — the upstream model carries
  `history: HistoryEntry[]`, a narrative record of what happened. That overlaps
  `StateChange[]`, which `advance` already returns (04 §12), and the event stream
  ([`05-observability.md`](05-observability.md)). Three records of the same events is the
  duplication rule [`10-simulation-kind.md`](10-simulation-kind.md) §2 exists to prevent, so
  `history` is **not adopted** until it is established what it holds that `StateChange` does
  not — most likely player-facing narrative framing, which would make it a projection
  concern rather than state. **Revisit when** the simulation kind's field detail is ported
  (10 §15). The same question arises for `world-graph`, which declines `history`
  on identical grounds ([`12-world-graph-kind.md`](12-world-graph-kind.md)
  §3) — resolve both together or not at all.
- **`world-graph`'s three evaluated-but-unstored guest opinions.** The game design has guests
  evaluate ten factors; `GuestOpinions` ([`12-world-graph-kind.md`](12-world-graph-kind.md)
  §3.2) stores **seven**. *Staff behaviour*, *accessibility* and *noise* are treated as
  evaluation inputs the utility model reads from world state at decision time (§3.3), not as
  impressions a guest carries between decisions — a guest can weigh noise without storing a
  `noise` opinion. **Revisit when** W44's utility model names a system that *writes* one of
  the three between ticks. That is the condition that would make it state; until one exists,
  a field no system writes, no reason code reads and no projection carries is not state, and
  adding it to `serialize()` output is how the `rng` and `totalTimeCost` defects happened.
  **Resolved by W43/W44 ([PR #119](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/119),
  [#120](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/120)), closed as done
  2026-11-29.** The fixed seven-opinion premise is gone: guest opinions are a content-declared
  record (`20-contract.md`, world-graph decision 3, *Guest meters are content-declared
  records*), and the same decision now holds this entry's rule as contract — staff behaviour,
  accessibility and noise stay decision-time inputs, and only a meter a system carries across
  ticks earns a key.
  The same test retires the condition vocabulary (drunkenness, sunburn, confusion and the
  rest) to content: each is an evaluation input or a within-batch transient.
- **`ticksPerDay`'s value is Sun Trap's, and only its value.** The "today" accumulator
  boundary is `floor(tick / ticksPerDay)` (§3.3), a pure function of `tick` and campaign
  data, so the rule needed no answer from the game. **Revisit when** the companion confirms
  the number — which changes balance and no contract. Two other gates once filed here as
  blocking are settled in the contract itself: rotation declares all four values and Tier 1
  narrows it, and `Building.entrances` left runtime state as a derived value, leaving only
  the *authored offset shape* open — and that is W43's, where a `BuildingDefinition` exists
  to hold it.
- **`ChainScope`'s `"profile"` value has nowhere to persist — closed by W102's contract gate.**
  A `"profile"`-scoped event chain (10 §2.2) must survive the game it started in, and
  `PlayerProfile` had no field for kind-declared data. It has one now:
  `PlayerProfile.kindData` (04 §7.1), a core-opaque slice per kind, written through the same
  mirror the achievement and terminal upserts use and read back at `createSession` through
  `NewGameConfig.kindProfileData`. Found while porting `WorldState` (10 §2.2, the field-detail
  port `plans/36-simulation-kind-programme.md` proposed as W27 and cut as **W32**); tracked as
  [issue #268](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/268), which the
  four W102 gate entries below close. **What did not close** is the next item.
- **Cumulative weeks played across every game under one profile.** 10 §2.2 described a
  `"profile"`-scoped chain as advancing on this, and the shape W102 gave it records
  `furthestStep` only. The aggregate has no formulation that is at once idempotent (which
  `Kind.profileData.fold` requires), bounded (which §7.1's 65 536-byte slice cap requires), and
  correct under two live sessions sharing one `profileId` (which §7's second lock domain exists
  because hosts allow): a sum fails the first, per-game keying fails the second, and a
  settle-on-game-change counter fails the third. **Revisit when** a campaign actually wants a
  chain that paces on elapsed play rather than on progress — until one does, the decision about
  which of the three properties to give up has no evidence to be made on. Carried in
  `20-contract.md`'s own `## Unresolved` section, which is the checkable copy.
- **The hosted MCP contract's W48 mirror — resolved, moved rather than edited in place.**
  [Issue #269](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/269) tracked
  SubZeroDev.Platform's `docs/docs/mcp-tool-contract.md` lagging the engine's tenth operation,
  `preview_action`. Platform's own S2.11 retired that copy rather than editing it: the table now
  lives in `SubZeroDev.ServiceContract`'s `mcp-tool-contract.md`
  ([`5d3fb8e`](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/blob/5d3fb8e6ebeb8fb6200e36ebc61df107ad355ce7/mcp-tool-contract.md),
  package `0.6.0`), which documents all thirteen `SessionStore` operations with `preview_action`
  named as the tenth. Platform's hosted surface
  (`workloads/game-service/src/mcp-surface.ts` @
  [`665103a`](https://github.com/The-Running-Dev/SubZeroDev.Platform/blob/665103a3cdd182b1bc248c5aa08d2202fb6ac041/workloads/game-service/src/mcp-surface.ts))
  builds its tool table from `contract.operations` at runtime instead of a hand-maintained list,
  so there is no longer a Platform-side row set that can independently lag. Closed as resolved.
- **A shared simulation substrate for tick-driven kinds — resolved by W97, closed as done.**
  [Issue #270](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/270) asked for a
  `SystemPipeline` once `simulation` and `world-graph` both existed. W97
  ([PR #409](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/409)) had already
  built the part that is shared: the contract's §20 ordered system runner, which both kinds now
  run on, held against the replay corpus. Per-system stream keying and derived entity ids were
  not extracted, because unifying either would change one kind's replay output. The full
  reasoning and the revisit trigger, a third tick-driven kind, are in the 2026-10-03 entry
  below.
- **Third-party kinds, and the sandbox they would require** — architecture §1 **N2**
  rejected downloadable code kinds as a security and reproducibility hazard, and
  [`06-extensibility.md`](06-extensibility.md) §7 leaves that standing. It is a rejected
  *mechanism*, not a closed question: a WASM host with a deterministic ABI — no clock, no
  ambient float nondeterminism, fuel-metered — could satisfy 06 §2's rule. **Revisit when**
  there is a concrete demand for kinds the engine team did not write; the conventions in
  06 §8 are chosen so that revisiting costs no rework.
- **Observability beyond the event channel** — the OpenTelemetry exporter, sampling, and
  inbound trace-context propagation; metrics as a channel separate from events; per-kind
  log-level configuration; author-facing presentation of `kind.story-graph.*` events. The
  event contract itself is MVP scope and specified; these four are deliberately not
  ([`05-observability.md`](05-observability.md) §13). The first belongs with the hosting
  layer, which is itself deferred (MVP §4).
- **Doc-tree numbering merge — closed.** The engine specs and the game specs both start at
  `01-`, which was a live problem only while they shared one tree. They no longer do
  ([`02-architecture.md`](02-architecture.md) §12: separate repositories, separate
  Docusaurus sites, `games/…` citations are prose provenance rather than links). Confirmed
  nothing depends on a merged numbering: the engine specs never link into `games/…` as a
  route, and both of `docs/`'s link checks are `'throw'` (`docs/docs/guide/documentation-site.md`, *Two link checks, overlapping in the middle*), so
  a real cross-repo link would already have failed the build if one existed. There is no
  merged numbering to collide, and none is coming — closing rather than leaving open.
- **`SessionHost` / `createSessionLayer` — closed, resolved exactly as this entry predicted.**
  The open question was that [`06-extensibility.md`](06-extensibility.md) §4 specified
  `createSessionLayer(host: SessionHost): SessionStore` over a `SessionHost` whose `sessions`
  field was itself typed `SessionStore` — which only reconciled if `sessions` meant a
  lower-level, storage-only port that the root wraps with stamping (05 §6.1) and
  profile-upsert (04 §7.1), a port `04-core.md` never named. That is now the built shape:
  `SessionPersistence` (04 §7.2) is the storage-only port, `SessionHost` carries it alongside
  `registry`, `clock` and `recordSink`, and `createSessionLayer` composes the core-owned store
  around it. **The deferral's trigger was wrong and worth remembering.** This entry said
  *revisit when a second `SessionStore` implementation is needed*; a second implementation was
  never wanted, and what forced the root was a host needing **durable records under the same
  store** — browser `localStorage` for W61's checkpoints. "Wait for a second instance of X"
  fails when the real demand is for a seam one level below X.
- **Enterprise's climax scene was already spent — resolved by building it (W30).**
  `games/bulgaria-adventure.md`'s arc table assigned `games/bulgaria.md`'s "Ultimate Bulgarian
  Reward" scene, and by extension its achievement, to Enterprise — but `bulgaria-bureaucracy.ts`
  had already consumed both verbatim as its own ending (`endingId: "ultimate_reward"`,
  achievement `it_builds_character`), a real W15 authoring decision the design doc never caught
  up to. Decided rather than deferred further: Enterprise gets **new** climax content (a
  `debt_cents` running stat replacing the accumulation half of the named exercise, one shared
  ending rather than a branch) and **no achievement** — the game's own Definition of Done needs
  only "at least one" across the whole game, already satisfied by Bureaucracy's, so Enterprise
  doesn't need its own to close the game's content requirement. Design proposed for sign-off
  before implementation, given inventing narrative content the source material doesn't supply
  is a bigger step than transcribing existing scenes. **Open remainder**: `games/bulgaria-
  adventure.md` itself still assigns "Ultimate Reward" and the achievement to Enterprise —
  that document lives in the companion `SubZeroDev.GameOfLife` repository, so correcting it is
  a follow-up there, same treatment as the Return finding below.
- **"Return seeds variables the other arcs read" isn't mechanically achievable — confirmed
  by building it (W28).** `games/bulgaria-adventure.md` says this of the Return arc, but every
  arc is built as its own standalone `Campaign` (confirmed by how Bureaucracy, Driving, and
  now Return are all wired: a self-contained `id`, its own `startNodeId`, no shared session).
  `story-graph`'s `Campaign` has no mechanism for one campaign's `kindState` to be read by
  another's — sessions are per-campaign (04 §7). `bulgaria-return.ts` was built standalone, with
  no variables at all, confirming the narrative-only reading rather than assuming it. **Open
  remainder**: `games/bulgaria-adventure.md` itself still claims the seeding property — that
  document lives in the companion `SubZeroDev.GameOfLife` repository, so correcting it is a
  follow-up there, out of scope for this repo. Nothing here blocks on it: arc build order was
  already safe regardless, and that has now been exercised three times over.
- **The replay-corpus test harness assuming one campaign per corpus directory — closed,
  resolved by prefix-filtering.** Filed after W22 built `bulgaria-bureaucracy.replay.test.ts`'s
  generic `readdirSync` scan of `fixtures/replay/` against only the Bureaucracy campaign's
  registry, before a second campaign existed to expose it. W40 hit exactly the predicted
  collision and fixed it by prefix-filtering both suites (`bureaucracy-`/`stable-life-`); W49
  and W67 followed the same per-kind prefix-filtering pattern rather than reopening the
  shared-vs-per-campaign design question. Tracked and closed `not_planned` as
  [issue #303](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/303) — the
  friction this entry named is resolved in practice, not merely worked around.

### Found by the first downstream host — SubZeroDev.Adventures

[SubZeroDev.Adventures](https://github.com/The-Running-Dev/SubZeroDev.Adventures) is the play
surface extracted from `/play/` ([`13-playable-web-demo.md`](13-playable-web-demo.md),
*Succeeded by SubZeroDev.Adventures*). It consumes this engine as a pinned submodule across a
repository boundary and adds a hosted API, Postgres persistence, and accounts. That makes it
the **first host to implement the ports against something other than a browser tab**, and eight
findings are what that exercise produced. They are recorded together because their shared
provenance is the evidence: each one is a place the contract held up in one host and bent in the
second.

**None of these was found by review.** They were found by building. That is worth stating,
because the standing bar in this register — *one built instance is not a pattern* — cuts both
ways: several of these clear it now, for the first time.

**Seven of the eight are issues, not bullets here.** This register indexes, it does not
duplicate, and each issue carries the *Done when* that a bullet had nowhere to put — so the
issue is the authority for those seven, not this section:

| Issue | Finding |
|---|---|
| [#276](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/276) | `SaveRecordStore.delete` has no caller anywhere — resolved by W99 (#416): `SessionStore.deleteSave` |
| [#277](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/277) | No per-player save query, and two hosts have now invented one — resolved by W99 (#416): `SessionStore.listSaves` |
| [#278](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/278) | `VisibleStat` omits the declared range, so clients read `Campaign.content` to get it — resolved by W98 (#414): gates 2 and 3 below |
| [#279](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/279) | `listCampaigns()` is synchronous, so no remote store can implement it — resolved by W98 (#414): gate 1 below |
| [#280](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/280) | Reproducing a stored session's blob requires pinning `IdSource.newGameId` — resolved by W99 (#416): `20-contract.md` §7.4, *Reproducing a stored session from its log* |
| [#281](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/281) | `SessionStore` has no concept of a caller, so authorization lives outside it — resolved by W99 (#415): `20-contract.md` §7.4, *Authorization is host-owned, and `SessionStore` stays caller-agnostic*, with its reopening trigger |
| [#282](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/282) | `Kind.outcome` has no shape a host can read generically — resolved by W98 (#414): gate 4 below, `20-contract.md` §3.2, *`KindOutcome` — Terminal Identity a Host Can Read*; win/loss disposition deliberately left off the base |

The eighth is kept in full because it is the only one that arrived with a working
implementation, and the caution attached to it is what a reader needs *before* copying that
implementation:

- **Session forking is built, and it bypasses the store.** Adventures replays a stored action
  log to an arbitrary `atSeq` and writes a new `StoredSessionRecord` straight to persistence,
  because no store operation covers it. This is
  [issue #266](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/266) with a
  working reference implementation — and a caution, since writing through the persistence port
  rather than the store leaves the store's in-memory session cache unaware of the new session.
  **Resolved by W99 ([PR #416](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/416)),
  closed as done 2026-11-29.** `SessionStore.branchSession` (`20-contract.md` §7.4) is the store
  operation that was missing, so a fork goes through the store and its cache; #266 closed as
  completed.

One further item **was** a standing cross-repository hazard rather than an engine defect, and is
now resolved: **Adventures depended on `fromPortable` and the `Portable*` types** while
`src/engine/src/index.ts` marked them `// SPIKE: … not a contract export`, so a submodule bump
could legitimately break the downstream host. `6991e37` (0.6.0) graduated the format: that same
line now reads *"A real contract export"*, no `SPIKE` marker survives anywhere under
`src/engine/src/`, and §19 of `20-contract.md` states the surface. The dependency is sanctioned,
so the hazard is gone — kept rather than deleted because the fact that it was once unsanctioned
and was deliberately regularised is the reasoning a later reader of
[issue #285](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/285) will want. That
issue's premise no longer holds, and it was closed as not planned on 2026-08-14.

**`incidents[].onStart`'s building-meter rule — closed by W84, not W47.** After W83, every
other effect list was accounted for: `products[].effects` and a building's `operation.effects`
defer as `service`, `scheduledChanges` and `policies[].whileActive` as `policy`, a
staff-resolved `onResolve` as `staff`, and a `wear` delta on `objectives.onCompleted`,
`failures.onTriggered`, or a duration-bearing `onResolve` is rejected (§9.2). `onStart` was
neither, and nothing misbehaved only because no system applied it yet — it was declared,
shape-validated, and dead. This entry named W47 as the unit that would make it live and own
the choice; the incidents family that actually did so is **W84**, and it resolved the
question this entry left open. `tick/pipeline.ts` calls `applyWorldEffects` on
`incidentDefinition.onStart` from exactly one site — system 16/17's roll, after system 14 has
already closed its broken-transition check for the tick — and `validate.ts`'s
`forbidUndeferrableWearDelta(entry.onStart, …)` extends the §9.2 rejection to it, with the
comment recording why: "onStart only ever runs from system 16's roll, always after system 14
closed its broken-transition check for the tick, so a wear delta there can never be seen
(W84)." No `start_incident` call site in systems 1 or 4 applies `onStart`, so the
legitimate-deferral reading was not the one built. The contract's own MVP worked example
(§13's litter incident) puts a `cleanliness` delta in `onStart`, not a `wear` one, so the
wear-only rule does not contradict it.

**Nothing checks *emitted → registered* for `StateChange.reason`, and it has now failed twice.**
`20-contract.md` §13 says so in its own words — a reason threaded through `EffectContext` is not
visible at any call site that also names a `visible` flag, so the usual audit (scan for `reason:`
beside `visible: true`) finds the direct codes and none of the indirect ones. That gap let five
world-graph codes go unregistered through three units and one reconciliation pass. W83's
`building_broken` was the second occurrence: it shipped as an eleventh `visible: true` audit code
against a table stating there were ten, with all six required checks green, and was caught by code
review rather than by any gate. The fix is a test that fails when a reason recorded with
`visible: true` is missing from the contract's audit table; it was scoped out of W83's review pass
as its own unit, because parsing a markdown table from a test is a new kind of coupling and wants
deciding on its own. Until it exists, the tables are kept correct by hand and this is the note
saying that is a manual control, not an enforced one.
**Partly resolved by W96.4 ([PR #408](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/408)),
recorded 2026-11-29.** `src/engine/src/campaigns/reasonCompletenessGuard.test.ts` replays every
kind's committed corpus and fails when a produced reason — indirect `EffectContext` ones
included — is missing from `kind.reasonCodes ∪ BASE_REASON_CODES`. So *emitted → registered in
code* is now enforced, as far as the corpus reaches. *Registered → the contract's audit table* is
still the manual control this entry describes: no test reads `20-contract.md`.

**A deferred building-meter effect was marked `applied` before system 14 composed/clamped
it — closed by W95, not left as accepted.** `effects.ts`'s deferred branch still sets
`applied[index] = true` as soon as the local per-source delta is nonzero, not once the
final composed value actually differs from `previous` — unlike the non-deferred and
`guestMeters` branches, which wait for the clamped outcome — so `.applied` itself remains
technically premature for a deferred effect. Filed as
[issue #349](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/349), which
recorded three ways out: leave it; stop marking deferred meters applied at all (trades
over-reporting for under-reporting, not obviously better); or move the event emission into
system 14 alongside the composition. W95 took the third, narrower than first scoped: rather
than touching the shared `applyWorldEffects` interpreter seam across all six call sites, it
moved only the one thing that actually read `.applied` for a `building_meter_delta` effect —
`scenario` (system 1) now skips emitting for that kind entirely, and `cleanlinessWear`
(system 14) emits `kind.world-graph.scenario.effect.applied` itself, once, only when a
policy-sourced contribution's building/meter pair actually changed after the single clamp.
`effects.ts`'s `applied[index]` value for a deferred effect is therefore still not
meaningful on its own — it is only correct once combined with the caller no longer trusting
it for this kind. Revisit if a future caller reads `.applied` for a deferred
`building_meter_delta` directly, since it would reintroduce the same premature signal.

**`relationships` (`endOfWeek.ts`) — no longer a stub; resolved by W100, closed as done.**
W100 ([PR #419](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/419)) specified
the weekly rule as `SimulationCampaign.relationshipDrift` (§7.11), and `relationships` now
applies each configured rule to the player's relationships and to every agent's, emitting
`relationship_drift` (`src/engine/src/kinds/simulation/endOfWeek.ts`, tested in
`endOfWeek.test.ts`). **W89's exclusion still holds, for a different reason:** the
long-horizon campaign configures no `relationshipDrift`, so the system returns without a
change in both long runs. The exclusion is now a property of that campaign, not of the
contract. Revisit it if the long-horizon campaign gains a drift rule. The entry as it stood
before W100, kept as history: *`relationships` is the simulation kind's only remaining
end-of-week stub, and W89 is the first thing able to observe that it stays one.* No weekly
relationship rule — decay, drift, or otherwise — is specified anywhere in
[`10-simulation-kind.md`](10-simulation-kind.md): §6.11 declares the state and §7.7 the
NPC, but nothing names what a week does to either, so the system can never emit anything
beyond `system.ran` (`resolvers.ts`'s own `socialize` is the only thing that moves a
`RelationshipState`, and only on the player's own action). W89's coverage
assertion (`long-horizon.replay.test.ts`) therefore reaches fourteen of the fifteen —
`relationships` is excluded by name rather than silently passed. Thirteen of those
fourteen are asserted over the two long runs together; `week_limit`, which neither long run
can reach without contradicting W89.2's two terminal paths, is the fourteenth and has its
own isolated test in the same file. **Revisit when** a weekly
relationship rule is actually specified; writing one is `/contract` work, not a slice's
(W56's own *Out of scope* already made this call once).

**`long-horizon-loss`'s `pendingEventResponses` grows unbounded across its own 160-week
run — a real instance of the exact defect shape W89 exists to be the first thing able to
see, found and deliberately not fixed here (W89's own *Out of scope*).** Nothing in
`endOfWeek.ts`'s `events` system (or anywhere else) expires a `PendingEventResponse` that
`respond_to_event` never answers; `long-horizon-loss`'s own weekly policy is deliberately
inactive (`long-horizon.ts`'s header explains why — the eviction-ladder arithmetic has to
stay exact), so it never answers one, and the collection grows from 0 to 37 entries over
the run. `long-horizon.replay.test.ts`'s own W89.6 assertion states this as an observed
ceiling for this fixture, not a claim of boundedness. **Revisit** by giving a
`PendingEventResponse` some expiry (an `expiresAtWeek`, mirroring `Opportunity`'s own
field) or an explicit "declined by default" resolution once its `presentWeek` has passed
by some stated margin — a real content/contract decision, not a slice-sized fix.
**Resolved by W94 ([PR #400](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/400)),
closed as done 2026-11-29.** W94 took neither option above. It made the response
unavoidable: `end_week`, and any `plan.add` other than `respond_to_event`, is refused with
`event_response_pending` while a `PendingEventResponse` is unaddressed (`20-contract.md`,
simulation §10). Both long-horizon fixtures were re-captured through that gate and end with
no pending responses, which `W94.5 — no pending response is ever bypassed` asserts. No
response has an expiry, so a response the player never answers blocks the week rather than
lapsing; that is the contract, not a remaining gap.

### Found by the 2026-10-03 repository review

`plans/53-repository-review-2026-10-03-fixes.md` fixes the review's reproduced defects as
S121–S128. What those slices audited but deliberately did not fix is recorded here.

**Content epochs: injecting content into a running session. Designed 2026-10-08.** The
review found that `deserialize` accepts a state whose `campaignVersion` differs from the
registry's. Rejecting the mismatch was turned down (plan 53, D3): since W120 `campaignVersion` is
the resolution digest and attachments are part of it, so injecting a side quest changes the
version of every live session on that campaign, and a rejection would end exactly the sessions
injection exists for. The design is
[`16-content-epochs.md`](16-content-epochs.md): an adoption is a logged `LoggedContent` entry,
sessions adopt at four adoption points or stay pinned, content resolves by the state's own
version through a content-addressed archive, and the kind judges through `Kind.adoptContent?`.
The contract is `20-contract.md` C21–C27, §2, §3, §4, §7, §10 and story-graph §8.1, and the
judgement calls are the 2026-10-08 entries in the decision log, including the three that resolve
the red team's F1–F3 (`design/redteam/2026-10-08-10-design.md`). Two refinements on the settled
directions: absent the seam, a session stays pinned rather than adopting additive change by
default, and the replay oracle's new failure widens `campaign_version_missing` rather than
replacing it. **Built 2026-10-09 to 2026-10-11** as S129–S135 (#587–#594). What the design left
open is registered under *Found by the content-epochs design* below.

**Resolved by design, 2026-10-08 — the `campaignVersion` gap on raw `deserialize`.** S125 made
raw `deserialize` reject a `kindId` that is not its campaign's, but left `campaignVersion`
uncompared, so a session serialized under one resolution was accepted under another. Content
epochs replace the gap rather than patching it: `deserialize` resolves the state's
`(campaignId, campaignVersion)` through the archive and refuses `unknown_campaign` when it does
not resolve (`20-contract.md` §4, C22). **Closed in code by S129, 2026-10-09** (#587):
`deserialize` in `src/engine/src/core/kernel/engine.ts` resolves the state's epoch before
anything else and refuses `unknown_campaign` when the archive does not hold that version.

**The content registry holds the host's campaign objects by reference, so "frozen" means
validated, not immutable.** S124 made the engine own the `params` it logs. The review asked for
the same audit of host-supplied campaigns, and the answer is that nothing copies or freezes
them. `buildContentRegistry` (`src/engine/src/core/registry/build.ts`) puts each
`BuiltCampaign.campaign` into `ContentRegistry.campaigns` as the same object, and
`composeCampaigns` (`src/engine/src/core/registry/compose.ts`) passes an uncomposed campaign through unchanged. A
composed campaign is a shallow copy whose `content` the kind's `composeContent` built, and
that may share sub-objects with its modules. A host that mutates a campaign's `content` after
`buildValidatedContentRegistry` returns therefore changes the content every live session
resolves against, with no validation. `Campaign.content` is typed `unknown`, so no
`readonly` modifier protects it either. Every host in this repository and in Adventures builds
its campaigns once and never touches them again, so this is a latent hazard with no observed
instance. It is not a slice's fix. A deep copy or deep freeze of arbitrary kind content
changes the registry's cost and its contract (`20-contract.md` §10.1). It also interacts with
content epochs (above), whose whole purpose is to change a running campaign's content
deliberately, through a validated path. **Resolved for archived content, 2026-10-08:** the
in-memory archive's `publish` stores deep-frozen copies (functions by reference), so nothing it
serves can change after it validated it (`16-content-epochs.md` §4.3). **Resolved for the
default epoch by S147, 2026-11-30:** the 2026-11-09 engine audit (D04) took it up. `createEngine`
copies and freezes the registry it is given by the path `publish` already uses, so a later write
to the host's campaigns, their content or its strings cannot reach a running session, and a
write through `Engine.content` throws (`20-contract.md` §4). The builders still return the host's
objects, unfrozen (§10.1); freezing them in place was out of scope. The copy costs about 1.4 to
2.4 ms per `createEngine` for every shipped campaign together, recorded in the pull request.

**Simulation and world-graph checked their `kindState` at the top level only — resolved by S145
and S146.** S126 added
`Kind.validateState` (`20-contract.md` §3), and story-graph checks its state against its
campaign: the current node exists and every declared variable has its type. The other two
kinds check that each top-level field is present with the right container type and trust the
records underneath — about thirty record types in simulation, and the map, entities and
finances in world-graph. A state that passes the top level but carries a malformed record
still fails inside `advance` rather than at the boundary. A deep check is a per-record
validator for each of those types, which would duplicate the type definitions in code and
drift from them unless it is generated. Nothing in either kind reads a raw state that the
engine did not write itself, except a hand-edited or corrupted save. **Revisit** when a host
accepts saves from a source it does not control, or when a schema generator for kind state
exists to produce the validators. **Planned as S145 and S146, 2026-11-30:** the 2026-11-09
engine audit (D03) takes it up. The drift objection is met without a generator: each record's
check is a table typed against its interface, so a field added to the type and not to the
check fails the build. Numbers are bounded only where kind code relies on the bound. Whether an
id in state resolves against the campaign stays unchecked, and S146 records it here.
**World-graph landed in S145, 2026-11-30:** every record under `WorldGraphKindState` is checked
(`20-contract.md` 12 §3). **Simulation landed in S146, 2026-11-30:** every record under
`SimulationKindState` is checked, the core `Condition` tree included, and a supported pre-W57
save without `resolution` still loads (`20-contract.md` 10 §2).

**Ids in kind state are not checked against the campaign.** S145 and S146 check every record
in world-graph and simulation state for shape and numeric bounds, but not whether an id it
holds — a `definitionId`, a `jobId`, an `eventId`, a building or guest id — names something the
campaign or the state actually has. A corrupted save with a well-formed but dangling id loads
and fails, or silently skips the record, when kind code first looks it up. Checking it needs the
campaign in hand (`validateState` sees only `kindState`) and a per-kind list of every id field
and what it must resolve to, which is a second table to keep in step with the first. Nothing
reads a raw state the engine did not write itself, except a hand-edited or corrupted save.
**Revisit** when a host accepts saves from a source it does not control and must refuse a
dangling id before play, or when content epochs make an id resolvable per state version.

**The session store reports nothing about its own memory.** S127 bounded the store's lock and
session maps, and a host with persistence can now cap the session cache with
`sessionCacheLimit`. A host still cannot see how full that cache is, how often it misses, or how
large the stored blobs are. Without that, it chooses a limit blind. The review proposed cache,
session and blob metrics alongside the bound. They are an observability question rather than a
memory defect: whether they are `EngineEvent`s, `EmittedRecord`s or a separate gauge port
changes 05's channel contract, and no host has asked for them yet. **Revisit** when a host
tunes `sessionCacheLimit` in production, or when the Platform host needs capacity telemetry.

*2026-10-25:* the first trigger is met. Adventures now sets the limit from
`SESSION_CACHE_LIMIT`, with a provisional default of 1000, and counts misses, writes and blob
bytes in its own Postgres adapter, reported on its admin status response
([SubZeroDev.Adventures#87](https://github.com/The-Running-Dev/SubZeroDev.Adventures/pull/87)).
That answers miss rate and blob size from outside the engine, through the persistence port it
already supplies. What only the engine can see — the cached-session count, hits, and active
commands — is still unreported, and remains a contract decision for 05's channel rather than
something a host can add. **Measured, not reported, in S149, planned 2026-11-30:** the session
benchmark infers cache occupancy, eviction and pinned-session excess from the persistence
adapter's reads, so a host gets measured costs to choose a limit by without a new store method.
The runtime metrics remain this entry's open question.

The review also made six recommendations that are not defects (plan 53 §3). Each is recorded
here once, with what would make it worth acting on. None blocks the defect fixes, and several
are product calls rather than engineering ones.

**A story extension is merged by shapes the engine does not contract.** Adventures merges
extension JSON into a base campaign before validation
(`SubZeroDev.Adventures/shared/campaign-extension.ts`), adding nodes, choices and achievements
by reading the portable story shape directly. Its own header names this as the fallback
GameEngine#292 left: a kind-owned `mergeContent` was evaluated and declined because text deltas
covered the frequent cases, and the fallback was acknowledged to break silently on a submodule
bump. The review proposes either a narrow, stable story-extension contract or a versioned,
compatibility-tested set of portable shapes. It warns against a general merge framework for
kinds that have no consumer. **Subsumed by content epochs, 2026-10-08**
([`16-content-epochs.md`](16-content-epochs.md) §10): delivery is an epoch, and authoring is an
attachment (11 §3a, `20-contract.md` §10.4), which is already the stable, engine-owned extension
shape. No separate story-extension contract is designed. What the merge does that attachments do
not is registered below as attachment gaps. **Resolved by design, 2026-11-26 (S141):** attachments
and includes are published in the portable format, and the unpacked registry composes them, so
published content leaves the merge (decision log, 2026-11-26). Host-accepted extensions keep it,
outside the engine contract (decision log, 2026-11-29).

**No supported operating envelope.** Nothing says how large a world, how long a session or how
many ticks per request the engine supports. PR #606 added a seeded world-graph benchmark
(`bench:world-graph`, documented in `src/engine/benchmarks/README.md`), but its committed baseline
records `limitsEstablished: false`, and it measures neither session length nor save cost. The
review names three costs it can see in the source:

- ~~the world-graph pathfinder (`canonicalPathWithCost` in
  `src/engine/src/kinds/world-graph/spatial.ts`) re-sorts its open set on every expansion and
  scans every edge to find a position's neighbours~~ — **resolved by PR #603, recorded
  2026-11-29:** the search now keeps a binary-heap open list and a neighbour index (decision
  log, 2026-10-17); what remains of it is *Path-search indexes are rebuilt on every call*,
  below;
- the world materializes its spatial data into state — **measured by S151, 2026-12-01:** the
  session blob grows linearly in cells, about 4.07× each time the map's side doubles, from 19,318 B
  at 8×8 to 1,327,181 B at 64×64. The time does not grow linearly. Going from 32×32 to 64×64 is 4×
  the cells, and the engine-only p50 of a one-tick action rose 7.1–11.9× across both recordings'
  history buckets, to 104–287 ms;
- `submitAction` copies the whole `actionLog` on every accepted action, so cumulative copying is
  quadratic in the number of actions — **not observed by S151, 2026-12-01:** simulation's
  engine-only p50 stayed at 0.01–0.02 ms from history 0 to 1,066 in both recordings. The copy is
  still quadratic in principle, and longer histories are unmeasured;
- **found by S151, 2026-12-01:** the session store deserializes the whole stored state, serializes
  all of it again, and writes the whole blob on every accepted action. Each action therefore costs
  time linear in the history, and a session's cumulative cost is quadratic in it.

  - **simulation-long-horizon:** the store command's p50 rose from 0.54 ms at history 0–99 to
    3.79 ms at 1,000 and over. The repeat recording rose from 0.46 to 2.57 ms. Engine-only time
    stayed at 0.01–0.02 ms and adapter time at 0.06 ms or less. The row wrote 46.3 MiB over 1,066
    actions for a final blob of 83 KiB.
  - **world-graph-history:** the row wrote 110.8 MiB over 1,024 actions. Its command time grew
    less than the spread between the two recordings.
- **found by S186, 2026-12-09:** every accepted action also fingerprints the whole state for its
  checkpoint and copies the session's checkpoint list. `checkpointOf`, added by S176 in
  `src/engine/src/core/session/checkpoints.ts`, canonicalizes the state and hashes it with
  `subzerodev-data-json`'s pure-JS SHA-256. On the development machine that costs about 0.1 ms per
  KiB of state: 4.3 ms to canonicalize and 4.0 ms to hash 81 KiB, where `node:crypto` hashes it in
  0.08 ms. A same-machine rerun of S151's commit, `691c4af`, separated it:

  | Row and history | S151's commit | S186's commit, `63d0299` |
  |---|---|---|
  | simulation-long-horizon, 0–99 | 0.49 ms | 1.69 ms |
  | simulation-long-horizon, 1,000 and over | 2.51 ms | 10.24 ms |
  | world-graph-history, 0–99 | 10.77 ms | 18.38 ms |
  | world-graph-density-map-64, 0–49 | 385 ms | 559 ms |

  These are command p50s. Engine-only and adapter times matched between the two commits, and the
  rerun matched S151's own baseline. The core imports no module (I1) and has no hash port, so a
  faster hash is a contract change, not a local fix.

The proposal is to measure before optimizing: fixed seeds, several map and population sizes,
short and long histories, p50/p95 action latency, state bytes, per-session memory and save time,
with hardware and runtime recorded. Supported limits are then chosen from the measurements. The
likely remedies are an adjacency index, a deterministic priority queue, revision-scoped derived
caches, and snapshot-plus-log storage. Any of them must keep canonical tie-breaking and
world-graph batch invariance, and the per-action tick cap stays. **Revisit** when a consumer
reports latency or memory pressure, or before any public claim about world size or session
length. **Planned as S148–S151, 2026-11-30:** the 2026-11-09 engine audit (D05) takes up the
measurement, not the remedies. A session benchmark runs history growth per kind, concurrency,
cache churn and a host's own storage through the session store, and S151 commits a baseline
taken on the development machine. Budgets and a supported configuration are not the engine's to
set: the first consumer's owner sets them against that baseline, and this entry stays open
until they are recorded or a bounded failed-target result is (decision log, 2026-11-30).
**Baseline recorded by S151, 2026-12-01:** the baseline is
`src/engine/benchmarks/results/session-node26-windows-run-1.json`, with a repeat recording beside
it. Both are summarized in that directory's README, with the spread between them. They establish
no limit. Budgets and a supported configuration are for the first consumer's owner to set against
this baseline. This entry, and D05 with it, stay open until those are recorded or a bounded
failed-target result is. The growth paths above are registered and not optimised (decision log,
2026-12-01). **Measured through a host's durable storage by S186, 2026-12-09:** the matrix ran
through Adventures' Postgres `SessionPersistence` from Linux, with an in-memory run beside it
(`src/engine/benchmarks/results/README.md`, *Recorded durable-adapter run*). Storage added about
2.5 ms a command plus about 0.1 ms per KiB of blob, and changed no digest. A configuration and
budgets are proposed for Adventures' owner to accept (decision log, 2026-12-09). This entry stays
open until the owner records them.
**Provisionally settled by the owner, 2026-12-09:** S186's configuration and budgets are accepted
as D05's pilot envelope (decision log, *The owner settles the review's open items*). They are
provisional. **Revisit** when the first production database class is named: rerun the matrix with
Adventures' publication fence on against it, then confirm or change the budgets.

**Large modules carry several responsibilities each.** Simulation's resolvers
(`src/engine/src/kinds/simulation/resolvers.ts`) and end-of-week systems (`endOfWeek.ts`),
world-graph's tick pipeline (`src/engine/src/kinds/world-graph/tick/pipeline.ts`) and the
session store (`src/engine/src/core/session/store.ts`) are the largest source files in the
package, each running to a thousand lines or more. The review's concern is change coupling and
review difficulty, not line count. It recommends moving coherent systems and pure helpers into
named modules, keeping the orchestration order and the public interfaces, and no new framework.
**Revisit** when a change to one of these files would be easier to make or review with a
system extracted first. Do the extraction in that change's slice, with replay equivalence as
its proof, not as a standalone refactor.

**The documentation front door is too expensive.** The five canonical design files total about
1.2 MB, most of it in `20-contract.md` and this file. A new reader has no short path to what the
engine does today. The review recommends:

1. a capability map that separates *implemented*, *exercised by a consumer*, *externally
   playtested* and *planned*;
2. a first author journey small enough to finish in one sitting: one campaign, one condition,
   one hidden variable, an ending, then validate, play, save and replay;
3. separate entry points for player promises, author guidance, implementer contracts and
   history;
4. canonical contracts partitioned into bounded, linkable topics through the generator, never
   by hand-maintained copies;
5. active instructions kept short, with incident narratives moved into indexed history;
6. volatile facts generated rather than written.

S128 fixed the one instance of item 6 the review named (`agent.md`'s test count). The rest is a
documentation-architecture pass, not a fix. Item 4 in particular interacts with the
generator's marked-block scheme and with the kit's five-file layout. **Revisit** when a new
contributor or a new consumer repository has to onboard, or when a canonical file no longer fits
the context a generator or reviewer can read in one pass.
**Designed by D10, 2026-12-01**, all six items: `10-design.md`, *Documentation Front Door*,
and the two `/authoring` exports in `20-contract.md` §19. **Built by S161–S168**, 2026-12-01 to
2026-12-02.

**"Three game directions are proven" overstates the evidence.** `00-brief.md` says so of Life
in the Fast Lane, Bulgaria: Make-Your-Own-Adventure and Sun Trap. All three kinds have
implementations and replay fixtures, but only the story route has a real application on it
(Adventures). GameOfLife is a design and specification repository, and SunTrap states that it
has no executable game. The review asks for the claim to be qualified, so that contributors and
the project's own prioritization can tell an implemented kind from a shipped game. It also asks
the README to drop its implication that nobody had made gameplay reusable (Unreal's Gameplay
Ability System and ink both have) in favour of a positive, testable promise, keeping the humour. Both are brief-level wording and the owner's call.
**Brief resolved 2026-10-17:** `00-brief.md` now says the three directions *target* the engine
and states each one's evidence — all three kinds implemented and replay-tested, only the story
route with a real application (Adventures), the other two games design-only. **README retained
as-is, by the owner's decision, 2026-10-17:** a rewrite that credited Gameplay Ability System and
ink and qualified the two-games experiment was tried and reverted because it traded the README's
humour for precision. The README is the pitch, not the evidence; the brief carries the qualified
claim.

**The name "GameEngine" invites the wrong comparison.** The review argues that "game engine"
names an implementation category, suggests graphics-heavy tooling, and hides the non-game
scenario uses. It shortlists *SubZeroDev.Scenarios* and *SubZeroDev.ScenarioKit*. Its collision
screen was preliminary, not a domain, package-registry or trademark search. If the project is
renamed, the review asks for it to be deliberate: brand, repository and package together, with
an alias period, and kind ids and save formats kept stable, because a rename must not break a
saved game. This is a product decision, not an engineering one. **Revisit** when the owner
decides the ecosystem's public positioning, and before any package is published under a second
name. **Brand decided 2026-10-08** (#565): the public brand is *GodComplex — Consequences*,
positioned beyond games, and the review's shortlist was not taken. The repository name, the npm
package and the domain stay as they are, so kind ids, save formats and package consumers are
untouched. The alias-period constraint above still governs a later rename of the repository or
the package.

### Found by the content-epochs design

`16-content-epochs.md` (2026-10-08) left these open deliberately. Its §11 is the source; each is
recorded here once.

**The catalog does not list a campaign that first appears in a publication.** `listCampaigns`
reads the session layer's construction-time registry, so such a campaign is playable through the
channel but absent from `CampaignCatalog`. Whether listing reads the channel, and with which
scope, is a client-surface decision (`20-contract.md`, *Unresolved*). **Revisit** when a host
publishes a new campaign id rather than a new version of an existing one.
Plan 54's D4 (2026-10-17) settles it for Adventures without an engine change: the host serves
the current catalog from its own records and admits session creation on every entry point, so
`listCampaigns` still lists the construction-time registry, which is core campaigns only. The
engine-side question stays open for any host that has no catalog of its own.

**Simulation and world-graph declare no `adoptContent`.** Every session of theirs stays pinned to
the epoch it started on, which is safe and loses nothing they have today. Each kind's
compatibility rule is its own design: simulation's long horizon makes it the kind where a content
revision most needs to reach a running game. **Revisit** when a host publishes content for
either kind to live sessions.

**The durable archive is unspecified.** The in-memory archive never evicts. A host's durable
archive must keep every epoch a stored session, save or committed fixture names, and proving
that needs records the engine never sees (`16-content-epochs.md` §6). Its interface beyond
`ResolutionArchive` and its eviction policy are host-owned. **Revisit** when the first host
persists publications across restarts.
**That host exists — Adventures, recorded by S156, 2026-12-01 (D07 of the 2026-11-09 audit).**
Plan 54 was merged by 2026-10-30 as Adventures#92–#94. Adventures keeps immutable epochs in
Postgres behind a publication manifest with a current pointer, and a fresh process hydrates them
verified by digest. It retains an epoch until a deletion has purged every session, save, grant
and run that names it (plan 54 §2, *Retained data*), which is the §6 rule held by the host. Its
`server/src/content/epochs.test.ts` proves these cases:

- a fresh process hydrates what is current;
- a superseded epoch stays resolvable after a restart;
- a key another process published first is refused at commit;
- startup reads no source.

What stays open is host-owned and outside this repository:

- what a session sees when the epoch it names is missing or fails its digest;
- a backup restore that brings back records and the epochs they name together;
- a recovery runbook that states the startup order.

The engine-side question, an interface beyond `ResolutionArchive`, stays unasked until a second
durable host needs one.

**Overlay privacy beyond capture.** 08 §4 now treats a per-profile overlay's `ResolutionId` as
personal data in a captured fixture. Whether an overlay's existence leaks through anything else a
host exposes — a catalog, an error, a timing difference in adoption — is not designed.
**Revisit** before a host ships per-profile overlays.

**A captured fixture cannot end on its fault.** A fault-triggered capture takes the logged
history and leaves out the submission that faulted (08 §5). A fixture that carried that call needs
a fault entry in 07's `Outcome`. It also needs `runReplayFixture` to record a thrown guard, such as
story-graph's settle guard, instead of crashing. Neither exists (08 §9). **Revisit** when a fault
entry for 07's `Outcome` is proposed, or when a fault proves impossible to reproduce from the
history plus the host's fault event.

**An attachment adds one choice, into a prefixed module.** The Adventures extension merge does
four things an attachment does not:
- It adds choices to any number of base nodes. An attachment adds exactly one choice and one
  include, so several entries into one module mean several attachments, each with its own alias
  and so its own copy of the module.
- It adds unprefixed nodes that `goto` base nodes directly. A module's ids are all `alias::`
  prefixed, and it returns only through its endings, each bound to a host node.
- It adds achievements to the base campaign itself. A module's achievements belong to its host
  (03 §1.1), but under alias-prefixed ids. Registered as not a gap on 2026-11-26; Adventures
  found on 2026-11-29 that unprefixed base achievements are the case its player content uses.
- It overrides base strings.

Each is a gap in attachments, not a reason for a second extension contract (story extension,
above). getting-started's extension needs one choice, so it moved onto attachments unaffected
(S141). Adventures keeps its merge for player-submitted and admin-source extensions because of
these gaps (decision log, 2026-11-29). **Revisit** when published content needs two entries into
one shared module state, or when Adventures' player submissions see real use.

### Found by the content-epochs red-team revision

**Resolved by design, 2026-10-16 — capture refuses every `replayCompatible: false` session.**
08 §2 refused only a session whose log carries a migration entry. A session migrated across
campaign versions before it ever adopted, or migrated in kind shape only, carries no entry, so
capture would have turned it into a fixture whose actions were taken on content the fixture does
not name. 08 §2 now refuses on the session record's `replayCompatible: false`, as `branchSession`
does (04 §7.4); the migration-entry refusal is the case of it readable from the log. Capture
itself was built later by S139 ([PR #624](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/624)).

### Found by the 2026-10-17 repository review

The review measured the world-graph path search at about 4.6 s for one corner-to-corner route
on an empty 64×64 grid. The search in `src/engine/src/kinds/world-graph/spatial.ts` now builds a
neighbour index per call and keeps its open list in a binary heap, and returns the same path and
cost it did before (decision log, 2026-10-17). These are the parts the review raised and that
slice left alone.

**Path-search indexes are rebuilt on every call.** Each search builds its terrain index, its
occupancy set and its neighbour index from scratch. Reusing them across calls needs a key that
changes whenever they would: `WorldMap.revision` for terrain and edges, and also the building and
construction-site lists, which change the blocked cells without touching the map. It also
assumes nothing mutates a map in place. **Revisit** when a full-tick benchmark shows the
per-call build matters.

**A tick-level benchmark exists, but no workload limit is supported.** PR #606 added
`bench:world-graph`, which times full `advanceTicks` calls and batches over a fixed matrix of
seeded workloads, with a committed baseline in `src/engine/benchmarks/results/node24-linux.json`.
It is opt-in, not a CI gate, and the baseline records `limitsEstablished: false`: it does not yet
establish per-tick capacity, a guest limit, or a supported map size. **Revisit** before a
world-graph client scales its maps or its guest counts, which is when published limits are
needed. **Extended by S148–S151, planned 2026-11-30:** a session benchmark beside it covers what
it leaves out — history length, the session store, persistence and concurrency. Neither sets a
limit; see *No supported operating envelope*, above. **Recorded by S151, 2026-12-01:** the session
baseline's density rows are session commands of one tick each. They do not extend this benchmark.
Do not extrapolate from them to this benchmark, or compare them with `node24-linux.json`, which
was measured on another machine and runtime.

**Documentation correction: [`12-world-graph-kind.md`](12-world-graph-kind.md) §9.3 overstates
what a heuristic preserves.** Its note says the search's earlier A\* prescription, with a
heuristic of Manhattan distance to the nearest goal times the minimum traversable step cost, is
behaviourally identical to uniform-cost search. Two things are wrong with that, and both matter
to anyone who reintroduces the heuristic as the note invites:

- *Demonstrated.* That heuristic is not admissible on an explicit topology. Validation requires
  an explicit edge only to have a positive `edgeCost`, not to join neighbouring cells. With
  edges A(0,0)→T(9,9) and T→G(1,0) at cost 1 each, and A→G at cost 5, the heuristic puts T at
  f = 18 and G, entered directly, at f = 5. A\* commits the cost-5 path, and uniform-cost search
  the cost-2 one.
- *Possible but not reproduced.* Even an admissible, consistent heuristic orders the open list
  by f rather than g. A node can then be popped before every equal-cost predecessor has been
  expanded, and the goal can be popped while an equal-f node that would have been its
  row-major-smaller predecessor, or a row-major-smaller goal, is still open. The committed path
  could then differ even though its cost does not. A search of 400,000 random orthogonal grids
  up to 7×7, with one to three goals, found no such case, so this is neither shown nor ruled
  out.

The correction is to state admissibility per topology and to require that any heuristic be
proven to give the same committed path, not only the same cost, before it lands. No code
changes: the search carries no heuristic. **Corrected 2026-11-29:** §9.3's note now states
both points and requires the same-path proof before any heuristic lands (`20-contract.md`,
world-graph §9.3). No code changed.

The review found status statements that the code had overtaken. The guide's epochs status, the
roadmap's W109–W113 chapter, the `plan_empty` and `relationships` entries above, and the source
comments that repeated them are corrected. The roadmap now has a check: an implementation
chapter whose units have all landed must be done (`site/src/roadmap/RoadmapApp.test.tsx`).
These are the parts that correction left alone.

**The canonical documents are too large to read whole, and nothing bounds them.** The five
files total about 1.36 MB, including a contract of about 582 KB and this register at about
423 KB. Retiring the W bodies shrank `30-slices.md`, but onboarding and review still mean
reading the contract end to end. The review proposes two things:

- splitting the contract into bounded sections;
- a short capability matrix, built through the existing generator scheme.

Both must keep stable anchors and single ownership. Neither may be a new hand-maintained
summary, which would be one more surface to drift. **Revisit when** the contract is next
restructured, or sooner if a review or onboarding pass is blocked on its size. This is
generator and design work, so it is not a status fix.

**W89's coverage comment counts fifteen end-of-week systems; there are sixteen.** W101 added
`business` between `finance_income` and `inventory`. `long-horizon.replay.test.ts` neither
covers it nor excludes it by name. Its "thirteen of the fifteen" arithmetic predates W101, and
its list asserts exactly thirteen systems, so `business` can only be silent in both long runs.
**Corrected 2026-11-29:** `business` is excluded by name with its reason, beside
`relationships` and `week_limit`, and the comments count sixteen. A new assertion checks the
exercised and excluded systems together against `END_OF_WEEK_SYSTEM_IDS`, so the next system
added fails the test until it is counted. Test-only; no engine behaviour changed.

### Found by plan 54

**Engine-owned references carry no typed origin.** C29 (`20-contract.md` §7) tells an engine key
from an authored one by aliasing the engine key in responses, only where an authored key could
shadow it. A structured `LocRef { key, owner }` on every key a response carries, with a split
string table, would be exact without aliases (`10-design.md` 16 §9, *Alternatives Considered*).
It is a type change on every surface that carries a key, for a collision no current campaign
has. **Revisit** when a response surface is next redesigned, or if aliases reach a client that
cannot treat `~` keys as opaque.

### Found by the 2026-11-09 engine audit

The audit's other register items are recorded against the entries above that they took up:

- D03 and D04 under *Found by the 2026-10-03 repository review*;
- D05 under *No supported operating envelope*;
- D07 under *The durable archive is unspecified*.

D11 is a decision, not a gap (decision log, 2026-12-01). The two below had no entry of their own.

**Companion release evidence was gathered by hand and could not block publication (D08) —
closed by S152–S155, 2026-12-01.** The companion runs `RELEASE.md` cited as host evidence named
no archive, and a failed one stopped nothing. The release workflow now runs each required
consumer of `release/consumer-matrix.json` at its recorded revision against the candidate, and
the publish job needs the verdict (decision log, 2026-12-01). The evidence is the retained result
`release/results/consumer-matrix-0.15.0.json`, from
[run 46702173657](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/46702173657):
five of five required entries and the pair negative passed. That run validated an already-published
`0.15.0`, and its `consumer-smoke` installed a later `src/engine` than the candidate's (archive
`2dee41e1…`); the file says so. The `consumer-smoke` evidence for `0.15.0` is instead the tag's
[publish run 45878037211](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/45878037211),
whose Consumer stage installed the archive recorded as `e3da18dd…` before the smoke and
re-checked after it — the record's digest (S175, which now makes the verdict bind that entry by
digest). The first release cut under the new order proves its own candidate.

**Nothing requires a durable `ProfileStore` to merge concurrent writes (D06).** The port loads and
saves a whole `PlayerProfile` (`20-contract.md`, *ProfileStore*). It says nothing about more than
one writer, and the reference store's profile locks hold only within one process. A host running
two instances that implemented `save` as a replace would lose an unlock whenever two sessions on
one profile unlocked at once, and it would still conform.

Adventures, the one durable host, does not replace. Its `server/src/profile-store.ts` writes one
row per unlocked achievement with `on conflict … do nothing`, inside a transaction holding a
shared advisory lock, so concurrent unlocks union. Two things are not established:

- no test runs two instances against one profile;
- the entry does not show whether the host's other profile records follow the same insert-only
  rule.

Both are host-owned. Stating the merge requirement in the contract would amend the port, and it
is not taken here (S156, *Out of scope*). **Revisit** when a second durable host implements the
port, or when the contract's profile rules are next edited.
**Contracted by S157, 2026-12-01.** The owner approved the amendment. `20-contract.md` §7.1 now
requires a store written through more than one session store instance to keep achievement and
terminal records as a union by their keys. It replaces `kindData` per `kindId` record and keeps
records a save does not carry. A whole-document replace conforms only with one session store
instance per profile. The heading above is history. What the contract cannot prove stays open and
is host-owned:

- the two-instance test above;
- a lost `kindData` fold. A slice is replaced whole per `kindId`, so two instances folding one
  kind's slice at once can lose one fold. Only `simulation` declares `profileData`.
  **Revisit** when a host serves it from more than one instance.

**Two-instance evidence recorded by S186, 2026-12-09.** The first item is met by the host.
Adventures' `server/src/profile-concurrency.test.ts` (its #146, closing #133) runs two host
instances over one Postgres and holds both profile writes at an advisory-lock barrier. Both unlocks
survive, one achievement stays one row, a stale save keeps an unlock, a repeated save is a no-op,
and a failed profile write is reported. The suite also pins that Adventures stores achievements
only: terminal and `kindData` records are not stored, and endings are derived from session rows.
It passed in Adventures CI run 48258418903 on `f0de0c2`, against Postgres 17. The `kindData` fold
stays open: no host serves `simulation` from more than one instance.
**Dormant by the owner's decision, 2026-12-09.** No host action is owed now. The trigger above
stands: the first host to serve `simulation`'s profile data from more than one instance resolves
it. Routing a profile to one instance, and a revision on each slice, were both rejected as binding
hosts that do not exist.

### Found by the 2026-11-29 and 2026-11-30 assessments

Two private assessments, of `main` at `70b9c1c` (package 0.15.0), were matched against `main` at
`760efb7` on 2026-12-03. What the engine owes became S169–S174. The items below were not sliced.

**Durable adapter recovery is unproven (2026-11-30, experiment 3).** No test pins a backend, states
when an acknowledged save is durable, or injects a fault before and after commit and checks that
acknowledged saves and revisions survive, that a stale writer is refused, and that an unknown
commit is handled explicitly. The engine ships only the in-memory adapter, so this is host-owned.
**Revisit** when a host names a supported durable backend.
**Partly covered by the host, recorded by S186, 2026-12-09.** Adventures runs Postgres, and its
suite covers part of this:

- `server/src/content/recovery.test.ts` (its #144, closing #132) restores a whole-database backup
  into a fresh host and checks that identity, play and replay survive. It boots over a tampered,
  missing or unsupported content epoch, and continues an older release's save after a restore
  (#134). `docs/content-epochs.md` documents the backup and restore.
- `server/src/persistence.test.ts` pins the session revision compare-and-swap, so a stale writer
  is refused, and `server/src/content/admission.test.ts` fences a revision-0 write.

All of it passed in Adventures CI run 48258418903. No test injects a fault before or after a
commit, and none handles an unknown commit, where the client never learns whether a write landed.
Both stay host-owned. S186 proposes Adventures' Postgres 17 as the supported backend (decision log,
2026-12-09); this entry stays open until the owner accepts it and the host covers those two cases.
**Assigned by the owner, 2026-12-09:** the backend is accepted, provisionally, with D05. The two
cases go to one Adventures slice of in-process fault tests: its Postgres persistence is wrapped to
fail before `COMMIT`, after it, and between `COMMIT` and the reply, and an unknown commit is settled
by re-reading the session revision. A network fault proxy was rejected as a new dependency for
little extra realism. This entry closes when that slice merges.
**Closed by the host, 2026-12-09.** Adventures #156 (`31d9929`) settles a failed `sessions.put`
that is not a revision conflict by re-reading the row. If the revision is one past the expected
value and the stored digest matches, the write landed and is accepted. If the row still holds the
expected revision, or is absent, the original error stands and a retry is safe. Anything else is
reported as a conflict, so the engine evicts its cache. `server/src/persistence-faults.test.ts`
fails a write before `COMMIT`, after it with the reply lost, and after acknowledgement with the host
lost. At each point an acknowledged save keeps its revision across a restart, and a stale writer is
refused. Adventures CI run 48331394237, against Postgres 17.

**Parallel publication is unmeasured (2026-11-30, experiment 4).** Publishing work in parallel would
need committed states and projections equal to serial execution at every boundary, under any
completion order. No profile shows publication is a bottleneck, so nothing is planned.
**Revisit** when profiling shows it is.

**Authoring prefix reuse is unexplored (2026-11-30, experiment 5).** An author's check could reuse
the execution of an unchanged prefix after a narrowly classified guard edit, if it matched uncached
execution exactly and measured runtime and retained bytes. Acceptance fixtures would keep full
execution. **Revisit** when an author's check is slow enough to matter.

**Archive restore time is not recorded.** S174 emits session costs, but `ContentArchive.restore`
holds no clock and no emitter, so a host times a restore around the call. **Revisit** when a host
needs the engine to report it.

**Hollow Moon asks for an engine-owned kind.** A 2026-11-29 integration proposal for the Hollow
Moon game, approved for writing but not for implementation, makes the engine the authority for
its journey and keeps the arena, input and presentation in the game. It needs a new kind, because
the kind registry is closed and story-graph has no travel, equipment, pending encounter or typed
result command. What it asks of the engine:

- a kind that owns travel, encounter gating, wave checkpoints, progression and rewards, and
  projects the journey;
- actions to travel, begin a secret encounter, resolve a wave and use a consumable;
- a wave resolution that is idempotent by a stable wave run id, so a retried completion grants a
  reward exactly once;
- replay that reproduces the consequences of recorded wave results, not the inputs or hits of a
  fight, because the arena depends on frame timing;
- a baseline for importing a save the game wrote before the engine owned its journey.

Its first proof is one route through existing content, Briarhaven to Debt-Fang. **Settled
2026-12-03** by the Plan S177–S183 entry: the owner chose to extend story-graph rather than add a
kind, and the work is sliced as S177–S183.

### Found by S184

**The authoring search does not follow a host result.** The Tier 3 search in
`src/authoring/reachability.ts` explores choices, random transitions and branch arms, but not an
`awaits` block's `goto`, because it has no host to supply the reported values. A node reachable
only through a result is therefore reported unreachable there, and `playtest` cannot reach it.
Tier 2 and the campaign graph follow the edge. **Revisit** when a campaign gates content behind a
result only (Hollow Moon's S181 route will), by exploring each `awaits` with values drawn from
its resolved declarations' bounds.
**Settled 2026-12-09** by the "Tier 3 takes parameters and host results" entry.

### Found by S187

**A capture or branch stalls every session on its instance.** `captureSession` holds the
session's lock only to read the record, then replays the whole log synchronously on the host's
event loop; `branchSession` replays the same way. While it runs, no other session on that store
instance makes progress. S187 measured a capture at 54 ms for simulation's 1,066 actions, 3.7 s
for world-graph-history's 1,024 and 19 s for 100 actions on a 64×64 map, in memory on Linux
(`src/engine/benchmarks/results/README.md`, *Capture and replay*). A host that captures on a
fault, inside the process serving players, pays that stall during play. **Revisit** when a host
captures in the serving process, or when D05's owner sets a budget that a capture must fit.
**Bounded by the owner's retention policy, 2026-12-09:** hosts capture on demand only, on a fault
or a support request, never routinely, so the stall is paid per incident, not per session.

### Found by planning S192

**No agent can reach the engine package without Platform.** The thirteen MCP tools are a façade
over the session store with no transport (`src/engine/src/mcp/server.ts`). The only place that
serves them over the wire is Platform's game service, over HTTP with sign-in and Postgres. An
agent on its own machine therefore has no local server to play against. A local stdio server, a
`game-engine mcp` command, would close that gap, but it needs three things first:

- a public entry point and tool input schemas, neither of which the contract names (ServiceContract's
  `dist/contract.json` already describes the thirteen operations' inputs);
- a transport, either a hand-written JSON-RPC loop or the MCP SDK as a new dependency;
- a decision on whether it overlaps Platform's role as the place the tools are served.

The owner chose to prove the MCP-first claims through the tools first (S192) and design this
afterwards. **Revisit** when S192 lands, or when someone names a need to play locally without
Platform. **S192 landed 2026-12-10:** the tools alone take an agent to an ending in every kind, so
what is left is this transport question on its own.
**Designed 2026-12-11:** `engine/18-local-mcp-server.md` and Core Specification §13.1–§13.4.
**Built 2026-12-11** by S193–S197 (#764–#768). The three needs above are answered there, and the questions it leaves are under
*Found by designing the local MCP server*.

### Found by designing the local MCP server

- **macOS has no lock mechanism yet.** The local host's lock is a kernel-held endpoint (18 §9);
  macOS has no abstract socket namespace, so the command refuses there. Candidates: a socket file
  with a serialized takeover, or an OS advisory lock through a native module (a dependency).
  **Revisit** when someone needs the command on macOS.
- **No tool declares an `outputSchema`.** Agents get structured content with no schema for it.
  Declaring them freezes every result shape on the wire, including each kind's view. **Revisit**
  when a client needs result schemas, or when ServiceContract's parity corpus covers results.
- **Parity in ServiceContract and Platform.** ServiceContract should narrow `kindProfileData`
  beside `audience` in `src/rows.ts`, keeping the `createSession` root `$ref`, and run a semantic
  parity corpus over all thirteen tools against this package's descriptors. Platform should update
  its vendored contract and lock pins and test MCP and HTTP through its dispatcher with and without
  the start gate. **Opened 2026-12-12**, once `0.19.0` shipped the descriptors export, as
  [SubZeroDev.ServiceContract#27](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/issues/27) and [SubZeroDev.Platform#480](https://github.com/The-Running-Dev/SubZeroDev.Platform/issues/480), which it blocks.
- **Held but not loadable has no code of its own.** A save whose campaign the archive holds but
  whose kind version differs refuses with `unknown_campaign`, the same code as an absent campaign
  (18 §5.1; design red team F6). A distinct code would let a client tell a recoverable upgrade from
  missing content, but it changes the engine's load path for every host. **Revisit** when a client
  needs to branch on the difference.

### Found by S212

- **Random item breakage is not built.** `breakageChanceAtZeroCondition` is accepted and never read
  (simulation contract §6.10). **Revisit when** the game's design takes it up; it needs an opt-in
  campaign field, since rolling it changes play.
- **A rival's traits have no effect**, and **nothing reads `unlockedBy`** (§7.16). **Revisit** the
  first with the rival mechanics and the second when a campaign locks a place or course.
- **A rival never moves to a lower-tier job.** Its one strategy applies only while unemployed, so
  that a lower hire keeps `highestTierAchieved` is untested. **Revisit when** a strategy can change
  jobs.
- **Whether a consumable at zero condition still feeds** is undecided:
  [#840](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/840). Today it does.
- **`trait_applied` reaches no client as a change**, because `createGame` returns none. A client
  shows it from the first view's `activeEffects` of `sourceKind` `"trait"`. **Revisit when** a kind
  has a start change the view cannot show.
- **Release 0.22.0 has consumer work outstanding.** ServiceContract regenerates against the
  candidate. Platform's golden transcript lacks 26 `simulation.reason.*` keys and is refreshed as
  its engine and contract pins move together, which is untested. At `af920c7`, the head of
  [#839](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/839), Platform's isolation
  job and Keycloak tests and both consumers' container builds were not run, and consumer database
  tests ran on PostgreSQL 16 rather than 17. Neither consumer has run against contract 0.24.0 or 0.25.0.

### Found by S213

- **A change does not say what caused it.** `reward_deducted` after an event names no event, so a
  weekly report can show only the event's own text beside it. Naming it needs a source on the core
  `StateChange`, which ServiceContract also describes. **Revisit** at the next contract change the
  two share, or when an acceptance case needs it.

### Found by S218

- **A wage in the hundreds of trillions of cents makes a save that will not load.** Nothing bounds
  the sum of cash and pay, so twenty weeks at 10^15 cents pass the largest safe integer, which
  `deserialize` refuses. It needs no raise and predates them. **Revisit when** balances get a common
  bound, or a campaign pays on that scale.

### Found by S219

- **A requirement's or an event's own words can still be read as the engine's.** Where an archived
  campaign wrote a string under a key the engine has since taken, a simulation requirement's
  `messageKey` and an outcome's `messages` are not marked authored on their way to the response, so
  they are answered with the engine's text (20-contract §7). Job warnings and dismissals are marked.
  Validation refuses such a key in a new campaign. **Revisit when** a held epoch has one.

## 3. Judgement Calls to Revisit (Settled for the MVP)

Decided deliberately, each with a documented "revisit when." Listed here only as a pointer
so they are not forgotten.

- **Story-graph kind** — dropped the `string` variable type; no `unlock` consequence;
  `auto` vs a one-transition `random`; `SETTLE_STEPS` = 64; `visited` counts *every* entry.
  See [`03-story-graph-kind.md`](03-story-graph-kind.md) §13.
- **Core** — the `Condition` operator set is **frozen**; additions require a concrete
  campaign need. See [`04-core.md`](04-core.md) §18.
- **Core** — randomness is **derived, never carried**: streams are a pure function of
  `(seed, streamId)`, so `GameState` holds no generator state and the `StreamId` → string
  encoding is normative. Revisit only if a kind needs a generator that outlives one
  resolution. See [`04-core.md`](04-core.md) §8.
- **Story-graph** — `StoryGraphView` carries *only* what the generic `Scene` /
  `PlayerView` do not (turn, visible stats, achievements, ending); scene text and the
  choice list are the core's. Revisit if a client proves it needs a self-contained
  kind payload. See [`03-story-graph-kind.md`](03-story-graph-kind.md) §9.
- **Story-graph and simulation — `campaign.content as <KindCampaign>` was unguarded — resolved
  by S142.** `Campaign.content` is `unknown` by design (04 §2), and both older kinds read it via
  a bare `as` cast with no runtime shape check, so malformed content (cross-version data, a
  hand-edited fixture, a fetched portable file) threw during registry construction rather than
  surfacing as a structured `ValidationResult`. Flagged during W40's review (PR #102) and
  declined there as a one-file fix; W45 set the convention for `world-graph`. S142 applies it
  to both kinds: a Tier 1 shape rule run before every other check (03 §11, 10 §14) returns
  `invalid_story_graph_content` / `invalid_simulation_content` with a path, a validator that
  would still throw reports the root code instead, `composeContent` guards the host and each
  module, and every remaining read goes through one internal accessor
  (`storyGraphContent` / `simulationContent`). Nested shapes below the top-level containers
  have no author-facing code of their own yet; that is S142's stated out-of-scope, not an open
  defect.

- **W63 (Absurd Game Interface) — harnessed by W65; W63.7/W63.8 narrowed, not closed.** W63 was
  marked done on manual review at 320/390/768/1280 px because `site/` had no visual-regression
  or axe-style accessibility scanner and its tests ran in jsdom, which performs no layout at
  all — no computed size, hit area, or overflow could be asserted there. W65 stood up a real
  Chromium harness (`site/vitest.browser.config.ts`, the playwright browser provider) with
  committed self-tests proving each capability fails when the condition it checks is violated
  (`site/src/test/browser/assertions.browser.test.ts`), an axe-core scan across shelf,
  briefing, notice, playing, unavailable-choice, rejected, and ended
  (`site/src/play/browser/accessibility.browser.test.tsx`), and committed baseline snapshots for
  playing, unavailable-choice, persistence-warning, and ended at 320/390/768/1280 px
  (`site/src/play/browser/visual-baseline.browser.test.tsx`) — the pre-W66 baseline W66 must
  diff against. That is real infrastructure, but it does not fully cover what W63.7/W63.8
  actually ask for: the harness's own hit-area/gap/font/line-height assertions
  (`assertMinFontSize`/`assertMinLineHeight`/`assertMinHitArea`/`assertMinGap`) are self-tested
  against synthetic markup only, never applied to a real rendered `PlayApp` control; there is no
  ready-state visual snapshot alongside playing/unavailable-choice/persistence-warning/ended;
  and W63.8's keyboard-only, 200%-zoom, long-text, and missing-asset checks, plus forced-colours
  *application* behaviour (as opposed to the `matchMedia` signal alone), are not exercised at
  all. **Revisit when** a future slice drives those assertions and scenarios against the actual
  rendered UI; this entry stays open, narrowed to that remaining gap, rather than closed beside
  a harness that does not yet resolve it.
  **Closed as moot by W74b ([PR #335](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/335)),
  2026-11-29.** W74b retired the engine's own play surface: `site/src/play/`, `PlayApp` and its
  `browser/` specs are gone, so the trigger can no longer fire in this repository. The UI's
  successor, SubZeroDev.Adventures, has a deliberately different identity and owns its own
  accessibility proof. The generic harness (`site/src/test/browser/`) remains.

*Add to this register whenever a decision is deferred or an assumption is made — rather than
leaving it in a commit message or a chat, where the next person will not find it.*
