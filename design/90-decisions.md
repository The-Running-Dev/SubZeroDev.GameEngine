# Decisions

> Canonical decision and open-item register for the agent-kit workflow. Settled architectural
> decisions are recorded in `10-design.md`; this file owns their indexed resolution history,
> deferred items, and judgement calls that may need revisiting.

## Open

Open work remains indexed in the embedded register below. `/track` must not duplicate items that
already name their owning plan, specification section, or GitHub issue.

<!-- human-doc:start path="engine/OPEN-QUESTIONS.md" -->
---
sidebar_label: Open Questions
slug: open-questions
---

# Open Questions & Known Concerns

**Document status:** Living register. Captures unknowns, gaps, and deferred decisions so
they are *planned, not rediscovered as bugs* — the project's working convention.

> **Scope.** A single place to see what is *not* settled. Full entries for concerns first
> surfaced here; pointers for items that already live in another doc — this register
> **indexes, it does not duplicate** (duplication is itself a drift surface).
>
> - The finalized MVP contracts: [`03-story-graph-kind.md`](03-story-graph-kind.md) ·
>   [`04-core.md`](04-core.md)
> - The task list: [`TODO.md`](TODO.md) · the MVP target: [`MVP.md`](MVP.md)

---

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
  engine's** (`20-contract.md`'s *Reused, not re-derived*; [12 §15](12-world-graph-kind.md#15-validation)).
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

**A branch may read a stale source.** `branchSession` reads its source cache-first, as capture did
before S169. Two layers sharing one persistence can therefore branch from history older than what
is stored. S169 fixes capture only, because the assessment reproduced it there. **Revisit** when a
host branches sessions from more than one layer, or when S169's rule is next edited.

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

### Found by D13's played slice

**Nothing lets a host check its `SessionPersistence` against the port.** `20-contract.md` §7.2
says an adapter stores a session's `checkpoints` and returns them unchanged. Adventures' Postgres
adapter dropped the field, and it conformed to every check the engine offers. The loss surfaced
only when D13's slice (Adventures #155) restarted a host and `compareCheckpoints` could not cover
the actions played before the restart. Adventures fixed it with a migration. The engine ships the
port's types and an in-memory adapter, but no conformance suite a host can run against its own
adapter, so the next adapter can drop a field the same way. **Revisit** when a second durable
adapter is written, or when the port next changes.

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

### Found by S192

**A simulation plan accepts a move that `end_week` will refuse, and the refusal does not say
which.** `plan.add` takes any action type the view offers with no other values, including a type
that has a target (`shop`, `apply_for_job`) and leaves out `targetId`; an absent target is
`end_week`'s to refuse, by S138's design. When `end_week` resolves the plan, the first resolver
that cannot execute refuses the whole week as `unknown_action`, and the result names neither the
planned action nor its index. An agent playing through the tools can only find the culprit by
previewing `end_week` after each `plan.add` and taking the add back when the preview fails, which
is what S192's test agent does. Two answers, both contract changes: refuse a targeted type without
its target at `plan.add`, or give `end_week`'s refusal a reason code and the failing plan index.
**Revisit** when a client or agent plans a week of more than one action, or when the simulation's
reason codes next change.

---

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
<!-- human-doc:end -->

---

### 2026-08-04 — Kit catch-up install: adopted stable criterion ids and the human-first issue shape
Context: Installing/upgrading the agent kit to `dcd0d8f`. The kit's current `track.md`/`slices.md`/`slice.md` bundle two changes this repository had not adopted: stable per-criterion ids (`W<n>.<m>`) on slice acceptance criteria, and a human-first-narrative + `### Done when` + fenced `<!-- agent:start -->` shape for issues `/track` opens. This repository's ~140 already-merged W-units use neither.
Chosen: Adopt both, for new units only. Existing checked/delivered units are historical and are not retrofitted or reopened — `track.md` says so explicitly. The stable-id scheme is a natural extension of this repository's existing positional `W3a` unit numbering (never renumber, insert with a suffix instead), so the two conventions reinforce rather than compete.
Rejected: **Keep the older, simpler issue shape** — smaller diff, but leaves this repository permanently behind the kit's drift-detection mechanism (`/track` comparing criterion ids rather than prose), which is the reason the shape changed upstream. **Retrofit existing issues to the new shape** — rejected outright; the kit's own contract forbids rewriting a checkbox or narrative outside the fence, and 140 units is not worth the churn for a cosmetic uniformity gain.
Reversibility: cheap (only affects new issues going forward)

### 2026-08-04 — Adopted the kit's new agent.md lesson on flaky-test fixes
Context: The kit's seed gained "a fix that only changed the odds is not a fix" (intermittent failure traced to a stale connection-pool schema snapshot, found by a tight repro loop rather than trusting reduced test parallelism). This repository's `agent.md` is fully earned, not seeded, so per the installer a new kit lesson is offered individually rather than merged in bulk.
Chosen: Add it. Generic flaky-test lesson, not stack-specific, and `src/engine`'s vitest suite is exactly the kind of surface it applies to. The same lesson was independently approved for the sibling Blog repository minutes earlier, same reasoning.
Rejected: **Skip it** — not earned in this repository specifically; rejected because the lesson's generality outweighs that, same call made for Blog.
Reversibility: cheap

### 2026-08-04 — Kit upgrade to `8d4ffdb`: `/refine` and `/kit-help` overlaid rather than copied
Context: Upgrading the agent kit from `dcd0d8f` to `8d4ffdb`. Two new commands arrive written against the kit's own arrangement — they cite `AGENTS.md §` section names and use `S<n>` slice ids, neither of which is true here: `AGENTS.md` is a pointer to `CLAUDE.md`, and this repository retains the `W` prefix.
Chosen: Install both, and add a short repository-overlay paragraph at the top of each redirecting the citations to `CLAUDE.md` and the ids to `W`. Only the two id occurrences that would be *read as instructions* were rewritten inline (`/slice W<n>` in `/refine`'s routing table; the worked example and step 2–3 ids in `/kit-help`).
Rejected: **Mechanically replace every `AGENTS.md` reference with `CLAUDE.md`** — rejected because that is precisely the failure `AGENTS.md` itself documents: an earlier mechanical rewrite turned nine real references into paths that do not exist. An overlay note is checkable; a global substitution is not. **Skip the two commands** — rejected; `/kit-help` is the orientation entry point and `/refine` is the front door for asks between stages, and a repository missing both diverges from the kit for no stated reason.
Reversibility: cheap

### 2026-08-04 — `Measure-Session.ps1` installed at `tools/`, not `build/`
Context: The kit ships `tools/Measure-Session.ps1`, run as a `SessionEnd` hook, so that reported session costs are measured rather than estimated. This repository has no `tools/` directory and keeps its PowerShell scripts in `build/`, which would otherwise be the obvious home.
Chosen: Create `tools/` and install it there, matching the kit's hook path `${CLAUDE_PROJECT_DIR}/tools/Measure-Session.ps1`.
Rejected: **`build/Measure-Session.ps1`** — one home for PowerShell in this repository, and the naming matches. Rejected because `build/` is wired into the documentation gate and the Docusaurus build; a per-machine session-cost reporter is neither, and putting it there mixes a reporting helper into the repository's build surface. Reversing this costs one file move and two path edits (the hook, and the `CLAUDE.md` line naming it).
Reversibility: cheap

### 2026-08-04 — Adopted the kit's `SessionEnd` cost hook into the tracked `settings.json`
Context: `tools/Measure-Session.ps1` can only run from `hooks.SessionEnd`, which lives in `settings.json` — a file the installer otherwise treats as the target's own, because this repository's copy deliberately pins `model: opusplan` and `permissions.defaultMode: plan`.
Chosen: Add only the `hooks.SessionEnd` key, leaving `$schema`, `model` and `permissions` untouched. No `SessionEnd` hook existed to conflict with, and `pwsh` 7 is on `PATH`. `.claude/session-costs.tsv` is gitignored — it is per-machine and regenerable from the transcripts.
Rejected: **Install the script without the hook** — rejected because a reporting tool nothing invokes is a tool nobody runs; the rule it serves ("do not report a cost you did not measure") then has no mechanism behind it. **Merge the kit's whole `settings.json`** — rejected outright; it would overwrite the deliberate model and permission pins, which is the reason that file is off-limits in the first place.
Reversibility: cheap
### 2026-08-04 — Unattended kit upgrade to `9b8313c`: only the conflict-free gap items applied
Context: `/install-all` ran this repository non-interactively (no session available to answer a fork) against the four-commit gap since the recorded `8d4ffdb` install: `install-all.md` itself, one `AGENTS.md` routing row, a `Measure-Session.ps1` bugfix, and a kit-internal `90-decisions.md` entry that never installs into a target (only the heading, preamble, and `## Open` section do).
Chosen: Apply the three that had a stated deterministic resolution or no real alternative — `.claude/commands/install-all.md` created verbatim (it cites `INSTALL.md`'s own mechanics generically, not this repository's `AGENTS.md §`/`S<n>` scheme, so it needed no repository-overlay paragraph, unlike `/refine` and `/kit-help` at the `8d4ffdb` upgrade); `tools/Measure-Session.ps1` upgraded to the kit's fixed version (byte-identical to the `8d4ffdb` baseline beforehand, so this was a pure version-lag fix — the short-session-id guard and explicit `pwsh` invocation — not a target edit being overwritten); `CLAUDE.md`'s command-routing table gained the matching `/install-all` row kept at `sonnet`/`medium`. Left `.claude/commands/contract.md`, `design.md`, `kit-help.md`, `make-human-docs.md`, `pr.md`, `reconcile.md`, `redteam.md`, `refine.md`, `slice.md`, `slices.md`, and `track.md` untouched — each still carries the `8d4ffdb`-era repository-overlay paragraphs (§ citations routed to `CLAUDE.md`, `W<n>` ids), and `/install-all` treats any same-named command already present as a named fork with no default, never a diff to auto-merge, so these are recorded as needing a decision rather than silently overwritten or silently left stale.
Rejected: **Re-overlay the eleven customized commands against the current kit unattended** — the direction (kit content wins, repository ids and citations get an overlay paragraph) is established, but *which* kit-side wording changed since `8d4ffdb` is a per-file editorial judgment `INSTALL.md` never made deterministic, and guessing it across eleven files with no one to check the result is exactly what an unattended run must not do. **Treat `Measure-Session.ps1`'s divergence the same way (skip, needs a decision)** — rejected because there was no actual target edit in conflict; diffing against the recorded `8d4ffdb` baseline showed zero local drift, so upgrading it is the plain "re-install advances an unedited file" case the kit's own re-running policy describes, not a fork.
Reversibility: cheap — three small, independently revertible changes; nothing destructive, nothing staged or committed.

### 2026-08-04 — Kit catch-up install to `9b8313c`: `resolve.md`'s pagination and authorization fixes documented, not folded into the kit
Context: Diffing `.claude/commands/resolve.md` against the kit's current version during this install surfaced a real divergence with no decision-log entry. This repository's copy fetches review threads with `gh api graphql --paginate` and a cursor on both `reviewThreads` and each thread's `comments`, and states plainly that posting a reply or resolving a thread is an external write requiring authorization. The kit's copy still uses a single `first:100`/`first:10` page and softer "bring only the ambiguous ones" language. Unlike the eleven overlay commands, this is not a repository-specific citation/id rewrite — it is a functional fix, made locally in `a8aa714` ("Resolve agent-kit review findings") the same day the command was first installed verbatim in `0bb42b9`, in response to a PR review on this repository, not to the kit.
Chosen: Keep the local version and record why: a `first:100`/`first:10` page silently drops threads or comments past the page boundary on any PR large enough to matter — exactly the "appears nowhere in that listing" failure mode the command already warns about for `gh pr view` — and the authorization language matches this repository's own `AGENTS.md` rule that resolving or replying is an external write, not covered by the issue-opening carve-out.
Rejected: **Revert to the kit's plain version at this install** — rejected; it would reintroduce a known truncation bug and drop authorization gating this repository's own contract requires, to gain nothing but sameness with the kit. **Leave the gap undocumented** — rejected; per this repository's own install philosophy, an unexplained divergence gets rediscovered as a bug rather than recognized as a decision.
Reversibility: cheap — a future `/install` can still offer the kit's version explicitly if it later adopts the same fixes; nothing here forecloses that.

### 2026-08-04 — Kit upgrade to `9896915`: reconciled two parallel sessions' opposite calls on the same automation question, kept automation
Context: Two sessions upgraded the kit from `9b8313c` in parallel, on separate branches, each unaware of the other. One (merged first, as `#153`) upgraded to `92abff1` — the commit that automates `/slice` to branch, commit, push, and open its own draft PR, ticking `Done when` boxes itself — and adopted that policy in full, reasoning the maintainer had already answered the fork question for this install (adopt) and that splitting the git/PR half from the ticking half would leave `/track`'s auto-close relying on a signal this repository would not be producing. The other, on this branch, advanced four commits further to `9896915` (a `UserPromptSubmit` context-size warning hook, `Measure-Session.ps1` defaulting to JSON with `-Human` for the table plus a vendor-detection guard, and Pester CI for `tools/*.ps1`) and, not knowing `#153` had already merged the opposite call, recorded a decision to keep the pre-`92abff1` manual-gate workflow instead — leaving `slice.md`/`track.md`/`kit-help.md`'s workflow section and the `AGENTS.md` *Tracking work* carve-outs untouched.
Chosen: Keep `#153`'s automation — it is the merged, operative decision on `main`, and this branch's rejection of it was made in ignorance of that merge, not as a considered override of a live policy. Rebasing this branch onto `main` auto-merged `slice.md`/`track.md`/`pr.md`/`kit-help.md` cleanly from `main` (this branch's kit-upgrade commit never touched those four files, so there was no textual conflict, only the contradiction between the two decision-log entries and `kit.json`'s version pin). Pinned `kit.json` at `9896915` rather than rolling back to `92abff1`: it is a strict superset — the same automation, plus the four independent, non-conflicting fixes this branch's session added. Everything that session installed cleanly stands: the `UserPromptSubmit` hook in `.claude/settings.json`, `tools/Measure-Session.ps1`/`tools/Measure-Session.Tests.ps1`, `.github/workflows/verify.yml`, `install-all.md`'s two-hook wording, and the *Session boundaries*/*Budget discipline* `CLAUDE.md` additions.
Rejected: **Revert `main` to the manual-gate policy, undoing `#153`** — rejected; it would overturn a decision already accepted and merged by the maintainer, on the grounds of a rejection this branch's session reached without knowing that merge existed. **Roll `kit.json` back to `92abff1` instead of advancing to `9896915`** — rejected; nothing in the four later commits conflicts with automation, so there is no reason to leave the hook/measurement/CI fixes uninstalled just to match `#153`'s exact pin.
Reversibility: cheap — automation can still be revisited as its own decision later; nothing here is destructive, and the four independent fixes are each separately revertible.

### 2026-08-05 — Known-and-retained implementation gaps: `world-graph` tick systems
Context: `20-contract.md` §4.3–§4.22 specifies twenty tick systems in a fixed order, and §12's event table names emit sites in most of them. `src/engine/src/kinds/world-graph/tick/pipeline.ts` registers all twenty and runs them in that order — the ordering, the `processingTick` guard, and the "finalize exactly once" assertion are all real — but five of the twenty are not doing what the contract describes. Read against the source rather than against the delivery plans, the state is: `construction` (system 12), `buildings` (system 13) and `alerts` (system 19) are `(frame) => frame`, fully no-op; `cleanliness-wear` (system 14) implements one delta source only, the unresolved-incident litter penalty against `Building.cleanliness`, and none of the other documented sources, and never touches `wear` at all despite the system's name; `incidents` (system 16) resolves incidents whose `expiresAtTick` has passed and applies their `onResolve` effects, but never *rolls* a new incident, so the only incidents that exist are the ones `guest-service` creates from product litter. Everything else in the pipeline is genuine, including `finance`'s exact proration (§9.4), the objectives/failure terminal-identity logic, and `tick-finalize`'s cleanup.
Chosen: Record the five as known-and-retained, named individually, rather than softening §4's system descriptions or deleting the undelivered rows from §12's event table. The contract describes the target and is the reason a later unit knows what to build; this register is where "is it built?" is answered. §12's event rows are now marked *specified, not yet delivered* and point here, which was the same treatment `story-graph` §8.4 took at the time for its own six then-undelivered events (all six landed with W86). Naming the partial ones precisely matters more than the fully-stubbed ones: a system that returns `frame` unchanged is obvious in one line of source, whereas `cleanliness-wear` looks implemented and is the one most likely to be mistaken for complete.
Rejected: **Rewrite §4.12–§4.21 to describe only what runs today** — rejected; it would destroy the specification that the remaining units build against, and the world-graph contract's whole value is that the tick pipeline was specified in full before it was built (that is what `12-world-graph-kind.md` §5's batch invariance argument depends on). **Leave the gaps recorded only in the delivery plans (`plans/46`, `plans/48`)** — rejected; a plan documents one unit's scope at the moment it was written, and nobody re-reads a merged plan to answer "does this system work?". **Track them as GitHub issues instead of here** — not rejected so much as downstream: `/track` reads `design/30-slices.md`, and this register is the input that lets a work unit be written against a real gap. Revisit when: each system's own build unit lands, at which point its row moves out of this entry rather than the entry being edited in place.
Reversibility: cheap — documentation only; no code or contract behaviour changes.
**Amended 2026-08-20 by W81.** `construction` (system 12) is real as of this unit and leaves the list below. Re-reading systems 9 and 11 against the source while slicing W81 found the register incomplete rather than wrong: `task-generate` (system 9) and `staff-work` (system 11) were never on this list — both looked complete because every other documented task kind they touch (`clean`, `service`) was wired — but `StaffTaskType` and the `task-assign` comparator have always included `build` and `restock` as options neither system ever produced or applied. **The gap is seven systems, not five.** W81 wired the `build` half of both (a construction-site candidate in system 9, and status marking in system 11, with the effort application and completion itself living in system 12); the `restock` half is still missing and is W82's scope. `buildings` (system 13) and `alerts` (system 19) remain fully no-op; `cleanliness-wear` (14) and `incidents` (16) are unchanged from the description above.
**Amended again 2026-08-20 by W82.** The `restock` half W81 left open is wired: `task-generate` (system 9) now generates a restock candidate per below-capacity product, `staff-work` (system 11) marks a restocker's task `in_progress` on arrival — mirroring how it already treats `build` — and `buildings` (system 13) applies the assigned restocker's effort to finite inventory, clamped once at each product's capacity, and completes the task. `buildings` is real as of this unit and leaves the list below. `task-generate` and `staff-work` are now fully wired for every documented task kind (`service`, `clean`, `restock`, `build`) and leave this register entirely. **Three systems remain**: `alerts` (19) is fully no-op; `cleanliness-wear` (14) and `incidents` (16) are unchanged from the 2026-08-05 description.
**Amended again 2026-08-20 by W83.** `cleanliness-wear` (system 14) is real as of this unit for four of its five documented sources: `service` (deferred from system 4), `staff` (deferred from system 11, including cleaning's `onResolve` recovery), `policy` (deferred from system 1), and `litter` (ambient, computed here from unresolved litter-kind incidents) now compose in one sum per building/meter and clamp once, per §9's "systems 1, 4, and 11 explicitly defer building-meter deltas to system 14" rule; wear now moves and a zero-wear open or closed building becomes `broken`. The contract's third ordered slot, `incident`, has no independent mechanism the contract or the source distinguishes from `staff`'s deferred `onResolve` effect (see the `AskUserQuestion` resolution this unit's session recorded) and is left a no-op placeholder in the source's own comment — a future unit that gives it real content should also correct this entry rather than leaving both stale. **Two systems remain**: `alerts` (19) is fully no-op; `incidents` (16) is unchanged from the 2026-08-05 description.
**Amended again 2026-08-21 by W84.** `incidents` (system 16) is real as of this unit: it resolves due/condition-met occurrences as before, and now also rolls new ones by declared scope (world/zone/building), each definition's own trigger condition, roll chance, and selection weight, blocked by an active or still-cooling-down occurrence of the same definition at the same scope instance, using a per-call `tickRng("incidents")` handle so a split batch stays byte-identical to the whole one (§4.18, §5). `incidents` leaves the list below. **One system remains**: `alerts` (19), fully no-op.
**Amended again 2026-08-21 by W85, closing this entry.** `alerts` (system 19) is real as of this unit: still-locked achievements are evaluated by definition id against the post-resolution state first, with an unlock writing `unlockedAchievementIds.<id>.exists` under the core `achievement_unlocked` reason; then the three closed alert families — active incident, broken building, and scenario resolved — derive from the current tick's own source set, keyed on published ids only, raising a new alert only for a semantic key no uncleared alert already represents and marking a no-longer-active source's alert cleared. `alerts` leaves the list below. **Zero systems remain — every row this entry ever named is now real, and it needs no further amendment.**
Reversibility: cheap — documentation only.

### 2026-08-05 — Known-and-retained implementation gaps: `simulation` end-of-week systems
Context: `20-contract.md` §3 fixes the end-of-week systems in a normative order (fourteen at the time of writing; fifteen since W57 inserted `week_limit`), and §15 claims the contract's shape is whole. `src/engine/src/kinds/simulation/endOfWeek.ts` runs all fourteen in exactly that order and emits `kind.simulation.system.ran` for each, so the ordering property §3 exists to fix is genuinely delivered and genuinely tested. **Five of the fourteen bodies return their input unchanged: `inventory`, `relationships`, `events`, `headline`, `achievements`.** The other nine are real: `needs` (weekly drift with a single clamp and one `StateChange` per touched need, against provisional rates), `opportunities` (expiry only — revoke and offer are stubbed), `goals` and `failure` (full condition evaluation, `consecutiveWeeksSatisfied` accounting, and the `goalFailurePrecedence` tie-break), `employment`/`financeIncome`/`housing` (W53 — application resolution and hiring, performance drift and uncontested promotion, wage and overtime payment, unconditional rent levy), `education` (W54 — weekly enrollment advance, attendance accounting, the `CourseFailureRules` pass/fail decision, skill and credential awards), and `financeReconcile` (W55 — late fee, arrears, and one-rung eviction advancement). Each remaining stub carries a doc comment naming what it needs, and all five are blocked on content definition types the "Stable Life" slice deliberately did not wire.
**Amended 2026-08-08 by reconciliation.** This entry originally named *ten* stubs; W53, W54 and W55 turned five of them into real logic and none of the three updated it. Because `20-contract.md` §15 deliberately keeps no second copy and points readers here for "is this built?", the stale list was the single most misleading statement in the design — five shipped systems reported as no-ops. The list above was re-derived from source, not from the delivery plans. The standing obligation this creates: **a slice that turns a stub into real logic edits this entry in the same PR.**
**Amended again 2026-08-10 by reconciliation, and the obligation above did not hold.** Two units since — W56 (possessions, places and people) and W57 (events, opportunities, headlines, achievements) — turned four more of the five into real logic and neither edited this entry. Re-derived from source again: **`relationships` is the only remaining stub**, still `(state) => state`. `inventory` runs per-item maintenance decay against `MaintenanceRule.intervalWeeks` and emits `item_condition_decayed`; `events` fires scheduled events unconditionally, then rolls weighted eligible ones, queues `PendingEventResponse`s, and moves `strangenessBase`; `headline` filters by derived strangeness and draws from `HeadlinePoolState`; `achievements` evaluates conditions against flags written earlier in the same pass. `opportunities` is no longer "expiry only" either — it revokes, expires and offers, in §2.3's stated order. W57 additionally inserted a fifteenth system, `week_limit`, which is real from the moment it landed.
**A stronger sentence is not the fix, and this is the second piece of evidence for that.** The 2026-08-08 amendment wrote the obligation into the entry and two slices walked past it. This has the same shape as the *emitted → registered* gap `20-contract.md` §10 records — a rule with no gate, checked only when someone compares the two sets by hand. Naming it here rather than restating the obligation a third time, because the third time would be the padding.
Chosen: Record the remaining stubs by name here, and narrow §15's claim in the contract to say explicitly that "the shape is whole" is a statement about types and specification, not about implementation — pointing here for the current list rather than restating it. The stubs stay stubs: they are correct as stubs, because a system that runs in order and does nothing is materially different from a system that is absent, and §3's ordering guarantee is exactly what the empty bodies preserve. `history` is *not* on this list and must not be added to it — it is unadopted state (§2), so having no system is the correct behaviour, not a gap.
Rejected: **Delete the stub functions and shorten the pipeline to the real systems** — rejected; it would silently change the `system.ran` event stream that §11 says is the ordering regression detector, and re-inserting a system later would then be a behavioural change rather than filling in a body. **Restate the list inside §15 itself** — rejected on this repository's single-ownership rule; two copies of a list that changes every time a system lands is a guaranteed drift surface, and the copy that goes stale is always the one in the document nobody edits when code merges. (The 2026-08-08 amendment above is evidence for the rule, not against it: one copy went stale, and one copy was all that had to be fixed.) **Treat the remaining five as a defect rather than a retained gap** — rejected; they are the documented, deliberate scope boundary of the vertical slice, not an oversight. Revisit when: each system's content definition type is wired, one system at a time.
Reversibility: cheap — documentation only.

### 2026-08-05 — Experiments and content-pack seams: deferred, not forgotten
Context: Three specified seams have no implementation and no current consumer. `SessionHost.experiments` and the `ExperimentSource` port (`10-design.md` §4, §5.5) are named as a host-supplied port; `EmittedRecord.experiments` is the field that would carry an assignment out through the observability boundary; `ContentRegistry.resolution` is the pack-resolution record that `11-content-packs.md` makes `campaignVersion` a digest of. All three are post-MVP by the same dependency: they only mean anything once an ordered pack set can be resolved, and content packs are themselves post-MVP.
**Amended 2026-08-08 by W59.** The revisit condition below fired: content-pack work started, and W58 and W59 built two of the three. `ContentRegistry.resolution` is real (`registry/packs.ts` `computeResolutionId`), and so are `ExperimentSource`, `applyExperimentGates`, `resolveBucketKey` and `resolveExperimentAssignments` — all now exported from `src/engine/src/index.ts`, because `10-design.md` §5.5 puts the composition they serve (one registry per distinct assignment combination, one `Engine` per registry) *above* the session seam, and a host that cannot name them cannot do the job the design assigns it. **`EmittedRecord.experiments` is the one that did not get built, and the reason is a contract tension worth naming rather than a missed edit.** §5.5 places pack resolution host-side, above `createSessionLayer`; `05-observability.md` §6 has the session store stamping the assignment map onto every record. The store receives an already-resolved `ContentRegistry`, never the candidate pack array, so it has no way to derive the `experimentId` set that map is keyed by — which leaves `SessionHost.experiments` declared, exported, and read by nothing. Either the field carries a resolved assignment map rather than the port, or the store gains the candidate packs; both change `10-design.md` §4. **Retained knowingly, not overlooked:** W59's done-when criteria are all met without it, and picking one side inside an implementation PR would settle a public seam by accident. Revisit when: the first consumer needs an event attributed to a variant — that is the moment the tension has to be resolved rather than recorded.

**Amended 2026-08-26 by contract normalization.** The tension is resolved in favour of the already-resolved map. `SessionHost.experiments` is `Readonly<Record<string, string>>`: the host uses `ExperimentSource` while it still owns the candidate packs, removes `null` (not-enrolled) assignments, selects the registry and matching engine, then supplies the narrowed map to the session layer solely for stamping `EmittedRecord.experiments`. Candidate packs do not cross the seam. That alternative was rejected because the layer already receives a fixed `Engine` and `ContentRegistry`; giving it unresolved packs would make it responsible for selecting replacements for both, widen the composition root, and duplicate the host-side resolution §5.5 already assigns. Keeping `ExperimentSource` in the field was also rejected because the layer cannot discover which experiment ids to ask it about without those packs. The port remains exported and unchanged; only where its result crosses the seam is settled.

Chosen initially: Record all three explicitly as deferred, in one entry, so they read as a decision rather than as three separate oversights someone rediscovers by grepping the design for types with no implementation. The 2026-08-26 amendment resolves the public seam but does not claim the record-stamping implementation exists; the specification still makes that remaining deferral safe. `06-extensibility.md` §6's rule governs it: an experiment assignment can never reach resolution, and that constraint is worth having written down before anyone builds against it rather than after.
Rejected: **Delete the three from the design until they are built** — rejected; `ContentRegistry.resolution` in particular exists to answer a question the envelope otherwise cannot ("two players on the same campaign version with different packs are playing different games"), and removing it loses the reasoning, not just the field. **Fold them into the existing §2 deferred-by-decision register in this file** — rejected only because that register indexes items that live elsewhere, and these three currently have no owning revisit condition recorded anywhere; once one does, it belongs there. Revisit when: content-pack work starts, which is the first moment any of the three has a real consumer.
Reversibility: moderate — the field is public TypeScript surface, although no shipped code reads it. Reversing to candidate packs would also require an engine/registry selection mechanism inside the session layer, not just another type edit.

### 2026-08-05 — Two registry-build entry points, one of which validates
Context: `buildContentRegistry` (`src/engine/src/core/registry/build.ts`) assembles and freezes a `ContentRegistry` from already-built campaigns: it rejects duplicate campaign ids and writes into the protected `core.reason.*` namespace, merges core, kind and campaign strings, and freezes both maps. It does not run Tier 1 or Tier 2 validation. `buildValidatedContentRegistry` (`src/engine/src/core/validation/tiered.ts`) is the sanctioned path: it runs the core-owned Tier 1 checks and each campaign's `Kind.validateCampaign`, checks every used kind's `reasonMessages` for completeness, and only then delegates to `buildContentRegistry` — so "an unvalidated registry can never be frozen" holds by construction for anyone entering through it. Both are exported from the package.
Chosen: Keep both public, with the split as it stands, and record it as a deliberate API shape rather than leaving it to be inferred from two similarly named exports. The lower-level primitive earns its place: it is what the validating path delegates to, it is independently testable without a `KindRegistry`, and collapsing the two would put validation inside the assembly step, where a caller who has already validated cannot skip it. The named risk is real and is the reason this is written down: **nothing stops a consumer from calling `buildContentRegistry` directly and freezing an unvalidated registry**, and the engine downstream of that point assumes a pre-validated registry throughout (every kind reads `Campaign.content` through an unguarded cast — see this file's own §3 entry on that). The type system does not distinguish the two results; only the function name does.
Rejected: **Un-export `buildContentRegistry`** — the obvious fix, and rejected for now rather than on principle: it is currently the direct entry point for existing tests and callers that build a registry without a kind registry to validate against, so un-exporting it is a real breaking change to buy a guarantee the naming already signals. **Give the validated path a distinct branded return type** so an unvalidated registry cannot be passed to `createEngine` — the structurally correct answer, and the one to reach for if this ever bites; not taken now because it changes a public type across every consumer to defend against a mistake nobody has yet made. Revisit when: a second composition root exists, or the first time a caller actually freezes an unvalidated registry — either makes the branded type worth its cost.
Reversibility: moderate — un-exporting or branding later is a breaking change for consumers, which is exactly why the risk is recorded now rather than left implicit.

### 2026-08-05 — `SessionStore`'s error channel is a thrown `Error`, and that is the contract
Context: `20-contract.md` §7 types `createSession`, `loadGame`, `getScene`, `getView`, `getStrings` and `saveGame` as returning `Promise<SessionHandle>` / `Promise<Scene>` / `Promise<SaveHandle>` — none of which is a `CommandResult`, and none of which has any field an error could travel in. Only `submitAction`/`previewAction` return `SessionActionResult`, which carries `errors`. The implementation (`src/engine/src/core/session/store.ts`) therefore throws a plain `Error` for every failure those signatures cannot express: an unknown `sessionId` or `saveId`, a `createGame` the engine rejected, and a `loadGame` whose envelope resolution failed. The throws are consistent and carry the reason code in the message (`session store: loadGame rejected — ${code}`). This was already noted informally in `plans/14-w7-session-store.md`, Design item 1, which observes that no `ReasonCode` fits "the session id itself doesn't exist" because that is a host-routing error rather than a game rejection.
Chosen: Accept the throw as the de-facto contract and record it here, where it is findable, rather than leaving it in one merged plan's design section. The distinction the current shape draws is defensible: a rejected *action* is part of the game and belongs in a structured result a client renders; an unknown session id is a caller bug or a routing failure and belongs in the exception channel, the same category as `mustDeserialize`'s "a stored blob failed to deserialize against its own engine". Two save-boundary codes (`save_requires_migration`, `migration_failed`) are registered in `BASE_REASON_CODES` anyway, so the vocabulary and its localized messages exist for whenever a structured channel does.
Rejected: **Change the six signatures to return `CommandResult<T>`** — the consistent answer, and rejected for now because it is a breaking change to every client and MCP tool for cases none of them currently handles differently from a thrown error; the MCP adapter already maps a throw to a tool error. **Leave it undocumented on the grounds that the types already say it** — rejected; the types say what is *returned*, and are silent on what happens instead, which is precisely the kind of gap this register exists to close. Revisit when: `loadGame`'s migration failures need to reach a player rather than a log — that is the first case where the difference is user-visible rather than operational, and the two registered codes are already waiting for it.
Reversibility: moderate — widening the return types later is a breaking API change; the reason codes being pre-registered is what keeps the cost to signatures rather than vocabulary.
**Superseded in part, 2026-08-06** — the throw remains the channel, but it is no longer a plain `Error` carrying a code in its message. See *`SessionStoreError` replaces the plain throw* below.

### 2026-08-05 — Two independent lock domains in the session store
Context: `src/engine/src/core/session/store.ts` holds a serialized blob per session and mutates it in place, so every command is a read-modify-write across an `await`. It serializes them with two keyed lock domains, `sessionLocks` and `profileLocks`, each a `Map<string, Promise<unknown>>` chained through one `runExclusive` helper. `sessionLocks` queues everything touching one session's blob — `resumeSession`, `submitAction`, `previewAction`, `saveGame` — behind its predecessor for that session; `profileLocks` separately queues `upsertAchievements`, whose load-merge-save is its own read-modify-write and which two *different* sessions can enter concurrently, since sharing a `profileId` across sessions is the entire point of a profile. Different sessions interleave freely: the domains are keyed, not global. This is asserted by the store's concurrency tests and was absent from §7 entirely.
Chosen: Record it as a decision and state it in §7, which now describes both domains, the interleaving property, and why locking is a store-layer concern that cannot affect `serialize()` output. Two domains rather than one is the load-bearing part: a single global lock would serialize unrelated players, and session-keyed locking alone would leave the cross-session profile race open, which is the specific bug the second domain closes. It belongs in the contract because a second `SessionStore` implementation must reproduce it — an implementation that serialized only per session would pass every single-session test and corrupt profiles under two sessions sharing one.
Rejected: **Leave it as an implementation detail of the in-memory store** — rejected; §7 is the contract a second implementation is written against, and a concurrency property that only exists in one implementation's source is not a contract, it is an accident that happens to hold. **Collapse to one lock domain keyed by session** — rejected; it does not serialize the cross-session profile upsert at all, which is the case that motivated the second domain. **Collapse to one global lock** — rejected; correct but it discards cross-session concurrency, which is the property a hosted layer needs most.
Reversibility: cheap for the documentation; the locking itself is load-bearing and test-asserted, so changing it is not.

### 2026-08-05 — The save-envelope checksum covers `{ state, replayCompatible }`, not the whole envelope
Context: `20-contract.md` §10.2 lists `checksum: string` on `SaveEnvelope` and says nothing about its scope. `src/engine/src/core/persistence/envelope.ts` computes it as `sha256(canonicalStringify({ state, replayCompatible }))` — so `saveFormatVersion`, `serializationVersion`, `engineVersion`, `kindId`, `kindVersion`, `campaignId` and `campaignVersion` are all outside it. Those outer fields are instead protected by explicit cross-checks at load: `campaign.kindId` must match the outer `kindId`, and the outer `kindId`/`campaignId` must match the embedded (and therefore checksummed) `GameState`'s own. `replayCompatible` is inside the checksum specifically because it is the one field with no such cross-check available — flipping a migrated save's `false` back to `true` in a stored blob would otherwise silently defeat the sticky-forward rule §10.2 documents.
Chosen: Record the actual scope as the accepted design and state it in §10.2 rather than leaving the field unqualified. The reasoning holds: a checksum over the whole envelope would be self-referential unless the field were excluded from its own input, and the version fields are exactly the ones a legitimate migration path may need to compare *before* trusting the payload — cross-checking them against the checksummed state is strictly more useful than hashing them, because a mismatch names which field disagrees instead of only reporting "corrupt".
Rejected: **Widen the checksum to the whole envelope minus `checksum`** — rejected; it converts every specific cross-check failure into one undifferentiated corruption error, and the cross-checks are what let `resolveSaveEnvelope` distinguish `invalid_state` from `unknown_campaign` from `save_requires_migration`. **Leave §10.2 unqualified** — rejected; "checksum" with no scope reads as "the whole thing", which is the wrong assumption for anyone writing a second store or a save-file tool. Revisit when: a field is added to `SaveEnvelope` that has neither a cross-check nor checksum coverage — that field's protection has to be decided at the moment it is added, not inferred later.
Reversibility: cheap for the documentation; changing the scope would invalidate every existing save.

### 2026-08-05 — `Engine.kinds` exposed, so the session store reads one kind registry rather than taking a second
Context: `SessionStore`'s `saveGame`/`loadGame` need kind metadata outside gameplay — `Kind.version` to stamp `SaveEnvelope.kindVersion`, and `Kind.migrateState` to dispatch migration (`20-contract.md` §10.2). The store's options previously would have taken its own `kinds` registry alongside the `engine`, which is two independently-suppliable references to something that must be the same object. `src/engine/src/core/kernel/types.ts` now declares `readonly kinds: KindRegistry` on `Engine`, and `createInMemorySessionStore` reads `engine.kinds`. Raised in review on PR #92.
Chosen: Keep the exposed member and add it to §4's `Engine` interface, which was missing it. The argument is structural, not convenience: a second registry option could silently disagree with the one the engine actually resolves `state.kindId` against, and the failure would be a save stamped with a `kindVersion` from a kind that never played the game — detectable only at load, in a different process, possibly months later. Reading it off the engine makes the disagreement unrepresentable. It is `readonly` and the registry is already a frozen, engine-owned set (§4), so exposing it grants no mutation the host did not already have at construction.
Rejected: **Keep the second `kinds` option and document that it must match** — rejected; "must match" enforced by documentation is exactly the class of invariant that holds until it doesn't. **Have the store take a narrower accessor (`kindFor(kindId)`) instead of the whole registry** — rejected as more surface for no benefit; the registry is already frozen and the store's two uses are ordinary lookups.
Reversibility: cheap — removing the member later means reintroducing the option, which is a small breaking change to store construction only.

### 2026-08-05 — `system:"view"` is a third normative RNG stream
Context: `20-contract.md` §8 described the MVP as using the `action` stream plus one `system` stream, `system:"start"`. `src/engine/src/core/kernel/engine.ts` derives a third: the read-only calls (`scene`, `availableActions`, `view`) build their `KindContext` from `{ kind: "system", system: "view", seq }`, where `seq` is the current action-log length. It is a real derivation and a real stream key, hashed like any other, established in `plans/09-w3-pure-engine-kernel.md` Decision 3.
Chosen: Record it and list it in §8 alongside the other two. The reason it exists is worth keeping: `KindContext` is one type, so a read path has to supply an `rng` handle from somewhere, and supplying the *action* stream's would mean an accidental draw during rendering perturbs the next `submitAction` at the same `seq` — a determinism bug that would reproduce only when a client happened to render between two actions. A separate stream removes the failure mode by construction, at the cost of one `StreamId` encoding. Nothing draws on it today and nothing should: projection is a narrowing of state, not a resolution. It is normative anyway — the encoding is part of the contract (§8's stream-id mapping is normative in full), so changing it would change every seeded outcome the day a kind does draw.
Rejected: **Leave §8 saying "one `system` stream"** — rejected; it is simply false against the shipped engine, and §8's own claim that the `StreamId` → string mapping is normative makes an unlisted live stream a contract gap rather than a detail. **Have read paths take no `rng` at all** (a `KindContext` variant without one) — the cleaner design in the abstract, and rejected because it splits `KindContext` in two for every kind to satisfy a constraint the stream separation already enforces.
Reversibility: cheap for the documentation; the stream key itself is normative and changing it is not.

### 2026-08-05 — `previewAction` is deliberately not one of the spanned commands
Context: `05-observability.md` §6.1 names five commands that get a trace span and a stamping decorator: `createSession`, `resumeSession`, `submitAction`, `saveGame`, `loadGame`. `previewAction` is not among them, and `src/engine/src/core/session/store.ts` implements it accordingly — it takes the per-session lock (so it cannot evaluate one version of a session while a neighbouring command persists another), but it does not go through `withCommand`, does not increment `attemptCounter`, does not write `record.blob`, and does not touch profile persistence. On the engine side, `previewAction` runs the same `advance` path against a null emitter and emits no action lifecycle event.
Chosen: Record the exclusion as deliberate and state the store-side half in §7, which previously described the query/command split without saying which side `previewAction` falls on. It is a query that happens to run the write path: ordered like a write, because it must not read a torn state, and recorded like a read, because nothing it does is observable afterwards. The "emits no lifecycle event" guarantee is *already* in the contract — §4 states it — so the gap was never the engine half; it was that §7's own list of what a command does (span, attempt counter, blob write, profile upsert) never said `previewAction` opts out of all four.
Rejected: **Give `previewAction` a span and an attempt number for observability parity** — rejected; incrementing the attempt counter would make a preview indistinguishable from a rejected submission in the event stream, and the counter is what disambiguates the identical `(gameId, seq, ordinal)` two rejected attempts produce (05 §5–§6). A preview that consumed an attempt number would corrupt that. **Drop the session lock so a preview never blocks a submission** — rejected; a preview evaluated against a blob mid-overwrite could report a placement valid that the very next submission rejects, which is the exact failure preview exists to prevent.
Reversibility: cheap.

### 2026-08-05 — `advance_ticks` with a malformed `ticks` param returns `unknown_action`
Context: `20-contract.md` §11 registers `ticks_not_positive` for `advance_ticks` with `ticks` less than 1, and `tick_limit_reached` for exceeding the campaign cap. It says nothing about a `ticks` param that is *missing* or not an integer. `src/engine/src/kinds/world-graph/tick/batch.ts` handles that case by returning `core.reason.unknown_action` — the same code the kind returns for an action id it does not recognize at all. So `advance_ticks` with no params and `advance_tickz` are indistinguishable to a client.
Chosen: Accept the current behaviour and record it, rather than adding a code now. It is a repurposing, and worth naming as one: `unknown_action` means "the kind did not recognize this submission", and a verb whose required parameter is absent or of the wrong type has not been recognized as a well-formed submission — that reading is defensible and matches how the core treats the code elsewhere (05 §8 omits `actionId` from `core.action.rejected` for exactly this code, on the grounds that the kind did not recognize the id either). The concrete cost is small today: `advance_ticks` is the only world-graph verb whose params are structurally required, and a client that renders the verb from `availableActions` and submits an integer never hits it.
Rejected: **Add a dedicated `malformed_params` (or similar) code now** — rejected for this pass, not on the merits. A malformed-parameter code is arguably the right long-term answer and would be genuinely cross-kind: `story-graph` already distinguishes its own case (`unexpected_params` for a kind that declares none), simulation's `plan.*` verbs have required params too, and a code in the base set would serve all three. It is not added here because doing it properly means deciding the shape once across three kinds and the base vocabulary — a contract change, not a bug fix — and because the current behaviour is not wrong so much as coarse. **Reject with `ticks_not_positive` instead** — rejected outright; a missing param is not a non-positive one, and conflating them would give a client a message that names a value the caller never sent. Revisit when: a second kind needs the same distinction, or a client is actually observed unable to tell a typo'd verb from a malformed one.
Reversibility: cheap — adding a code is additive by §12's own "additive, never renamed" rule, so nothing here forecloses the better answer.

### 2026-08-06 — The session-store seam moved down: `SessionPersistence`, not `SessionStore`, is the host port
Context: `06-extensibility.md` §3 listed `SessionStore` as host-suppliable and §4's `SessionHost` carried `sessions: SessionStore`, which never reconciled with `createSessionLayer` *returning* one. Building browser checkpoints (W61) forced the question: the site needed durable records, not a different store. `src/engine/src/core/session/store.ts` now composes a core-owned store over an optional `SessionPersistence` — a pair of record stores for `StoredSessionRecord` and `StoredSaveRecord` — and `SessionHost` carries `registry`, `persistence?`, `profiles?`, `clock?` and `recordSink?`.
Chosen: Draw the seam one level below `SessionStore` and say so in `20-contract.md` §7.2 and `10-design.md` 06 §3/§4/§5.2. The store's own behaviour — two lock domains, the stamping decorator, save-envelope assembly, idempotent profile upsert — is four invariants a host would have to re-implement and nobody would check. A host that wants Postgres wants durable records, not a different concurrency model.
Rejected: **Keep `SessionStore` as the port and let hosts implement it whole** — rejected; that is the shape that produced a specification nobody could build against for four units. **Leave `SessionHost` documented as-is and treat the code as an unsanctioned divergence** — rejected; the code resolved a gap this register had been carrying since W7, correctly, and the specification was the side that was wrong.
Reversibility: moderate — `SessionPersistence` is exported and a published shape, so narrowing it later is breaking; widening it is additive.

### 2026-08-06 — `SessionStoreError` replaces the plain throw, and its three new codes are registered
Context: the 2026-08-05 entry above accepted a plain `Error` with the reason code interpolated into its message. `SessionPersistence` made that untenable: a storage failure is a condition a *player* sees ("could not be saved locally"), and a client reading it out of an English message is precisely what `20-contract.md` §12 and `09-clients.md` §3 forbid. The shipped `SessionStoreError` carries `operation` and a typed `code`, but three of its eight codes — `unknown_session`, `unknown_save`, `storage_failure` — were in no vocabulary and had no localized string.
Chosen: Register all three in `BASE_REASON_CODES` (§12) with shipped `core.reason.*` strings, so every member of `SessionStoreErrorCode` is a real `ReasonCode` a client renders through the string table. Also fixed: any exception an adapter raises is caught and re-raised as `storage_failure`, so a host's own exception type never crosses the boundary.
Rejected: **Narrow the JSDoc to say these are host diagnostics, not client-renderable** — rejected; the browser demo already renders a storage failure to a player, so the narrower claim would have been false the day it was written. **Invent a separate error vocabulary beside `ReasonCode`** — rejected; §12 is additive by rule, so there is no cost to growing it and a real cost to having two.
Reversibility: cheap — codes are additive and never renamed.

### 2026-08-06 — `isReadOnly` partitions `DerivedPath`; not every derived path is read-only
Context: `20-contract.md` §7.1 said a `Modifier.target` may "never" be a §6.1 `DerivedPath`, and §6.1 closed with "derived paths are read-only". But §6.1's own motivating example is a modifier that *sets* `player.needs.*` for three weeks, and that is a `DerivedPath` — so the literal rule made the section's own example a Tier 1 error and left the base/derived layering with nothing to layer. `src/engine/src/kinds/simulation/derived.ts` resolved it by treating only the four formula-only paths as read-only.
Chosen: The code's partition is canonical, and both §6.1 and §7.1 now state it as a table: derived paths *with a stored base* (`player.needs.*`, `player.attributes.*`, `player.skills.*`) are legal `Modifier` targets; the four with no stored counterpart (`player.housing.quality`, `player.career.effectivePerformance`, `calendar.energyRecoveryRate`, `world.strangeness`) are `read_only_field`. §14's Tier 1 check is written against the partition, not the union. The distinction is *has a writable field*, not *is computed on read*.
Rejected: **Make every `DerivedPath` read-only in code** — rejected; it deletes the mechanism §6.1 exists to describe.
Reversibility: cheap — a documentation correction over already-shipped behaviour.

### 2026-08-06 — Save checksums use a portable SHA-256 library, not async Web Crypto
Context: `13-playable-web-demo.md` §4 named Web Crypto SHA-256 as the browser checksum mechanism and explicitly permitted `saveGame`/`loadGame` to become async for it. `src/engine/src/core/persistence/envelope.ts` instead replaced `node:crypto` with `@noble/hashes` and kept `computeChecksum` synchronous.
Chosen: Keep the synchronous library, and record the two costs plainly in §4 rather than let them pass as implementation detail — the engine package now carries a runtime dependency where it had none, and it hashes with library code rather than the platform primitive. `crypto.subtle.digest` is async, so adopting it means async-ifying `computeChecksum`, `buildSaveEnvelope`, and every caller and test between, to obtain a digest that is byte-identical either way. The envelope, hex digest, and canonical bytes are unchanged, which is the only part that is contractual.
Rejected: **Switch to Web Crypto and propagate async** — rejected on cost, not merit; it remains the better answer if a synchronous checksum ever stops being needed. **Ship a browser-only checksum path** — rejected outright by §4's own "do not add a second checksum algorithm".
Reversibility: cheap in contract terms (the digest is the contract), moderate in code (the async refactor is real).

### 2026-08-06 — `__GAME_ENGINE_PRODUCTION__` is a build-time flag, documented as such rather than made a port
Context: `src/engine/src/core/observability/emitter.ts` reads a compile-time global to decide whether it is a shipped build, falling back to `process.env.NODE_ENV` when absent. `site/vite.config.ts` defines it. It appeared in no port catalogue, so a non-Vite browser embedder would silently get dev-mode emitter behaviour.
Chosen: Document it in `06-extensibility.md` §5.6 as the one build-time flag, explicitly not a port, naming the asymmetry: Node hosts define nothing and get the right answer; browser hosts must define it or fall through to *not* production. It cannot change `serialize()` output, which is why §2 permits it at all.
Rejected: **Move it onto `EngineHost` as a runtime value** — rejected; the point of a compile-time literal is that dev-only work can be eliminated by the bundler, and a constructor argument cannot be tree-shaken. **Leave it undocumented because the bundler config sets it** — rejected; that is true of exactly one embedder.
Reversibility: cheap.

### 2026-08-06 — Browser checkpoints become locally durable; `13` §5 rewritten rather than the code reverted
Context: `13-playable-web-demo.md` §5 required same-page-only checkpoints and said in terms that React "must not write a raw state or save envelope into `localStorage`", because "no browser storage port exists" and durable saves "require a host-owned persistence adapter or a new store port and therefore their own contract and slice". The port was then built (above) and `site/src/play/composition.ts` supplies a `localStorage` adapter — with no contract and no slice, and with `put` keyed on `campaignId` while `get` reads by `saveId`, so nothing it wrote was ever retrievable.
Chosen: Specify it. §5 is now Revision 2: the client still persists nothing and still holds only a `SessionStore`; the *site composition root* supplies a `SessionPersistence` adapter, which is host composition above the client boundary and inside 06 §2's rule. §5 and `20-contract.md` §7.2 both state that a save is addressed by `saveId`, because the adapter that got it wrong failed silently in both directions. Storage is best-effort: a failure surfaces as `storage_failure` and the run continues in memory. The code fix — the key, the load-on-mount path, and whether `SaveRecordStore.delete` stays — is sliced as **W68**, not applied here.
Rejected: **Revert the port and the adapter to match §5 as written** — rejected; the port is architecturally sound and the static host will want it. **Keep the port, drop the `localStorage` use** — rejected; it would ship a port with no consumer, which is the "one built instance is not a pattern" objection inverted.
Reversibility: moderate — the storage key and shape become a compatibility surface for anyone who has already played.

### 2026-08-06 — Restoring the deleted story-graph evidence, rather than recording its loss
Context: the W64 campaign rewrite deleted `bulgaria-bureaucracy.replay.test.ts`, five determinism golden snapshots and their tests, and `bulgaria-bureaucracy.observability.test.ts`. The three `bureaucracy-*.fixture.json`/`.outcome.json` pairs remain on disk with no reader, pinned at `campaignVersion: "1.0.0"` while campaigns now publish `2.0.0`. The W23 cross-version job still runs and is now blind to story-graph. All 683 tests pass; nothing reports the gap. `07-replay.md` §4 names those exact files as the corpus, `20-contract.md` §14 requires golden files and sink independence, and `MVP.md` §5's "Observable" box was what the jsonl test proved.
Chosen: Restore the evidence rather than amend the documents — story-graph is the flagship kind and is currently the only shipped kind with no cross-version oracle. Sliced as **W67**: regenerate the three fixture/outcome pairs against v2, restore the directory-enumerating replay test **plus an assertion over expected corpus membership**, restore a determinism golden and the jsonl observability test for one story-graph campaign. Not done in this reconciliation: a regenerated `.outcome.json` is a statement that the game changed (07 §4) and must be reviewed as one, not buried among documentation edits.
Rejected: **Amend 07 §4, §14 and 05 §12 to record the reduction** — rejected; it would leave the W23 job proving less than its name claims. **Restore only the replay corpus** — rejected; sink independence and stream reproducibility lose their real-campaign check, which 05 §12 says is the whole point of them.
Reversibility: cheap.

### 2026-08-06 — Campaign-shape builders named as tooling, in `10-design.md` §9.1
Context: `adventure-builder.ts` generates the graph topology for all six shipped story-graph campaigns from one parameterized config. No design document mentioned it, so a reader inferred either a fourth layer between kinds and campaigns, or that the shared shape was required.
Chosen: Name it in architecture §9.1, beside the AI-authoring boundary it shares reasoning with: a builder runs before the engine, emits an ordinary campaign source, is validated by the same tiers as hand-written content, and buys no exemption. The load-bearing sentence is that a campaign is **free not to use one** — the moment the shape is the only way a campaign can be expressed, it is a content schema and belongs in the kind contract instead.
Rejected: **Log it as an open register item only** — rejected; six campaigns already depend on it, which is past "one case". **Move it out of the engine package** — rejected; its output already goes through the ordinary validated registry path, so the layering objection is aesthetic.
Reversibility: cheap.

### 2026-08-06 — `TextClient` and all six campaign builders are sanctioned package-root exports
Context: `13-playable-web-demo.md` §3 sanctioned exporting *the Bureaucracy builder* so the site composition root could construct the demo without a deep import. `src/engine/src/index.ts` now exports six campaign builders and `TextClient`.
Chosen: Sanction both in §3, with a rule that keeps the set principled — **a builder, never its internals**: the root exports `build<Campaign>Campaign` and its id constant and nothing that would let a caller assemble or mutate nodes. `TextClient` is admitted for a second reason worth stating: 09 §1 makes the client rule testable as *two clients, same inputs, byte-identical `serialize()`*, and the browser parity test cannot instantiate the other client without it. A client in the engine's public surface is a mild oddity against 02 §1; the alternative is a parity proof that deep-imports `src/clients/`, which §3 exists to forbid.
Rejected: **Un-export `TextClient` and let the parity test deep-import** — rejected; it makes the test the one caller allowed to break the rule.
Reversibility: moderate — un-exporting is breaking for consumers.

### 2026-08-06 — The browser bundle gate becomes an assertion, not a build that happened to succeed
Context: `13-playable-web-demo.md` §4 names "a browser production-bundle smoke test" as the gate proving no Node-only module reached the bundle, and says in terms that typechecking DOM declarations does not prove it. `site/scripts/verify-build.mjs` asserted route metadata and the absence of `/src/` paths, and nothing about `node:` specifiers — the property rested on Vite failing to resolve them.
Chosen: Add the assertion, and restate §4 so the gate is the scan rather than the build succeeding. "The bundler would have complained" is the same class of claim §4 already rejects, and the site now depends on the engine by path, so an engine change can reintroduce a Node-only import with nothing watching.
Rejected: **Relax §4 to bundler enforcement** — rejected; Vite can externalize rather than fail under some configurations, so it would record a weaker guarantee than a reader will assume.
Reversibility: cheap.

### 2026-08-06 — The simulation kind's rejections now carry their player-facing message
Context: `20-contract.md` §3 states it as a universal rule, not a per-kind option: a rejected `AdvanceResult` attaches one `OutcomeMessage` built from the same `messageKey` the error carries (`{ key: messageKey, visible: true }`), "so a rejection is never silently swallowed by a client that only renders `messages`", and names world-graph's `actions/common.ts` helper and story-graph's own as the pattern. `kinds/story-graph/advance.ts` and `kinds/world-graph/actions/common.ts` both comply. `kinds/simulation/advance.ts`'s `rejected()` returned `messages: []`, so every simulation rejection — a `plan.remove` index that no longer exists, a missing or unrecognized `actionType`, a `custom` action reaching `end_week`, an unknown `actionId` — reached such a client as silence. Found by reconciliation reading the three kinds against §3 rather than against each other.
Chosen: Fix the code. Two of three kinds already honour the rule and the contract states it universally, so simulation was the outlier, not the precedent. A table-driven test now asserts the invariant across all four of this kind's rejection paths at once, rather than one assertion per path, so a fifth rejection added later fails the test unless it is added to the table.
Rejected: **Relax §3 to make the attached message optional per kind** — rejected; it moves the obligation onto every client to render `errors` as well as `messages`, which is a 09 §5 change this reconciliation did not scope and which breaks the rule for the two kinds already keeping it. **Fix it in `Engine.submitAction` instead, synthesizing the message centrally for every kind** — rejected; the core would then be manufacturing player-facing content from a kind's error, and a kind wanting different wording for a rejection than for its error would have no way to say so.
Reversibility: cheap — one helper and its test.

### 2026-08-06 — Two `StateChange.reason` values were outside the vocabulary; both are now registered
Context: `20-contract.md` §12 specifies `achievement_unlocked` and `consequence_applied` as the `reason` on two audit records, and both are emitted verbatim (`kinds/story-graph/achievements.ts`, `kinds/story-graph/variables.ts`); `core/session/store.ts` switches on the first to drive the profile upsert, exactly as §12 describes. Neither was in `BASE_REASON_CODES` or `STORY_GRAPH_REASON_CODES`, so neither had a shipped message. `StateChange.reason` is typed `ReasonCode` and `visible` gates client display, so §12's own guarantee — a client meeting an unfamiliar code "falls through to the localized message" — did not hold for them. `consequence_applied` rides on `visible: <the variable's own declaration>`, so this was a live hole rather than a theoretical one.
Chosen: Register both, split by who reads them. `achievement_unlocked` joins `BASE_REASON_CODES` because the session store switches on it kind-agnostically and would otherwise depend on a kind-owned code; `consequence_applied` joins `STORY_GRAPH_REASON_CODES` because only that kind has a consequence. §12 gains a callout stating that a `StateChange.reason` is an ordinary registered code with no exemption, and 03 §8.3 gains a third table beside its resolution and validation halves.
Rejected: **Document them as an exempt namespace** — rejected; `StateChange.reason` is typed `ReasonCode` and §12 presents one vocabulary, so a split would mean a client must know which sort of code it holds before it knows whether a lookup can succeed. **Put both in the base set** — rejected; a consequence is a story-graph concept and the core has no business shipping its message. **Record it as a known gap and change nothing** — rejected; unlike the deferred seams this register carries, this one is reachable by a client today.
Reversibility: cheap in one direction only — `ReasonCode` is additive and never renamed (§12), so registering costs nothing, but un-registering later would break any consumer that had begun resolving them.

### 2026-08-06 — `world-graph` §11 documents its validation codes, matching `story-graph` §8.3's split
Context: `20-contract.md`'s §11 for this kind listed the 13 gameplay reason codes. `kinds/world-graph/reasons.ts` registers 41: those 13 plus 28 campaign-validation codes that `validate.ts` produces. The file's own header records the split; the contract never did. Nothing failed — every code has a message, so the completeness check (04 §12) passed — but a reader of the contract could not learn what `validateCampaign` returns, and `world-graph` was the only kind whose author-facing vocabulary was undocumented.
Chosen: Split §11 into resolution and validation tables with a Tier column, transcribing the 28 with their trigger conditions. This is exactly the shape `03-story-graph-kind.md` §8.3 already uses, so it is transcription against a settled pattern rather than a new convention. The reuse of `duplicate_id` and `missing_string_key` across kinds is stated as deliberate rather than left to look like a collision.
Rejected: **Collapse the 28 onto fewer, broader codes to match §11 as written** — rejected; `validate.ts` currently tells an author which of 28 shapes is wrong across a map, a terrain graph, ten catalogues and a scenario, and one `invalid_definition` for all of them is a real loss of author-facing precision. **Leave §11 as the gameplay codes and note the rest live in code** — rejected; "see the source" is what a contract exists to avoid, and `story-graph` had already decided otherwise for the identical situation.
Reversibility: cheap — documentation only.

### 2026-08-06 — `13` §10/§11 restated for the shelf; the boundary is one kind, not one campaign
Context: `13-playable-web-demo.md` §11 read *First public campaign — Bulgaria Bureaucracy only* and §10 made "the other four Bulgaria arcs" an explicit non-goal. `site/src/play/composition.ts` builds six campaigns and features Lucifer Chronicles, which no canonical document named as a demo campaign at all. §3 of the same document had already been updated for the six sanctioned builder exports (see *`TextClient` and all six campaign builders* above), and §14 §1 describes "the established multi-campaign play surface" — so one document argued both sides, and under this repository's rule that non-goals are binding it forbade what it also documented.
Chosen: Update §1, §10 and §11 rather than cut the shelf. The line the original row was actually protecting is **one kind at `/play/`**, not one campaign, and that line is intact: Stable Life and the world-graph MVP are still out, and §10 now says so in those terms. Bureaucracy is restated as the *proof fixture* — the arc §7's parity and replay tests drive — which is the standing it always had and which "first campaign" was an imprecise way of naming. Lucifer Chronicles is named as the featured campaign so the front page of the public demo appears in a canonical document.
Rejected: **Cut `/play/` back to Bureaucracy to honour the non-goal** — rejected; it would revert W64 and most of W63, delete shipped and tested content, and contradict §14, which owns the shelf and was approved after §10 was written. **Mark §10/§11 superseded by §14 and leave both** — rejected on single ownership; 13 is read before 14, so the stale statement is the one a reader hits first, which is the failure mode that rule exists to prevent.
Reversibility: cheap for the documents; the shelf itself is W63/W64 work and reverting that is not.

### 2026-08-06 — Simulation `outcome()`'s multi-goal rule, recorded rather than left in a file header
Context: `20-contract.md` §12 for this kind fixes the three terminal values and explicitly leaves open how a *mix* of completed and failed goals resolves — it documents only that `goalFailurePrecedence` can produce `"goals_met"` while some goal failed. `kinds/simulation/outcome.ts` had to answer it to return anything, and chose: any failed goal makes the whole resolution `"failed"`. That choice was recorded only in the file's own header comment. It decides win and loss for Stable Life and feeds `Outcome.terminal`, which the replay oracle compares across versions (07 §3.3), so it is load-bearing and a change to it would read as a regression.
Chosen: Record it here, unchanged. The rule is defensible as the conservative reading and is verified only against single-goal tests, which the header already says; what was missing was a findable statement that a choice was made at all, rather than a contract gap that happened to have code behind it. `week_limit_reached` stays unreturnable for the separate reason the header gives — `state` alone carries no `weekLimit`, and §12 calls its precedence genuinely unresolved upstream.
Rejected: **Move the rule into §12 as settled** — rejected; §12's openness is accurate, and the first real multi-goal scenario is what should settle it, not a function that needed a total signature. **Leave it in the header** — rejected; a header is read by whoever is already editing that file, which is never the person asking "why did this playthrough report a loss?".
Reversibility: cheap as documentation; changing the rule itself is not, since it would alter committed `.outcome.json` baselines.

### 2026-08-08 — Twenty-eight audit `StateChange.reason` values were outside the vocabulary; the 2026-08-06 fix did not generalize
Context: The 2026-08-06 entry *Two `StateChange.reason` values were outside the vocabulary* registered `achievement_unlocked` and `consequence_applied` and added 04 §12's callout that an audit reason is an ordinary registered code with no exemption. Reconciliation found the identical defect at scale: `simulation` emitted **eighteen** unregistered reasons (thirteen `action_*` from W53/W55's resolvers, plus `need_drift`, `wage_payment`, `rent_charged`, `rent_overdue`, `eviction_advanced` from the end-of-week systems) and `world-graph` **ten** (`building_placed`, `construction_started`, `staff_hired`, `price_set`, `ticks_advanced`, `scenario_effect`, `guest_served`, `objective_met`, `failure_triggered`, `incident_resolved`). Every one of the twenty-eight rides on `visible: true`, so each reached a client with a `reason` the string table could not resolve. W54 registered its own eight audit codes correctly, which is why the simulation kind was internally inconsistent rather than uniformly wrong. The root cause is structural: `buildValidatedContentRegistry` (`core/validation/tiered.ts`) checks *registered → has a message* and nothing checks *emitted → registered*, so `missing_kind_reason_message` cannot fire for a code that was never declared, and every gate stayed green. `world-graph` compounded it — its `BatchChanges.record` (`tick/changes.ts`) takes `reason` as a plain `string`, and the 2026-08-06 `world-graph` §11 entry covered that kind's *validation* codes only, so its audit reasons fell between the two passes.
**Amended by a second pass the same day, and the amendment is the load-bearing part.** The first pass got `world-graph` wrong in both directions: it registered `tick` and `effect`, neither of which any production path emits (`"tick"` appears only as a system id and an RNG stream discriminant; `"effect"` appears only in test fixtures), and it missed the five *indirect* reasons above — `scenario_effect`, `guest_served`, `objective_met`, `failure_triggered`, `incident_resolved` — which are threaded in as `EffectContext.reason` (`tick/effects.ts`) and become visible only where that module records `finances.cashCents`. It also misclassified two entries in its own exclusion list: `incident_resolved` is `visible: false` at two `record()` sites but visible through its effect-context use, and `scenario` is not a `StateChange.reason` at all — it is a guest-intent discriminant (`actions/build.ts`) and a system id (`tick/order.ts`). This was not hypothetical: `world-graph-mvp`, the only shipped campaign of the kind, fires a `finance_delta` scheduled change at tick 10 and so emits an unresolvable visible `scenario_effect` in ordinary play.
Chosen: Register all twenty-eight in their own kinds' code arrays with shipped English messages; drop `tick` and `effect`. Restructure `20-contract.md` §10 into three tables (resolution, campaign validation, audit) matching `story-graph` §8.3, and give `world-graph` §11 the third table it lacked, split by **how the reason reaches the record** — direct literal versus effect-context — because that distinction, not the code list, is what the first pass could not see. Both callouts state plainly that the late-registration policy has no gate and that adding an audit reason means registering it in the same commit. Registration is additive and never renamed (04 §12), so this costs nothing downstream.
Rejected: **Also register the `world-graph` reasons recorded only with `visible: false`** (`alert_dismissed`, `building_demolished`, `staff_fired`, `staff_assigned`, `guest_spawned`) — rejected, and it is a genuine judgement call rather than an oversight: 04 §12 ties the obligation to `visible`, so an invisible record owes no message today. The risk is named rather than dismissed — flipping one of those flags to `true` re-arms the identical defect with no gate to catch it. **Keep `tick` and `effect` as reserved forward declarations** — rejected; both would ship a localized English message no path can ever produce, which is the exact inverse of the defect being fixed and would have to be documented as unreachable in the contract table. **Exempt audit reasons as a separate vocabulary** — rejected for the reason 2026-08-06 already gave: a client would have to know which sort of code it holds before knowing whether a lookup can succeed.
Reversibility: cheap in one direction only — registering costs nothing, un-registering would break any consumer that had begun resolving them. `tick`/`effect` are safe to drop precisely because they were never emitted, so nothing can have started resolving them.

### 2026-08-08 — Two specified seams wired: resolver `messages`, and the automatic `counters` fold
Context: Two things `20-contract.md` specifies for the simulation kind had no implementation. §5.3 declares `ActionOutcome.messages` and 04 §12 makes it the player-facing channel, but `advance.ts`'s `end_week` collected each resolver's `changes` and dropped its `messages`, returning `messages: []` unconditionally — harmless today because every resolver returns `[]`, and a silent loss the moment one does not. §6.2 specifies that `counters[change.reason]` increments automatically for every emitted `StateChange`, giving statistics like "times evicted" free off the reason-code taxonomy; nothing wrote to `player.counters` anywhere, while Tier 2 validation already warned on achievement conditions referencing counters nothing writes — a check guarding a mechanism that did not exist.
Chosen: Wire both. `messages` now accumulates alongside `changes`. `foldCounters` folds every emitted `StateChange` into `player.counters`, in two places: over the resolvers' changes **before** the end-of-week pass, and over the end-of-week systems' changes after it. §6.2 fixes the rule and not its timing, and this is the boundary chosen — a `goals`/`failure`/`achievements` condition can read what the player did this week, but not what the end-of-week systems themselves just emitted. Threading counters incrementally through all fourteen systems would close that gap and was judged disproportionate. Two consequences are worth stating because neither is obvious from §6.2's wording: the fold emits no `StateChange` of its own (a counter that audited itself would count its own audit record, unboundedly), and a counter counts **audit records, not actions** — `rest` emits two `StateChange`s, so three rests read as `action_rest: 6`.
Rejected: **Record `counters` as a known gap and wire only `messages`** — the smaller change, and rejected by the maintainer on the merits: the mechanism is specified, Tier 2 already depends on it, and deferring left a validator guarding nothing. **Delete §6.2's automatic half from the contract** — rejected; the contract's job is to specify the target, and this one was not wrong, only unbuilt. **Fold counters once at the end of resolution** — rejected; simpler, but it makes this week's own actions invisible to the systems that exist to react to them.
Reversibility: `messages` is cheap. The counters fold is not — it changes `serialize()` output, so the Stable Life client-parity golden snapshot was regenerated in the same commit; reverting means regenerating it again. `.outcome.json` baselines are unaffected, since `Outcome` carries no serialized state (07 §3.4).

### 2026-08-08 — W53/W55 mechanism and balance rules, recorded rather than left in file headers
Context: Four load-bearing rules landed in W53 and W55 documented only in `endOfWeek.ts`'s own comments, with no contract home and no register entry. (1) `financeReconcile` levies a **10% late fee** (`LATE_FEE_BPS = 1000`) on the rent `housing` failed to collect and advances `evictionStage` **exactly one rung** on a fixed six-stage ladder regardless of how large the shortfall is; §6.9 declares `EvictionStage` as a union and states no advancement rule, and the fee has no contract home at all. (2) `housing` charges rent **unconditionally**, letting `cashCents` go negative — deliberate, and load-bearing, because the resulting overdraft is how §3's own "wages before rent" ordering claim is proved by an actual overdraw rather than a bookkeeping flag; `missedCents` is computed from this week's charge against the cash on hand *before* it, never read back off a balance that may already carry prior arrears. (3) Hiring resolves in the `employment` end-of-week system rather than in the `apply_for_job` resolver, at most one hire per week, and a filled `JobOpening` is removed from the market so a second application fails `requirement_unmet`. (4) A promotion resets `Employment.startedWeek`, so `PromotionPath.minimumWeeksInRole` measures tenure **in the role** rather than since hire — without it a multi-step career path chains faster than the field intends.
Chosen: Record all four in one entry rather than four, because they share a cause: slice-time judgement calls left in headers. (1) and (2) are provisional balance material of the same status `TODO.md`'s *Known Open Items* gives this kind's other unbalanced numbers. (3) and (4) are mechanism, not balance, and are the two most likely to be contradicted by a later unit that assumes hiring is an action outcome or that tenure runs from the hire date.
Rejected: **Promote the late fee and eviction ladder into `20-contract.md` §6.9 as settled** — rejected; both are placeholder numbers awaiting the balancing pass, and writing a provisional constant into the contract makes it read as a fixed rule. **A separate entry per rule** — rejected; four headings for one slice's judgement calls obscures that they share a cause and a revisit condition. Revisit when: the simulation balancing pass runs, for (1) and (2); when contested promotions or multi-actor hiring land, for (3) and (4).
Reversibility: cheap as documentation; changing the rules themselves would alter committed replay fixtures.

### 2026-08-08 — Known-and-retained gap: `Employment.attendanceRatio` is declared but maintained by nothing
Context: `20-contract.md` §6.8 declares `Employment.attendanceRatio: number` as "0–100, rolling". `endOfWeek.ts`'s `resolveApplications` sets it to `100` at hire and no system ever updates it — not `employment`, which advances `performance` and promotions, and not any resolver. The contract never says which system maintains it, so this is a field ported with the rest of `CareerState` (W33) that has had no owner since. It is not merely unused: `100` is the *best possible* value, so anything built against it — a firing rule, a promotion gate, a performance factor — would silently read a perfect attendance record for every employee forever. The course-side analogue is genuinely maintained: `education` computes its own attendance ratio per enrollment from `attendedUnits / weeksCompleted` against `CourseFailureRules.minimumAttendanceRatio`, which is why the employment side reads as complete at a glance.
Chosen: Record it here as a known-and-retained gap rather than fixing it in a reconciliation. Deriving an attendance rule means deciding what a missed work week *is* — this kind has `work`/`work_overtime` resolvers and a `workedThisWeek` flag, but no concept of a scheduled shift to be absent from — and that is a mechanism decision belonging to whichever unit first needs attendance to matter, not a field to fill in. Naming the sharp edge is the point: the risk is a later unit reading it as maintained.
Rejected: **Drop the field from §6.8 until a system maintains it** — rejected; it is part of upstream's `Employment` shape and the port's own rule was to bring `ActorState` over whole rather than narrowly (§6.2). **Initialize it to 0 instead of 100 so the gap fails loudly** — rejected; it would make a newly hired employee look delinquent and could trip a future rule in the opposite, equally wrong direction. Revisit when: a firing, probation, or performance rule first reads attendance.
Reversibility: cheap — documentation only.

### 2026-08-08 — Known-and-retained gap: the W65.5 visual-baseline gate cannot run on macOS
Context: `site`'s `check` script chains `format:check && lint && typecheck && test && test:browser && test:build`, and `test:browser` runs `visual-baseline.browser.test.tsx` (W65.5), which asserts `toMatchScreenshot` at four widths across four states — sixteen assertions. Vitest names a reference screenshot per platform, so the committed corpus under `site/src/play/browser/__screenshots__/` holds thirty-two images: `-chromium-linux` and `-chromium-win32`, and no `-chromium-darwin`. On macOS every one of the sixteen is therefore missing on first run; the matcher's contract on a missing reference is to **write the new image and fail** ("No existing reference screenshot found; a new one was created"), so `npm run check` fails on a clean tree with no defect present, and leaves sixteen untracked PNGs behind. The other five sub-gates in the chain pass on macOS, but the chain's `&&` means `test:build` is never reached — a macOS `/verify` that only ran the aggregate would silently skip the build-verification step as well as the visual one.
Chosen: Accept the gate as linux/win32-only and record it here. CI is the platform of record — `ci.yml` runs it on Linux against the committed `-chromium-linux` set, so the gate is genuinely covering the branch, just not from a macOS checkout. A macOS `/verify` should run the five non-browser sub-gates individually, report `test:browser` as *did not run* rather than *failed*, and delete the generated `-chromium-darwin` files rather than leaving them staged for accidental commit. Naming the sharp edge is the point: the failure text reads like sixteen visual regressions and is nothing of the kind.
Rejected: **Commit the sixteen `-chromium-darwin` baselines** — rejected; they would enter the corpus without ever having been visually reviewed, which is the one thing a baseline must not be, and a third platform's images would then need regenerating on every UI change with no CI runner to catch them drifting. **Gate `test:browser` behind a platform check so `check` passes on macOS** — rejected; a gate that quietly skips itself is worse than one that cannot run, and it would hide the `test:build` truncation too. **Add `__screenshots__/*-darwin.png` to `.gitignore`** — rejected; it stops the accidental commit but leaves the chain still failing, addressing the symptom that costs least. Revisit when: a macOS CI runner exists, or the visual baselines move to a platform-independent renderer.
Reversibility: cheap — documentation only; no code or committed image changed.

### 2026-08-09 — The portable campaign format: a merged spike, specified rather than reverted
Context: `src/engine/src/spike/portable.ts` describes itself as "SPIKE — Throwaway. Not a contract, not referenced by `design/`," and `plans/spike-notes.md` states "no `/slice`, no `design/` edits, no docs regen, no PR." It merged as PR #224 and is now load-bearing in four ways at once: all nine shipped campaigns import `PortableCatalog`/`PortableMigration` from it; `fromPortable`, `PortableCampaign`, `PortableCatalog` and `PortableManifest` are package-root exports at `0.5.0`; `site/public/campaigns/` holds ten JSON files; and `site/src/play/composition.ts` fetches `manifest.json` plus every listed campaign at startup, making it the *only* path by which `/play/` obtains content. It introduces a second serialized representation of a campaign beside `BuiltCampaign`, and a data-driven `PortableMigration` that reconstitutes `Campaign.migrateState` — a function JSON cannot carry. Reconciliation found it by comparing package exports against every name in `design/`.
The concrete falsehood it left behind: `13-playable-web-demo.md` §6 said "The static deployment performs no runtime network request. Engine code and Bureaucracy content are bundled at build time," and `14-game-interface.md` §9 said the build "makes no runtime network request for engine or campaign content." Both were true of W61 and neither survived PR #224. Nothing caught it because nothing asserts it — `site/scripts/verify-build.mjs` scans for `node:` specifiers and dev paths and says nothing about requests.
Chosen: Specify what shipped and keep the code. §6 is restated to separate the two halves — engine code is bundled, campaign content is fetched same-origin from files the deployment already contains — and to state plainly what that costs (a round-trip to *start*, and a start-up failure the §9 error boundary owns) alongside the three properties that genuinely survive: no backend or engine API, an outage after load cannot change an outcome, and no third-party request. 14 §9 and 15 §6's smoke are brought into line. The missing gate is **W70**, not assumed: an assertion over the emitted bundle with a committed negative fixture, because a restated claim with no check is the same unasserted property 13 §4 already refused for `node:` specifiers.
Rejected: **Revert to build-time bundling and keep the documents as written** — rejected on cost, not principle. It would delete a pipeline nine campaigns and the live shelf depend on, and reinstate the index-coupled parallel-array defect between `built[]` and `descriptions[]` that the spike existed to remove — a positional coupling of the same shape as this repository's envelope-duplication ledger. **Write the gate in this reconciliation rather than slicing it** — rejected; a reconciliation edits documents, and a browser assertion with a negative fixture is a unit of work, not a documentation correction. **Leave the module labelled a throwaway spike** — rejected outright; it is in the package's exported surface at `0.5.0` (version bumped, not yet published — the registry's latest is still `0.4.0`), so un-exporting it is already breaking once that version ships, which is the same reasoning that made `TextClient` and `buildContentRegistry` sanctioned rather than tolerated.
Reversibility: moderate — `PortableCampaign` becomes a compatibility surface now that it is specified, and the ten committed JSON files are the deployed content; the documentation half is cheap, the format is not.

### 2026-08-09 — `RecordIdSource` is a second port beside `IdSource`, not a widening of it
Context: S1 (commit `42f34f6`, version bumped to `0.5.0`, not yet published) added `RecordIdSource { newSessionId, newSaveId }`, `SessionHost.recordIds?`, `defaultRecordIdSource`, and root exports of both — and touched **no file under `design/`**. No slice, no contract section, no register entry. `06-extensibility.md` §6 is a six-step checklist for exactly this, and none of steps 3–6 were run: no seam-map row, no catalogue entry, no stated implementer obligations, no determinism assertion. `session/store.ts` cited "20-contract.md's `RecordIdSource`", a section that did not exist. Found by comparing package-root exports against every name in `design/`.
Chosen: Document the port as built, retroactively completing §6's checklist — a seam-map row in 06 §3, the field on §4's `SessionHost`, a full §5.7 entry with obligations, and a paragraph in `20-contract.md` §7.2 where the two ids are actually minted. The source citation now points at 06 §5.7. The design is right and worth keeping: `IdSource` supplies `gameId` and `seed`, which are written into the envelope and are replay inputs; a session id and a save id are never in `GameState` at all — they key `StoredSessionRecord`/`StoredSaveRecord`, which is host metadata by construction. Two ports keep that distinction visible; the obligations that were missing are the ones a host actually needs (uniqueness within the store, never derived from game state, `traceId`/`spanId` not covered).
Rejected: **Widen `IdSource` with the two members and delete `RecordIdSource`** — rejected on both counts: it will be breaking for `0.5.0` consumers once that version ships, and it collapses "an opaque input the engine records" into "a key the engine never sees," so a host wanting deterministic save ids would also be redefining the game's seed. **Leave it undocumented because the default makes it invisible** — rejected; an optional port with a working default is exactly the kind of surface that gets discovered by grep years later, which is what §6 exists to prevent, and it is already committed to ship at `0.5.0`.
Reversibility: cheap as documentation; the port is part of the `0.5.0` exported surface (not yet published), so narrowing or removing it once published is breaking.

### 2026-08-09 — Three registry-and-vocabulary statements corrected against W58/W59
Context: Reconciliation against the built content-pack machinery found three places where the documents and the code disagreed, each in a different direction, none of them behavioural. (1) `20-contract.md` §12's `BASE_REASON_CODES` stopped at `achievement_unlocked`; `core/kernel/reasons.ts` ships six more from W58 (`pack_kind_mismatch`, `duplicate_campaign_id_in_pack`, `pack_dependency_missing`, `pack_dependency_version_conflict`, `pack_dependency_cycle`, `pack_override_unexpected`), each with a `core.reason.*` message. (2) `ContentRegistry.resolution` was declared three ways: absent from 04 §10.1, **required** in 11 §4, **optional** in `registry/types.ts`. (3) 11 §7 said pack resolution "adds three checks"; `registry/packs.ts` runs four — the fourth rejects a pack writing into `core.reason.*`.
Chosen: The code is correct in all three, and the documents move. The six codes join §12's list with a `content-pack resolution` comment and enter §12's own growth tally; §12 already instructs that the list be kept in step with `reasons.ts`, and codes are additive and never renamed, so this costs nothing. `resolution` becomes optional in both documents with the reason stated once in each: `buildContentRegistry` knows no packs exist, and requiring the field would mean manufacturing a digest over content that came from no pack — which under 11 §6 changes `campaignVersion`, and therefore the version every existing save records. §7 gains the protected-namespace row, stated as the rule 04 §12 already applies at assembly rather than as a new one, because a pack is a second way into the same string table and would otherwise be the one path by which a campaign *could* restyle an engine-level error.
Rejected: **Replace §12's literal array with a pointer to `reasons.ts`** on single ownership — genuinely tempting, and rejected because §12's commentary on *why* each group was added is the part a reader needs, and a pointer loses it; the list is restated deliberately and §12 already names the file that governs. **Make `resolution` required and have `buildContentRegistry` compute one** — rejected; it invents identity for content that has none and rewrites `campaignVersion` for every existing single-campaign registry. **Correct only 11 §4 and leave 04 §10.1's interface at its pre-pack shape** — rejected; §10.1 is the canonical `ContentRegistry` block, so a reader of the core contract would see an incomplete type.
Reversibility: cheap — documentation only; no code, no shipped behaviour, no serialized bytes changed.

### 2026-08-09 — Four design statements that had gone false about built code
Context: Reconciliation found four places describing shipped machinery as unbuilt. `07-replay.md` §3.2 said `createSessionLayer`/`SessionHost` is "specified but unbuilt" — it ships and is exported, and this register recorded the build on 2026-08-06. `10-design.md` 06 §4 annotated `experiments` as "not built" — W59 built the port, `applyExperimentGates`, `resolveBucketKey` and `resolveExperimentAssignments`, all root-exported. `30-slices.md`'s content-pack entry still instructed a future implementer to "add `ExperimentSource`" to `composition/types.ts`, where it already is, and its Known Open Items still carried the `SessionHost`/`createSessionLayer` reconciliation as open.
Chosen: Correct all four in place. §3.2 now says the root ships and that the replay runner bypasses it for its own stated reason — it needs the raw `GameState` no `SessionStore` returns — rather than for want of a root. 06 §4 replaces "not built" with what is actually missing: the *field's consumer*, because the session layer receives an already-resolved `ContentRegistry` and never the candidate pack array, so it cannot derive the `experimentId` set an assignment map is keyed by. That is a contract question, not an unwritten function, and it stays pointed here. The two ledger entries are ticked and restated.
Rejected: **Leave them and rely on this register**, on the grounds that its amendments are already correct — rejected for the reason this register keeps re-learning: a reader hits the specification before the decision log, so the stale sentence is the one that briefs them. **Delete 06 §4's `experiments` field until its consumer exists** — rejected; the field is exported at `0.5.0`, and removing a declared port to make a comment true would be the specification chasing the documentation.
Reversibility: cheap — documentation only.

### 2026-08-09 — Five composition-root and sink declarations corrected against the shipped surface
Context: A `/contract` derivation pass compared `20-contract.md` against `10-design.md` and against the package-root exports, and found five stale, missing, or misnamed declarations — none behavioural, all in the artifact that constrains an implementing agent. (1) `20-contract.md` §4's normative code block declared `createEngine(registry, kinds, emitter?)`, the pre-`IdSource` positional form; the shipped `createEngine(host: EngineHost)` appeared only inside the following blockquote. (2) `10-design.md` 05 §4 restated `KindContext` in full and its copy was missing `derive`, and restated the same superseded `createEngine` with no supersession note — while 05 §9 and §6.1 restate `Kind` and `Engine` *elliptically*, which is the convention the two full copies had drifted out of. (3) `EmittedRecordSink` is required by `SessionHost.recordSink` and exported from the package root, but was declared in no `design/` file; separately 05 §10 opened "A sink is an `Emitter` implementation" and listed `jsonlEmitter` under it, which `core/observability/types.ts` explicitly contradicts. (4) `WorldGraphOutcome` is exported from the package root; world-graph §8 stated the identical shape as an anonymous return literal and never named it. (5) `20-contract.md` §14 and 05 §10 both named `recordingEmitter`; the shipped export is `createRecordingEmitter`, a factory.
Chosen: The code is correct in all five, and the documents move. §4's block becomes `createEngine(host: EngineHost): Engine` with the positional form kept as provenance in the callout rather than as the declaration. 05 §4's two copies become elliptical. 05 §10 declares `EmittedRecordSink` and splits its table by type, stating the rule that decides which a sink is — a core-layer sink sees only the bare `EngineEvent`, a boundary sink sees the stamped `EmittedRecord`, and only the latter may see `emittedAt`/`traceId`/`spanId`/`attempt` because none is derivable from `{seed, actionLog}`. World-graph §8 names `WorldGraphOutcome`, with the reason stated as the export itself and the note that nothing imports it yet. Both `recordingEmitter` sites become `createRecordingEmitter()`.
Rejected: **Declare `EngineHost` inline in `20-contract.md`** — rejected; it would be a sixth type declared in both files, which is the drift surface findings (2) and (3) came from, and the contract already cites `Emitter`, `EventName`, `ResolutionEmitter` and `ResolutionId` into the design the same way. **Sync 05 §4's full copies rather than making them elliptical** — rejected; two live copies of a contract-owned type is a promise the next seam change re-opens this exact gap, and `derive` is load-bearing for world-graph batch invariance. **Un-export `WorldGraphOutcome`, keeping all three kinds' outcome shapes anonymous** — rejected; a breaking change to the `0.5.0` surface (version bumped, not yet published) to avoid naming three fields the contract already lists. **Rename the export to `recordingEmitter` to match the documents** — rejected; the factory/value asymmetry is real, since a recording sink holds state and `nullEmitter` does not, so the documents should carry it rather than flatten it.
Reversibility: cheap — documentation only; no code, no shipped behaviour, no serialized bytes changed. `WorldGraphOutcome` and `EmittedRecordSink` become specified compatibility surfaces now that they are named, which is what they already were as exports.

### 2026-08-10 — `week_limit_reached`'s precedence against `goals_met`/`failed` settled, and how `outcome()` learns it at all
Context: W57's issue named an explicit blocker: `20-contract.md` §12 called `week_limit_reached`'s precedence against `goals_met` "genuinely open — not merely undocumented here, but unresolved in the upstream source this section would port from," and the 2026-08-06 entry above deliberately left it that way, reasoning "the first real multi-goal scenario is what should settle it, not a function that needed a total signature." W57 is that scenario — it is the unit that dispatches `week_limit_reached` for the first time — so the deferral had reached the point it was deferred to. A second, sharper problem sat underneath the precedence question: `Kind.outcome(state: KState)` (04 §3) receives no campaign, so `ScenarioDefinition.weekLimit` is not reachable from `outcome()` at all, precedence aside — the header comment `state` alone carries no `weekLimit` was not a phrasing gap, it was a real seam problem no ordering decision could fix by itself.
Chosen: Two changes, made together because the second is what makes the first checkable. (1) Precedence: `goals`/`failure` always win. `week_limit_reached` is reported only for a week that resolves neither a goal nor a failure — the same reasoning already adopted for `goalFailurePrecedence`'s `"goals_win"` default (§3): the alternative reports the worst available ending for a player who did everything asked, over a clock edge they had no way to see coming, and the symmetric case (a week that both fails and exhausts the limit) reports the more specific `failed`. (2) Mechanism: `SimulationKindState` gains `resolution: SimulationResolution | null` (§2, §12), written once by a new `week_limit` system inserted into `END_WEEK_SYSTEM_ORDER` (§3) directly after `failure` and before `achievements` — only when `state.resolution` is still `null` at that point. `outcome()` now reads `state.resolution` back rather than attempting to compute it, which is exactly the pattern `12-world-graph-kind.md` §8's `WorldGraphKindState.resolution` already established for the identical structural reason (a campaign-only fact that a state-only function must still report). `achievements` runs after `week_limit` so an achievement condition can see the final resolution, consistent with W57.5 already requiring it run after `goals`/`failure`.
Rejected: **Give `outcome()` a second parameter carrying the campaign** — rejected; it would be the one kind whose `Kind.outcome` signature diverges from `story-graph` and `world-graph`, both of which manage an identical class of problem (terminal identity needing campaign-only facts) by writing the fact onto state instead. **Leave the precedence open and dispatch `week_limit_reached` only for weeks where no goal exists to compete with it** — rejected; every shipped scenario declares goals, so this would make the reason code permanently unreachable in practice, the exact "specified, not yet dispatched" status W57 exists to close. **Default to `"failure_wins"`-style behaviour, i.e. let `week_limit_reached` pre-empt a same-week `goals_met`** — rejected; it inverts the `goals_win` reasoning this contract already committed to for the adjacent tie, with no stated reason a clock-based ending should be treated more harshly than an authored failure condition.
Reversibility: moderate — `SimulationKindState.resolution` and `SimulationResolution` are new contract surface a W57 implementation will serialize; narrowing the precedence rule later is cheap as documentation but changes committed replay/outcome fixtures once code exists behind it.

### 2026-08-10 — `/play/` is retired in fact, and three design blocks are brought into line
Context: W69 ([PR #272](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/272)) dropped `/play/` from the site build while extracting the landing-page toolchain: `site/landing.config.ts` declares `/` and `/roadmap/` only, the `cta-play` link and its stylesheet rule came out of `App.tsx`/`landing.css`, the nav and CTA now point at `https://adventures.subzerodev.com`, and the follow-up narrowed `StaticArtifact.RequiredRelativePaths` and `host-image.yml`'s smoke to three routes. `30-slices.md` recorded all of it well — W69's status block names the W69.4 deviation, W68 and W70 are marked cancelled, and the lost browser smoke is [issue #273](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/273) — but the decision itself was never written here, and three design blocks still specified the route as shipped: `13-playable-web-demo.md` throughout (in the *future* tense, as a retirement in progress), `14-game-interface.md` §9 (outside Revision 3's stated §§1–8 historical range, so it read as live), and `15-platform-static-host.md` §4/§6 (Revision 1, an agreed W62 build target, with no historical marker at all).
Chosen: Record the retirement as a decision, and correct all three. `13` becomes Revision 4 — every future-tense retirement sentence moves to past tense, and its historical note now names the two consequences a reader would otherwise discover: §6's same-origin `campaigns/` fetch has no caller, so nine campaign JSON files and a manifest (781 KB) still ship in every artifact with nothing reading them, and §7's "a direct static request to `/play/` succeeds" is asserted by nothing because there is no such route. `14` becomes Revision 4 and extends its historical range to §§1–12, naming §9's stale delivery claim specifically. `15` is handled in its own entry below. One thing is stated rather than left to inference: **`site/src/play/` is still in the tree and still runs** — `09-clients.md` §4's browser-demo column cites `site/src/play/browser-client.test.ts`, which executes under both site test configurations, so the directory is live evidence for a live claim, not dead code awaiting deletion.
Rejected: **Leave the three blocks and rely on `30-slices.md`** — rejected for the reason this register keeps re-learning (2026-08-09, *Four design statements that had gone false*): a reader hits the specification before the ledger, so the stale sentence is the one that briefs them. **Delete `13` and `14` outright now that the route is gone** — rejected; `13` §3's dependency direction and §4's package constraints both outlive the route, and the record of what the first public browser client was is worth keeping. **Also remove `site/public/campaigns/` and `site/src/play/` in this pass** — rejected on scope: a reconciliation edits documents, and deleting a test suite that backs a ticked box in `09-clients.md` §4 is a work unit with its own argument to make. Revisit when: someone proposes removing either — the answer for `site/public/campaigns/` is probably yes and for `site/src/play/` probably no, and they should be decided separately rather than as one cleanup.
Reversibility: cheap as documentation. The route removal itself is W69's and is not.

### 2026-08-10 — `13` §4's browser-portability gate is deleted rather than replaced
Context: §4 is the section `13`'s own Revision 3 header named as *surviving* the Adventures move — "whichever repository ships a browser build, this section governs it" — and Revision 2 had deliberately strengthened it from "the bundler would have complained" into an assertion over the emitted bundle (2026-08-06, *The browser bundle gate becomes an assertion*). W69 made that assertion vacuous: `/play/` was the only route importing `@the-running-dev/game-engine`, so `site/scripts/verify-build.mjs`'s scan for `node:` specifiers and Node globals now runs over `dist/assets/*.js` bundles that contain no engine code. It passes, and guards nothing. Nothing reported this, because a scan finding zero hits is indistinguishable from a scan with nothing to find.
Chosen: Remove the gate language from §4 and keep every constraint §4 places on the package. §4 now states what the engine must not contain and names Adventures — which ships a browser build and carries the same scan in its own `scripts/verify-build.mjs` — as where the shipped bytes are proved to comply. `site/scripts/verify-build.mjs`'s scan is left in place: it costs nothing, and it re-arms itself the moment a built route imports the engine again. Chosen by the maintainer over the two alternatives below.
Rejected: **Restate §4 the same way but slice a unit that builds a minimal browser entry importing the package root purely so the scan has a subject** — rejected on cost: a build artifact whose only purpose is to be scanned, plus a slice, to buy back a property a downstream repository already asserts. **Keep the gate language as written** — rejected outright; it would leave a green check documented as coverage it does not provide, which is the exact failure mode §4's own wording rejects one level down. The cost of the chosen option is real and is why it is recorded: this repository ships a package a downstream browser host depends on, and now has no local proof that package stays browser-portable, so a submodule bump can break Adventures while every gate here stays green. Revisit when: Adventures reports a portability break that originated here, or a second downstream browser consumer exists — either makes a local gate worth its cost.
Reversibility: cheap — the scan is still in the tree, so restoring the requirement is a documentation edit plus a subject for it to scan.

### 2026-08-10 — `15-platform-static-host.md` marked historical, with its route lists corrected anyway
Context: The block is Revision 1, "agreed W62 build target", and W62 shipped — `src/host/` is in the tree and `.github/workflows/host-image.yml` still builds, smokes and publishes an immutable GHCR image on every merge. It was also the only one of the three `/play/`-naming blocks with no historical marker, and §4/§6 still described a four-route artifact and a browser production smoke that W69 removed.
Chosen: Mark the whole block historical (Revision 2), on the maintainer's call, and correct §4's route list and §6's smoke list in the same pass rather than retiring a document that is also wrong about what it retired. The correction is small and factual: three routes, and the missing-artifact fixture that proves the startup guard fails red now deletes `roadmap/index.html` rather than `play/index.html`. The no-SPA-fallback property is untouched and still asserted.
Rejected: **Correct §4/§6 in place and leave the block live** — recommended by this reconciliation and not taken. The argument for it was that the host is not retired: it still runs, and retiring its only contract leaves a live workflow with nothing to check itself against. The maintainer's call stands and the cost is recorded here rather than argued again: `host-image.yml` is not one of the three required checks (`CLAUDE.md`, *Git and Pull Requests*) and W62 deploys nothing, so nothing is *gated* on the retired contract — but a future change to that workflow or to `src/host/` now has no specification to check itself against, and the next reader has no document saying whether the host is meant to survive. **Delete the block and the host together** — rejected; that is a work unit with its own argument, not a documentation edit. Revisit when: someone touches `src/host/` or `host-image.yml` — that is the moment the missing contract is felt, and the moment to decide whether the host follows the play surface out of this repository.
Reversibility: cheap as documentation. Whether the host itself stays is undecided and unaffected by this entry.

### 2026-08-10 — Three simulation-contract statements corrected against W56/W57
Context: Reconciliation found three places where `20-contract.md` and the shipped simulation kind disagreed, none behavioural, all in the artifact an implementing agent reads. (1) §10's audit table stopped at the W53/W54/W55 codes; `src/engine/src/kinds/simulation/reasons.ts` registers seventeen more from W56 (`action_shop`, `action_maintain_item`, `action_repair_item`, `action_sell_item`, `action_travel`, `action_socialize`, `action_exercise`, `item_condition_decayed`) and W57 (`action_respond_to_event`, `action_accept_opportunity`, `action_decline_opportunity`, `event_fired`, `opportunity_offered`, `opportunity_expired`, `opportunity_revoked`, `headline_shown`, `world_strangeness_shifted`), every one emitted and every one carrying a shipped message. (2) `04-core.md` §3 declares `Kind.reasonMessages` as "one entry per `reasonCodes`"; `simulationKind` merges one more — `simulation.finance.investment.label`, the `LocKey` on the fixed investment account its `invest` resolver creates, which no `SimulationCampaign` collection exists to author. (3) §15 still said "§3's fourteen end-of-week systems" after W57 inserted `week_limit`, in the same callout that had already removed two counts for being wrong within two units of being written.
Chosen: The code is correct in all three and the documents move. §10 gains four rows and a second callout paragraph naming the new failure direction — W56 and W57 *did* register at the point of emission, which is the discipline the existing callout asks for, and the table was what went stale, so nothing checks *registered → tabulated* any more than it checks *emitted → registered*. §3's `reasonMessages` comment now states the completeness rule exactly (`registered → has a message`, nothing more) and names the second use as a channel rather than leaving it to read as a violation: a kind's engine-created content can reference a `LocKey` with no campaign field behind it, and `reasonMessages` is a `Kind`'s only route into the merged registry. §15's count is deleted rather than corrected, pointing at §3's list as the one enumeration.
Rejected: **Replace §10's table with a pointer to `reasons.ts`** — the same temptation §12 already refused for `BASE_REASON_CODES`, and refused here for the same reason: the *emitted by* column is the part a reader needs and a pointer loses it. **Add a `Kind.engineMessages` field for the non-reason strings** — rejected as a contract change to tidy one key; a second optional map on the seam, implemented by one kind, is more surface than the sentence it replaces. **Correct §15's count to fifteen** — rejected; that callout has now been wrong three times, and a count that has to be re-derived on every unit is a red item by `CLAUDE.md`'s own table.
Reversibility: cheap — documentation only; no code, no shipped behaviour, no serialized bytes changed.

### 2026-08-12 — Kit re-install (af610a6): design freeze, `/done` auto-run, and a Hard Rules/Verification gap closed
Context: `/install` re-run against kit commit `af610a6` (previously synced at `9896915`/`78ff0de`). The kit gained a `design/FROZEN.md` freeze mechanism with `/freeze` and `/unfreeze` commands and a "Stop if `design/` is frozen" gate on `/design`, `/contract`, `/slices`, `/reconcile` and `/track`; changed `/done` from ask-once-then-delete to auto-run without asking plus optional `-AutoStash` on a dirty tree; and — found only now, having apparently never been carried over by any prior install — CLAUDE.md was missing the kit's "Hard rules" bullets (no new dependencies/public interfaces without a decision-log entry or contract amendment, ask instead of assuming, one unit at a time, every unit ends runnable) and two Verification rules (a regression test is verified by reverting the fix; a schema/validator change is not done until it has rejected something).
Chosen: Install all four. The freeze section and `/freeze`/`/unfreeze` commands were added to CLAUDE.md and the five gated command files, adapted to this repo's conventions (`CLAUDE.md` as the reference target, not `AGENTS.md`; "unit"/W-ids, not "slice"/S-ids). `/done` and `tools/Invoke-DoneHousekeeping.ps1` were updated to the kit's current versions (both were `WouldUpdated`, not locally modified, so no target edits were at risk), and a `/done` delegation paragraph was added to *Git and Pull Requests* to match — this repo had never stated the rule at all. The Hard Rules and the two Verification rules were added verbatim, adapted only for terminology.
Rejected: **Skip the design freeze** — the repository has already lived the exact failure it prevents (this file's own 2026-08-08 "known-and-retained gap list... gone stale twice" entry, and `agent.md`'s "hand-maintained list against code as a drift surface" lesson), so declining new tooling built for that failure would have needed a reason this repo doesn't have. **Keep `/done`'s ask-once behavior** — rejected because it would leave this repo permanently flagged `Divergent` against the kit's default with no local edit backing the divergence; if the ask-once behavior is ever wanted back deliberately, that is a fresh decision, not a default to fall back into. **Leave the Hard Rules/Verification gap unaddressed** — rejected; nothing in this repo's history suggested the omission was deliberate, and the cost of stating five bullet points and two sentences is negligible next to the cost of a future install re-discovering the same gap from scratch.
Reversibility: cheap — documentation and command-file text only; `/freeze` has not been invoked, so `design/FROZEN.md` does not exist and nothing is actually frozen yet.

### 2026-08-12 — Published narrative content moves to Adventures.Content through an authoring seam
Context: nine narrative campaigns had become both Engine fixtures and the publication source,
while Adventures.Content already deployed their portable JSON. The portable format is no longer
a spike: hosts use `fromPortable` and manifest digests in production. Keeping campaign builders
on the package root made authored content look like a runtime dependency and made the Content
repository depend on Engine-private paths.

Chosen: `SubZeroDev.Adventures.Content` owns the nine published narrative sources and their
exporter. GameEngine adds `@the-running-dev/game-engine/authoring` for the shared story-graph
and adventure builders, portable author-time APIs, and replay helpers. The root keeps runtime
APIs only. A frozen `bulgaria-bureaucracy` remains Engine-owned regression evidence, never a
manifest entry or root export. The change is staged: `0.7.0` adds the subpath; `0.8.0` removes
the published sources and retired `/play/` artifacts after Content deployment.

Rejected: moving the shared adventure builder out of GameEngine — it is a reusable authoring
primitive and the retained regression fixture needs it. Retaining the in-repository `/play/`
artifact after its route retired — it ships unused content and has no live consumer.
Reversibility: the additive seam is cheap to revert before adoption; removing root exports is a
deliberate pre-1.0 breaking release, coordinated with Adventures and Content.

### 2026-08-13 — An adapter exception may be classified, once, and `concurrent_modification` is that once
Context: PR #306 (`slice/S1`, draft) added a `SessionPersistenceConflict` brand, a
`concurrent_modification` reason code, and root exports of both, mapping a branded session-write
failure away from `storage_failure`. `20-contract.md` §7.2 said the opposite in terms — "An
adapter throwing is `storage_failure`, **always**" — and the branch touched no file under
`design/`, which is the same defect this register already recorded against the earlier `S1`
(`42f34f6`, `RecordIdSource`): root exports, no slice, no contract section, no register entry.
The work itself is sound and could only live here, because the reason-code vocabulary is
engine-owned and no host can extend it. §7's two lock domains are the reason it is needed at
all: per-`sessionId` locking orders operations within one store instance, and a host running
several instances over one database has sessions nothing here serializes.
Chosen: Amend §7.2 rather than accept the code against a contradicting contract. The default is
unchanged and restated — any adapter exception is `storage_failure` — with exactly one carve-out,
bounded by two rules that preserve the original argument: the vocabulary stays closed (one brand,
one code, no host-extensible path), and a classified failure must be one the caller can act on
differently, which "re-read and retry" is and a quota error is not. The brand is a string on
`name`, not an `instanceof` check, so it survives a duplicated copy of the package. §12's list
and its growth tally move from host persistence's three codes to four, and `06-extensibility.md`
§5.2 gains the implementer obligation that was missing — brand a lost update and nothing else.
§7.2 also now states the invariant the implementation must satisfy: a rejected write may not
leave the store's cache ahead of persistence. `submitAction` mutates a cached record in place
before persisting it, and `getSession` is cache-first, so a conflict there would serve the
un-persisted state back to the retry the new message asks for. `storage_failure` tolerated that
divergence because its message promises only that the game is still playable; this code does not.
Rejected: **Take the code as written and leave §7.2 alone** — rejected outright; it is the hard
rule about interfaces absent from `20-contract.md`, and an invariant stated in the emphatic form
"always" is exactly the kind a later reader trusts without checking. **Reject the classification
and keep §7.2 as written** — rejected on the merits, not on process: the "a client can do nothing
different about either" prong is simply false for a lost update, and the alternative leaves a
host signalling conflicts outside the vocabulary, which is the unbounded surface §7.2 exists to
prevent. **Classify save writes and reads the same way** — rejected for now; the asymmetry is
deliberate and stays stated, and [issue #226](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/226)
already owns the save-side race. Revisit when that issue is resolved.
Reversibility: moderate. The documentation half is cheap, but `SESSION_PERSISTENCE_CONFLICT` and
`SessionPersistenceConflict` become root exports once the implementing unit lands, so narrowing
or removing them after that release is breaking.

### 2026-08-13 — W75's code landed with its own contract amendment, because the branch was cut from the draft
Context: the amendment recorded above was authored on a branch cut from `d44afde` — the `slice/S1`
draft's commit, open as PR #306 — rather than from `main`. Merging it (PR #307) therefore carried
six engine files onto `main` alongside the documentation, and that PR's description said
"documentation only" because it was written from the authoring commit's diff rather than the pull
request's cumulative diff against its base. Nothing broke: the three engine gates were run and
passed, and the code that landed is exactly what the amendment legitimises. But it landed in the
opposite order from the one this register argued for one entry earlier, and it landed unreviewed
as code, having been reviewed as prose.
Chosen: Keep the code and correct the record rather than revert. Reverting would remove a mapping
the contract now permits, to re-land it unchanged. `30-slices.md`'s W75 is restated to complete
rather than implement — `W75.1`, `W75.2`, `W75.3` and `W75.5` are marked as arrived, `W75.4` and
`W75.6` stay open, and ids are retained rather than renumbered so which-arrived-how stays legible.
PR #306 is closed as its commit is already on `main`, PR #307's description carries a correction
at the top, and issue #308 is rescoped to match.
The generalisable part is the check that was missing, not the mistake: **a pull request's scope
claim must be read off the base-to-head diff, never off the authoring commit.** A branch cut from
another branch's tip is invisible in `git status`, in the working-tree diff, and in the commit
being written — the three places a scope claim is usually checked. `git diff --stat <base>...HEAD`
is where it shows, and it is the one that governs.
Rejected: **Revert `d44afde` from `main` and re-land it under `/slice W75`** — rejected on cost.
It buys process fidelity and nothing else: the contract now permits the mapping, the tests pass,
and the re-land would be byte-identical. **Leave `30-slices.md` describing this unit as the code**
— rejected outright; `/slice` reads that file, not the issue, so a stale entry would have the next
session reimplement four criteria that already exist, which is precisely the drift this repository
keeps paying for.
Reversibility: cheap as documentation. The code is on `main` and shipping, so `W75.4` is now a
defect against a released behaviour rather than an unwritten criterion.

### 2026-08-13 — Fifteen command cores migrated to the kit's current version; thirteen gained a terse `vocabulary` companion (issue #309)
Context: `Kit Update` (#305) shipped `.claude/COMPANIONS.md` and `tools/Test-Companion.ps1`, which
require every `.claude/commands/*.md` core to declare a `<!-- companion:start -->` block. Only the
six cores #305 itself touched (`brief-check`, `done`, `fix`, `install`, `kit-sync`, `verify`) got
one; the other fifteen were left on pre-split bodies, failing `powershell` on every PR since.
Investigating (issue #309) found the validator is not the defect: `SubZeroDev.AgentKit`'s current
HEAD already carries the block on all twenty-one cores, added in the same commit (`4f3d988`) that
introduced the split, and its own CI already runs `Test-Companion.ps1`. The gap is local — this
repository's `.claude/kit.json` records `syncedCommit` at that same kit HEAD, but `Sync-Kit.ps1`
correctly left the fifteen divergent cores alone as `Unmigrated-Blocked`, since overwriting a local
edit with no companion to receive it is exactly what the split exists to prevent.
Chosen: adopt the kit's current core text for all fifteen. Diffing each against its kit version
found two kinds of local content the pre-split bodies had carried: prose "repository overlay"
paragraphs about `design/`'s compound files and generation workflow (already stated, in more
detail, in `CLAUDE.md` itself — a companion repeating it would be the second copy *Single
Ownership* forbids, and INSTALL.md's own "rules the target already states" step calls this outcome
`Already satisfied`), and literal `AGENTS.md`/`S<n>` references the core text uses generically that
this repository's own vocabulary — `CLAUDE.md`, the retained `W<n>` id scheme — actually names.
The second kind is exactly what `.claude/COMPANIONS.md`'s `vocabulary` category exists for, so
thirteen of the fifteen (all but `install-all` and `make-human-docs`, neither of which names this
repository specifically) got a short `-local.md` stating the substitution — not a restatement of
what the substituted text says. `pr.md` additionally gained a `tightened-authorization` section:
its kit core reads "never open a pull request as a draft," but `CLAUDE.md`, *Git and Pull Requests*
carves `/slice` out to open its PR as a draft and requires `/pr` to ask before marking it ready —
narrower than the core, and exactly the category's shape. `slice.md`'s core states the same
"never as a draft" line and does not allow `tightened-authorization` in its declared category
list, so it carries no override; `CLAUDE.md`'s own rule still governs in practice, since
`.claude/COMPANIONS.md`'s *Never* list makes a repository's instruction file outrank a core
regardless of what the core's declared categories permit — recorded here as a known, accepted gap
rather than silently left unexplained, and named as a candidate for a `SubZeroDev.AgentKit` issue
if `slice.md` should allow the category it is missing.
Rejected: **no companions at all**, matching the six cores #305 already merged verbatim — rejected
once the diff showed real, repository-specific substitutions (not just paraphrase) that
`.claude/COMPANIONS.md`'s `vocabulary` category was written for; leaving them unstated would have
been the same gap this repository's own history (2026-08-04, "`8d4ffdb` upgrade") already paid to
close once. **Full "repository overlay" paragraphs restored per file**, matching the pre-split
bodies almost verbatim — rejected as the duplicate `CLAUDE.md` content Single Ownership forbids,
now that a companion is not the only place that content could live. **Leave the fifteen cores as
they were and correct the checker instead** — the issue's own original second checkbox — rejected
once the checker was confirmed correct and already fixed upstream; the fifteen files, not
`Test-Companion.ps1`, were behind.
Reversibility: cheap — command-file and companion text only, and `Sync-Kit.ps1`'s own mechanism
(`Superseded`, once a companion exists) means any of these can gain a fuller companion later
without touching this entry.

### 2026-08-11 — The portable format graduated, and a frozen primitive was widened, in the same release window
Context: found by reconciliation, not by review. Two releases landed with no entry here at all —
the register jumps 2026-08-10 to 2026-08-12. `6991e37` (0.6.0) graduated the portable campaign
format out of spike status: `fromPortable`, `digestPortableCampaign` and the six `Portable*`
types became real contract exports, the `// SPIKE` marker was removed, and
`SubZeroDev.ServiceContract` now projects its content schema straight from `PortableCampaign`.
`ec92fba` (0.6.1) then made `ComparisonCondition.value` optional. Both are public types crossing
into or moving within contract status without a slice, which is the same defect this register
recorded twice against `S1` (`42f34f6`, `a349c2a`): root exports, no slice, no register entry.
Chosen: Record both, as one entry, and keep both changes. The graduation is what §19 already
describes as the end state and what the first downstream host had in practice been depending on
regardless — the alternative was leaving a live production dependency marked unsanctioned. The
widening is correct on the merits: `not_equals` against an absent field is authored as
`value: undefined`, and `JSON.stringify` drops an undefined-valued key, so a required `value` was
strictly stricter than any document this engine has ever emitted; `compare` already read a
missing `value` and an explicit `undefined` one identically, making it a type-only change. §18's
restated shape is corrected to match in the same pass.
Rejected: **Treat the widening as an unauthorised change to a frozen primitive and revert it** —
rejected on the merits. §18 freezes the *operator set*, and the bar it sets is against additions
that each cost validation, evaluation, projection, migration and tooling; an optional marker on
an existing field adds no operator and costs none of that. **Record only the widening and let
§19 stand for the graduation** — rejected because §19 records what is true now and not what was
decided or what was rejected, which is the whole job of this file.
Reversibility: the graduation is expensive to reverse — the exports are consumed downstream and
un-exporting them is breaking. The widening is cheap in this repository and moderate outside it:
narrowing `value?:` back to `value:` would reject documents a generated validator now accepts.

### 2026-08-13 — The 0.8.0 peg moved to 0.9.0, because 0.8.0 was spent on an additive release
Context: `20-contract.md` §19 and `10-design.md` §13 staged W74's ownership move as "root exports
stay through 0.7.0; the breaking 0.8.0 release removes them." W75's fix then bumped
`src/engine/package.json` from `0.7.0` to `0.8.0` and `v0.8.0` was tagged at `f00bb43`, the tip of
`main` — with every published campaign builder still a root export, `site/src/play/` still present,
and `scripts/export-campaigns.ts` still generating campaign files. Neither `0.6.x` nor `0.7.0` was
ever tagged, so `0.8.0` is the released version. W74.5 is honestly unstarted and gated on Content
having deployed; the defect is the peg, not the schedule.
Chosen: Re-peg both statements to "through 0.8.0 … the breaking 0.9.0 release," and add a line to
§19 recording that the peg has moved once, so the next bump checks this section first. The code is
correct and W74.5's criteria in `30-slices.md` are untouched.
Rejected: **Drop the version peg entirely** and name the change without a number — immune to
recurrence, but Adventures and Content are coordinating against exactly that number, and a
consumer's whole reason to read this section is to learn which upgrade breaks them. **Land the
removal now so 0.8.0 means what §19 said** — rejected outright: that is W74.5, a unit of work with
its own criteria and a cross-repository dependency, and a reconciliation pass implementing it is
the churn loop the design freeze exists to escape.
Reversibility: cheap — two canonical lines, plus a regenerate and re-stamp.

### 2026-08-13 — `submitAction` rolls back all three fields of a refused write, not two
Context: §7.2's blockquote, added eight days earlier, requires that a rejected write leave nothing
behind — "restore or evict that record when the write throws." W75.4 implemented it for
`record.blob` and `record.updatedAt`. `record.attemptCounter`, incremented before dispatch inside
the session lock, was left raised, and it is a field of `StoredSessionRecord` that the same refused
`put` carried. Because `getSession` is cache-first, nothing re-synced it: the cache stayed one
attempt ahead of persistence for the life of the session, and the stored counter skipped a value on
the next accepted write.
Chosen: Restore the counter alongside the other two, and extend the W75.4 test to assert it — the
counter is only observable on the next accepted write, so the test submits again and asserts the
persisted record carries `1`. Verified by reverting the fix: the assertion fails with
`attemptCounter: 2`.
Rejected: **Amend §7.2 to exempt the counter** — arguably the truer semantics, since a submission
that reached dispatch is an attempt whether or not its write survived. Rejected on two grounds: it
narrows a rule written eight days ago to fit the code that missed it, and §7.2 is a contract-
amendment surface that belongs to `/contract`, not to a reconciliation pass. **Record it as
known-and-retained** — rejected; the impact is small (trace stamping and a skipped counter value,
never `serialize()` output), but a stated invariant knowingly left unmet is what the envelope-
duplication ledger is made of.
Reversibility: cheap — three lines of code and one assertion.

### 2026-08-18 — A pack's `version` is a digest of what it ships, not a hand-written semver
Context: `11-content-packs.md` §6 makes `campaignVersion` identify the *resolution*, and
`computeResolutionId` digests the ordered `{id, version}` list of the resolved packs. That promise
holds only if a pack's `version` moves whenever the pack's content moves, and §6 never says how
that is guaranteed — it reads as a published version an author maintains by hand. W71 found the
guarantee cannot be a rule someone remembers: neither shipped pack authors its campaign in
`campaigns/stable-life-packs.ts`. The base pack builds from `stable-life.ts`, which has already
grown three times (W52, W53, W54) for reasons unrelated to packs; the Bulgarian pack builds from
`bulgaria-stable-life.ts`, authored independently. Nothing would have signalled to either file's
author that a constant in a third file had to move with theirs. The failure is silent and lands in
replay: a fixture captured under an older content set replays against different content and reports
`diverged`, when the honest verdict is `campaign_version_missing` (`07-replay.md` §6).
Chosen: Derive the version as `1.0.0+<canonical-digest-12>` over the pack's campaigns and its
sorted string table, making the property self-enforcing rather than remembered. The `1.0.0` prefix
stays for humans — semver build metadata, and `PackRef` compares versions exactly, never as a
range. Strings are sorted rather than left in insertion order, because the digest names what a pack
ships and reordering an authoring file ships the same content. The campaign's fields are listed
rather than the campaign digested whole: `Campaign.migrateState` (04 §10.1) is an optional
*function* and `canonicalStringify` rejects one outright, so digesting whole would take the module
down at import time the first time a campaign gained a migration.
Rejected: **Hand-write `"1.0.0"` and state the discipline in `11-content-packs.md` §6** — rejected
on the evidence above; the rule would have to be honoured by authors of files that do not mention
packs. **Digest the `BuiltCampaign` whole** — rejected; it makes a future `migrateState` a
load-time crash rather than a supported field. **Leave the reasoning in the file header** —
rejected for the reason this register has twice already recorded (2026-08-06, simulation
`outcome()`; 2026-08-08, W53/W55 mechanism rules): a rule that only a source comment states is one
a document-first reader never learns, and this one is load-bearing for a promise made in a
different document.
Reversibility: cheap in code, expensive in consequence — changing how the version is derived
changes every resolution digest, hence every `campaignVersion`, hence every existing save's
recorded content identity. §6 already states that cost for pack reordering; it applies here too.

### 2026-08-20 — A late `wear` delta is rejected; a late `cleanliness` delta is not
Context: W83 gave system 14 (`cleanliness-wear`) the wear-hits-zero broken transition, and added a
validator forbidding `building_meter_delta` on every effect list owned by a system that runs after
14 and never defers to it — `objectives.onCompleted` (17), `failures.onTriggered` (18), and
`incidents.onResolve` on a duration-bearing incident (16). The reasoning was sound but the guard
was too wide, and it contradicted §9.2's own sentence, "Systems after 14 apply their own group
locally—effects never wait for the next tick without persisted state." A code review found the
divergence: an objective reward as ordinary as `onCompleted: [{ building_meter_delta, cleanliness,
+20 }]` is exactly what §9.2 licenses, and W83 rejected the entire campaign for it. The contract
and the code disagreed, and neither side had recorded a decision.
Chosen: Narrow the guard to `meter: "wear"`, and amend §9.2 to say so. Only `wear` has a status
transition hanging off it, so only `wear` can be silently wrong when applied late: it clamps
independently and can never reach §4.16's `broken`. `cleanliness` has no transition, so a late
cleanliness delta is merely clamped locally, which is the behaviour §9.2 already describes. This
closes the real gap while keeping an authoring capability the contract promised.
Rejected: **Amend §9.2 to match the wide guard** — no code change, but it costs the capability
outright: objectives and failures could never touch a building meter, even harmlessly, and the
contract would be narrowed to fit an implementation accident rather than a reason. **Drop the
guard entirely and leave §9.2 as written** — restores conformance with no doc edit, but reinstates
the trap: a wear delta authored on an objective or failure silently cannot break a building, which
is the class of latent content bug W83 existed to remove.
Reversibility: cheap — the guard is one condition and the §9.2 sentence is one clause. Widening it
back would reject content that is valid under this entry, so it is a one-way door for any campaign
authored against it.

### 2026-08-21 — `/verify`'s repo-specific gate table moves into a companion, not the core
Context: `/kit-sync` fast-forwarded `~/.agent-kit` and found this repository's `.claude/commands/verify.md`
edited with no `.claude/commands/verify-local.md` beside it — an `Unmigrated-Blocked` core, per
`.claude/COMPANIONS.md`. The edit was the repository's own gate table (`ci.yml`, `verify.yml`,
`docs-ci.yml`, `host-image.yml` steps and their local-run commands), which the kit's `verify.md`
core declares as the `gate-commands` category a companion may override.
Chosen: Move the gate table verbatim into `.claude/commands/verify-local.md` under a `## gate-commands`
heading, then let the sync take the core outright (`Superseded`). `Test-Companion.ps1` confirmed
the split (22 cores checked, 0 findings).
Rejected: **Leave the core edited and skip the sync for this file** — keeps the repository unable
to receive any future `verify.md` update without repeating this exact reconciliation.
Reversibility: cheap — the companion is one file under a declared category; deleting it reverts to
the kit's own default gate discovery.

### 2026-08-21 — The same kit sync's design-state self-tests are skipped, not satisfied
Context: the 693fa16 kit sync also brought `tools/Test-DesignState.Tests.ps1`,
`tools/Read-DesignState.Tests.ps1`, `tools/Update-DesignProjection.Tests.ps1` and
`tools/Test-CIWorkflow.Tests.ps1`. Each carries a Describe block asserting "against this
repository's own tree" — literal content of `~/.agent-kit`'s own `design/state/` (9 Contract
records, `design/state-index.md`, a specific decision file, a `Check the design state against
the tree` CI step with `GH_TOKEN`). That block is true of the kit repository, which has adopted
its own design-state mechanism, but this repository has not: the 2026-08-19 kit entry, "Design
state becomes addressable records...", scoped the mechanism as "proven on this repository's
[the kit's] own `design/` as its first and only migration; the eighteen installed targets get a
compatibility promise and are not migrated." The self-tests were never audited against that
promise, so `verify.yml`'s "Run Pester tests" step (`# verification: true`) went red here with
12 failures plus one `BeforeAll`/`AfterAll` abort (S12.6, `Remove-Item design/state` on a tree
that has none), none of which are a defect in this repository's own content.
Chosen: guard each self-referential `Describe`/`It` with `-Skip:` computed at Pester discovery
time from whether `design/state/` (or, for `Test-CIWorkflow.Tests.ps1`, the "Check the design
state against the tree" workflow step) exists in this repository — false and unevaluated rather
than a false pass or fail, mirroring how `Test-DesignState.ps1` itself already treats an
installed target's missing `design/state/` (S12.6: `StateSetAbsent`, exit 2, never a silent 0).
Rejected: **Adopt design-state here to satisfy the tests** — turns a CI fix into an unscoped
feature adoption the user did not ask for, against "one unit at a time." **Exclude these four
`.Tests.ps1` files from `Sync-Kit.ps1`'s copy** — leaves the underlying kit defect (a test suite
not scoped for its own compatibility promise) unfixed upstream, and silently drops future
coverage this repository's tools/*.ps1 counterparts still need. **Delete the self-referential
blocks entirely** — loses real regression coverage the kit repository itself relies on when this
file is later resynced there.
Reversibility: cheap here — four `-Skip:` guards, reverted by deleting them. Not yet applied
upstream: `~/.agent-kit`'s own copies of these four files carry the same unguarded blocks, so an
unmodified future `/kit-sync` will overwrite this fix. Worth raising with the kit maintainer
directly rather than resolving unattended from this repository.

### 2026-08-23 — Four `world-graph` event severities corrected against the source, three in the code
Context: `20-contract.md` §12 fixes a severity per event name, and `05-observability.md` §7 states
why — "a given name always means the same thing to an alert" — with §12's own volume callout
making severity the operational control for a batch that emits on the order of 10⁵ events. Four
rows disagreed with `src/engine/src/kinds/world-graph/tick/pipeline.ts`: `guest.spawned`
(`trace` specified, `debug` emitted), `guest.served` (`trace`/`info`), `incident.resolved`
(`debug`/`info`, at both its call sites), and `tick.finalized` (`trace`/`debug`). All four date
from W46/W47 on 2026-08-03/04 and survived four reconciliations. `simulation` and `story-graph`
severities both matched their tables exactly; the divergence was world-graph-only.
Chosen: Split by row rather than by document. **The code moved for three.** `guest.served` was the
sharpest — §7 defines `info` as "one or a few per action" and this fires once per guest served per
tick, so a 360-tick batch put five-figure volume into the level a host runs to see notable things;
`guest.spawned` and `tick.finalized` are per-guest and per-tick on the same argument. **The
contract moved for one.** `incident.resolved` is now `info`, matching the code: incidents are rare,
and §12 already listed its sibling `incident.raised` at `info`, so raised-at-`info` and
resolved-at-`debug` would leave a host filtering at `info` watching incidents appear and never
resolve. §12 also gains a standing instruction to re-derive the severity column from the source
rather than from memory.
Rejected: **Move the code in all four** — the tidier rule ("the contract wins"), but it buys
consistency with a table at the cost of coherence between two halves of one transition.
**Move the contract in all four** — concedes the volume argument §12's own callout makes, and
would leave `05` §7's severity ladder describing something the shipped engine does not do.
Reversibility: cheap — three severity literals and one table cell.

### 2026-08-23 — `requirement.evaluated` short-circuits, and reports each leaf by `not` parity
Context: `20-contract.md` §8.4 said this event fires "once per requirement". W86 shipped it firing
once per *evaluated* leaf: `evaluateRequirements` in `src/engine/src/kinds/story-graph/advance.ts`
short-circuits `all`/`any` in parity with the frozen `evaluateCondition` (04 §18), and negates a
leaf's reported `satisfied` by the parity of the enclosing `not`s. Both behaviours came out of
PR #362's review and were written only into that function's doc comment, so the contract described
neither.
Chosen: Amend §8.4 to describe what ships, and record the reasoning here rather than leaving it in
a file header. The short-circuit is load-bearing, not incidental: a comparison against a
type-mismatched operand *throws*, so the guard-then-typed-compare idiom (`all: [x is set, x > 3]`)
only stays a clean `requirement_unmet` rejection while the guard can stop the walk — an eager walk
would buy one extra `trace` event and turn that rejection into a thrown engine error on a campaign
`availableActions` had already greyed out. Under `all` the short-circuit lands on exactly the
clause §8.4 exists to name. The parity rule follows from the event being the *only* signal a
negated requirement produces: `not: { achieved.bribed == true }` against a player who holds it is a
requirement that failed, and reporting the raw leaf value tells the author the opposite of what
happened. Under `not: { all: […] }` De Morgan makes per-leaf negation a convention rather than a
truth, and that is the accepted trade — the alternative, one event for the whole `not` subtree, is
always truthful but drops the one-event-per-leaf property the section leans on.
Rejected: **Make the walk exhaustive so the event count is predictable** — consistent with
`12-world-graph-kind.md` §9.1's no-short-circuit rule, but that rule holds *because* world-graph
condition leaves are pure; these are not, and the cost here is a thrown engine error on ordinary
play. **Record the divergence in the open register and change neither** — leaves §8.4 stating
something false about shipped behaviour, which is the failure this pass exists to prevent.
Reversibility: cheap — documentation only; the code is unchanged.

### 2026-08-23 — `choice.submitted` fires on submission, deliberately carrying an unresolved id
Context: §8.4 said this event is emitted "after the choice resolves". `advance.ts` emits it after
the current node is confirmed a `ChoiceNode` but before `node.choices.find(...)`, so it carries
whatever `choiceId` the caller sent — including one naming no choice, or one whose `showWhen`
fails. This is in tension with `05-observability.md` §8, which has the core omit an unresolved
`actionId` from `core.action.rejected` precisely so a caller cannot write arbitrary text into a
hosted operator's log.
Chosen: Amend §8.4 to say "on submission — before the id is resolved", and state the exception
explicitly rather than let it read as an oversight. An unknown or hidden id now shows as a
`choice.submitted`/`choice.rejected` pair rather than as silence, and silence is the hardest thing
to diagnose in a stream. The core's rule is about a hosted operator's log; this event is
namespaced to one kind and emitted at `debug`, which a host running `nullEmitter` (05 §2) never
sees, and §8.4 now tells a host that does raise the level how to filter it.
Rejected: **Move the emit after the choice lookup** — matches the old wording and extends the
no-player-text guarantee uniformly, but costs the submitted/rejected pairing, so an unknown id
produces a rejection with nothing showing what was rejected. **Omit `choiceId` when it did not
resolve**, mirroring 05 §8 exactly — the most internally consistent option and the one to revisit
first if a host ever runs `debug` in production; declined for now because the pair is the diagnostic
and no host runs kind-level `debug` today.
Reversibility: cheap — one table cell and a callout; the alternative is a three-line branch.

### 2026-08-23 — `09-clients.md` §4's browser column is Adventures', because its evidence left with W74b
Context: §4's whole stated value is that the ten-operation mapping is "checkable by counting, not by
reading intent", and one of its five columns — *Browser demo (W61)* — carried ten ticks resting on
`site/src/play/browser-client.test.ts`. W74b (`cf2d9eb`, 2026-08-19) deleted that file with the rest
of `site/src/play/`. The blockquote in `13-playable-web-demo.md`'s retirement narrative still read
"`site/src/play/` is still in the tree, and still runs", and cited the column as the live claim the
directory was evidence for — true when Revision 4 was written, false for four days and seven commits
to `10-design.md` after. The surrounding prose was already correct: §§1–2 and §§6–9 are marked
historical and §4's browser-portability gate is deleted. The column is what that pass missed.
Chosen: Repoint the column at `SubZeroDev.Adventures`, in the shape the *Hosted transport* column
already uses for Platform — name the owning repository, say the evidence lives there, and state
plainly that **no gate in this repository re-runs it**. The ticks now record what W61 demonstrated
and what Adventures is obliged to keep demonstrating. §13's peg sentence and the `site/public/`
campaign-file claim are corrected in the same pass; both were stale from the same commit.
Rejected: **Strike the column** — leaves §4 with three checkable columns and Platform's, and is the
tidier table, but it erases a real W61 result and quietly narrows what "no AI-specific path" (04 §13)
was ever demonstrated against. **Restore the evidence** — reverses W74b to satisfy a table, re-adds a
browser client to the repository that just retired one, and is a work unit with its own criteria
rather than a reconciliation edit.
Reversibility: cheap — one column header, one paragraph, one blockquote. Note the residual honestly:
this repository can no longer fail a build when the column stops being true.

### 2026-08-23 — A kind's own reference campaign is a sanctioned package-root export, and §19 now says so
Context: §19 sanctioned two categories of campaign — published narrative ones, which W74c removed
from the root, and frozen regression fixtures, which the same release removed. `src/engine/src/index.ts`
root-exports a third at `0.10.0`: `buildWorldGraphMvpCampaign` and `WORLD_GRAPH_MVP_CAMPAIGN_ID`. The
only statement that this is legitimate was a comment in `authoring.test.ts` — "content the engine
legitimately still ships" — while W88's own *Out of scope* read §19 as forbidding "exporting any
campaign". Two defensible readings of one section, with the deciding sentence in a test file.
Chosen: Name the category in §19. A kind's **reference campaign** — engine-owned, never Content's,
never a frozen fixture — is a root export, because it is what makes a registrable kind exercisable;
`world-graph` has no other content a host could register it against. The rule is bounded by the claim
`authoring.test.ts` actually enforces in both directions: the root publishes no *narrative* campaign.
A second kind adding one reference campaign follows this sentence; a second reference campaign for one
kind does not.
Rejected: **Remove both exports from the root** — the strictest reading, but a breaking change to a
published surface at 0.10.0 needs a version decision and is a work unit, and it would leave the
`world-graph` kind registrable with nothing to register. **Record it as known-and-retained** — leaves
§19 stating a rule the shipped surface breaks, which is the failure this pass exists to catch, and
leaves the sanction in a test comment where the next reader will not look.
Reversibility: cheap — one paragraph; the code is unchanged.

### 2026-08-23 — W88's export-split rule gets a decision entry, because a slice ledger is not the register
Context: W88 amended §19 with the rule that decides a kind's export split — the builder and its source
types are author-time and belong on `/authoring`; the campaign, state, view and outcome types are what
a runtime host compiles against and belong at the root — citing `design/30-slices.md, W88`. §19 states
the rule where a reader needs it, but the fork it resolved lives only in the slice: the two existing
kinds straddled the question (`world-graph` put all five at the root, `story-graph` put its campaign
and state types on `/authoring`), and `buildWorldGraphCampaign`'s root placement predates the subpath
and was noted rather than moved.
Chosen: Record it here as well, with the entry citing §19 rather than restating the rule — single
ownership keeps the rule in one place, and puts the *reasoning* where reasoning is indexed. The
trigger is that slices are retired: `W74.2`–`W74.5` already were, and this repository keeps the gap in
that numbering precisely as the record of a split. A rule whose only rationale lives in a retirable
ledger is one renumbering away from being unexplained.
Rejected: **Leave it in §19 alone** — the rule is stated and the reasoning is one link away, which is
defensible today and gets weaker every time the slice ledger is reorganised.
Reversibility: cheap — documentation only; no code, contract or behaviour change.

### 2026-08-24 — The work mirror's own directory retripped the design-state skip guard it predates
Context: the 2026-08-21 entry above guarded `tools/Test-DesignState.Tests.ps1`,
`tools/Read-DesignState.Tests.ps1` and `tools/Update-DesignProjection.Tests.ps1`'s self-referential
Describe blocks with `-Skip:` computed from whether `design/state/` exists, on the reasoning that this
repository's compatibility promise (2026-08-19) leaves it unmigrated. `c26b803`/`c8c2e29` (work-mirror
sync) then started writing `design/state/work/*.md` — a real, intentional adoption of the WorkRef
record shape, unrelated to full design-state migration — which made the directory exist and flipped
the guard, un-skipping 9 tests that immediately failed against a repository with no `state-index.md`,
no `Contract`/`Unit`/`Invariant`/`Decision` records, and no `Check the design state against the tree`
CI step. `verify.yml`'s "Run Pester tests" step went red on `main` at `7c86a22` as a result; the prior
session's `.claude/verify-report.json` entry on this branch's predecessor state (commit `8128a0f`)
already isolated the failures to this cause without fixing it.
Chosen: point the three guards at `design/state-index.md` instead of the `design/state/` directory —
the file the self-tests (S16.5) already treat as the migration's own marker, and one `design/state/`
can no longer answer now that a subdirectory of it has a second, legitimate occupant.
Rejected: **Exclude `design/state/work/` from the guard's Test-Path instead** — couples a generic
design-state guard to one specific mirror subdirectory's name, and breaks again the next time
something else adopts a `design/state/` subpath without adopting the whole migration. **Adopt
design-state here to satisfy the tests** — the same unscoped-feature-adoption rejection as
2026-08-21, unchanged by this branch.
Reversibility: cheap — three `Test-Path` targets, reverted by pointing them back.

### 2026-08-30 — Kit sync to `5095a55`: the 2026-08-24 design-state guard fix reverted, on explicit sign-off
Context: `/kit-sync` found `tools/Test-DesignState.Tests.ps1` and `tools/Update-DesignProjection.Tests.ps1`
`Divergent-Skipped` against the kit's newer copies — this repository's 2026-08-24 fix above still
checked `design/state-index.md`, while upstream still checks `design/state/units`. Recommended keeping
this repository's fix (the reasoning above is unchanged and neither `state-index.md` nor `state/units`
exists here, so both checks currently agree); the user chose to take the kit's version as-is instead.
Chosen: overwrite both files with the kit's copies. Verified with a full `tools/` Pester run before and
after (263/263 passing, 0 regressions) — today, `design/state/` still holds only `/track`'s work-mirror
(`design/state/work/`), so `Test-Path design/state/units` correctly evaluates false here regardless.
Rejected: **Keep this repository's `state-index.md` check** (my recommendation) — declined by the user.
Reversibility: cheap, but **watch this**: the 2026-08-24 failure mode (9 tests un-skipped and immediately
red) returns unchanged if `design/state/` ever grows another subdirectory before this repository adopts
`state-index.md` for real — the exact scenario that motivated the fix just reverted. Nothing distinguishes
"a real migration" from "another mirror subdirectory" for either check as they now stand.

### 2026-08-30 — Kit sync to `5095a55`: `Invoke-CodexCommand.Tests.ps1` merged, not replaced
Context: this repository's copy filters `.claude/commands/*-local.md` out of `$script:CommandNames`
(companions carry no Codex profile of their own); the kit's newer copy adds a "tier stamping" Describe
block covering `Invoke-CodexCommand.ps1`'s new `AGENTKIT_TIER` environment stamp, without that filter.
Taking either file whole would have broken the other repository's concern.
Chosen: take the kit's tier-stamping tests, keep this repository's `-local` filter in the shared
`$script:CommandNames`, so both the existing "has a mapping for every command file" test and the new
"stamps a tier for every command file" test exclude companion files correctly.
Rejected: **Kit's file as-is** — the new tier test would fail against every `*-local.md` companion.
**This repository's file as-is** — misses regression coverage for the new `AGENTKIT_TIER` stamp entirely.
Reversibility: cheap — a four-line `BeforeAll` block.

### 2026-08-30 — Kit sync to `5095a55`: `Update-WorkMirror.ps1` taken from the kit wholesale
Context: this repository had locally added an `Invoke-GhRaw` helper (a `[ref]$ExitCode`-parameter
signature) fixing gh's stdout being mis-decoded as the console's OEM code page instead of UTF-8, the
same class of bug Sync-Kit.ps1's `Invoke-GitRaw` fixed for git under #20. The kit's copy — which also
gained the closed-issue re-fetch/rewrite fix (#155/#156) and a signature-based no-op-write guard since
this repository's last sync — turned out to already carry its own `Invoke-GhRaw` (a different call
shape: returns `{Output; ExitCode}` instead of taking a `[ref]` out-param), fixing the identical bug.
No porting was needed; both fixes are equivalent in effect.
Chosen: overwrite with the kit's file entirely. Verified with a full `tools/` Pester run (263/263
passing) after the just-synced `Update-WorkMirror.Tests.ps1` — which already mocks `Get-IssuesByNumber`
and would not have passed against this repository's older implementation regardless of this decision.
Rejected: **Port only the closed-issue fix into this repository's file** — would have kept two
independently-evolving `Invoke-GhRaw` implementations of the same fix for no benefit.
Reversibility: cheap — one file, fully covered by the existing test suite.

### 2026-08-30 — `codex/PROFILES.md` installed
Context: the kit's installer skips `codex/PROFILES.md` by default, installing it only on evidence of
Codex use. This repository has actively maintained `tools/Invoke-CodexCommand.ps1` and its Pester
coverage since 2026-08-29 (the `/done` → `/clean` regression guard), which is exactly that evidence,
even though no `.codex/` directory or explicit profile reference exists.
Chosen: install it, per explicit sign-off.
Rejected: **Continue skipping** — the default, but no longer accurate once the profile-mapping tooling
is already load-bearing here.
Reversibility: cheap — one new file, unreferenced by anything if later deleted.

### 2026-08-30 — `AGENTS.md` gains a "Writing a design-state record" pointer heading
Context: this kit sync's `reconcile.md`/`contract.md`/`design.md` core updates all cite the
record-writing sequence as living at `` AGENTS.md § *Writing a design-state record* ``, replacing an
older citation to `` design/10-design.md § *Record* ``. Neither ever resolved in this repository:
`design/10-design.md` has no `## Record` heading, and `AGENTS.md` here is a deliberate pointer file
([`AGENTS.md`](../AGENTS.md), *Why this is a pointer*) carrying no content of its own. Separately, this
repository has never adopted the kit's full `design/state/` system — only `/track`'s work-mirror
(`design/state/work/`, 2026-08-24 above) — so the kit's own sequence (append to `90-decisions.md`, write
a decision record, update unit records, regenerate projections) does not actually apply here regardless.
Chosen: add a short heading to `AGENTS.md` stating that this repository's `design/state/` adoption
stops at the work-mirror, and that the full sequence does not apply — write the decision-log entry
alone. Satisfies the citation honestly without duplicating content this repository does not use.
Rejected: **Leave the citation broken and log this as a known gap instead** — declined; the fix costs
one paragraph and closing it now is cheaper than a second look later.
Reversibility: cheap — one heading, four sentences.

### 2026-08-30 — W97 contract gate 1: the kernel owns defensive copying at the `Kind.project` seam
Context: `design/30-slices.md` W97 is contract-gated on "a fresh `/contract` decision that assigns defensive-copy ownership at the `Kind.project` seam", and issue #168 (raised in review of PR #166) records the same question. Neither `10-design.md` §7 nor `20-contract.md` §9 said anything about it: both are entirely about *visibility* — which fields appear in a projection — and neither addresses whether the returned object shares memory with `GameState`. Read against the source rather than the documents, the kernel had **already chosen**, undocumented and applied inconsistently: `Engine.view` wraps its result in `structuredClone` (`src/engine/src/core/kernel/engine.ts`) with the rationale in a code comment, while `Engine.scene` builds the same `PlayerView` shape inline with no copy — and §6 declares `Scene.view` to *be* the §9 projection, so one surface is guarded and its documented twin is not. Behind that hole, all three kinds alias `kindState` while projecting: `simulation` returns eight `player.*` objects and arrays by reference, `story-graph` returns `unlockedAchievements`, `world-graph` returns `map.spawnPoints` and `map.exits`.
Chosen: The **kernel** owns it, stated in `20-contract.md` §9.1 as a new subsection, with a pointer at `project` in §3 rather than a second copy of the rule. Every core surface carrying a `kind.project` result returns a structural clone; `Engine.view` and `Scene.view` are both bound. A kind may alias `kindState` freely — explicitly permitted, since a projection legitimately reuses the value it narrows — and carries exactly one obligation in exchange: the result must be plain, structurally cloneable data. Object identity across two `view()` calls is explicitly *not* a guarantee. `Engine.availableActions` is stated as outside the rule, since `AvailableAction` is a flat record of primitives.
Rejected: **Kinds own it** — each `project` returns fresh deep structures. Rejected because it makes the invariant an instruction with no gate, re-obeyed by every future kind with nothing to catch a lapse, and this repository has recorded that precise shape failing twice already (the *emitted → registered* gap, and the end-of-week stub register, whose own entry concludes "a stronger sentence is not the fix"). It also means rewriting eleven aliasing sites across three kinds to buy a weaker guarantee than the one line already in `engine.ts`. **Both** — kernel clones *and* kinds return fresh — rejected on single ownership: two owners for one invariant, paying twice, with no way to tell which copy is load-bearing when one is later dropped.
Reversibility: moderate — the rule is a public-seam guarantee callers may build on (a client may now mutate a view freely), so withdrawing it later is a breaking behavioural change even though the code change is small.

### 2026-08-30 — W97 contract gate 2: the shared system pipeline is an emission-free fold that never catches
Context: W97's second gate wanted "a `/design` or `/contract` decision that fixes the shared pipeline's ordering/error semantics", and neither document contained one — no statement that the two kinds should share a substrate at all, and no rule anywhere about what happens when a system throws. `10-design.md`'s own preamble routes both questions here ("Kind-specific ordering belongs to `20-contract.md`"; "Exact error vocabulary belongs to `20-contract.md`"). Read against the source, the two pipelines are structurally dissimilar in a way that decided the shape of the answer: `world-graph` already has a substrate — `WorldGraphSystem = (frame) => frame`, a declared twenty-entry id list, a `for` loop with two invariant guards — and its loop emits **nothing**, each system emitting its own domain events. `simulation` has no substrate at all: fifteen bespoke signatures, no frame type, no loop, a `missedCents` handoff threaded from `housing` into `finance_reconcile` — and its *runner* emits `kind.simulation.system.ran` once per system, which its §11 keeps as the ordering regression detector.
Chosen: A new `20-contract.md` §20 owning the substrate's semantics only, leaving both normative orders owned by their kinds. Five rules: order is the caller's verbatim; every entry runs every time (no short-circuit — `world-graph` §4.1's "a terminal result does not interrupt the tick" becomes a consequence rather than an exception); each entry is a total frame-to-frame function threaded in sequence; the substrate emits nothing, draws no randomness and reads no clock; and it never catches, so a throwing system propagates with no partial commit. The emission asymmetry is settled by **pre-wrapping list entries** — where a kind wants a per-system trace event, the entry's own `run` closes over system and emission together at list-construction time. The section also states what it does *not* settle: whether a kind's systems are shaped to run on the substrate is that kind's internal matter.
Rejected: **The substrate always emits a per-system event** — uniform and simplest to state, but it adds twenty events to every world-graph tick, breaking W97.5's byte-identical event-stream criterion. **The substrate never emits and simulation loses `system.ran`** — deletes the stream §11 relies on to localize an ordering regression. **An optional per-entry emit hook the substrate honours** — preserves both streams correctly, but moves an emission concern inside the substrate and adds an ordering rule (after, not before) that pre-wrapping does not need. **Catch and convert a thrown system to a rejected `AdvanceResult`** — rejected outright: it would make an engine defect indistinguishable from a game outcome and produce a wrong state that still serializes, which is the one failure this engine's gates cannot catch.
Reversibility: cheap while unimplemented — no code has been written against §20, and the section constrains a module that does not exist yet. It becomes moderate once `simulation`'s systems are reshaped onto it, since that refactor is constrained to be behaviour-preserving.
### 2026-08-30 — W98 contract gate 1: the campaign catalog is asynchronous and carries its own string table
Context: `design/30-slices.md` W98 is contract-gated on "a fresh `/contract` pass that declares the asynchronous catalog result, session-free title resolution", and issue [#279](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/279) records the first half from the first downstream host. `listCampaigns(): CampaignSummary[]` is the only synchronous operation on an interface whose other nine are all `Promise`-returning, and a `fetch`-backed `SessionStore` cannot satisfy it — Adventures prefetches every summary at composition time and closes over them, which works and is not what the contract claimed. The second half was worse because nothing recorded it as a hole at all: `CampaignSummary.titleKey` is a `LocKey`, `getStrings` is keyed by `sessionId`, and a visitor choosing a campaign has no session — so the one screen every player sees first was the one screen the contract could not render. The text client's own coverage test names the gap in its title: *"listCampaigns — returns the real campaign, unresolved titleKey (no session yet)"*.
Chosen: `listCampaigns(profileId?: string): Promise<CampaignCatalog>`, with `CampaignCatalog = { campaigns, strings }`, stated in `20-contract.md` §7.3. `titleKey` stays a `LocKey` and the table beside it resolves it, so §7's no-baked-locale rationale extends one layer earlier unchanged. `strings` is bounded to exactly the keys the summaries carry — not the registry's table, which holds every node's authored prose and would hand a visitor the whole of every story before a session began. Order is the registry's own iteration order, not a new sort. The break is deliberate and compiler-caught: the old and new signatures share no usable call site, so every caller fails to build rather than reading `undefined`.
Rejected: **A resolved `title: string` on the summary** — smallest diff and simplest for a client, but it is the exact pattern §7 rejected for session DTOs, bakes a locale into a returned shape, and turns a second locale into a migration. **An eleventh operation, `getCatalogStrings()`** — most symmetrical with `getStrings`, but it breaks `09-clients.md` §4's ten-row checklist and its one-MCP-tool-per-operation count, which that section makes checkable *by counting*; the widest downstream edit, for a shape the single-operation form already delivers. **Document the in-memory requirement as deliberate** (#279's own alternative) — rejected; it would make "a store must be a registry before it is a store" a stated constraint to avoid changing one signature, and the hosted transport already disproves the constraint.
Reversibility: expensive. This is a breaking change to a package-root export with two known downstream consumers, so reverting it is a second break rather than a revert.

### 2026-08-30 — W98 contract gate 2: `VisibleStat` carries the declared range; the enum analogue is registered, not closed
Context: Issue [#278](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/278). The story-graph projection carries `{ var, labelKey, value }`, so rendering a stat as "3 / 12" rather than a bare "3" means reaching into `Campaign.content` for `min`/`max` — content the core deliberately keeps `unknown` above the kind. Adventures does exactly that, structurally and defensively, in `shared/campaign-registry.ts`. This is `CLAUDE.md`'s envelope-duplication ledger running backwards: that ledger tracks a kind *carrying* a field something else owns; this is a projection *omitting* one, forcing every client past the boundary to recover it. Same end state — the boundary stops being load-bearing.
Chosen: `VisibleStat` gains flat `min?` / `max?`, mirroring `VariableDecl` (03 §2) exactly including its optionality. Stated in `20-contract.md`'s story-graph §9, with the reasoning that copying a *declared bound* into a view is not duplication — the declaration stays the sole authority, nothing writes back, and the value is authored data a rebalance may change freely, unlike a terminal id.
Rejected: **A discriminated stat type keyed by `VarType`**, which would close the enum `values` gap in the same edit — rejected as public surface with no consumer: every visible stat in every shipped campaign is a bounded `int` (`adventure-builder.ts`), no campaign declares a visible `enum`, and no test could fail. **A grouped `range?: { min?, max? }`** — rejected; it stops mirroring `VariableDecl`, so a reader can no longer check the view against the declaration by looking at both. The enum analogue is recorded in the section itself rather than dropped, with the instruction for the day a campaign declares one.
Reversibility: cheap — two optional fields on a projection type; removing them breaks only a client that chose to render a range.

### 2026-08-30 — W98 contract gate 3: campaign progress is store-assembled onto the catalog, and is counts only
Context: #278's second bullet — "the same omission is checked for ending counts ('n of m discovered') and closed the same way if it applies" — and W98.4, which asks that "a fresh profile and a profile with one unlocked ending have distinct, exact projections". The structural constraint decides most of it: "discovered" is cross-session, so it can only come from the `ProfileStore`, and `Kind.project(state, audience, ctx)` has no profile and must not get one — a projection that varied by profile would no longer be reproducible from `{ seed, actionLog }`, and the determinism harness (§14) would be asserting something weaker than it claims. So W98.4's wording cannot be met inside `StoryGraphView`, and the surface it *can* be met on is the catalog gate 1 just created.
Chosen: `CampaignSummary.progress?: { discovered, total }`, present iff `listCampaigns` was given a `profileId`. `discovered` counts distinct `TerminalRecord.terminalId`s the profile holds for that campaign; `PlayerProfile` moves to `formatVersion: 2` with a `terminals` mirror upserted on the same write as the achievement mirror. `total` is `Kind.terminalCount(campaign)`, a new **optional** seam member — a kind that omits it yields no `progress` object at all, since a numerator with no denominator renders as progress toward an unknown target. Counts only, never ids: there is no field an ending id can travel in, which is the whole of the hidden-ending protection and makes it structural rather than a rule. The 1 → 2 profile migration is total and cannot fail (`terminals: []`), so it is stated rather than seamed.
Rejected: **Totals only, in `StoryGraphView`** — closes the content-reach half of #278 for nearly nothing (the kind already holds `ctx.campaign`), but there is no cross-session "discovered", so W98.4's profile clause would have had to be amended in the slice. **Declining, and stating ending counts as a host concern** — cheapest, and defensible on its own, but it leaves Adventures reaching into `Campaign.content` for the total, which is the erosion #278 was opened about; declining the ending half while fixing the `min`/`max` half needed an argument that does not exist. **Feeding the profile into `KindContext`** — rejected outright; it does not break `serialize()` but it does make a projection non-reproducible from state, which is a worse trade than the one it buys.
Reversibility: expensive. A profile `formatVersion` bump is durable player data, and `Kind.terminalCount` is a seam member; both are additive but neither is quietly withdrawable.

### 2026-08-30 — W98 contract gate 4: `Kind.outcome` gains a two-field cross-kind floor, and no win/loss disposition
Context: Issue [#282](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/282). `Kind.outcome(state): unknown`, so a host indexing "which ending did this finished session reach" calls it and then guesses at the returned object's fields; Adventures recognises `{ endingId }` and reports nothing for any other kind, degrading rather than guessing. Terminal identity is meant to be the cross-version-stable vocabulary (07 §3.3) — it is stable per kind and illegible across them, which is a vocabulary only one reader can parse. Gate 3 then made this urgent rather than merely untidy: `TerminalRecord.terminalId` is a cross-kind field, so declining here would have meant defining the same vocabulary in the profile schema instead, which is a worse place for it.
Chosen: `KindOutcome { terminal: boolean; terminalId: string | null }`, stated as `20-contract.md` §3.2, with `Kind.outcome` narrowed from `unknown` to it. Each kind widens rather than replaces, keeping every field it has today: `story-graph`'s `terminalId` is its `endingId`, `simulation`'s and `world-graph`'s is the `resolution` token. The two columns are explicitly *not* one vocabulary — a story-graph terminal is authored, the other two are declared from closed sets — and the section states the weaker guarantee a host actually needs: stable across engine versions, unique within its campaign, safe to persist and compare, with no requirement to know what the id means. `terminal` is a separate field from `terminalId !== null` so the two facts stay separable for a kind that ends without naming a terminal. World-graph's is the one outcome type that states `extends KindOutcome` in the tree, because it is the one that is exported and therefore named.
Rejected: **Adding `disposition: "win" | "loss" | "neutral" | null` to the base** — the field a host wants next, and left out deliberately: `outcome` receives `KState` and no campaign (the same constraint 10 §12 already records for `weekLimit`), and story-graph's win/loss lives on `EndingNode` in unreachable content, so supplying it means persisting the disposition into `StoryGraphKindState` — a `kindVersion` bump and a `Kind.migrateState` for every existing save. A defensible unit of work, not this one; the alternative route (`StoryGraphView.ending.outcome`) has carried it all along and is named in the section. **`terminalId` as `failureId` for world-graph** — rejected; `failureId` is present only on the losing branch, so a won game would carry a null terminal id and make `terminal` and `terminalId` disagree on exactly the games a host most wants to index. **Declining, per #282's own alternative** — foreclosed by gate 3, and the cost of reopening it is stated there.
Reversibility: moderate. Narrowing a return type from `unknown` is source-breaking for an implementer but not for a reader; the two fields are additive, and no kind lost a field.
### 2026-08-31 — W99 contract gate 1: a branch retains the source's `gameId` and mints only a new `sessionId`
Context: W99.2 requires that branching "allocates a new id through `IdSource`" **and** that "the branch serializes and replays byte-identically through the fork point". Those cannot both hold literally: `gameId` is a `GameState` field (§2) and therefore in `serialize()` output, so a branch minting a new one differs from its source in exactly that field. Nothing in `10-design.md` settles it, because session branching appears nowhere in the design at all — the word is not used as an operation. The evidence that does exist points one way: [issue #266](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/266), the tracked item with a working reference implementation in Adventures, states its two criteria as "the new session gets its identifier from the engine's own identifier source" and "the forked session replays byte-identically up to the fork point", and its complaint about the reference implementation is that it calls `randomUUID()` for the **session** id — the unguessable-id requirement `SubZeroDev.Platform`'s hosting contract §6.2 makes. The identifier the issue is about was never `gameId`.
Chosen: The branch retains the source's `gameId` and mints a new `sessionId` through `RecordIdSource.newSessionId()` (06 §5.7) — the port whose values never enter `GameState`, which is precisely the category a session id belongs to. Stated as `20-contract.md` §7.4, with the cost named rather than buried: **`gameId` now identifies a lineage, not a playthrough**, and two live sessions can share one. The two places that could have been damaged are not — §7.1's profile upsert is idempotent on `(campaignId, achievementId)` and `(campaignId, terminalId)`, so a branch re-earning its parent's achievement writes the same row twice and changes nothing; and a replay fixture (07 §2) holds `{ config, actionLog }`, which addresses inputs and never a session. Invariant B1 makes the byte-identical claim literal and checkable, and at `atActionCount = |actionLog|` it reduces to `serialize(branch) === serialize(source)`, which is the cheapest form and the one a golden file should hold.
Rejected: **Mint a new `gameId` via `IdSource.newGameId`**, which is what W99.2 literally says — rejected because it forces the byte-identical assertion to compare a serialization with `gameId` normalized out, and 06 §5.1 records that normalization as the specific defect the `IdSource` port existed to remove; re-introducing it to satisfy a phrase would trade a real guarantee for a wording. **Retain `gameId` and add a separate branch-identity field to the envelope** — the most explicit answer, and rejected as far outside this unit: a new `GameState` field changes every save's serialization and its `formatVersion`, which is a contract amendment with a migration attached, to record a fact nothing currently reads. Revisit when: something in the engine needs to distinguish two branches of one lineage from state alone — today nothing does, because the engine never parses, compares, or derives from `gameId` (06 §3).
Reversibility: expensive once branches exist. Sessions created under this rule are durable player data, and switching to a new `gameId` later would leave existing branches indistinguishable from their parents while new ones are not — a split population no migration can repair, since the original identity was never recorded separately.

### 2026-08-31 — W99 contract gate 2: `StoredSaveRecord` gains a `Clock`-stamped `savedAt`, and it is the save-list sort key
Context: W99.1 requires `listSaves` to return a player's saves "in a specified deterministic order", and requires that both existing hosts can then **delete their private shadow indexes** — the per-host save bookkeeping [issue #277](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/277) records two hosts having independently invented. `StoredSaveRecord` (§7.2) carried no timestamp: the only temporal field was `savedAtSeq`, which counts actions *within one session*, so two saves from two sessions routinely share a value and ordering by it is not a total order across a player's saves at all. `StoredSessionRecord` has carried `createdAt`/`updatedAt` since §7.2 was written, so the absence was an asymmetry rather than a considered omission.
Chosen: Add `savedAt: string` to `StoredSaveRecord`, stamped from the `Clock` port (06 §5.4) exactly as `createdAt` is and never from `Date.now`; order `listSaves` by `savedAt` descending, then `saveId` ascending. `SaveHandle` gains the same field so a caller holds the stamp without a round-trip, which is what makes §7.4's compare-and-delete precondition usable. The field stays on the record and out of `GameState`, so the §2 determinism rule is untouched — nothing in resolution reads it. `SaveRecordStore.listByProfile` returns records in any order and the store sorts, so the ordering guarantee is one implementation's rather than every adapter's.
Rejected: **Order by `savedAtSeq`, then `saveId`** — the only option needing no adapter change, and rejected because the tiebreak across sessions falls to a lexicographic comparison of random UUIDs: deterministic, and meaningless to a player. No host could render that order, so no host could retire its shadow index, and the operation would satisfy its signature while failing the thing it was asked for. **Leave ordering to the host**, as §7.3 does for the campaign catalog — rejected; §7.3 can defer because the registry's iteration order is at least stable and content-authored, whereas a save list has no such natural order, and W99.1 asks for a specified one rather than an absent one. Revisit when: a host needs saves ordered by something other than time — a title or a campaign — at which point the answer is client-side sorting over the returned array, not a second parameter here.
Reversibility: moderate. The type change is additive and free for any adapter storing the record as an opaque blob; a column-mapped adapter — Adventures' Postgres store is the case in hand — needs a migration backfilling existing rows, and §7.4 states the backfill value (the epoch, so unstamped saves sort last) rather than leaving each host to invent one.

### 2026-08-31 — W100 contract gate 1: weekly tuning lands as flat, optional `SimulationCampaign` fields, not a new `ScenarioDefinition` block
Context: `design/30-slices.md` W100 is contract-gated on "a fresh `/contract` pass that fixes the tuning fields and defaults, the `plan_empty` policy, relationship transition, attendance formula, and the specific wisdom consumer" — the empty-plan gate was itself deferred at W50.4 for exactly this reason ("`SimulationCampaign` declares no toggle to condition a disablement branch on… the natural home is a new `SimulationCampaign`/`ScenarioDefinition` field, decided against that concrete need," recorded above). `SimulationCampaign` (`src/engine/src/kinds/simulation/campaign.ts`) is the campaign-root envelope carrying one scenario (`scenarioId`) plus flat fields (`goalFailurePrecedence`, `startingEffects`) `20-contract.md` had never pointed at.
Chosen: `emptyPlanPolicy?: "permit" | "forbid"`, `relationshipDrift?: readonly RelationshipDriftRule[]`, and `attendanceTracking?: AttendanceTrackingConfig` land flat on `SimulationCampaign`, stated in `20-contract.md` new §7.11, all three absent by default. Flat, not nested under `ScenarioDefinition` (§7.8): a campaign here plays exactly one scenario, so the two locations would name the same value, and the flat placement matches `goalFailurePrecedence`'s own existing precedent rather than inventing a second convention for the same kind of field.
Rejected: **Nest all three under `ScenarioDefinition`** — defensible as "these are scenario rules," but `ScenarioDefinition` is otherwise pure starting-condition/goal content (§7.8), and every other campaign-wide toggle this kind has (`goalFailurePrecedence`) already sits flat on the envelope; splitting the convention across two fields authored the same way, in the same campaign, for no behavioural reason was rejected. **One combined `weeklyRules` object** wrapping all three — rejected; the three tuning values have no shared validation or lifecycle (one gates a reason code, one drives a weekly system, one drives another), and grouping them would make a campaign that wants only `emptyPlanPolicy` carry two unrelated optional sub-fields it doesn't use, for no reader benefit over three top-level optionals.
Reversibility: cheap. All three fields are additive and optional; a campaign predating them is unaffected, and removing an unused field before any campaign adopts it costs nothing.

### 2026-08-31 — W100 contract gate 2: `relationships`' weekly drift is authored rules, applied to every actor, emitted only on change
Context: Recorded above (2026-08-05 entry) — `relationships` is the kind's last end-of-week stub, explicitly left there because "no weekly relationship rule — decay, drift, or otherwise — is specified anywhere in `10-simulation-kind.md`," with the instruction "revisit when a weekly relationship rule is actually specified; writing one is `/contract` work, not a slice's."
Chosen: `RelationshipDriftRule` (§7.11): an optional `categories` filter over `RelationshipState.category` (§6.11) plus four optional per-dimension integer deltas (`affinityDelta`/`trustDelta`/`respectDelta`/`resentmentDelta`), applied in array order and clamped to 0–100 per §6.2's declared range. The system runs over every actor's relationships — the player's and each `WorldState.agents[].actor`'s alike (§7.10) — not the player only, matching §6.2's "one shape, one code path" rule for actor-state systems generally. A changed dimension emits one visible `StateChange`, `reason: "relationship_drift"`; an unchanged one (already clamped, or the rule named no delta for it) emits nothing — the same `if (after === before) continue` rule `needs`' own drift already uses (`endOfWeek.ts`), applied here rather than invented fresh.
Rejected: **A single global decay rate with no per-category or per-dimension control** — simpler, but "drift" upstream and in this kind's own design intent is not uniform: a `"professional"` relationship and a `"personal"` one plausibly decay differently, and collapsing that at the contract layer would foreclose it structurally rather than leave it to campaign content, which is where every other piece of balance material in this kind already lives (§2.5, §6.5, §6.9). **Player-only drift, deferring rivals** — rejected; §7.10 already established "the player and every rival share one shape" specifically so a system need not be re-derived when a rival first exists, and `WorldState.agents` being empty today costs nothing to include now versus revisiting later.
Reversibility: cheap. `relationshipDrift` is additive and optional; every shipped campaign omits it, so the `relationships` system stays the no-op it has always been until a campaign opts in.

### 2026-08-31 — W100 contract gate 3: employment attendance is a rolling average over `workedThisWeek`, opt-in per campaign
Context: Recorded above (2026-08-08 entry) — `Employment.attendanceRatio` is declared "0–100, rolling" but maintained by nothing; the entry named the missing mechanism decision as "what a missed work week *is*… a mechanism decision belonging to whichever unit first needs attendance to matter."
Chosen: `AttendanceTrackingConfig { windowWeeks: number }` (§7.11), optional on `SimulationCampaign`. When present, the `employment` end-of-week system (§3) — which already resets `player.flags.workedThisWeek` each week — recomputes `attendanceRatio` as a rolling average using that existing flag as its sole planned/worked input: "planned" is having `currentEmployment` at all, "worked" is `workedThisWeek`. `attendanceRatio = clamp(round(((attendanceRatio × (windowWeeks − 1)) + (workedThisWeek ? 100 : 0)) / windowWeeks), 0, 100)`, using `Math.round` — the same rounding rule `education`'s course-side attendance ratio already uses, extended rather than reinvented. A changed ratio emits `reason: "attendance_updated"`, visible, on the existing emit-only-on-change convention.
Rejected: **A scheduled-shift model** (a declared expected `work` count per week, compared against actual) — the more literally "planned vs. worked" reading of W100.4's wording, and rejected because this kind has no concept of a scheduled shift anywhere in state or content (the 2026-08-08 entry names this explicitly as the missing piece), so adding one is a materially larger surface — a new content field, new validation, a new relationship to `JobDefinition` — for a distinction (`workedThisWeek` already is a boolean planned/worked signal at weekly grain) the shipped mechanism does not yet need. **Always-on tracking with no config** — rejected outright; it would move `attendanceRatio` away from its current constant `100` for every 0.10 campaign the moment this contract lands, breaking W100.7's byte-identical requirement for a field nothing has ever read.
Reversibility: cheap. `attendanceTracking` is additive and optional; every shipped campaign omits it, so `attendanceRatio` stays exactly the hire-time constant it has always been until a campaign opts in.

### 2026-08-31 — W100 contract gate 4: wisdom's consumer is the existing generic `Requirement`/`Condition` path, not a new mechanism
Context: Issue [#275](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/275) and `20-contract.md` §6.6 record "`wisdom` has no consumer specified anywhere in this contract or upstream." W100.5 asks that wisdom gain "the contract-selected visible projection and at least one typed content read" proving two actors with different wisdom receive different available behaviour.
Chosen: No new type. `SimulationView.attributes` (§9) is `Omit<AttributeState, "luck">` — wisdom has always had a visible projection, so the open item was never about visibility. `Requirement.type: "attribute"` (§8.1) already gates on any `AttributeState` key through a `Condition` (04 §18) over `player.attributes.wisdom`, one of §6.1's declared `DerivedPath`s, exactly as it does for every other attribute today. Wisdom's consumer is therefore any campaign `Requirement` (on an `EventChoice`, `OpportunityDefinition`, `JobDefinition`, or similar) that targets that path — an authoring fact, not a contract gap. Authoring the actual fixture Requirement that exercises it is W100.5's own `/slice` work.
Rejected: **A dedicated wisdom-specific mechanism** (a `wisdom`-only requirement type, or a new condition operator) — rejected against §8's own stated bar: this kind adds no condition operators "unless a concrete campaign need justifies each individually," and no such need exists here that the generic `attribute` path does not already serve identically to every other attribute. Inventing one now would special-case wisdom for no mechanical reason, the opposite of the "closed the gap without opening a new one" thing §8.1 already gets right for the other six.
Reversibility: cheap — a decision that a gap is already closed, not a new field. Nothing in the tree changes as a result of this gate alone.

### 2026-08-31 — W101 contract gate 1: rivals are `ScenarioDefinition.rivals: RivalConfig[]`, closing §7.10's own named gap
Context: `design/30-slices.md` W101 is contract-gated on "a fresh `/contract` pass that declares project/business definitions, their durable progress, scenario rival selection, and deterministic competition. The four action names and engine-owned strategy seam alone are not sufficient public contracts." §7.10 already named its own resolution: "the natural home is a new `ScenarioDefinition` field (e.g. `rivals: Array<{ strategyId: string }>`), decided against a concrete need rather than guessed at here."
Chosen: `RivalConfig { agentId, strategyId, displayNameKey, startingBackgroundId, initialConditions? }` on `ScenarioDefinition.rivals?: readonly RivalConfig[]` (§7.8). `initialState` builds one `AgentState` per entry, in array order, seeding `actor: ActorState` from `startingBackgroundId`'s `BackgroundDefinition` (§7.9) — the same mechanism the player's own starting state already uses — with `initialConditions` applied on top, then `DifficultyDefinition.rivalStartingAdvantages` (already specified) outermost. `strategyId` names a registered `AgentStrategy` (§7.10); an unresolved one is `unknown_rival_strategy` (§10, §14), a new Tier 1 code. Absent or empty `rivals` builds `WorldState.agents: []`, exactly today's behaviour (W101.4).
Rejected: **A separate `RivalDefinition` content type**, referenced by id from `ScenarioDefinition` the way `GoalDefinition` is — rejected because nothing about a rival's configuration is reused across scenarios the way a goal or job can be; a rival is scenario-specific by nature (this scenario's story needs this rival), so the indirection would add a lookup with no reuse to justify it. **Reusing `BackgroundDefinition` alone, with no `initialConditions`** — rejected against W101.4's own "initial conditions" wording, which implies a scenario can hand a rival something beyond a stock background (a head start, a specific disadvantage) without authoring a whole new `BackgroundDefinition` for one rival in one scenario.
Reversibility: cheap. Additive and optional; every shipped scenario omits `rivals` and is unaffected.

### 2026-08-31 — W101 contract gate 2: contested resources resolve through one pure, score-and-id comparator, never a random draw or claim order
Context: W101.7 requires that "two actors contesting a finite opportunity or job opening are resolved by the contract's complete comparator" and that the result not depend on claim order; W101.6 requires that "reordering registry construction or enabling a recording emitter does not change choices, allocation, state, or outcome." §2.2 already scarcity-models `JobOpening`/`PromotionPath`/`OpportunityDefinition` but had never specified how a tie between simultaneous claimants resolves — the existing "Just filled" paragraph explicitly deferred this: "Until rivals exist, the only filling this engine can observe is the player's own hire… it widens to rivals without changing shape."
Chosen: `resolveContest(claims: ContestClaim[], positionsAvailable: number)` (§2.2), a pure function over `{ actorId, score }` claims: sorts by `(score desc, actorId asc)`, takes the first `positionsAvailable` as `won`, the rest as `lost`. No RNG inside the comparator itself — a resolver may draw on `ctx.rng` while *computing* a claim's `score`, but the tie-break itself is a total order over already-computed values, so replay never depends on which claim was constructed first. A `lost` claim is `Revoked` (§2.3's existing table) or the job/promotion equivalent; only `won` claims apply completion rewards.
Rejected: **Resolve by construction/array order** (first claim wins) — rejected outright; it is exactly the "iteration order is not part of the state contract" failure this kind's own sorted-iteration rule (§2) exists to prevent, and would make the player's own advantage or disadvantage against a rival depend on an implementation detail (which loop ran first) rather than a stated rule. **A random draw among tied claims** — considered, since a coin-flip tie-break is a common game-design choice; rejected because `score` is already the resolver's own comparison surface (a job application's qualification, computed however that resolver likes, RNG included), so a *second*, comparator-level random draw on top would let two identical-`score` claims flip a result the resolvers' own logic already treated as equal, adding nondeterminism-shaped surface (a stream `resolveContest` would have to own) for a case the resolvers can already avoid by not producing exact ties when they don't want them.
Reversibility: moderate. `resolveContest` is new, used only where `AgentState`s exist to contest anything (today: nowhere, until a campaign declares `rivals`), so no shipped campaign's replay changes. Changing the tie-break rule later would change outcomes for any campaign that has since shipped with rivals contesting ties.

### 2026-08-31 — W101 contract gate 3: business cashflow is a new `business` end-of-week system, not folded into `finance_income`
Context: W101.3 requires business "weekly revenue, expenses" to "post once in the ordered weekly pipeline." §3's end-of-week order is normative and covered by test (W96); inserting a new system name changes that ordering rather than extending an existing one.
Chosen: A new `business` system, positioned immediately after `finance_income` and before `inventory`/`housing` (§3). Revenue and expenses post together, once per `"operating"` `BusinessRecord`, using the same `multiply`-then-round-once modifier composition §7.1 already specifies for every other modified figure in this kind. A `BusinessRecord` whose `cashOnHandCents` drops below `minimumCashCents` after that post closes immediately (`closedReason: "business_insolvent"`) — no separate grace-period ladder distinct from `HousingState.evictionStage` (§6.9), since nothing in W101's `Done when` asks for one.
Rejected: **Fold business cashflow into `finance_income`** — rejected because `finance_income` is specified, both upstream and in this contract, as wages-and-scheduled-expenses only; widening its meaning to absorb an unrelated income source would be the same "one system, one concern" violation this kind's ordering already avoids everywhere else (`employment` doesn't absorb `education`'s cashflow either). **Post business cashflow inside `finance_reconcile`** (which already runs after `housing`) — rejected because business revenue needs to be spendable against *this week's* rent the same way wages are (`finance_income`'s own stated reason for running before `housing`), and `finance_reconcile` runs after `housing`, too late for that money to help pay it.
Reversibility: moderate. New system name and new position in a tested, normative order — reversible before any campaign ships with businesses, costlier after (a shipped campaign's replay would depend on the exact post week for revenue/expenses relative to housing).

### 2026-08-31 — W101 contract gate 4: a rival resolves through `ResolverTable` like the player, one `{ kind: "agent" }` RNG stream per rival, in `WorldState.agents` order
Context: W101.5 requires that "the player and rivals use the same `ActorState` mechanics and the same action resolvers," proven by a fixture giving both actors identical state and the same chosen action. W101.6 requires that a rival's choices depend only on its allowed public view and "its stable RNG stream," immune to registry-construction reordering or an enabled recording emitter. §8 already declares the `{ kind: "agent"; agentId; seq }` `StreamId` variant precisely for this, unused until now — "keyed by agentId... not the action seq... an agent's randomness [must not] depend on how many actions preceded it."
Chosen: `end_week` resolves the player's plan first, then walks `WorldState.agents` in array order (the campaign's own `rivals` order, fixed at `initialState`, never re-sorted). For each, `selectActions(publicView, agent)` may draw from `deriveStream({ kind: "agent", agentId: agent.id, seq: agent.rngSeq })`, incrementing the new `AgentState.rngSeq` field once per draw; the returned `GameAction[]` resolves through the same `ResolverTable` (§5.1) already used for the player, actor-addressed by `agent.id`.
Rejected: **Resolve all actors' actions interleaved by some priority order** (e.g. highest-need-first) rather than player-then-agents-in-array-order — rejected as unnecessary complexity: nothing in W101's criteria asks for interleaving, and a fixed, content-order sequence is simpler to reason about and to test than a runtime-computed one, with no stated need the simpler rule doesn't already meet. **A single shared RNG stream for all rivals** — rejected directly against §8's own stated purpose for the `agent` variant and against W101.6's own wording ("its stable RNG stream," singular per rival).
Reversibility: moderate — additive (`rngSeq` is a new `AgentState` field, meaningless until a rival exists) but the resolution-order rule itself would be a breaking change to any campaign that has since shipped with rivals.

### 2026-09-01 — W102 contract gate 1: cross-game kind data is one opaque `PlayerProfile` slice per kind, folded from audit records
Context: `design/30-slices.md` W102 is contract-gated on "a fresh `/contract` pass defining both public shapes before implementation," and W102.1 asks for "a versioned, JSON-serializable, kind-owned data boundary whose ownership, unknown-kind behaviour, size/version validation, and migration order are stated in the canonical contract without importing a simulation type into core." The standing open item ([issue #268](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/268)) is `ChainScope`'s `"profile"` value having nowhere to persist: `PlayerProfile` was `{ formatVersion, profileId, achievements, terminals }`, all three payloads core-declared, and a kind-declared shape had no home.
Chosen: `PlayerProfile.kindData: readonly KindProfileRecord[]` — at most one `{ kindId, dataVersion, data }` per kind, `kindId`-ordered, `data` typed `unknown` exactly as `GameState.kindState` is (§2), with `formatVersion` moving 2 → 3 by a total migration. The kind half is one optional seam member, `Kind.profileData: KindProfileData` (`{ version, fold, migrate? }`), grouped rather than three correlated optionals so a kind cannot declare a version without a fold. `fold(current, campaign, changes)` is a pure, idempotent reduction over the same `AdvanceResult.changes` the achievement mirror already switches on, run by the store on the same profile-keyed write; a canonically-equal result means no write, which is what makes idempotence observable rather than asserted. Size is capped at 65 536 canonical bytes per record and checked on the write, so a tightened limit can never make a stored profile unloadable. Unknown `kindId`s round-trip byte-identically and are never handed to a kind — which is why `KindProfileRecord.kindId` is `string` and not `KindId`, since a closed union would condemn the whole profile as `profile_corrupt`. Migration order is `formatVersion` (adapter-owned, needs no registry) then `dataVersion` (core-owned, needs the registry), the same envelope-before-payload reasoning §10.2 already uses for kind-before-campaign. Two new base reason codes, `profile_kind_data_unreadable` and `profile_kind_data_rejected`, carry the two degradations.
Rejected: **A second store beside `ProfileStore`** — symmetrical with how the profile itself was added beside the session store, and rejected because it is a new host port for data with the same lifetime, the same key, the same degradation rules and the same write moment as the two mirrors already there; a host would implement two adapters that must be written together or corrupt each other. **A core-declared union of every kind's profile shape** — rejected outright; it points the dependency arrow backwards, which is the one thing `kindState: unknown` exists to prevent. **Three flat optional seam members (`profileDataVersion?`, `foldProfileData?`, `migrateProfileData?`)** — matches `terminalCount?`/`migrateState?`'s existing flat style, and rejected because the three are not independent: a version with no fold is a half-wired kind the compiler would accept. **Reusing `profile_corrupt` for both new degradations** — rejected; it says "starting with an empty one," which is false when achievements and terminals survived and only one kind's slice did not, and a misleading message to a player is worse than a code nobody switches on.
Reversibility: expensive. `formatVersion: 3` is durable player data and a literal type; `Kind.profileData` is a seam member. Both are additive, neither is quietly withdrawable. The 65 536-byte cap is the cheap part — raising it is compatible, lowering it is not, which is why it is checked on the write.

### 2026-09-01 — W102 contract gate 2: a profile slice reaches a new session through `NewGameConfig`, not through `KindContext`
Context: W102.2 requires a profile-scoped chain to be "visible to a new session for the same profile." §7.1's standing rule is that nothing in resolution reads a profile, and §7's is that `profileId` never reaches `NewGameConfig` or `GameState`. Something still has to carry the resolved value from the store to `Kind.initialState`, and the obvious candidate — `KindContext` — is the one `90-decisions.md` already rejected for the projection half of #278, on the grounds that a projection varying by profile is no longer reproducible from state.
Chosen: `NewGameConfig.kindProfileData?: unknown`, resolved and migrated by the store before `createSession` calls the pure engine, and delivered to `initialState(campaign, ctx, profileData?)` as an optional third argument. No identity travels and no ambient read happens during resolution: by the time `advance` runs, whatever the kind kept is ordinary `kindState`. Only `createSession` seeds — `resumeSession`, `loadGame` and `branchSession` explicitly do not, since re-reading a profile that has moved on would make a resumed session differ from the one that was saved.
Rejected: **`KindContext.profileData`** — rejected for the same reason its projection sibling was, one step earlier: `ReplayFixture.config` is a `NewGameConfig` (07 §2), so a value carried on the context is *not* captured with the fixture, and a captured session that started from a profile would silently stop being reproducible while the oracle kept passing. That is a worse failure than an unreproducible projection, because the harness would be asserting something weaker than it claims and nothing would say so. **A fourth `Engine.createGame` parameter, off `NewGameConfig`** — same defect for the same reason; the fixture records the config, not the call. **Not seeding at all, and exposing profile chains only through a projection field** — rejected against W102.2's own wording, and it would put cross-session state on the projection boundary, which is the erosion §9 exists to prevent.
Reversibility: moderate. `kindProfileData` is optional and absent from every existing fixture, so no committed replay outcome moves; `initialState`'s third parameter is optional and source-compatible with every current implementation. Withdrawing it later would strand any profile data already written, which is the durable half.

### 2026-09-01 — W102 contract gate 3: profile chains record `furthestStep` only; cumulative cross-game weeks stays unresolved
Context: `20-contract.md` 10 §2.2 has said since W32 that a `"profile"`-scoped chain "advances on cumulative weeks played across every game under one profile." W102.3 requires that reapplying an already-recorded transition creates no duplicate "including after save/load and process restart," and gate 1 above caps a slice at 65 536 canonical bytes. Those two constraints and the cumulative-weeks sentence cannot all hold.
Chosen: `SimulationProfileData.chains: { campaignId, chainId, furthestStep }[]`, keyed and ordered by `(campaignId, chainId)`, where `furthestStep` is a maximum. A maximum is idempotent under a refold by construction, so the store's canonical-equality check sees no change and writes nothing — which is exactly what W102.3 asks for, and it needs no dedup bookkeeping to get it. The cumulative-weeks half is stated as unresolved in `20-contract.md`'s new `## Unresolved` section and carried in this register, with §2.2 rewritten to say the phrase survives as intent and not as contract.
Rejected: **A `weeksPlayed` sum on the chain record** — the literal reading of the existing sentence, and not idempotent: refolding the same action's changes adds twice. **Per-`gameId` week records summed at read time** — idempotent (each is a maximum) and correct under concurrency, and rejected because it is unbounded: a profile accumulates one record per game ever played, which is precisely the unbounded accumulator the size cap exists to refuse. **A settle-on-game-change counter** (`weeksSettled + lastGameId + lastGameWeeks`) — bounded and idempotent, and rejected because it races two live sessions sharing one `profileId`, which is not a hypothetical: §7's second lock domain exists because that is a normal thing for a host to allow. Each alternative gives up exactly one of the three properties, and choosing which to give up is a design decision this document is not the place to take.
Reversibility: cheap while it stays unresolved — `SimulationProfileData` is `dataVersion: 1` with a declared migration seam, so adding a weeks field later is a version bump against a mechanism built to take one.

### 2026-09-01 — W102 contract gate 4: a published simulation migration is four declarative ops over a derived id-domain union, and the portable format version does not move
Context: `design/30-slices.md`'s prerequisite P7 — "a published simulation campaign cannot carry a save migration." `PortableMigration` is `nodeMap`/`endingMap` on the story-graph arm of `PortableCampaignBody`, which `src/engine/src/portable/format.ts` documents as a structural fact. It is not one about the format; it was one about how many kinds had a declarative migration written. W102.4 asks for "published-id remaps, required defaults, removals, and validation," as "data or engine-owned declarations, never host callbacks," in deterministic order.
Chosen: `SimulationMigration { fromVersion, steps }` on the simulation arm, with `SimulationMigrationStep` a closed four-member union — `remap`, `remove`, `default`, `require` — applied in array order. `SimulationIdDomain` is **not enumerated in the document**: it is a closed union with one member per `SimulationCampaign` collection whose ids `SimulationKindState` actually references, declared in one engine-owned module together with the reference-site table that gives each member its state paths, with a Tier 1 check rejecting a migration naming an uncovered domain. `PortableCampaign.formatVersion` stays `2`. Failure reuses `migration_failed` and `save_requires_migration` unchanged. §10.2 gains the rule the four ops make structural: a migration may re-address published ids and drop or default what no longer resolves, and may never invent play.
Rejected: **Enumerating `SimulationIdDomain`'s members here** — rejected on this file's own evidence: §3's system list and §10's code table have each already outlived the units that changed them, and both failures are recorded in this document. A derived union with a gate is the shape that cannot drift. **A path expression per step** (`"player.employment.jobId"`) — rejected as a mini-DSL: it would need its own grammar, its own validator, and its own escaping rules, to express what a domain plus an engine-owned reference-site table expresses with none of them, and it would let a published document address state the kind never meant to expose. **Bumping `PortableCampaign.formatVersion` to 3** — rejected because the silent-loss case cannot happen: a `2` reader ignores the new member and attaches no `migrateState`, which matters only when `campaignVersion` moved, and that is exactly when `resolveSaveEnvelope` already rejects with `save_requires_migration`. The old reader fails loudly at the one moment the dropped field mattered, and `formatVersion` is a literal type, so a bump would break every reader including the ones that were fine.
Reversibility: expensive once a campaign publishes with one. The step vocabulary becomes a wire format the moment a portable document carries it, and a published document is fetched by hosts this repository does not control. Adding a fifth op later is additive and cheap; changing what an existing one means is not.

### 2026-09-01 — W102 contract gate 5: `ChainScope` is authored on a new `EventChainDefinition`, carrying id and scope and nothing else
Context: §2.2's seeding rule needs `scope` to be reliably known for every chain that can fire, and `EventChainState.scope` had no source — the only chain vocabulary a campaign could write was `EventDefinition.chainId`/`chainStep` (§7.6), which names a chain without saying what kind of thing it is. W102.2 says "a simulation chain **declared** with profile scope."
Chosen: `SimulationCampaign.eventChains?: readonly EventChainDefinition[]` (§7.13), each `{ id, scope, labelKey? }`. Absent means `[]`, which is every campaign shipped before this field. Tier 1 rejects duplicate chain ids (`duplicate_id`) and an `EventDefinition.chainId` naming no declared chain (`dangling_reference`); the second is what makes the seeding rule safe. A declared chain nothing references is `unreachable_content` at Tier 2, like any other unreferenced definition.
Rejected: **Carrying the ordered step list on the definition** — the obvious fuller shape, and rejected as the envelope-duplication defect one level down: membership and order are already fully determined by the events that declare `chainId`/`chainStep`, so a second copy can disagree with the first, silently. `CLAUDE.md` records five instances of exactly this pattern and no gate caught any of them. **Inferring scope from a naming convention on `chainId`** — rejected; it makes a content-model decision unreviewable and unvalidatable, and a typo would change a chain's lifetime. **Defaulting an undeclared `chainId` to `"game"` scope instead of failing Tier 1** — rejected because it makes the failure mode "a profile chain quietly never persists," which is the class of bug that survives a whole release.
Reversibility: cheap. Optional and additive; no shipped campaign declares one, and `chainStates` stays `[]` for all of them.

### 2026-09-05 — `design/state-index.md` is deliberately absent; this repository mirrors work but does not project it
Context: `/track`'s final step runs `tools/Update-DesignProjection.ps1` to regenerate `design/state-index.md`'s `outstanding` region from the `WorkRef` records `Update-WorkMirror.ps1` just wrote, so mirror and projection land in one commit. The file has never existed here — `git log -- design/state-index.md` is empty — so every run refuses all six regions with `DocumentMissing` and exits 1, and `design/20-contract.md` likewise has no `invariants` region for the seventh. The mirror half is real and maintained: `design/state/work/` carries a record per open issue.
Chosen: record the absence as intended. This repository adopts the work mirror and not the projection over it. `Update-DesignProjection.ps1` reporting `DocumentMissing` is the expected outcome of a `/track` run here, not a gate failure, and `ProjectionStale` cannot fire against a projection that does not exist.
Rejected: **Creating `design/state-index.md` so the script has a target** — rejected because a projection document is a canonical `design/` artifact, and inventing one as a side effect of a tracker sync is precisely the authoring `/track` is not allowed to do; it belongs to `/design` or `/contract` if it is wanted. **Leaving it unrecorded** — rejected because the step then reports as not-run on every future invocation with nothing saying whether that is a gap or a decision, which is the rediscovery cost this register exists to stop.
Reversibility: cheap. Adopting the projection later means writing the document with its named regions and re-running the script; nothing here forecloses it, and no committed record changes shape.

**Superseded, 2026-09-05** — the file was adopted the same day on an explicit instruction, which supplied the *if it is wanted* this entry’s rejection turned on. See *`design/state-index.md` adopted after all* below; the reversibility promised here is what made that cheap.

### 2026-09-05 — W103.7 kit sync to `36f0a7a`: `Measure-Session.ps1` taken from the kit, three drift-checker files kept as this repository's

Context: `~/.agent-kit` was 44 commits behind `origin/main` (last synced `5095a55`). `tools/Sync-Kit.ps1 -DryRun` reported four `Divergent-Skipped` files against the kit's current copies: `tools/Measure-Session.ps1`, `tools/Read-DesignState.Tests.ps1`, `tools/Test-DesignDrift.ps1`, and `tools/Test-DesignDrift.Tests.ps1`. The last three carry deliberate, already-decided repository content — the `W`-vocabulary drift checker (`80d374b`, `582c914`, and this run's own `10e566a` parser-defect fix) and the design-state work-mirror skip guard (`68ec922`) — and were left untouched. `Measure-Session.ps1` was different: its divergence traced to `bb97138` (Slice W50-W60, 2026-08-05), predating two kit improvements with no repository-specific override in between — per-subagent usage accounting (`36650a2`) and a worktree-safe cost-log path (`84ce80d`, resolving the exact failure this repository's own `/clean` causes by deleting worktrees after merge).
Chosen: overwrite `tools/Measure-Session.ps1` with the kit's copy; keep the other three as this repository's. Verified with a full `tools/` Pester run before and after (324/324 passing, 35 intentional skips, 0 regressions) and `tools/Test-Companion.ps1` (23 cores, 14 companions, 9 absent, `Valid`, exit 0).
Rejected: **Keep this repository's `Measure-Session.ps1` as-is** — the recommended default for a `Divergent-Skipped` file, declined here because nothing in the divergence was a deliberate override to protect; it was staleness with a real cost (silently under-reporting subagent spend, and losing cost-log rows to worktree deletion). **Take the kit's `Test-DesignDrift.ps1`/`.Tests.ps1` or `Read-DesignState.Tests.ps1`** — would silently drop the `W`-vocabulary parsing this repository's slices depend on, or reintroduce the design-state self-test false-positive `68ec922` fixed.
Reversibility: cheap — four files, each fully covered by the existing Pester suite; no schema or contract surface changed.

### 2026-09-05 — Reconciliation: four documented statements corrected against the tree, none of them the code's
Context: a reconciliation pass against a green tree (`typecheck`, `lint`, 94 test files / 1554 tests, `build/Test-Documentation.ps1`) found four divergences and no undocumented decision. Every `src/engine/…` path named in `10-design.md` and `20-contract.md` resolves, and all thirteen MCP-column quotes in 09 §4's evidence table match the shipped `it` names exactly, so the drift is narrower than the ledger below makes it look.
Chosen: the documentation moves in all four, because in each the code is the thing that was agreed and the prose is what fell behind. (1) **`CLAUDE.md`'s two falsified statements.** It said `games/04-engine-specification.md` "still holds the only written rules for the `simulation` kind," citing `04-core` — which now reads "It is no longer authoritative for anything," `10-simulation-kind.md` Revision 2 being that contract; and it described `fromPortable`/`Portable*` as "non-contract spike exports," where `src/engine/src/index.ts` reads "A real contract export" and §19 makes `fromPortable` a contracted root export (see 2026-08-11, the portable format's graduation). Both rewritten. (2) **§10's `plan_empty` status.** Marked "specified, not yet dispatched" with a note calling its dispatch "a `/slice` matter"; `advance.ts` has dispatched it since W100, gated on §7.11's `emptyPlanPolicy`. Status is now `registered (W100)` and `week_limit_reached` is named as the one remaining. (3) **§15.1's `CalendarState`.** Filed under "Mapped to the envelope" while its own bullet opened "*not* envelope-owned," and repeated in the kind-owned list; the counts read five/one/six for lists of 5/1/7. The envelope-list bullet is gone, the prose recounted to four/one/seven from the lists. (4) **`world-graph-mvp.ts`'s header** called the file a "fixture"; §19's third category says a kind's reference campaign is "never a frozen fixture," and this one is the only content a host can register `world-graph` against. Header rewritten to §19's own vocabulary — which also settles that W103.4's fixture/Content-authority marker must not be applied to this file.
Rejected: **Moving the code in any of the four** — rejected in each case because the behaviour was signed off and recorded (W98 gate 1 for the resolved catalog title, W100 gate 1 for `emptyPlanPolicy`, 2026-08-11 for the portable graduation, 2026-08-23 for the reference-campaign export category), and a stale sentence is not new evidence. **Retaining any as a known-and-retained issue** — rejected because all four are facts about the tree rather than judgements, so there is nothing to retain; the §15.1 miscount in particular is a recurrence of `agent.md`'s "count the list, never increment the number," inside a section that landed the same day.
Reversibility: cheap throughout. Two paragraphs in `CLAUDE.md`, two cells and a sentence in §10, one bullet and three number words in §15.1, one comment block in `world-graph-mvp.ts`, and two quoted test names in 09 §4's evidence table. No type, behaviour, test name, or generated page content changed; only the guide's design digest was re-stamped.

### 2026-09-05 — `design/state-index.md` adopted after all, superseding the same-day decision to leave it absent
Context: earlier today this register recorded the file's absence as intended (*`design/state-index.md` is deliberately absent; this repository mirrors work but does not project it*), rejecting its creation on the grounds that a projection document is a canonical `design/` artifact and inventing one as a side effect of a tracker sync is authoring `/track` may not do — "it belongs to `/design` or `/contract` if it is wanted." The user has now asked for it directly, which supplies the *if it is wanted* that rejection turned on. The procedural objection was to an unasked-for artifact, not to the artifact.
Chosen: write `design/state-index.md` with the six regions `tools/Update-DesignProjection.ps1` names — `units`, `bound-by`, `consumers`, `decision-affects`, `question-affects`, `outstanding` — and regenerate it in the same commit as the work-mirror refresh it projects, which is what `/track` already prescribes. Five of the six render their empty-set placeholder and will keep doing so: this repository still has no `Unit`, `Invariant`, `Contract`, `Decision` or `Question` records, and `AGENTS.md`, *Writing a design-state record* is unchanged — decisions are still written here in prose, not as records. Only `outstanding` carries rows, 51 of them, projected from `design/state/work/`. Verified idempotent: two consecutive runs produce byte-identical output.
Rejected: **Leaving the earlier entry standing and creating the file anyway** — rejected outright; two records disagreeing about the same file is the duplication this register exists to prevent, and the earlier one is the more discoverable of the two. **Deferring to a fresh `/design` or `/contract` session** — the letter of the superseded entry, and declined because what it was protecting against was `/track` inventing a canonical artifact nobody asked for; an explicit instruction is not that, and routing an already-decided one-file write through another command buys a session boundary and no judgement. **Leaving the seventh region, `invariants`, out of `design/20-contract.md`** — held back on the first pass and then added on the same instruction, so `Update-DesignProjection.ps1` now exits 0 with no refusals. The hesitation was that with zero `Invariant` records the region renders a header-only table inside § Invariants; that is answered by placement and framing rather than by omission — the region sits at the end of the section, after the stated set, behind a paragraph distinguishing the two kinds of thing (C1–C20 are prose statements this contract asserts; the table projects `design/state/` `Invariant` records, of which there are none) and saying that a hand-written row is discarded on the next run. Written before #445 landed C1–C20 in the same section, and rebased onto it: the framing was rewritten rather than replayed, because the pre-#445 wording called § Invariants an ownership statement and #445 made it an asserted set. § Invariants is outside every `human-doc` block, so no generated page changes.
Reversibility: cheap, and symmetrical with what the superseded entry promised. Deleting the file returns the script to refusing all six regions; no committed record changes shape, and nothing else reads it.

### 2026-09-05 — `/track`'s slice-retirement step does not apply here, recorded as a `document-map` companion override
Context: `/track` runs `tools/Update-SlicesDocument.ps1` to retire a landed slice's body from `design/30-slices.md` § *Outstanding* to a row under § *Landed*. This repository's slices document has neither section: a unit's state is carried on its own heading — `### [x] W102 — …`, `### [ ] W103 — …`, `### [~] W68 — … — cancelled` — inside the topical section that explains why the unit exists. The script exits 2 with `NoLandedSection` on every run, which `/track` must then report as a step that did not run. Left unrecorded, that is an unactionable exit 2 on every future invocation, which is how a real exit 2 gets ignored.
Chosen: record it as a `document-map` override in `.claude/commands/track-local.md`, per `.claude/COMPANIONS.md` — the category is *where a document the command reads or writes actually lives, and how to read it*, and the override states the heading-marker convention and that retirement has no structure to move a body into. `tools/Test-Companion.ps1` reports `Valid` with the addition (23 cores, 14 companions, 9 absent).
Rejected: **Restructuring `design/30-slices.md` into the `## Outstanding` / `## Landed` split** — rejected as expensive and hard to reverse: ~4,600 lines, every `{#w<n>}` anchor's containing section, and every cross-link into them across `design/` and the generated pages. It would also break what the current shape is for — a topical section like *Correctness Debt — The Tick Pipeline Runs Twenty Systems and Implements Fifteen* is only legible with its five units, landed or not, still under it. **Leaving it as an unexplained exit 2** — the status quo, rejected for the reason in *Context*. **Suppressing the step in the core command file** — rejected; `.claude/commands/` cores are kit-owned and a consuming repository never edits them, which is the entire reason the companion mechanism exists.
Reversibility: cheap. One heading's worth of companion prose; deleting it restores the core's unmodified behaviour, and no script, gate, or document changed.

### 2026-09-05 — `Read-DesignState.Tests.ps1`'s skip guard moved to `design/state/units`, the failure 2026-08-30 predicted
Context: adopting `design/state-index.md` (above) immediately fired the exact regression the 2026-08-30 kit-sync entry told this register to watch for. That entry reverted two of the three design-state skip guards to the kit's `design/state/units` check and warned that the 2026-08-24 failure mode "returns unchanged if `design/state/` ever grows another subdirectory before this repository adopts `state-index.md` for real." `Read-DesignState.Tests.ps1` was the one guard still pointing at `state-index.md` — kept as this repository's own through the W103.7 sync — so creating that file un-skipped its `S4.6` closure block, which reads this repository's *real* `design/state/` and asserts `unit/command/track` and `unit/document/agents-md` exist. They do not. `tools/` went 325 passed / **1 failed** / 33 skipped against a 324 / 0 / 35 baseline.
Chosen: point the guard at `design/state/units`, matching `Test-DesignState.Tests.ps1` and `Update-DesignProjection.Tests.ps1` line for line, and rewrite the comment block that justified the old target. The guard's question is "has this repository adopted unit records," and `S4.6` reads unit records; `design/state/units` answers it directly where both `design/state/` and `design/state-index.md` are now proxies falsified by the work mirror and its projection respectively. All three guards agree again. Verified in both directions: the failure was observed with the old target before the change, and `tools/` returns to 324 passed / 0 failed / 35 skipped after it.
Rejected: **Creating `design/state/units/` records so the assertion passes** — the unscoped-feature-adoption rejection of 2026-08-21 and 2026-08-24, unchanged; `S4.6` demands a specific closure this repository has no use for. **Reverting `design/state-index.md`** — would trade a real, asked-for artifact for a stale guard. **Leaving the suite red** — a red gate that everyone knows is red stops being a gate.
Reversibility: cheap — one `Test-Path` target and its comment, reverted by pointing it back. Note for the next `/kit-sync`: this file is now divergent from the kit on this line again, deliberately, and the reasoning is here rather than in the diff.

### 2026-09-05 — `20-contract.md` § Invariants states the cross-cutting set as prose; the projector's `invariants` region stays unwritten

Context: `/contract` was invoked for "the invariants region", which resolves two ways. `tools/Update-DesignProjection.ps1:363` targets an `invariants` marked region in `design/20-contract.md`, rendering `Invariant` records from `design/state/`; the 2026-09-05 entry recording `design/state-index.md` as deliberately absent said writing a region "belongs to `/design` or `/contract` if it is wanted"; that entry has since been superseded for `state-index.md`, which #444 adopted the same day — but expressly not for this region, which #444 left unwritten on the same arithmetic reached here independently: "with zero `Invariant` records it would insert an empty machine-owned table into prose the Core Specification owns." Separately, `/contract` calls § Invariants "the highest-value section in the document," and this repository's copy was four lines of pure delegation: it named six cross-cutting families — determinism, envelope ownership, projection, migration, validation, identifiers — and stated none of them. The repository's only assertable invariants were the 19 in two section-scoped `#### Invariants` blocks (§7.1's P1–P8, §7.4's L1–L3/D1–D3/B1–B3/A1–A2), both added by recent slices. Every one of the six named families had zero.

Chosen: author § Invariants as twenty numbered statements, `C1`–`C20`, grouped under the six families and written in the existing house style — a bolded lead naming the maintaining module, then one bullet per invariant closing with an italic enforcement clause. Each is derived from a statement `10-design.md` or Core Specification already fixes; none is new behaviour. The section opens by declaring itself the cross-cutting set only, and names the two section-scoped sets rather than restating them. `C6` — the envelope-ownership invariant — is stated as *enforced by instruction only*, citing `CLAUDE.md`'s five-instance ledger, because a reader is entitled to know which of these hold by construction and which hold only while an author remembers them; that distinction is what the enforcement clause exists to carry, and `C6`, `C13`, `C18` and `C19` are the four that fail it.

Rejected: **Adding the `invariants:start`/`:end` markers** — the literal reading, and rejected on its own arithmetic: with zero `Invariant` records under `design/state/`, `Get-InvariantsProjectionContent` renders a bare table header with no rows and no `_(no … records yet)_` placeholder, unlike its six siblings, so the section's highest-value content would become an empty table. It would also newly arm `ProjectionStale` as a blocking finding on every `/track` — a gate over content nothing produces — and reverse the judgement #444 reached independently the same day. **Adopting the projection properly**, writing an `Invariant` record per statement so the table is machine-checked against records, is the version worth having and is not foreclosed: it needs the records and the region, and it is `/design`'s call whether this repository keeps `Invariant` records at all. #444 adopted the projection for `state-index.md` while declining exactly this region, so the mechanism is now in use here and only its invariant arm is unwired — which lowers the cost of adopting it later rather than raising it. **Leaving § Invariants as delegation** — rejected because delegation to a section that does not carry the statement is not single ownership, it is an unowned invariant.

Reversibility: cheap. Ninety-three lines in one canonical section, no type, signature, behaviour, test, or generated page changed — the section sits outside every `human-doc` block, so it publishes nowhere and only the guide's design digest was re-stamped. Adopting the projection later replaces this prose with records and a region, and the `C`-prefix is free for that: it collides with no existing invariant id.

### 2026-09-07 — `world-graph` exposes one complete player-observable read model, not client-specific escape hatches

Context: the first external visual client to consume the published `world-graph` kind found a contract contradiction. §7 says a client discovers the build catalogue, staff roster and price bands from the projection and never reads raw state; §10's actual `WorldGraphView` omitted the terrain grid, path graph, entity positions, guests, incidents, construction sites, price bands, staff options and most build definition data. A headless client could print the scene summary, but a map client could neither render authoritative play nor construct several actions without reaching through the `SessionStore` boundary.

Chosen: expand `WorldGraphView` into the complete player-observable spatial read model. It carries scenario/map identity, renderable terrain/path/zone/scenery data, safe definition metadata, actionable build/staff/product domains, and present-state building/guest/staff/incident inspector data. Every collection has canonical ordering; placement-dependent legality remains behind `previewAction`. The view is derived afresh from validated state and campaign, is never persisted, and does not change the save, campaign or session-store schemas. Hidden triggers, rules, preferences, utility inputs, RNG state and path caches remain private. Historical building sales/revenue and guest thought history remain out because the authoritative state does not contain them; either feature requires its own state-and-save design rather than fabricated projection data.

Rejected: **Expose `WorldGraphKindState` and `WorldGraphCampaign` to visual clients** — rejected because it makes private simulation inputs into a permanent public API, leaks hidden content and bypasses the defensive-copy projection seam. **Add map- and inspector-specific `SessionStore` methods** — rejected because the data is kind-owned and belongs in `kindView`; new store operations would make the generic host know one kind and create two read authorities. **Let each client cache or reconstruct the missing state from actions and audit events** — rejected because joining late, loading a save or missing one event would produce a different world, and clients would reimplement engine rules. **Add historical metrics in this amendment** — rejected because projection is a view over authoritative facts, while those histories do not yet exist; silently approximating them from current totals would be false.

Reversibility: moderate. The change is additive to the returned TypeScript/JSON object and leaves persisted formats untouched, so existing consumers continue to read their old subset. New consumers may depend on any added field, making later removal or semantic change a breaking release even though the first implementation is localized to the kind projector.

### 2026-09-07 — W105.1: `Modifier.target` grows `player.reputation.*`; travel-time deferred, not amended

Context: [SubZeroDev.GameOfLife#108](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife/issues/108) (first half) named two item effects Stable Life content can't express: a work uniform making its wearer "more employable," and a bicycle "cutting travel time." Neither fits `WRITABLE_TARGET_PREFIXES` (`validate.ts`): `player.needs.*`/`player.attributes.*`/`player.skills.*`, plus the `calendar.committedTimeUnits` exception. Checked against the rest of the contract before amending: `ActorState.reputation` (§6.2) is already a stored, open-keyed `Record<string, number>` in the same declared `0–100` range as skills, and is already a legal *read* source — `PerformanceFactor.source`/`CheckModifier.source: "reputation"` (§7.2, §7.6) both name it — just never a legal `Modifier` *target*. Travel time has no comparable stored counterpart anywhere: `LocationDefinition.travelTimeUnits` (§7.9) is fixed content, no resolver varies it per-actor, and `HousingDefinition.commuteModifier` (§7.4) — the one field that reads as if it might already cover this — is itself unread by any system, the same unwired-provisional status `maintenanceRisk` and this kind's other declared-not-consumed balance fields already carry.

Chosen: widen `DerivedPath` (§6.1) by exactly one member, `player.reputation.${string}`, following the `player.skills.${string}` precedent line for line — open-keyed, stored base, layered through the existing `derivedValueResolver`, no new clamping rule needed. §7.1 states the full writable-target set as a table rather than the two-mechanism prose it was scattered across before. "Employability" is authored as `player.reputation.employability` (or any campaign-chosen key); nothing engine-owned narrows the key space, matching `skills`. Travel-time is explicitly left unamended — the user chose this over adding a new stored field with a resolver that reads it, on the grounds this repository's own precedent (§7.1's `Reward`-payload callout: "risks inventing a contract this port has no way to check") already argues against contracting a read-side mechanism with nothing built to check it against. Recorded here as the open item: a per-actor, per-week multiplier on `travel`'s cost against `LocationDefinition.travelTimeUnits` is the shape most consistent with how `commuteModifier`/`energyRecoveryModifier` are already declared, when a unit is ready to wire both the field and its resolver together.

Rejected: **A new stored field (e.g. `calendar.travelCostModifierBps`) for travel-time, contracted now** — the alternative the user was offered and declined; would have let §7.1's writable set close both halves of #108 in one amendment, at the cost of specifying a read-side mechanism (how `travel`'s resolver would consume the multiplier) this contract has never described and no code exercises yet. **A discriminated `Modifier.target` union instead of a string prefix set** — considered and dropped without asking; it would mean re-deriving every existing target (`player.needs.*` and friends) into the same union for consistency, a much larger change than either GameOfLife issue asked for.

Reversibility: cheap — one `DerivedPath` union member, one table row, no runtime code. `player.reputation.*` becomes an authorable Modifier target the moment `derived.ts`/`resolveEffectiveField` gain the matching case (not this session's scope); until then the type exists and Tier 1 validation accepts it, but nothing in `endOfWeek.ts`'s systems or `conditions.ts` reads it any differently than it already does today.

### 2026-09-07 — W105.2: `ItemDefinition.weeklyCostCents` is charged per owned instance, unconditionally, with no arrears mechanism

Context: [SubZeroDev.GameOfLife#108](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife/issues/108) (second half) — `ItemDefinition.weeklyCostCents` (§7.5) is declared and never read: `inventory` (`endOfWeek.ts`) decays `condition` and resyncs `activeEffects` from every owned `InventoryItem` but never touches `cashCents`, unlike `housing`, which charges `HousingState.weeklyCostCents` unconditionally against it (W53/W55, 2026-08-08 entry). A vehicle's running cost is free today.

Chosen: charge it in the `inventory` system itself — already the pass that iterates every owned `InventoryItem`, already positioned after `finance_income` and before `housing` (§3's fixed order) — summing `weeklyCostCents` (absent = 0) across every instance with `condition > 0` (an item whose `effects` have already stopped contributing per the existing broken-item rule stops costing too) and charging the total against `cashCents` unconditionally, the same "wages before costs" rule §3 states for rent, extended to a second cost. No `missedCents`, no arrears field, no repossession: unlike housing, nothing about an unpaid running cost escalates. This is deliberate scope discipline, not an oversight — the issue asked for the cost to exist, not for a second collections system.

Rejected: **Conditional on usage** (charge only when the item was actually used that week) — rejected; nothing in this kind tracks per-item "used this week," and inventing that tracking to gate a running cost is a larger mechanism than the gap being closed. **Conditional on ownership only for durables, unconditional for consumables, split by `category`** — rejected; `category` is a free-text string with no declared vocabulary (§7.5), so branching charge semantics on it would make the rule content-dependent in a way nothing else in this kind is. **Give it the same arrears/repossession machinery as rent** — rejected as disproportionate; #108 names a running cost, not a "what happens when a player can't afford their car" mechanic, and building one on spec with no scenario asking for it is exactly what `Reward`'s own "no dispatcher to check it against" caution (§7.1) warns off. Revisit when: a Stable Life scenario needs an unpaid item cost to have a consequence beyond draining cash.

Reversibility: cheap as a contract statement; the charge itself becomes part of committed replay fixtures once implemented, the same reversibility class W53/W55's rent charge already carries.

### 2026-09-07 — W105.3: `HousingDefinition` gains `utilitiesCents`/`transportCents`, folded into the existing rent arrears pipeline

Context: [SubZeroDev.GameOfLife#109](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife/issues/109) — the game design wants utilities and transport charged separately from rent; `HousingDefinition` (§7.4) has only `weeklyCostCents`. The companion repository's own design document describing this in full (`docs/docs/games/03-game-design.md` §16.4) is not present in this repository's tree — mirrored content that has not (yet) been mirrored here — so this decision is made from the issue's own description of intent, not from reading §16.4 directly; if the mirrored text turns out to say more, that is new evidence to revisit against.

Chosen (user-selected over the alternative below): two new optional `Cents` fields, `utilitiesCents`/`transportCents`, absent = 0. "Charged separately from rent" is read as itemization, not a separate consequence track: the `housing` system charges `weeklyCostCents + utilitiesCents + transportCents` as one combined levy in the same pass rent already used, and any shortfall feeds the same `missedCents` → `finance_reconcile` → `HousingState.overdueRentCents`/`missedPayments`/`evictionStage` pipeline rent alone drove before. One arrears mechanism, not three; `HousingState` gains matching stamped-at-move-in fields (a `kindVersion` bump, migrated to `0` for existing saves, §10.2).

Rejected: **Separate arrears tracking** (independent `overdueUtilitiesCents`-style state, no eviction consequence for utilities/transport specifically) — presented to the user as the alternative and declined; more faithful to "separate from rent" as a full consequence split, but adds new runtime state and a second reconciliation rule with no player action (a `pay_bills`-equivalent) specified to clear it, for a distinction (eviction only ever follows unpaid rent, never unpaid utilities) the issue never asked for.

**Revised the same day, against new evidence.** The user supplied `games/03-game-design.md` §16.4 directly after this entry was first written from the issue text alone. It states the recurring-cost baseline as a table — Rent $95, Utilities $18 ("scales with housing tier"), Transport $15 ("**waived if the player owns a vehicle**") — and §10.2 independently confirms both W105.1 and W105.2's examples verbatim ("Clothing improves employability or prestige"; "A vehicle reduces travel time but creates fuel, insurance, and repair expenses"). The combined-levy/one-arrears-mechanism call above is unchanged — nothing in §16.4 contradicts it — but the unconditional charge was wrong for `transportCents` specifically: §16.4 states a waiver this entry's original text did not capture, because the source document wasn't available to read. Amended: `effectiveTransportCents` is `0` for a week in which `player.inventory` (§6.10) holds an unbroken `InventoryItem` whose `ItemDefinition.tags` (§7.5) includes the reserved literal `"vehicle"`, and `HousingState.transportCents` otherwise; `utilitiesCents` keeps no such waiver, matching §16.4's own asymmetry (only the Transport row states one). This is this kind's first engine-reserved tag value — every other `tags: string[]` field is free-text content metadata nothing in `src/engine` reads — the same kind of reserved-namespace move `core.reason.*` already made for reason codes (04 §12). `housing` (§3) is threaded `items: readonly ItemDefinition[]`, the same shape `employment`/`goals` already thread `jobs`/`goalDefs`.

Rejected (for the amendment): **Record the waiver as a known-and-retained gap instead of amending** — offered to the user as the lower-scope alternative and declined; §16.4 states the behavior plainly enough, and the tag mechanism needed to express it is small and additive rather than speculative. **A `Requirement`-shaped check instead of a reserved tag** — considered and dropped without asking; `Requirement` (§8.1) gates an action or eligibility, not a per-week automatic waiver with no failure code or message to attach, so reusing it would be forcing an ill-fitting shape onto a simpler rule.

Reversibility: cheap as a contract statement; a `kindVersion` bump and `Kind.migrateState` are real once implemented, and the combined-levy choice becomes a compatibility surface for any Stable Life save that predates it. The reserved `"vehicle"` tag is a soft convention, not a type — reversible by simply not checking for it, though any campaign that has already tagged an item `"vehicle"` for the waiver would then need a replacement mechanism.

### 2026-09-07 — W105.4: `NPCDefinition` gains `startingMemories`

Context: [SubZeroDev.GameOfLife#110](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife/issues/110) — `NPCMemory[]` exists only on runtime `NPCState`, populated by play; a scenario has no way to author an NPC who already remembers something at game start (a landlord who already distrusts the player).

Chosen: `NPCDefinition.startingMemories?: NPCMemory[]` (§7.7), author-supplied `id` included — the same convention every other content id in this kind already uses, never minted by an `IdSource`. Whichever reducer first creates a `NPCState` for a definition seeds `memories` from this field, copied once at creation, the same content/state instantiation split §6.7/§6.8/§6.12 already follow. Absent or empty produces `memories: []`, today's behaviour — no existing campaign is affected.

Rejected: **A `NPCDefinitionSource`-only field, resolved at content-build time rather than carried on `NPCDefinition` itself** — considered because `source.ts` converts some fields to `AuthoredText` at build time; dropped because `startingMemories` needs no localization-key resolution `NPCMemory.descriptionKey` doesn't already carry on its own, so routing it through a separate source-only path would add a build step with nothing for it to do.

Reversibility: cheap — one optional field, no runtime code in this session's scope; becomes load-bearing content the moment a campaign author uses it.

### 2026-09-07 — W105.5: simulation-kind `Condition.collection` resolves against a closed set of seven state arrays; no new core operator

Context: [SubZeroDev.GameOfLife#107](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife/issues/107) — four Stable Life events need `exists`/`count` over a collection (a pending job application, any owned car of a given kind). `conditions.ts`'s own header already named this as a known future need ("Revisit when a goal or event condition needs `exists`/`count` over a real collection") and its `ConditionResolver.collection` throws unconditionally. Checked against `04-core.md` §18 before amending: the frozen `Condition` type **already** declares `ExistsCondition`/`CountCondition` and the `collection(name): readonly ConditionResolver[]` seam — ported from `games/04-engine-specification.md` §13.1 alongside the rest of `Condition`, deliberately generic (`collection: string`, not a closed union) because upstream's own `CollectionSelector` was simulation-kind-specific and the core is kind-agnostic (`core/condition/types.ts`'s own header). So this was never a missing *operator* — it is a missing simulation-kind *wiring* of an already-frozen mechanism, the same shape the closed-set `WRITABLE_TARGET_PREFIXES`/natural-key addressing gap would be if `Modifier` itself were unwritten rather than under-scoped.

Chosen: §8.2 states the closed set this kind's `collection` resolves — `player.inventory`, `player.relationships`, `player.career.pendingApplications`, `player.education.enrollments`, `player.projects`, `player.businesses`, `world.npcs` — naming an unlisted path as new Tier 1 `unknown_collection`, the same load-time-not-runtime failure `read_only_field`/`numeric_natural_key` already give a malformed `Modifier`/id. Each item resolves only its own declared state fields via the same generic dotted-path walk `resolveField` already does for scalar conditions — explicitly not joined against its content definition, so `player.inventory`'s `exists.where` can test `InventoryItem.definitionId` (e.g. `in` a list of car ids) but not `ItemDefinition.category`, which the resolver never sees.

Rejected: **Join collection items against their content definition** (so "any owned car" is authorable as a `category` test rather than an enumerated id list) — the more ergonomic authoring surface, rejected here because `ConditionResolver` (04 §18) has no seam for campaign content, only state; adding one is a core-level widening this single-kind gap does not justify inventing unasked. Recorded as an open item: revisit if a real campaign need (not just ergonomics) shows up. **An open `collection: string` with no closed set, validated only by "does it resolve to an array at runtime"** — rejected as the one pattern this kind consistently avoids (§7.1, §14): every other addressable-path surface fails at load time, not at first evaluation, and a `Condition` reachable only from a rare goal branch could otherwise ship broken and go undetected for a long time.

Reversibility: cheap — a documentation-and-validation-rule change; the seven-entry table is additive and does not remove `unresolvableCollection`'s existing "not yet" honesty for anything outside it.

### 2026-09-08 — Resolved 2026-09-15: the 2026-09-07 amendments were not mirrored into §10 and §14

**Decision: the three edits below were applied as descriptive corrections by `/reconcile`.**
Nothing needed deciding, as the entry already said. §10's campaign-validation table now carries
`unknown_collection` (Tier 1). §14's Tier 1 list carries its bullet beside the natural-key one.
§14's `read_only_field` bullet names `player.reputation.*`. The same pass added W112's
`item_cost_charged` to §10's audit table, a fourth case of the same failure: a code registered in
`reasons.ts` and never listed in the section that enumerates codes.

Context: found while slicing the five amendments as [W109–W113](30-slices.md) — not by review, and
not by the amendments' own authoring session, which is the point worth recording. Each of the five
was written into the section that *declares* the rule and none was written into the sections that
*enumerate* it, so `10-simulation-kind` now states two of its own rules twice and disagrees with
itself in both places:

- **`unknown_collection` is declared by §8.2 and enumerated nowhere.** §8.2 names it as the Tier 1
  failure for a `collection` path outside its seven-entry table, and cites §14 for it. §14's Tier 1
  bullet list does not carry it, and §10's campaign-validation reason-code table does not list it —
  so the one section that tells an implementer *which* Tier 1 checks exist omits this one, and the
  one table a client reads to enumerate validation codes omits it too.
- **§14's `read_only_field` bullet contradicts §6.1's own partition.** It still enumerates the
  writable derived paths as `player.needs.*`, `player.attributes.*` and `player.skills.*`. W105.1
  added `player.reputation.*` to that partition in both §6.1's table and §7.1's, so §14 now names a
  three-member set where the two sections it is derived from name four.

This is the **envelope-duplication ledger's failure mode one level down**: not a kind duplicating
the envelope, but one document duplicating its own rule across a declaring section and an
enumerating one, and updating only the declaring half. `CLAUDE.md`'s *Reference, never restate*
predicted exactly this — two copies of a rule is a promise they will diverge — and the divergence
took one day.

**Not a slice, and deliberately not folded into `W109`/`W111`.** The answer is not in question:
§6.1, §7.1 and §8.2 already state what §10 and §14 should say, so nothing here needs deciding, only
mirroring. It is routed to `/contract` rather than sliced because an implementation unit editing
the contract it is implementing against is the drift the design freeze exists to prevent — and
because `W109` and `W111` are written against the declaring sections, so they remain implementable
whether this lands before them or after.

**The three edits, stated so `/contract` need not re-derive them:** add `unknown_collection` to
§10's campaign-validation reason-code table (Tier 1); add its bullet to §14's Tier 1 list beside
`numeric_natural_key`; add `player.reputation.*` to §14's `read_only_field` bullet. No new type, no
signature, no behaviour change.

Reversibility: cheap — three prose/table edits in one canonical file, revertible as one commit.
Leaving it open is the more expensive direction: an implementer who reads §14 first implements the
wrong writable set, and a client author who reads §10's table ships without a code the validator
can return.

### 2026-09-12 — Resolved 2026-09-13: no registry-supported withdrawal operation is known to work on GitHub Packages

**Decision: accept the documented limitation. No deprecation experiment will be run.** The
user's call — `RELEASE.md` §7's consumer-side rollback (pin to `0.8.0`, publish a corrected
higher version) is the procedure, full stop, not a placeholder for one. W108.2 is satisfied by
that documentation, not blocked by the absence of a tested registry deprecation: the criterion
asks the checklist to name a rollback/deprecation procedure, and it does, honestly scoped to what
this repository has actually exercised. Running the experiment described below remains available
later if a real withdrawal is ever needed, but it is no longer a precondition for `0.11.0`
readiness.

Context: found while writing W108's release checklist. W108.2 requires the checklist to name a
"rollback/deprecation procedure", and the honest answer is that this repository has never run one.
`npm deprecate` and `dist-tag` management are the operations a release owner would reach for, and
both are documented against the npmjs registry; this package publishes to GitHub Packages, where
neither has been exercised here. Writing an npmjs procedure into the checklist would be describing
a capability nobody has tested.

What `RELEASE.md` §7 says instead: `0.11.0` is never overwritten, republished or reused and its
tag never moves; the last known-good published version is `0.8.0` (`dist-tags.latest`); recovery
is consumer-side rollback to a pinned `0.8.0` plus publishing a corrected higher version. Every
companion pins exact versions rather than ranges, so that rollback is a one-line change per
consumer and needs no registry operation at all — which is why the gap is a documentation gap and
not an operational one.

**This is why W108.2 is not claimed complete.** The criterion asks for a procedure, and a stated
limitation is not a procedure. Closing it needs one real experiment: deprecate a published version
that is already superseded — `0.4.0` or `0.5.0`, never `latest` — record whether GitHub Packages
accepts it, and write the result up. That is a mutation of the public registry, so it is the user's
call and not something W108 may do under its own W108.6.

Reversibility: the experiment is the expensive direction, not the documentation. A deprecation
cannot be cleanly undone on every registry, which is the reason to run it against a version nothing
consumes rather than to keep deferring it.

### 2026-09-12 — Resolved 2026-09-13: W98.2's browser half now lives in a companion repository, and the criterion has no cross-repository form

**Decision: the narrowly scoped amendment, not the cross-repository parity proof.** The user's
call — W98.2 is restated over the two surfaces this repository ships and gates (text client, MCP
`list_campaigns`); the browser-shelf parity requirement is reassigned to the client contract
governing `SubZeroDev.Adventures`, which already carries the identical pattern for W99's rows
11–13 in `10-design.md` §4 (unticked for a companion, "their own reconciliation is the one that
ticks these boxes"). No standing cross-repository dependency is taken on. See the amended
criterion text below and its mirror in `30-slices.md`.

Context: found while reconciling W93–W107 criterion-level evidence for W108.3. W98.2 requires the
text client, MCP `list_campaigns`, and "the browser shelf" to render the same resolved titles
without starting a session or reading `ContentRegistry`. The text and MCP halves are covered by
this repository's own suites. The browser half is not in this repository any more: `/play/` was
retired (`10-design.md`, *Succeeded by SubZeroDev.Adventures*), and the browser surface is
`SubZeroDev.Adventures`, where `src/play/browser-client.ts` exposes a session-free
`listCampaigns()` over the store and `src/play/PlayerHome.tsx` renders the catalog entry's resolved
`title`.

So the behaviour exists and is tested — in a repository this one does not gate. Three things are
worth separating, because conflating them is how this criterion would get quietly closed:

- **Retiring `/play/` did not retire catalog parity.** W107.4's correction retired a *separate*
  "no engine API" container smoke. That is a different assertion about a different surface.
- **A companion's own green suite is not this criterion's proof.** The criterion is about three
  surfaces agreeing. Evidence for the third at an unpinned companion commit does not establish
  agreement at this candidate.
- **Recreating a browser shelf here to satisfy the wording would be the worst outcome** — it
  reintroduces the surface `10-design.md` retired, to prove a claim about a surface that moved.

Two defensible resolutions, neither of which W108 may pick unilaterally: a cross-repository parity
proof that pins the Adventures commit and asserts the same resolved titles against the same
candidate archive; or a narrowly scoped amendment restating W98.2 over the surfaces this
repository actually ships, with the browser half reassigned to the client contract. **Until one
lands, W98.2 stays unchecked and W108.3 is not satisfiable** — which is exactly what `RELEASE.md`
§8 records rather than absorbing into a summary status.

Reversibility: the amendment is cheap and revertible; the parity proof is a standing
cross-repository dependency, which is the more expensive commitment of the two and the reason this
is a decision rather than a task.

### 2026-09-15 — #108's other three items: the computer needs no engine change; the toolkit and sewing kit are deferred with the bicycle

Context: [SubZeroDev.GameOfLife#108](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife/issues/108)
names six items. W105.1 settled two of them: the uniform (and the coat, the same effect) through
`player.reputation.*`, and the bicycle's travel time, deferred. The other three were never
dispositioned by any decision, slice or open item: `item-basic-computer` ("unlocks remote jobs and
online courses"), and `item-basic-toolkit` and `item-sewing-kit` ("make maintenance easier").

**The computer is a gate, and gates already exist.** `JobDefinition.requirements` and
`CourseDefinition.requirements` are `Requirement[]`. `apply_for_job` and `enroll_course`'s
`canExecute` (`resolvers.ts`) refuse on the first unmet one, evaluated by the same
`evaluateSimulationCondition` W111 wired collections into, and `validate.ts` walks both for
`unknown_collection`. Since W111 (#481), a job or
course can require
`{ exists: { collection: "player.inventory", where: { field: "definitionId", operator: "equals", value: "item-basic-computer" } } }`,
with its own `failureCode` and `messageKey`. The id-keyed addressing that condition relies on is
regression-tested against a built campaign by #484 (closing #418).

**"Maintenance easier" has a declared shape and no reader.** The contract already spells out what
it would mean: `MaintenanceRule.skillCheck?: CheckDefinition` (§7.5), whose
`CheckDefinition.modifiers` accept `CheckModifier { source: "item", key, weight }` (§7.6). A toolkit
would be a positive item-sourced modifier on a vehicle's maintenance check. But nothing consumes
either half. `maintainItemResolver` (`resolvers.ts`) charges `costCents` and `timeCost` and resets
`weeksSinceMaintenance`, and always succeeds without reading `skillCheck`. No code in the kind
evaluates a `CheckDefinition` at all; `difficulty`, `modifiers` and the chance bounds are read
nowhere. So maintenance cannot be made easier, because it cannot currently be hard. The plan that
first raised this (`plans/51-gameoflife-blockers-status.md`) named `maintenanceRisk` as the candidate
mechanism. That was wrong: `maintenanceRisk` is a `HousingDefinition` field (§7.4), not an item field,
and it is equally unread.

Chosen (user-selected):

- **Computer:** no engine change. GameOfLife authors the requirement above on the jobs and courses
  the item unlocks, and #108 records that as this item's resolution.
- **Toolkit and sewing kit:** deferred, not amended, on W105.1's own ground for the bicycle. Wiring
  them means giving `maintain_item` a check with a failure outcome, and giving check evaluation an
  item source. That is a read-side mechanism the contract declares but has never described
  resolving, and no code exercises it. Until then both items stay named per CP10, as the bicycle
  does. Recorded as an open item: when a unit wires `CheckDefinition` resolution for any consumer,
  `maintain_item`'s `skillCheck` and the `"item"` modifier source should be wired in the same unit,
  and these two items can then be authored as content.

Rejected: **A new slice wiring maintenance checks now**, offered and declined. It would make
maintenance fallible, a gameplay change #108 does not ask for, in order to give two items a bonus
against it. It is also a contract amendment and an implementation unit in the middle of the
W112/W113 blocker set. **Removing the maintenance claim from the two items' GameOfLife text**,
offered and declined. It is honest, but it discards a design intent that the contract already has
a shape for. **Settling only the computer and leaving the other two undispositioned**, offered and
declined, because #108 could then never close.

Reversibility: cheap. It is documentation only, with no contract or code change. The computer
resolution is content in GameOfLife. The deferral lifts as soon as a unit wires check resolution.

### 2026-09-15 — Open, routed to `/slices`: `WorldGraphView` Revision 5 is contracted but not built

Context: `/reconcile` found that `12-world-graph-kind` §10 (Revision 5, the 2026-09-07 entry above)
describes the complete player-observable read model. The projector in
`src/engine/src/kinds/world-graph/state.ts` still returns the earlier subset, unchanged since #125.
It has no `definitions`, `scenario`, `staffOptions`, `constructionSites`, `guests`, `incidents`,
building or staff positions, or alert `entityId`. No slice in `30-slices.md` implements the
revision, so nothing would ever close the gap.

Chosen (user-selected): **the contract stays as the target and is marked unbuilt.** §10 now opens
with a status paragraph stating what ships. The implementation unit (expand the projector to §10,
with canonical ordering and the completeness invariants, and no save or campaign schema change) is
routed to `/slices`.

Rejected: **Narrowing §10 back to what ships.** That would retract a decision made for a real
external client, recorded above, and throw away its specification. **Implementing it inside this
reconcile.** It is a public-surface implementation unit, not a correction.

Reversibility: cheap. The status paragraph is deleted in the same commit as the unit that
implements the view.

### 2026-09-15 — Open, routed to `/slices`: seed one `NPCState` per `NPCDefinition` at game creation

Context: §7.7's `startingMemories` (W105.4, W110) says the reducer that first creates an `NPCState`
seeds its memories. No reducer does. `buildWorld` (`initial.ts`) returns `npcs: []`, so W110's
`seedNPCMemories` is exported, tested and never called, and `world.npcs`, one of §8.2's seven
collections, is always empty. [#425](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/425)
asked whether `world.npcs` should be populated at all. It was closed by #479 (W110), which shipped
the seeding function but did not settle the question.

Chosen (user-selected): **the code moves to the contract.** `initialState` creates one `NPCState`
per `NPCDefinition`, with `memories` from `seedNPCMemories`. This is its own unit, not a reconcile
edit: seeding was tried once and reverted because it changes the `world` shape of every committed
replay and golden fixture, and promoting fixtures is a reviewed one-way door
(`08-session-capture.md` §7). The unit covers **NPCs only**. The other blocker recorded in
`buildWorld`'s comment, scenarios whose `startingLocationId` has no `LocationDefinition`, affects
`world.locations` alone and stays with #425's locations half. #425 is reopened. §7.7 now carries a
"not yet seeded" paragraph, which the unit deletes.

Rejected: **Amending §7.7 and §8.2 to say `world.npcs` is unpopulated and removing `world.npcs`
from the collections table.** It matches the shipped code, but it makes every authored starting
memory permanently inert and drops a collection GameOfLife's lifecycle expects. **Leaving it
unrouted.** W110 already showed that a function ready for "whichever reducer" never gets a caller
on its own.

Reversibility: moderate. The contract paragraph is cheap. The unit is the expensive part, because
the fixture regeneration it needs is reviewed and is not reverted casually.

Status: sliced and implemented as [W114](30-slices.md#w114). The measured churn was smaller than
the reverted attempt implied: no replay fixture moved, because `ReplayFixture` outcomes carry no
`world` shape. Three golden snapshots in `pipeline-equivalence.test.ts` moved, one per shipped
campaign declaring NPCs (`long-horizon-win`, `long-horizon-loss`, `stable-life-possessions`),
each in `world.npcs` alone. §7.7's "not yet seeded" paragraph is replaced by the seeding rule.

### 2026-09-15 — Open, routed to `/contract` then `/slices`: a Tier 1 check for `where` fields the collection's item type does not declare

Context: §8.2 (W105.5, W111) resolves each `where` field against one collection element. W111's
`resolveItemField` is non-throwing, so a field the item type does not carry resolves to
`undefined` and the clause silently evaluates to `false`. The motivating case is §8.2's own
example of a mistake, `category` against `player.inventory`. Nothing rejects it at load time.
§8.2's reasoning for `unknown_collection` is that a malformed path should fail at load time, not
at first evaluation, and this is the one kind of malformed path that still does not. W111 made
the silent behaviour a deliberate choice, and no decision recorded it. §8.2 now records it as
interim, along with the shipped nesting rule: a nested `collection` is rooted at state, never at
the enclosing item.

Chosen (user-selected): **add a Tier 1 check that validates every `where` field path, at any
depth, against the declared fields of its collection's item type.** That needs a contract
amendment first, covering the reason code, how an item type's field set is declared (the seven
§8.2 item types are closed, so a static per-collection field table is the likely form), and the
treatment of optional fields. So it goes to `/contract` to specify and then `/slices` to
implement. The runtime walk stays non-throwing either way. Once the check lands, an unknown
field can no longer reach it.

Rejected: **Document the silent `false` as the rule.** It costs nothing, but it keeps the exact
authoring failure §8.2 names as its own example undetectable. **Make the runtime walk throw.** A
malformed campaign would then fail during play, not at load, which is the ordering §8.2 argues
against.

Reversibility: cheap until the check ships. After that, removing it loosens validation, which
never breaks a valid campaign.

Status: specified 2026-09-24 (the entry of that date); open, routed to `/slices`.

### 2026-09-15 — W105.3's transport waiver is applied at charge time and not projected

Context: §7.4 says `utilitiesCents`/`transportCents` are "distinct cost lines a player can see", and
that `transportCents` is waived for a week in which the player owns a working `"vehicle"`-tagged
item. §9 projects `HousingState` as stored, so a vehicle owner sees a non-zero `transportCents`
that `housing` (W113) does not charge. The contract never said which one the player sees.

Chosen (user-selected): **clarify §7.4 to match what ships.** The visible lines are the rates
stamped at move-in. The waiver is applied when the levy is charged and is not projected. A client
that wants to show the effective bill applies the `"vehicle"`-tag test to `player.inventory`
itself.

Rejected: **Project an effective bill or waived-transport field on `SimulationView`.** It is the
more player-friendly view, but it is a public interface change, which means a `/contract`
amendment and a unit, and nothing has asked for it yet. **Record it as known and retained without
changing the text.** That leaves a sentence a later reconcile would flag again.

Reversibility: cheap. It is one paragraph. Adding a projected field later is additive and does
not contradict it.

### 2026-09-20 — #472: contract simulation event-chain authoring and its public source type

Context: #472's recorded decision requires an explicit authoring amendment before fixing
the source builder, which currently drops declarations required by Tier 1. The user approved
the amendment and the `/authoring` export before implementation.

Chosen: §7.13 contracts `SimulationCampaignSource.eventChains` and
`EventChainDefinitionSource`, applying the core §10.1 source/runtime mirror rule to optional
chain labels. The builder registers labels through its existing text collector and preserves
omission, so existing sources retain byte-identical output. Export the source type from
`/authoring`, alongside `EventDefinitionSource`, not from the runtime package root.

Rejected: relying only on the generic mirror rule, because the issue explicitly requires the
public surface to be settled first; keeping the source type unexported, because authors should
be able to type standalone chain declarations using the same public entry point as events;
appending runtime chains after building, because that bypasses authored-text registration.

Reversibility: cheap before implementation. Once released, the named type is an additive public
authoring API; removing it would break consumers. Runtime chain semantics and replay data are
unchanged. This amendment does not claim #472's implementation criteria complete.

### 2026-09-21 — `/sync` reconciliation: kit updated to v2026.09.20; `codex/PROFILES.md` taken wholesale

Context: `/sync` updated the machine-wide kit checkout from the commit recorded 2026-09-05
(`36f0a7a`) to v2026.09.20 (`e4e9955`), 427 commits of drift, then reconciled this repository
against it. `AGENTS.md`/`CLAUDE.md`'s pointer arrangement, the pointer section's resolved path,
`agent.md`, `design/`, and the two issue templates were all already correct or already
target-owned and needed no change. `codex/PROFILES.md`, installed 2026-09-05, had drifted from
the kit's current version: the kit added an `author` profile, an "Output and context budget"
section, and `project_doc_max_bytes` guidance, while this repository's copy customized
`model_reasoning_effort` to `xhigh`/`low` against the kit's `high`/`medium` defaults.

Chosen: take the kit's `codex/PROFILES.md` wholesale, discarding the local effort
customization back to the kit defaults, per explicit user sign-off.

Rejected: merging the new sections while keeping the custom effort values, which would have
preserved this repository's own read on reasoning-effort budget instead of the kit's.

Reversibility: cheap. The file is config, not code; the effort values can be re-customized in
a follow-up edit if the kit defaults prove wrong for this repository's usage.

### 2026-09-21 — `/align`: add earned credentials to the closed `exists`/`count` collection set

Context: issue #494 added `player.education.credentials` to the simulation condition evaluator
and Tier 1 collection validator so downstream GameOfLife content can test earned credentials.
The implementation and its tests shipped in #500, but §8.2 still described the collection set
as seven paths and therefore classified that implemented path as `unknown_collection`.

Chosen (user-selected): **amend §8.2 to match the shipped eight-path behavior.** Add
`player.education.credentials` with item type `Credential` to the closed collection table, and
update the two prose references that counted seven entries. The collection remains closed;
this admits exactly the already-implemented path and no other education arrays.

Rejected: **remove credential support from the evaluator and validator.** That would restore
the seven-path contract, but it would reverse the narrow downstream capability intentionally
shipped by #500 and make credential-based campaign conditions impossible again.

Reversibility: moderate. Removing the path would now tighten validation and can invalidate
campaign content that relies on the additive support shipped in #500.

### 2026-09-21 — W106's frozen tracker inventory belongs with implementation history, outside the WorkRef namespace

Context: W106.1 preserved its issue inventory as `design/state/work/index.md`. This repository's
adopted `design/state/work/` contract is narrower: every Markdown file there is one `WorkRef`, and
the shared reader recursively treats every Markdown file under `design/state/` as a state record.
The prose inventory was therefore parsed as a malformed `WorkRef`, producing 85
`RecordUnparseable` results and obscuring the intended WorkRef-only `StateSetAbsent` result in
issue #375's checker output.

Chosen (user-selected): **move the frozen W106 inventory, otherwise unchanged, to
`plans/52-w106-tracker-evidence-closure.md`.** `plans/` owns implementation history and handoff
material, so the inventory continues to satisfy W106.1 without occupying the closed WorkRef record
namespace. `design/state/work/` remains one numeric issue mirror per file, and the reader needs no
filename exception.

Rejected: **teach the reader to ignore `design/state/work/index.md`**, because a special filename
would weaken the closed directory contract and let another non-record Markdown file recreate the
same failure; **move the inventory elsewhere under `design/state/`**, because the reader walks that
tree recursively; **delete the inventory**, because that would discard W106.1's frozen evidence.

Reversibility: cheap. Moving the historical inventory again is mechanical so long as it stays
outside `design/state/`; putting prose back in that tree deliberately restores the malformed-record
results.

### 2026-09-24 — `/contract`: the `where`-field Tier 1 check, specified; routed to `/slices`

Context: the 2026-09-15 entry decided on a Tier 1 check for `where` fields a collection's item
type does not declare, and left three things for `/contract`: the reason code, how an item
type's field set is declared, and how optional fields are treated. Specifying the third turned up
an inaccuracy in §8.2 itself. It said an undeclared field makes the clause "silently `false`".
That holds for `equals`, `in`, `has_tag` and `has_flag` only. In the frozen evaluator
(`core/condition/evaluate.ts`, 04 §18), `not_equals` and `not_in` *match* `undefined`, and the
four ordering operators, `contains`, `has_tag` and `has_flag` throw during play.

Chosen (user-selected), now in `10-simulation-kind` §8.2, §10 and §14:

- **`unknown_collection_field`**, a new Tier 1 code beside `unknown_collection`, for a `where`
  field the item type does not declare. It is additive (04 §18: codes are never renamed), and a
  client can tell a bad collection from a bad field inside one.
- **The legal set is the item type's own scalar properties, one segment deep.** A dotted path
  into an array- or object-typed property is rejected, which today excludes `NPCState.memories`,
  `.availability` and `.flags`. It is engine-owned, because the eight item types are closed, and
  kept in step with the types by keying the validator's table exhaustively on each type's
  properties, so it fails typecheck rather than drifting.
- **An optional property is legal, but only under `equals`/`not_equals`/`in`/`not_in`**, with a
  second new code, `optional_field_operator`. That is the one way to close the run-time throw
  without amending a frozen primitive. The user approved the rule as
  `optional_field_ordering`. It was renamed while writing it up, because `contains`/`has_tag`/
  `has_flag` throw on `undefined` too, so the rule is about operators in general, not ordering.
- **§8.2's "silently `false`" sentence was corrected in the same pass**, as descriptive drift in
  the paragraph being rewritten.

Rejected: **reusing `unknown_collection`**, which costs no code but gives one code to two
different author mistakes. **Accepting `NPCState.flags.<key>`**, which is more expressive, but a
flag key cannot be checked, so a typo still misses silently. **Checking only a path's first
segment**, which is cheaper but misses deeper typos. **Stating the per-operator behaviour and
leaving the throw**, which is cheapest but leaves a load-valid campaign that can crash during play.
**"Absent fails every operator"**, first chosen on a wrong premise that it was a resolver change.
It is actually an amendment to 04 §18's frozen evaluator for all three kinds, and it contradicts
§18's own `not_equals undefined` idiom for authoring absence.

Not covered, and deliberately left open: an operator mismatched with a *present* field's type
(`has_tag` against a `number`, `contains` against a `boolean`) still throws during play. Checking
that needs per-field types, not just names and optionality, which is a larger table than this
check needed. It belongs to a future `/contract` pass if a campaign ever hits it.

Status: open, routed to `/slices`. The unit implements both checks in `validate.ts`, registers
both codes with messages in `reasons.ts`, and deletes §8.2's "contracted, not built" paragraph
along with the two "contracted, not built" markers in §10. No save or campaign schema changes.
Only campaigns that are invalid under the new rule fail to load.

Reversibility: cheap until the unit ships, since it is prose in one canonical file. After that,
removing either check loosens validation, which never breaks a valid campaign.

### 2026-09-26 — `/align`: world-graph ordering uses host-locale `localeCompare`; the code moves to §9

Context: world-graph §9 names the only canonical orders systems may use. Runtime entity ids sort
by prefix and then by numeric ordinal, and definition ids by ordinal code unit, never the host
locale. `view.ts` (W115) sorts every id with bare `localeCompare()`, so `guest:10` precedes
`guest:2`. The same call sorts persisted `unlockedContent` and `activePolicyIds` in
`tick/effects.ts`, batch change paths in `tick/changes.ts`, and content in `source.ts`, all since
W46. On the contracted `[a-z0-9_-]` alphabet the two orders really do differ:
`"a_x".localeCompare("a1")` is `-1`, while code-unit order gives `1`. Tests never created more than
nine entities of one prefix, so nothing caught it.

Chosen (user-selected): **the code moves to the contract, as its own `/fix` unit**,
[#522](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/522). It swaps in
`compareRuntimeEntityId`/`compareDefinitionId` from `tick/order.ts` and adds a test with ten or
more entities of one prefix. Any fixture reordering is reviewed there, not in a reconciliation
pass.

Rejected: **fixing it inside this `/align` pass**, because a determinism change that may reorder
persisted state and committed fixtures is a unit, not a reconciliation edit. **Amending §9 to
accept locale order**, because that makes ordering depend on the host, which is the defect §9
exists to prevent.

Status: open, [#522](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/522).

Reversibility: cheap now. After #522 lands, reverting would reintroduce host-dependent order.

### 2026-09-26 — `/align`: a simulation game starts with exactly one `LocationState`, and nothing adds more

Context: #509 closed #425's locations half by seeding `world.locations` with one entry, the active
scenario's `startingLocationId`, marked `discovered` and `accessible`. Its code comment defers
every other authored location to "a separate discovery or unlock lifecycle". No such lifecycle
exists, and none is sliced. Travel (`resolvers.ts`) reads `campaign.locations` and never checks
`discovered`/`accessible`. The contract's `WorldState` creation line still said
`locations`/`jobMarket` came "from the scenario's starting location and job content", and that
was wrong for `jobMarket` too, which starts empty and is written only by `search_for_work`
(§3931).

Chosen (user-selected): **the document moves to the code.** The creation line in `20-contract.md`
now states the one-entry rule and the empty `jobMarket` (the `jobMarket` half is a descriptive
correction).

Rejected: **seeding every authored `LocationDefinition` at creation.** It would make
`view.world.locations` useful to a client, but it re-promotes every simulation fixture, which is a
reviewed one-way door (`08-session-capture.md` §7), and it still leaves `discovered`/`accessible`
inert.

Status: open. **`LocationState.discovered`/`accessible` are write-once and unread.** A client
reading `view.world.locations` sees only the starting location while travel can reach any
connected one. A discovery lifecycle, or retiring the two flags, is a `/contract` question, not
yet asked.

Reversibility: cheap. It is prose. Seeding more locations later is additive to state, but it
changes fixtures.

### 2026-09-26 — `/align`: `view.ts` copies `hireStaff`'s rejection checks

Context: W115's §10 completeness invariant requires a role the reducer would reject for a
placement-independent reason to show `canHire: false` with the same §11 code. `buildOptions`
satisfies it by construction, because it calls the reducer's own `buildBlockers`. `staffOptions`
instead uses `staffBlockers`, a copy of `hireStaff`'s checks, kept separate so W115 stayed inside
its `Touches`. The two agree today, and nothing keeps them in step.

Chosen (user-selected): **record it, and change nothing in this pass.** The follow-up is to
extract a shared `hireBlockers` in `actions/staff.ts`, the way `buildBlockers` already is, so the
invariant holds by construction.

Status: open, unrouted.

Reversibility: trivial.

### 2026-09-27 — `/make-human-docs` cannot hold its inputs in one context

Context: the command reads `00-brief.md`, `10-design.md` and `20-contract.md` in full and then
rewrites `docs/docs/guide.md` in one pass. Together those files are about 770 KB, roughly 190K
tokens. A Sonnet run on PR #523 first declined to rewrite, because the digest already matched.
Asked again, it failed on repeated autocompaction and wrote nothing. The digest matching proves
nothing about the content: `87e04df` hand-corrected one stale guide sentence and then restamped.
Every design change since the last full generation reaches the guide this way, as a hand patch
the stamp certifies.

Chosen (user-selected): **keep the current guide, and record the defect.** The guide passes the
gate, and its one known stale sentence is corrected.

Rejected: **regenerating section by section across 6–8 agents**, at roughly 1–2M tokens, with
uneven voice and facts that span sections at risk. **Regenerating in the session that edited
`design/`** could thrash the same way, and crosses a fresh-session boundary.

Status: open, unrouted. The command needs a shape that fits: per-section generation against
named slices of `design/`, or a guide that is itself assembled from marked blocks, the way
`build/ConvertTo-HumanDocumentation.ps1` builds the engine pages. Until then, the guide is kept
current by targeted edits plus `-StampGuide`, and the stamp certifies only that someone looked.

Reversibility: trivial. Nothing changed.

### 2026-09-28 — #524 contract: optional campaign physics with per-key legacy defaults

Context: `initial.ts`, `endOfWeek.ts` and `resolvers.ts` retain engine-owned weekly and action
numbers after W100. The issue requires an exact omission path before implementation; the
current zero-time actions are not all represented by a spent-time audit change.

Chosen: §7.14 adds flat optional fields on `SimulationCampaign`, with homogeneous partial
records for need deltas and fixed-cost actions. Defaults are resolved per key at use, never
materialized by the source builder. The six-stage eviction sequence is the exact default;
a configured sequence can skip stages and handles a saved state at an omitted stage by moving
to the next canonical stage. Content-owned job, travel, maintenance, project and event-choice
costs retain their existing homes. Zero-default actions may be priced; a zero value retains each resolver's existing
validation and audit shape. Tier 1 validates supplied numbers, map keys and ladder order. The first slice proves
one `needDriftPerWeek.satiety` difference under an identical seed and action log, and the
omission oracle remains byte-identical.

Rejected: one `weeklyRules` object for unrelated lifecycle and validation, duplication on
`ScenarioDefinition`, and replacing an entire default record when an author supplies one key.
No balancing number or existing fixture changes in this contract step. A future change to the meaning of a content-owned cost needs its own contract.

### 2026-09-27 — `/align` on #267: the engine owes the levers, not the balance

Context: #267 asked for the simulation kind's provisional numbers to be reviewed against Stable
Life play and either confirmed or tuned. The design already says otherwise in three places.
`20-contract.md`'s *Reused, not re-derived* keeps provisional balance upstream. [12
§15](12-world-graph-kind.md#15-validation) gives balance findings to a harness on the game side.
`30-slices.md`'s P3 says the constants are `const`s in `initial.ts`, `endOfWeek.ts` and
`resolvers.ts`, so tuning them tunes a fixture rather than a game. W100 moved three weekly rules
onto `SimulationCampaign` (§7.11). Need drift, the late fee, the eviction ladder, performance
drift, the weekly time budget and every action's own costs did not move. The pass found two more
things the register did not say:

- **The housing-quality formula is contracted and never computed.** §6.9 states
  `clamp(round((comfort + safety) / 2) − round(damage × 0.6), 0, 100)`. `derived.ts` declares
  `player.housing.quality` a formula-only path, and nothing in the kind computes, projects or
  reads it.
- **`sectorDemand` never moves.** `initial.ts` seeds it `{}`, and no system in §3's end-of-week
  order writes it. No `ScenarioDefinition` field seeds it either. `demandBand` matches the
  contract exactly, but its `35`/`65` thresholds have no distribution to be tuned against, and
  "scenario economics" has no input.

Chosen (user-selected, four decisions):

1. **Re-scope #267.** The §2 entry now says the balancing is the game's work and the engine owes
   the levers. The lever work is [issue
   #524](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/524), routed to
   `/contract` because it is a new public interface. #267 closes as superseded.
2. **Record the housing-quality gap and keep the formula.** The contract states the target. The
   alternative, removing the formula, was rejected for the same reason the counters fold was not
   deleted on 2026-08-08: the contract was right, only unbuilt.
3. **Record the static-demand gap.** Whether an end-of-week system moves `sectorDemand`, or a
   scenario seeds it, is a `/contract` question that has not been asked yet.
4. **Drop "travel costs" from the provisional list.** Simulation travel time is
   `LocationDefinition.travelTimeUnits`, which is campaign content already. World-graph travel
   cost uses campaign-supplied weights (12 §15). Neither is an engine constant. The contract's
   own list already had four items, not five.

Rejected: **balance the constants in the engine against Stable Life.** It changes `serialize()`
output, which regenerates replay fixtures and golden snapshots. It also tunes a test campaign, so
the work is redone once a game tunes its own values. **Leave #267 and only drop its `ready`
label.** That stops `/next` picking it up, but the P3 lever work stays untracked.

Status: two gaps open, unrouted. The housing-quality gap: revisit when a system, condition or
projection first reads `player.housing.quality`. Static demand: revisit when a scenario needs
labour-market variation. `30-slices.md`'s *Known Open Items Carried In* still lists "travel
costs" and "needs a balancing pass". That file is outside `/align`'s scope, so it is left for
`/slices`.

Reversibility: trivial. It is prose and an issue.

### 2026-10-03 — `/align` on #270: W97 already extracted the shared system pipeline; stream keying and derived ids stay per kind

Context: [Issue #270](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/270)
asked for a core `SystemPipeline` covering ordered registration, deterministic per-system stream
keying, stable iteration and derived entity ids, to be extracted once a second tick-driven kind
existed. That trigger had fired: `world-graph` (W41–W49) and `simulation` are both built. The
work had also already been done under another name. W97
([PR #409](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/409), `b9ecdc2`) added
`20-contract.md` §20, the ordered system runner, through the 2026-08-30 *W97 contract gate 2*
entry. It is `src/engine/src/core/pipeline/systems.ts`, and both kinds run on it:
`kinds/simulation/endOfWeek.ts` and `kinds/world-graph/tick/pipeline.ts`.
`campaigns/pipeline-equivalence.test.ts` holds both against the replay corpus. That covers
ordered registration and stable iteration, value-preserving. PR #409 never cited #270, so the
issue stayed open and `/next` picked it up as owed. The two remaining pieces do not unify
without changing output:

- **Per-system stream keying.** §20 forbids the runner from drawing randomness, and
  `ctx.derive(StreamId)` already lives in core (04 §3.1). The two kinds key it differently.
  `simulation` draws one stream for the whole end-of-week pass,
  `{ kind: "system", system: "end_of_week", seq }` (`kinds/simulation/advance.ts`). `world-graph`
  draws one per tick and system, `{ kind: "tick", tick, system }`, plus per-agent streams
  (`kinds/world-graph/tick/random.ts`). Making either kind adopt the other's keying changes
  every draw it makes.
- **Derived entity ids.** `world-graph` counts ordinals up from `nextEntityOrdinal`
  (`actions/build.ts`, `actions/staff.ts`). `simulation` derives an inventory id from the
  action, `` `inv-${action.id}` `` (`resolvers.ts`). A shared scheme changes serialized ids in
  one kind or the other.

Chosen (user-selected): **close #270 as done by W97.** The shared part is extracted. Stream
keying and derived entity ids stay owned by each kind, for the reasons above.

Rejected: **Keep #270 open, re-scoped to the two remaining pieces.** It would track work this
entry has just shown cannot meet #270's own value-preserving criterion. The issue would stay
`ready` and be picked again with nothing doable in it. **Extract the remaining pieces as opt-in
core helpers that neither kind adopts.** That is public-looking surface with no consumer and no
test that could fail, and it contradicts §20's rule that the runner draws no randomness unless
it is placed outside the runner, where `ctx.derive` already is.

Revisit when: a third tick-driven kind is designed. It is the first kind that could adopt a
shared keying or id scheme from birth without changing an existing replay, and so the first
case where extracting one costs nothing in value.

Reversibility: cheap. It is prose and a closed issue. Reopening #270 restores the tracking, and
nothing in code depends on this entry.

### 2026-10-03 — P8 contract: §7.14's Tier 1 rejection gets one reason code per rule family

Context: §7.14 says Tier 1 rejects an invalid campaign-physics value or eviction ladder "with a
path identifying the field/key", and §10's Tier 1 table named no code for it. `30-slices.md`
recorded this as P8, which blocks W117–W119. The one precedent did not settle it.
`invalid_attendance_window` shipped in W100 as a field-specific code, and §10 never listed it.
`reasons.ts` justified the omission as latitude §14 grants. §10's own rule says otherwise: when
the table and `reasons.ts` disagree, the table is the one that moves.

Chosen (user-selected): **three codes, one per rule family.** `invalid_tuning_value` covers a
value that is non-finite, breaks its integer rule, is out of range, or is a record field that is
not an object. `unknown_tuning_key` covers a record key outside `NeedKey` or
`SimulationFixedTimeAction`. `invalid_eviction_stages` covers any defect in the ladder. The path
names the field, and the record key where there is one, so the code only has to say what kind
of failure it is. That split follows simulation §10's own vocabulary, where `unknown_collection`
and `unknown_collection_field` sit apart from value checks. It also follows world-graph §11's
reasoning that author-facing precision is worth a larger vocabulary. **`invalid_attendance_window`
is listed in §10 and stays separate,** because reason codes are additive and never renamed
(04 §12). Future tuning fields reuse the first two codes rather than adding field-specific ones.

Added beyond §7.14's text, so recorded here: one error per offending scalar field or record key,
and one per invalid ladder. An unknown key's value is not checked as well. The path format is
`<field>` or `<field>.<key>`, never with an array index.

Rejected: **one shared `invalid_campaign_physics`.** It is the smallest vocabulary, but a client
could not tell a mistyped key from an out-of-range number without parsing the path. Splitting it
later would leave a permanent catch-all beside the new codes. **One code per field,** about
seventeen. It repeats what the path already says, and every future tuning field would add
another permanent name.

Reversibility: cheap until W117 registers the first code, because nothing emits them yet. After
that, the codes are additive and never renamed. Narrowing the vocabulary would mean adding a
catch-all beside them, not replacing them.

### 2026-10-04 — Kit sync to `c3a9577`: the command copies are retired, and the plugin names replace them
Context: Syncing the agent kit from `6a91aec` to `c3a9577`. The trigger was #535, whose body `/slice` flattened when it ticked W118's boxes: the improvised PowerShell read joined the captured lines with spaces. The kit fixed this in The-Running-Dev/SubZeroDev.AgentKit#435, where step 8 now runs `tools/Set-IssueCriterionTick.ps1`. That fix could not reach this repository through a sync, because `INSTALL.md` no longer touches command copies. The kit ships its commands machine-wide as the `agentkit` plugin, and each `/agentkit:<name>` reads `~/.agent-kit/skills/<name>/SKILL.md` live. Meanwhile, this repository's `.claude/commands/` still held 23 copies from before the plugin. Bare `/slice` here ran the stale copy, not the fix. All 23 were byte-identical to blobs the kit had shipped, so none of them carried a local edit. Twelve commands have also been renamed since: `brief-check`→`brief`, `contract`→`spec`, `freeze`→`hold`, `install-code-review-agent`→`install-review`, `kit-help`→`help`, `kit-sync`→`sync`, `make-human-docs`→`docs`, `reconcile`→`align`, `refine`→`tune`, `slices`→`plan`, `unfreeze`→`resume`, `verify`→`check`. `/done` was also renamed, to `clean`.
Chosen: **Delete the 23 copies and rename every command reference to its `/agentkit:` name.** That covers `CLAUDE.md` (its prose, its routing table and its boundary table), `AGENTS.md`, the messages in `build/ConvertTo-HumanDocumentation.ps1`, and the comments and finding text in `tools/Test-DesignDrift.ps1`. The routing tiers are unchanged; only the names moved. **The `CLAUDE.md` pointer drops the hardcoded `C:/Users/Ben/.agent-kit` path** and names the kit's resolution rule: `$env:AGENTKIT_HOME` if set, else `$HOME/.agent-kit`. The old path was correct only on one machine. `.claude/kit.json` now records `branch: main`.
Rejected: **Leave the copies and log them as drift.** That is the smallest diff, but bare `/slice` would keep running the copy without the fix, which is the defect this sync was run for. **Patch step 8 into the local `slice.md` only.** That fixes one command and leaves 22 copies stale, and every later kit fix would need the same hand port.
Kept, not reconciled: the 14 `.claude/commands/*-local.md` files are pre-migration duplicates of `skills/<name>/SKILL-local.md`; all 14 are byte-identical to them. A sync never writes or deletes a companion, so this sync left them. The user asked for them removed, and a follow-up pull request deleted them the same day. `skills/<name>/SKILL-local.md` is now the only copy. `.github/ISSUE_TEMPLATE/bug.md` and `story.md` differ from the kit's newer copies, so this repository's versions stay as they are. `story.md` still names `/brief-check`. The `/agentkit:help` and `/agentkit:clean` routing rows still read Haiku, low. The kit retired that tier on 2026-08-25, but this table is this repository's own and was not re-tiered here.
Reversibility: cheap. Restoring the copies is one checkout of `6a91aec`'s `.claude/commands/`. The renames are a text substitution.

### 2026-10-06 — Remove the per-repository SessionEnd cost hook
Context: `.claude/settings.json` ran `pwsh … tools/Measure-Session.ps1` on `SessionEnd`, but that script no longer exists — it left this repository when the kit moved to a single home install, and the kit later ported it to Node as `measure-session.ts` — so the hook failed at the end of every session. The kit's setup installs one global `SessionEnd` hook in `~/.claude/settings.json` that logs every project.
Chosen: remove this repository's `hooks.SessionEnd` entry, in the AgentKit sync to `v2026.10.06.1`. Nothing else in `settings.json` changes.
Rejected: point it at `measure-session.ts` — the global hook already runs that script, so every session would be logged twice; leave it — it keeps failing at every session end.

### 2026-10-07 — Kit sync to `v2026.10.07`: the track/slice pipeline is retired, and the docs stop naming it
Context: The kit's `v2026.10.07` ships thirteen commands (`interview`, `design`, `plan`, `next`, `fix`, `align`, `redteam`, `install`, `install-all`, `install-review`, `sync`, `brief`, `agentkit`) and no longer has `slice`, `check`, `pr`, `resolve`, `track`, `docs`, `hold`, `resume`, `help`, `tune`, `spec` or `clean`, nor `Test-DesignState.ps1` or `Update-DesignProjection.ps1`. `CLAUDE.md` and `AGENTS.md` still documented that pipeline, the `skills/<name>/SKILL-local.md` companions and the `design/state/` projection as live.
Chosen: Delete the 14 `SKILL-local.md` files and the three kit-owned `tools/*.ps1` copies (`Test-DesignDrift.ps1` and its test, `Test-CIWorkflow.Tests.ps1`). Rewrite `CLAUDE.md`'s Design Freeze and Agent Kit sections and `AGENTS.md`'s design-state section to the current command set. The freeze stays, as a manual convention: `design/FROZEN.md` is written and lifted by hand. `design/state/` and `design/state-index.md` stay in place, orphaned, until a separate decision retires them.
Rejected: **Leave the docs as written** — they point readers at commands that do not exist. **Retire the freeze with the commands that enforced it** — the reasoning for it (no fixed point while implementation is the bottleneck) still holds and a marker costs nothing. **Delete `design/state/` now** — that is a decision about the tracker mirror, not a transcription, and `design/20-contract.md`'s Design-state mechanics section names it. **Edit `design/20-contract.md` here** — it carries the same stale references (`Test-DesignState.ps1`, `Update-DesignProjection.ps1`, `/track`) and belongs to a `/agentkit:align` pass, not an install.
Reversibility: cheap. The deletions and the prose are one revert of this change.

### 2026-10-07 — Remove the design-state mechanics and invariants projection from the contract
Context: `/agentkit:align` after the `v2026.10.07` kit sync. `20-contract.md` carried a *Design-state mechanics* section (artifact globs, divergence classes, the freeze downgrade) for `Test-DesignState.ps1`, and an empty invariants projection table rendered by `Update-DesignProjection.ps1` on `/track`. Neither tool exists any more (`tools/` holds only `host-smoke`), so nothing reads or regenerates either.
Chosen: Delete both from `20-contract.md`; C1–C20 stay as the asserted invariant set. `design/state/` and `design/state-index.md` are left in place; retiring them stays a separate decision, as recorded 2026-10-07. The freeze convention lives in `CLAUDE.md`.
Rejected: A tombstone paragraph — the 2026-10-07 kit-sync entry already records why. Retiring `design/state/` in the same change — a larger diff, and `AGENTS.md` still documents the mirror.
Reversibility: cheap. One revert restores the text.

### 2026-10-07 — Retire `design/state/` and `design/state-index.md`
Context: The kit's `v2026.10.07` removed `/track`, `Test-DesignState.ps1` and `Update-DesignProjection.ps1`, leaving the 86-record work mirror and its index orphaned with no generator; the 2026-10-07 kit-sync entry deferred retiring them. GitHub issues are the tracker of record.
Chosen: Delete `design/state/` and `design/state-index.md`; remove the *Writing a design-state record* section from `AGENTS.md` and the orphaned-mirror sentence from `CLAUDE.md`. Earlier decision-log entries and `30-slices.md` text that name them are history and stay.
Rejected: Keep them frozen — a stale mirror of issue state that can only mislead.
Reversibility: cheap. Restoring is a checkout of the parent commit's `design/state*`.

### 2026-10-07 — Content crosses a campaign boundary by composition at load, never by traversal (#293, #292)
Context: #293 asked what a session becomes when a choice leads into another campaign's content. `GameState.campaignId` is singular (`src/engine/src/core/kernel/types.ts:44`), the save envelope rejects a `campaignId` mismatch as `invalid_state` (`src/engine/src/core/persistence/envelope.ts:165`), `StoryGraphKindState` is one flat record with no frames, and every `adventure-builder.ts` campaign declares the same `route`/`preparation`/`connections`/`pressure` variables, so carrying one campaign's state into another's nodes would reinterpret silently rather than fail. #292 asked for node-granular content deltas, which `resolvePacks` cannot express because the core cannot interpret `Campaign.content`.
Chosen: **Composition at registry build.** A host campaign *includes* another campaign as a module, pinned by `{id, version}`. A kind-owned, optional, pure `Kind` operation composes the included content into the host before the existing tiered validation runs, so at runtime there is one campaign and one session, and `GameState`, the save envelope and every host are unchanged. The boundary is specified:
- **Variables.** A module's variables, and its node ids, live under the include's alias prefix (`<alias>::<name>`). The prefix is what makes the shared-name collision impossible; existing campaigns are not renamed. A module declares its inputs and outputs, and the include binds them to host variables on the entry and exit edges as ordinary consequences.
- **`visitedCounts`.** Keyed by the prefixed node id, so a module's counts are its own by construction.
- **Endings.** A module's endings become exits back into the host; an include maps each exit to a host node, or to a host ending. A module never terminates the host run on its own.
- **Achievements.** A module's achievements are prefixed and credited to the host campaign, the campaign the session is in. They do not credit the module's standalone campaign.
- **Identity.** The include pins the module's `{id, version}` and composition refuses a mismatch, so the host's published version determines the composed content. Under content packs the resolution digest already covers it; `computeResolutionId` is unchanged.
- **Packs.** A pack can add an include to a campaign it does not own; that is the third-party side-quest case, and it is the structural delta #292 asked for. Text deltas stay the per-key string fold.
Contract work, in `design/` before any code: the `Kind` composition operation, the story-graph include and module declarations, and the reason codes composition raises.
Rejected: **Not supported** (author side quests as nodes inside one campaign) — overruled by the owner; it leaves #292's third-party case without an answer. **Jump** — leaves the first campaign's variables and `visitedCounts` in a session now claiming to be the second. **Call/return frames** — a `StoryGraphKindState` shape change and a save migration; kept as the extension if a target must ever be chosen at runtime, and a module's entry/exit/inputs/outputs are exactly the interface a frame would call. **Linked sessions** — every progress, standings and achievement surface would have to learn session parents. **Profile carry-over** — fits sequels, not a side quest inside a run; it needs no decision to use.
Reversibility: cheap now — no code or contract exists yet. Expensive once composed campaigns are published, because prefixed ids become published ids (C18).

### 2026-10-07 — Campaign composition contract: includes, attachments and `copy` (#561)
Context: #561 asked for the contract the previous entry called for, before any code. Nine questions were open, and each was put to the owner one at a time.
Chosen: Contracted in `20-contract.md` (04 §3, §10.4, §11, §12, §17, C17; 03 §1, §1.1, §5, §8.3, §11, §13) and `10-design.md` (11 §2, §3a, §6, §7). Built as W120.
- **Attachment shape.** A pack attachment appends one choice to a host `ChoiceNode`. The choice's `goto` is implied, and is the include's entry. A choice id that already exists on the node is rejected (`attachment_choice_collision`).
- **Module surface.** A module opts in with an explicit `module` block (`entryNodeId?`, `inputs`, `outputs`). Its exits are its distinct `endingId`s, and an include must map every one.
- **Nesting.** A module may itself include modules. Prefixes chain (`a::b::x`), and composition is depth-first, with each campaign composed once.
- **Strings.** `LocKey`s stay unprefixed and shared with the module's standalone form.
- **Ownership.** The core owns the envelope (`includes`, refs, pins, cycles, aliases, attachment hosts) and seven codes. The kind owns the merge, through an optional `Kind.composeContent`, and six codes. Only story-graph implements it; any other kind fails `compose_unsupported`.
- **Ids.** C17 and 04 §17 are amended so that `:` may appear in composed ids only. An authored id, alias or `LocKey` containing it is still `invalid_identifier`.
- **Depth.** There is no depth limit. The cycle check (`include_cycle`) is the only bound.
- **Codes.** The thirteen named in 04 §12 and 03 §8.3, as listed.
- **Bindings.** A new `copy` consequence (`var ← from`) carries inputs in on entry and outputs out on exit. This replaces the previous entry's "as ordinary consequences", which `set`/`increment`/`decrement` cannot express, because none of them reads another variable.

Drafting calls, made while writing the contract and not put to the owner:
- **The pin checks the authored version.** `resolvePacks` stamps every folded campaign's version with the resolution id, so the fold now returns `ResolvedRegistry.authoredVersions`, and pins check against it.
- **The entry is a synthesized `auto` node whose id is the alias.** No authored `goto` ever contains `:`.
- **Entry and exit each cost a `turn` and a visit**, as any `auto` node does, so `visited.<alias>` counts entries.
- **A module that reads `ending` cannot be included.** A module's endings never become the host's.
- **Interpolation is alias-scoped.** `{x}` in `a::n` reads `a::x`.
- **The pack digest gains `includes` and `attachments` only when they are non-empty**, so every existing pack keeps its `campaignVersion`.
- **Attachments apply to the host after the fold.**
- **Composition failures that already had codes reuse them** (`dangling_reference`, `duplicate_id`, `invalid_identifier`).

Rejected, as offered. Four of the owner's answers overrode the recommended option, which is named in each case.
- **Attachments.** *Append or redirect*: the host author loses control of their own flow. *No pack attachments*: it leaves #292's third-party case unanswered. *General content patches*: validation cannot judge their intent.
- **Module surface.** *Any story-graph campaign*: every internal detail becomes accidental public interface. *Module block plus `standalone: false`*: an include-only flag can be added later if it is needed.
- **Nesting.** *Forbid in v1* (recommended, overridden): the owner chose to allow it now, and accepted that nested ids are permanent once they are published.
- **Strings.** *A prefixed copy per include*: locale fixes multiply by the number of includes. *Shared strings with per-include overrides*: it needs a scoped-strings lookup that the registry lacks.
- **Ownership.** *The kind owns everything*: every future kind would reimplement the version, cycle and depth checks.
- **Ids.** *Double underscore* (recommended, overridden): it stays inside C17, but `alias::name` was what the previous entry wrote down, and it is unambiguous. The owner accepted the cost to downstream hosts. *Structured scope, no prefix*: it changes `StoryGraphKindState` and needs a save migration.
- **Depth.** *A limit of 4* (recommended, overridden) and *a limit of 8*: any cap is arbitrary. The owner accepted unbounded id length and build cost for pathological pack sets.
- **Codes.** *Merge the binding codes*: the errors would be less precise.
- **Bindings.** *Rename at compose* (recommended, overridden): it collapses inputs and outputs into one list of parameters, each live in both directions. `copy` keeps the two directions exact, at the cost of a new consequence op that is open to all authored content.

Open, not decided here:
- The portable format (v2) does not carry `Campaign.includes`. Carrying it is its own decision.
- `digestPortableCampaign` is unchanged.
- SubZeroDev.Adventures may validate id shapes that the `:` amendment now widens.

Reversibility: cheap until W120 merges and a composed campaign is published. After that, composed ids are published ids (C18).

### 2026-10-07 — World-graph sorts use the §4.2 canonical comparators; argument-less `localeCompare` is banned (#522)
Context: 12 §4.2 names the only canonical orders: runtime entity ids by prefix then numeric ordinal, definition ids by ordinal code unit. The world-graph kind sorted with argument-less `localeCompare` throughout `view.ts`, `source.ts` and `tick/`, which collates by the host locale and puts `incident:10` before `incident:2`. 12 §12 sorts batch `StateChange` rows by system, then path, then reason, and named no comparator for path or reason.
Chosen: Runtime-entity projections sort with `compareRuntimeEntityId`; every definition-id sort uses `compareDefinitionId`. Path and reason compare by ordinal code unit, now stated in 12 §12. The determinism lint block bans `localeCompare` with fewer than two arguments; a call naming its locale (the simulation kind's contracted `"en-US-POSIX"`, 10 §2.2) stays allowed.
Rejected: **Numeric-aware path order** (`buildings.building:10` after `building:2`) — paths are not ids, and a path comparator that parses ids out of paths is a second canonical order to keep in step with §4.2. **Fix the call sites without a lint rule** — the same defect would return with the next sort.
Reversibility: cheap. No fixture or golden changed order, because no shipped campaign has ten instances under one prefix.

### 2026-10-07 — W120: composition is built as contracted; seven implementation calls recorded
Context: W120 built campaign composition against the contract from #561 (04 §10.4, 11 §3a, 03 §1.1, §5, §8.3). Building it forced calls that the contract leaves open.
Chosen:
- **Validation stops at composition.** When `composeCampaigns` rejects, no Tier 1 or Tier 2 check runs, because they would run against content that was never assembled.
- **Binding host variables check against the host's own `variables`**, not against anything merged in from other modules. A binding names the host's state, and no other module's.
- **A composed-shaped authored id (`a::x`) is rejected twice.** `composeContent` rejects any `:` in a host's own ids, and `validateCampaign` accepts a `:` only under a synthesized entry node's alias.
- **The entry node interpolates in the host's scope.** It is the host's node, and only nodes inside the module read `{x}` as `alias::x`.
- **Module strings come first in the validation union**, so a host's own key wins.
- **`duplicate_id` and `dangling_reference` from a merge are raised by `composeContent`**, with the composed path. They are not raised later by `validateCampaign` against the merged content.
- **`ComposedModule`, `ComposedAttachment` and `CampaignInclude` are exported from `/authoring`**, beside the campaign types an author already imports.
Rejected:
- **Run Tier 1 over a failed composition.** It would report the same defect again as a dangling reference.
- **Check bindings against the content merged so far.** That makes a binding's validity depend on the order of includes.
- **Raise merge collisions in Tier 1.** The path would name the merged node, not the include that caused it.
Reversibility: cheap. Each call is internal to the build, and no published campaign composes yet.

### 2026-10-07 — `30-slices.md` moves to the kit's current format: every W unit retires to *Landed*
Context: the ledger predated the kit's settled slice format. Its 125 W units were `### [x] W<n>` headings with prose status lines inside topical programme sections, about 5,400 lines. The kit's `get-next-slice.ts` reads only `## S<n>` sections and the `## Landed` table, so it saw no slice at all and reported the plan finished whatever the ledger said. Twelve status lines had also gone stale: W50–W55 and W115–W119 still read "Not started" after merging, and W70 after being cancelled. With W120 merged, nothing was in flight.
Chosen: retire every W unit to one Landed row: id, name, the merged pull requests that delivered it, its criteria range, and the merge commit. W68 and W70 are marked cancelled with the pull request that cancelled them (#271). Each row carries an `<a id="w<n>">` anchor, so `30-slices.md#w114` here and the roadmap's `engine/todo#w90`, `#w93` and `#w109` still resolve. `build/Test-Documentation.ps1` learns to collect inline `<a id>` anchors, because it only read headings. Nine open items that the bodies carried unsliced move to a *Carried Forward* section, so none is lost. New slices are `## S<n>` from S121, so no S id can be mistaken for a W id. The full bodies stay readable at `7081402` and in `plans/`. The site roadmap's unit count, which matched `### [x] W` headings, now counts Landed rows that are not cancelled plus `Status: done` S slices. `CLAUDE.md`'s W-id clause is amended to match. This supersedes the 2026-09-05 entry that rejected the *Outstanding*/*Landed* split as expensive and hard to reverse. That entry's cost was real, but it assumed live units whose programme sections still explained them. With every unit landed, the sections are history, and the anchors are kept per row.
Rejected: **Fixing the twelve status lines only.** That leaves the kit's reader blind to the ledger, and the next `/agentkit:next` reports "finished" for the wrong reason. **Keeping the bodies and adding S-format headings beside them.** Two formats in one file would leave each unit's state recorded in two places.
Reversibility: one pull request. Reverting it restores the bodies, the old count and the old gate behaviour; no source, test or contract changes.

### 2026-10-08 — Content epochs: new content reaches a running session by logged adoption, or the session stays pinned
Context: plan 53 D3 turned down rejecting a `campaignVersion` mismatch on `deserialize` and settled three directions for injecting content without a reload: replay stays exact, a session that cannot adopt stays pinned to its epoch, and the kind judges compatibility. The registry was frozen at construction, so the only route to new content was a reload, and a version mismatch at load was a migration that cost `replayCompatible`.
Chosen: approach B of the design pass. The engine resolves every state's content by its own `(campaignId, campaignVersion)` through an `EngineHost.archive` port that defaults to the construction registry; an adoption is a `LoggedContent { seq, system: "content", from, to }` entry in `actionLog`; `Engine.adoptContent` runs the target campaign's `migrateState`, then `Kind.adoptContent?`, then `validateState`; the session store asks an optional `SessionHost.content` channel at four adoption points and persists the result in the command's own write. The design is `16-content-epochs.md`; the contract is `20-contract.md` C21–C26.
Rejected: **A per-command `Engine.withContent(registry)` decorator** — it holds one registry and cannot replay a log that crosses an epoch. **A chain of log segments, one per epoch** — the segment boundaries would live outside the log. **Routing adoption through save migration** — it costs `replayCompatible`, against the first settled direction. The full table is `16-content-epochs.md` §9.
Reversibility: design only; nothing is built. Before a slice lands, reverting is one pull request over the five canonical files. After, the content entry is persisted in sessions and saves, and retiring it needs a format migration.

### 2026-10-08 — A session adopts after its action commits, never before dispatch
Context: an adoption point on `submitAction` could run before the action resolves or after it commits.
Chosen: after commit, before the scene is projected. The player's action resolves against the content whose scene offered it, and the next scene is the first drawn from the new epoch. Queries, previews and rejected actions never adopt.
Rejected: **Before dispatch** — the chosen action would resolve against content the player was never shown, and could name a choice the new epoch moved.
Reversibility: contract text only until built; afterwards a recorded log's content entries sit after the action they followed, so moving the point changes every adopted log's shape.

### 2026-10-08 — `formatVersion` becomes 2 only on a state whose log carries a content entry
Context: `LoggedContent` changes the shape of `actionLog`, and `deserialize` requires an exact `formatVersion`.
Chosen: stamp `2` exactly when a content entry is present (C26), and accept both on read. A game that never adopts serializes byte-identically to today, every golden file and stored session is untouched, and an older engine still reads everything except adopted states — which it correctly refuses.
Rejected: **Bump unconditionally** — every golden file and stored session changes for a feature none of them use, and an older engine refuses states it reads perfectly well.
Reversibility: cheap until a version-2 state is persisted; afterwards a reader must keep accepting it.

### 2026-10-08 — Replay's `campaign_version_missing` verdict is widened, not renamed
Context: the open-register entry anticipated a new failure mode "in place of" `campaign_version_missing`. Under epochs the oracle can fail to resolve any epoch a log names, not only the starting one.
Chosen: keep the verdict and widen its meaning to "the starting or an adopted version does not resolve" (07 §6). `runner.ts`, `types.ts` and three replay tests switch on the name, and the meaning is the same failure one step wider.
Rejected: **A new verdict name** — every consumer switching on the old name breaks for no change in what it should do.
Reversibility: free; a rename can still be made later as an additive alias.

### 2026-10-08 — A kind without `adoptContent` keeps every session pinned
Context: the settled direction said additive changes adopt by default.
Chosen: "by default" belongs to the kind's rule, not the core's. Absent the seam, the engine refuses with `content_not_adoptable` and the session stays pinned. Story-graph declares the seam and adopts additive change (story-graph §8.1); simulation and world-graph declare nothing yet.
Rejected: **Core-level default adoption** — the core cannot tell additive from breaking without reading `kindState`, which it treats as opaque; defaulting to adopt is defaulting to stranding, and staying pinned costs nothing.
Reversibility: adding the seam to a kind later is additive.

### 2026-10-08 — A save whose epoch is still archived loads exactly, then adopts
Context: before epochs, a save made under any other version migrated, and a migrated save is `replayCompatible: false` forever.
Chosen: when the archive resolves the save's `(campaignId, campaignVersion)` and its `kindVersion` matches, `loadGame` loads it on that epoch with no migration and moves it forward at its adoption point by a logged adoption (`20-contract.md` §10.2). Migration remains the path for an epoch no longer archived and for kind-shape changes.
Rejected: **Always migrate a version mismatch at load** — it spends `replayCompatible` where a logged adoption keeps it.
Reversibility: contract text only until built.

### 2026-10-08 — A channel that throws is read as no offer, and adoption never fails a command
Context: the content channel is host code called under the session lock on every command that can adopt.
Chosen: a throw is no offer, the reading `validateState` already gives a throw; an adoption refusal leaves the session pinned and the command completes; a failed adoption-only write at `resumeSession` restores and retries at the next point.
Rejected: **Surfacing channel failure as a command error** — a host defect in a policy hook would stop a player mid-turn over content they never asked for.
Reversibility: free; a host can observe its own channel.

### 2026-10-08 — Content epochs subsume the story-extension contract recommendation
Context: the 2026-10-03 review asked for a narrow story-extension contract or versioned portable shapes, to replace Adventures' merge over the portable story shape.
Chosen: no separate contract. Delivery is an epoch; authoring is an attachment (11 §3a, `20-contract.md` §10.4). What the merge does that attachments do not — adding achievements, more than one choice per host node — is registered as attachment gaps.
Rejected: **A story-extension contract beside attachments** — two engine-owned shapes for adding content to a campaign, and the review itself warned against a merge framework without a consumer.
Reversibility: a dedicated contract can still be designed if attachment gaps prove unclosable.

### 2026-10-08 — A migrated load that changes `campaignVersion` logs a migration entry (red-team F1)
Context: red-team F1 (`design/redteam/2026-10-08-10-design.md`, BLOCKING). `20-contract.md` §10.2's fallback migration restamps `campaignVersion` and leaves `actionLog` untouched. A `formatVersion: 2` save whose last content entry ends at `e2`, loaded on a host that no longer archives `e2` and migrated onto `e3`, therefore became a state whose last `to` disagreed with its `campaignVersion`. C26 and `deserialize` refuse that as `invalid_state` on the next hydration or re-save. `replayCompatible: false` cannot exempt it, because that flag lives on the save and the session record, not on `GameState`.
Chosen: a new log member, `LoggedMigration { seq, system: "migration", from, to }`. A migration that changes `campaignVersion` on a log that already carries an epoch entry appends one in the same step that restamps the version; that state is already `formatVersion: 2`. "Epoch entry" names a content entry or a migration entry. C26 is restated over epoch entries, C22 says which version changes append one, and the derived starting version is the first epoch entry's `from`. A migration over a log with no epoch entry appends nothing and keeps `formatVersion: 1`, so Revision 1's promise holds unchanged: a game that never adopts serializes byte-identically to one written before content epochs, migrated or not. A kind-shape-only migration appends nothing. A migration entry is never replayed. `branchSession` refuses a log carrying one, which is the existing `replayCompatible: false` refusal made readable from the state where the entry exists. Capture records none, and the §14 runner fails a fixture carrying one. The scope was first drafted as every version-changing migration and narrowed on review, with the user's sign-off. Retention and the session string table count the log only from the last migration entry's `to`. Idempotency is unchanged: a second load finds no mismatch and appends nothing. The design is `16-content-epochs.md` §3.5; the contract is `20-contract.md` C3, C22, C26, §2, §4 `deserialize`, §7.4 and §10.2.
Rejected: **Exempting migrated states from C26.** `deserialize` cannot see the exemption, and the integrity check would be removed rather than satisfied. **Appending for every version-changing migration.** One unconditional rule, and the log would name every epoch a game ran on. But every migrated save of a host that never adopts would become `formatVersion: 2`, breaking the byte-identical promise and stranding those saves if the host rolls its engine back. What it buys is a truthful starting version on logs that are never replayed: under the chosen scope, a migrated log with no epoch entry derives the epoch it migrated onto, which nothing reads for replay, and the strings and retention rules read correctly. **Reusing `LoggedContent`.** Replay would treat the entry as an adoption and try to repeat a move whose source epoch the host could not resolve.
Reversibility: design only until content epochs are built. `src/engine/src/core/persistence/envelope.ts` restamps without an entry, which stays correct for every log with no epoch entry; the conditional append lands with the content-epochs implementation. After that the entry is persisted in migrated saves that had adopted. Widening the rule to every migration later is possible but changes the format of saves from hosts that never adopt.

### 2026-10-08 — Story-graph adoption requires the current node to stay a choice node with an available choice (red-team F2)
Context: red-team F2 (`design/redteam/2026-10-08-10-design.md`, LOCAL). Every story-graph adoption predicate checked that the referenced ids *exist*. A target that turned the current choice node into an ending node passed all of them, and so did `validateState`. Adoption runs no settle, so the session was left active with no available action: every choice rejected `not_a_choice_node`, and the ending was never recorded.
Chosen: the first predicate now also requires the target node at `currentNodeId` to be a `ChoiceNode` with at least one choice available (`showWhen` true, requirements met). That is evaluated against the adopted state after variable insertion and after any campaign migration. Anything else refuses `content_incompatible`, and the session stays pinned. The design is `16-content-epochs.md` §5.5; the contract is `20-contract.md` story-graph §8.1.
Rejected: **Settling at adoption.** Settle walks nodes and may draw randomness, which is play, and C24 forbids adoption to invent play. **Requiring only that the node kind is unchanged.** That misses a choice node whose every choice the target gated away, which strands the player the same way through a different edit.
Reversibility: tightening a predicate is cheap before build. After build, a relaxed rule would change which recorded adoptions replay, so a change is a 07 divergence and needs a decision.

### 2026-10-09 — S129: the engine reads its registry's campaign map once, at construction
Context: `20-contract.md` §4 makes the construction-time `registry` the default epoch, and C23 says a key names one content for the archive's lifetime. Neither says what happens when a host mutates the registry's campaign map after `createEngine`. One existing store test does exactly that, re-registering a campaign at a new version under a live engine, and expects `branchSession` to refuse with `unknown_campaign`.
Chosen: `createEngine` copies the campaign map once. The default archive and the default version `createGame` starts on both come from that copy, so a later mutation changes neither which content a key names nor where a new game starts.
Rejected: **Reading the live registry.** The default archive would then stop resolving an epoch it had resolved before, which breaks C23, and a stored state would fail `deserialize` inside the store, which would report a defensive throw where it reported `unknown_campaign` (S129.5 requires every existing test to pass unchanged).

### 2026-10-09 — S129: an epoch resolves only when the archive's registry holds the campaign at that version
Context: `ResolutionArchive.resolve(id, version)` returns a registry. The contract does not say what the engine does when that registry holds the campaign at some other version. `createGame` stamps `campaign.version`, so such a registry would start a game on a version other than the one asked for.
Chosen: The engine treats that answer as unresolved, so `createGame`, `deserialize` and `migrate` refuse it with `unknown_campaign`, and `createEngine` refuses an archive that answers the registry's own epoch that way.
Rejected: **Trusting the archive's answer.** A faulty host archive would then play a state against content it does not name, which is the C22 failure this slice exists to close.

### 2026-10-09 — S130: adopting the state's own version returns the same state and emits nothing
Context: 16 §5.4 step 0 makes `to` equal to `campaignVersion` a no-op adoption, and S130.3 says it returns the state unchanged. Neither says whether it emits `core.content.adopted`.
Chosen: `adoptContent` returns `{ adopted: true, state }` with the same object, appends no entry and emits no event. Nothing moved, so there is nothing for an operator to read.
Rejected: **Emitting `core.content.adopted` with equal versions.** A channel that offers the current version on every command would flood the event stream with adoptions that did not happen.

### 2026-10-09 — S130: a `formatVersion: 2` state with no epoch entry is refused
Context: C26 says `formatVersion` is 2 *exactly when* the log carries an epoch entry. S130.4 lists the three rejections in the other direction and a version above 2, but not a version-2 state whose log carries no epoch entry.
Chosen: `deserialize` refuses it with `invalid_state`, so the stamp and the log agree both ways and a state that never adopted always serializes as version 1.
Rejected: **Accepting it.** It would be a second encoding of an unepoched game, and C26's byte-identical promise rests on there being one.

### 2026-10-09 — S130: `branchSession` refuses a log that crossed an epoch until S134
Context: once `actionLog` holds epoch entries, `branchSession`'s replay (create on the default epoch, submit each action) would replay a crossed log onto the wrong content. S134 makes branching start on the derived starting version and replay content entries; S130 adds the entries.
Chosen: an interim guard. `branchSession` refuses a source whose log carries any epoch entry with `invalid_state`, writing nothing, the refusal it already gives a `replayCompatible: false` session. S134 replaces the guard.
Rejected: **Replaying a crossed log through `branchSession` now.** That is S134's scope, and doing it here would build one slice inside another. **Leaving it unguarded.** A branch would silently play different content from its source.

### 2026-10-09 — S130: the §14 harness checks a content entry's `from` before adopting it
Context: S130.5 says the harness replays each content entry through `adoptContent`, which must adopt. `adoptContent` takes only the target version, so a fixture whose content entry names a `from` other than the version the replay is on would still adopt, and the log the replay produces would differ from the fixture's.
Chosen: the harness fails a fixture whose content entry's `from` is not the replay's `campaignVersion`, naming both versions, before it calls `adoptContent`. The internal harness also gains `traceFixture`, which returns `serialize()` after creation and after every entry; `runFixture` serializes once, so long-horizon fixtures do not pay for a trace they do not compare.
Rejected: **Trusting `from`.** The fixture would pass while the replayed log disagreed with it, and C21's byte-identical comparison would fail with no message saying why.

### 2026-10-09 — S131: `publish` runs each kind's `validateCampaign`, and an unregistered kind refuses with `unknown_kind`
Context: 16 §4.3 and S131.2 say `publish` re-runs every campaign's `validateCampaign` against `registry.strings`. Neither says what happens to a campaign whose `kindId` names no kind in the archive's `kinds`, which has no `validateCampaign` to run.
Chosen: such a campaign refuses the publication with `unknown_kind`, the error `buildValidatedContentRegistry` gives it. The core-owned Tier 1 checks (`validateCoreOwnedFields`) are not re-run: they ran when the registry was built, and nothing between building and publishing can change them.
Rejected: **Skipping the campaign.** The archive would then serve content that was never validated, which C23 forbids. **Re-running the whole registry build.** `publish` takes a built registry, not its sources, so it has no inputs to rebuild from.

### 2026-10-09 — S131: a campaign's `includes` count toward its digest only when present and non-empty
Context: 16 §3.4 defines content identity as 11 §6's campaign digest "and `includes` when present". 11 §6, and `packVersion`, which implements it, include `includes` only when it is present *and non-empty*.
Chosen: the archive follows 11 §6 exactly, since §3.4 defines its digest as that one. A campaign with `includes: []` digests the same as one with no `includes`.
Rejected: **Digesting an empty list.** Two campaigns that play identically would then have different identities, and §3.4 says it reuses 11 §6's digest rather than defining a second one.

### 2026-10-09 — S131: a successful republish of an older epoch becomes the latest publication
Context: S131.5 makes `latest()` the last publication that succeeded, and S131.3 makes an identical republish a success that adds no epochs. Together, republishing an older registry moves the channel back to it.
Chosen: that is the behaviour. A host rolls back by republishing the registry it wants offered, and the archive records nothing new because nothing new was published. Sessions already on a newer epoch stay there; the channel only answers what a session should move to next.
Rejected: **Ignoring a republish that adds no epochs.** A host would then have no way to roll the channel back without a durable archive of its own.

### 2026-10-09 — S131: a key resolves to the registry it was first published in
Context: a publication stores one frozen registry. A later publication can carry an identical copy of a held key next to new content for other campaigns. 16 §3.4 says one key names one content, but not which publication's registry `resolve` answers for that key.
Chosen: the first. A held key is never rewritten, so what `resolve` returns for a key never changes. That key's campaign and the whole string table are identical by digest in every later copy anyway, so only the *other* campaigns in the returned registry can differ, and the engine reads only the state's own campaign from it.
Rejected: **Repointing the key to the newest copy.** The registry an epoch resolves to would then change under a running session for no content reason, which is the drift C23 exists to rule out.

### 2026-10-09 — S132: story-graph adoption checks a carried variable's `VarType`, not its value against the target's declaration
Context: 03 §8.1 and 16 §5.5 require every variable the state carries that the target declares to have the target's `VarType`. A target can keep the type and still narrow the declaration: an `enum` that drops a member the state holds, or an `int` whose new `min`/`max` excludes the held value.
Chosen: the rule as written. Adoption compares the type only and carries the value through unchanged. An out-of-range `int` clamps on its next write. An `enum` holding a dropped member reads normally in conditions, but a later `copy` from it into another `enum` throws at that transition.
Rejected: **Also refusing a value the target's declaration excludes.** That is a stricter rule than the contract states, and it belongs in a contract amendment rather than an implementation unit. The gap is real enough to revisit: a narrowed `enum` is the one additive-looking change that can still fail a later move.

### 2026-10-09 — S132: a variable neither campaign declares passes through adoption
Context: the last condition of 16 §5.5 refuses a variable "the source declared and the state carries" that the target lacks. A state can also carry a variable that neither the source nor the target declares, which `validateState` tolerates at load as unread.
Chosen: such a variable passes through unchanged, like everything else adoption does not insert. Adoption is not the place to clean up what load already accepted.
Rejected: **Refusing it.** The session would be pinned over a variable nothing reads, and the rule names only source-declared variables.

### 2026-10-09 — S132: the real Bureaucracy campaign's `migrateState` pins every adoption onto an extension that keeps it
Context: S132.4 adopts the Bureaucracy campaign onto a copy of itself extended by one node and one variable. The engine runs the target's `migrateState` before the kind judges (16 §5.4). Bureaucracy's `migrateState` (`migrateV1AdventureState`) migrates from `1.0.0` only and fails for any other `fromVersion`.
Chosen: the S132.4 extension carries no `migrateState`, and a further test pins the real behaviour: the same extension, keeping the real `migrateState`, pins with `migration_failed`. Nothing in the campaign changed. Whether a content `migrateState` should pass through a version it does not migrate is authoring guidance, which this slice leaves out of scope.
Rejected: **Changing `migrateV1AdventureState` to pass other versions through.** That is a campaign change outside this slice. It would also change load-time behaviour, where a save from an unknown version is refused today.

### 2026-10-09 — S133: `createSession` resolves the kind and profile data from the offered epoch, and an unheld offer fails creation
Context: §7 says `createSession` asks the channel once and passes the answer to `createGame(config, version)`. Before content epochs, the store looked up the campaign in the registry to find the kind and its profile data. An offer can name a version the registry does not hold, or one the archive does not hold either.
Chosen: the store resolves the campaign through `engine.content.resolve(campaignId, version)` when the channel offers a version, and through the registry when it does not. An offer naming a version the archive does not hold fails creation with `unknown_campaign`, as `createGame` does. A channel answer that is not a string is read as no offer, like a throw.
Rejected: **Falling back to the registry's version on an unheld offer.** Creation is not adoption, so §7's "never fails a command" rule does not cover it, and a silent fallback would start the player on content the host did not choose.

### 2026-10-09 — S133: the profile fold receives the campaign of the epoch the action resolved on
Context: `submitAction` folds an accepted action's changes into the profile with `Kind.profileData.fold(current, campaign, changes)`. It passed the registry's campaign. Once a session can be on any held version, that campaign can be a different version from the one the action played.
Chosen: the fold receives the campaign of the state's own epoch before adoption, through `engine.content.resolve`, falling back to the registry's campaign only when the archive does not resolve it. The action's messages come from that epoch too.
Rejected: **The adopted epoch's campaign.** The changes being folded were produced against the old one.

### 2026-10-09 — S133: a failed adoption write at `resumeSession` restores the record, and a conflict also evicts it
Context: §7 says a failed adoption-only write at `resumeSession` restores the unadopted state, returns its scene, and the next adoption point offers again. A `concurrent_modification` means another writer committed past the cached record, which `submitAction` handles by evicting it (S122).
Chosen: both failures restore the cached record's blob, `updatedAt` and revision and return the unadopted scene. A conflict also evicts the record, so the next read goes back to persistence. Any other error still propagates. The `core.content.adopted` event has already been emitted when the write fails, because the engine emits it during `adoptContent`, so an event stream can show an adoption that never persisted.
Rejected: **Suppressing the event on a failed write.** The emitter belongs to the engine call, which completed. Withdrawing an emitted event would need a new event or a buffered emitter, which is a contract change for a case the next adoption point already repairs.

### 2026-10-09 — S133: `getStrings` skips an epoch the archive no longer resolves
Context: C27's union resolves every live epoch through `engine.content.resolve`. The reference archive is append-only, but a host-supplied archive may stop holding an epoch.
Chosen: an epoch that does not resolve contributes nothing, and the union of the rest is returned.
Rejected: **Throwing.** `getStrings` is a query, and a missing table for an older epoch should not stop a client from reading the current one. A session on an unresolvable current epoch already fails its other operations.

### 2026-10-09 — S134: a save loads on its own epoch only when its `kindVersion` is the registered kind's
Context: §7's load-path refinement loads a save on its own epoch, unmigrated, when that epoch is still held. A save can also carry an older `kindVersion`, and `Kind.migrateState` runs against the campaign the load resolves.
Chosen: `resolveSaveEnvelope` takes the save's own epoch from `engine.content.resolve` only when the save's `kindVersion` equals the registered kind's. Any other save, including one whose epoch is held but whose kind shape moved, takes §10.2's path onto the registry's version. `resolveSaveEnvelope` takes the resolver as an optional fourth argument, so a caller without an archive keeps the registry-only behaviour.
Rejected: **Resolving the held epoch and then migrating only the kind state.** It is a third load path, a kind migration against an older campaign than the one it was written for. The registry path already covers the case at the cost of `replayCompatible`.

### 2026-10-09 — S134: the envelope's `campaignVersion` must equal the embedded state's
Context: the checksum covers `state` and `replayCompatible`, not the wrapper fields, which is why `kindId` and `campaignId` are cross-checked against the state. Once a save is resolved and migrated from the wrapper's `campaignVersion`, an edited wrapper version would migrate content the state never ran, or skip a migration it needs.
Chosen: a wrapper `campaignVersion` that differs from `state.campaignVersion` is `invalid_state`, alongside the existing id checks. `saveGame` stamps the version of the epoch the state is on, through `engine.content.resolve`, so the two always agree for saves this engine writes.
Rejected: **Reading the version from the state alone.** It would leave the wrapper field unchecked while every other wrapper field is checked.

### 2026-10-09 — S134: a migration entry's `from` is the state's `campaignVersion`
Context: §3.5 appends `{ seq, system: "migration", from, to }` when a migration changes `campaignVersion` on a log that carries an epoch entry.
Chosen: `from` is the embedded state's `campaignVersion`, which the cross-check above makes equal to the wrapper's, and `to` is the registry campaign's version. The entry is appended after the kind judges the migrated state, so a refused migration appends nothing.
Rejected: none considered.

### 2026-10-09 — S134: `branchSession` checks every version the replay stands on before it creates anything
Context: §7's failure table gives `branchSession` `unknown_campaign` when its starting version or a retained adoption's version no longer resolves, and requires nothing written. Replaying until the missing epoch is reached would find it late, and `adoptContent` reports an unheld target as a refusal, which is `invalid_state`.
Chosen: before the branch's session id is minted, the store resolves the starting version and every retained content entry's `to` through `engine.content.resolve`, requiring the resolved campaign's version to equal the name, as the kernel does. Any miss is `unknown_campaign`. A recorded adoption that then refuses is `invalid_state`. A log carrying a migration entry is `invalid_state` before either check, read from the log rather than only from the record's `replayCompatible`.
Rejected: **Letting the replay fail where it fails.** It would report a withdrawn epoch as `invalid_state`, and the code is the only thing a client can act on.

### 2026-10-09 — S134: two store tests written before S134 are superseded, not kept
Context: S130 added a test that `branchSession` refuses a crossed log with `invalid_state`, and W99 a test that a store whose registry was mutated after creation refuses with `unknown_campaign`.
Chosen: both are removed. The first asserted the interim refusal S134 retires. The second relied on the store's own registry deciding a branch, which no longer happens: the engine's archive decides, and S134.4's tests cover a starting version or adopted version that is no longer held.
Rejected: **Rewriting the second against a mutated registry.** The engine snapshots what it holds, so mutating the store's registry no longer reaches a branch, and the test would assert nothing.

### 2026-10-09 — S135: withdrawal is read from the registry, every named version from the archive
Context: 07 §6 widens `campaign_version_missing` to any version a fixture names, the starting `campaignVersion` and each adoption's. `campaign_withdrawn` still means the id is gone, and a `ResolutionArchive` resolves `(id, version)` pairs but cannot enumerate ids.
Chosen: the runner's pre-check reports `campaign_withdrawn` when the runner context's registry lacks the id. Otherwise every named version must resolve through `engine.content.resolve`, to a campaign carrying that exact version, as the kernel's own epoch resolution requires. Any miss is `campaign_version_missing`, before `createGame` runs.
Rejected: **Deciding withdrawal from the archive.** It would need an enumeration the archive does not offer, or a probe of some version, and either would put a second definition of "the id is gone" beside the registry's.

### 2026-10-09 — S135: an adoption naming the version the game is already on is a malformed fixture
Context: `adoptContent`'s step 0 returns the state unchanged, with no log entry, when the target is the version the game is on. An `AdoptionDecision` for it would have no `seq`, and would read as accepted although nothing happened.
Chosen: the runner throws on such a submission, as it already throws on a missing seed or a `createGame` rejection. Capture records only adoptions that happened (16 §5.6), so the shape cannot arise from a recorded session.
Rejected: **Recording it as accepted with `seq: null`.** `seq: null` means refused everywhere else in `Outcome`, and the fixture would stay silently wrong.

### 2026-10-09 — S135: the replay types and helpers ship on `/authoring`, not `src/index.ts`
Context: the slice's *Touches* names `src/index.ts`. The replay types were already exported from the `/authoring` subpath (20-contract §19), and the new `ActionSubmission`, `AdoptionSubmission`, `ActionDecision` and `AdoptionDecision` belong beside them.
Chosen: `src/authoring.ts` exports the four new types beside `Submission`, `Decision` and `Outcome`. `src/index.ts` is unchanged.
Rejected: **Exporting them from the package root.** It would split one family across two entry points, against §19.

### 2026-10-09 — S135: corpus suites that play a fixture directly read its actions through `actionSubmissions`
Context: several suites and `scripts/capture-save-fixtures.ts` play a fixture's submissions through `submitAction` or a client, without the runner. A `Submission` can now be an adoption, which those paths cannot replay.
Chosen: `replay-corpus.ts` exports `actionSubmissions(fixture)`, which returns the action submissions and throws on an adoption, and `isAdoption`. The direct-play suites use the first, so a crossing fixture in their prefix fails loudly. `reasonCompletenessGuard` skips adoptions, since an adoption is not play (C24). `statesThatFailToDeserialize` creates the game on the fixture's `campaignVersion` and adopts through `engine.adoptContent`.
Rejected: **Filtering adoptions out silently everywhere.** A suite would then replay a crossing fixture as if it never crossed, and compare against an outcome it cannot reach.

### 2026-10-09 — S135: the corpus's crossing fixture adopts an epoch derived in the test, with its own `migrateState`
Context: S135.4 needs a corpus fixture that crosses an epoch, run against an archive holding both. Bureaucracy ships one epoch, 2.0.0. Adoption runs the *target* campaign's `migrateState` from the source version, and the shipped one migrates only from 1.0.0, so an epoch that inherited it would be refused with `migration_failed`.
Chosen: `bureaucracy-epoch-crossing` starts on 2.0.0, plays `wait`, adopts 2.1.0, then plays `registry_route_listen`. The bureaucracy replay suite derives 2.1.0 from the built campaign by adding one int variable, purely additive, with a `migrateState` that passes a 2.0.0 state through unchanged and delegates any other version to the shipped one. It publishes 2.1.0 into the engine's archive; the registry, and so every other fixture's start, stays 2.0.0.
Rejected: **Shipping a 2.1.0 bureaucracy.** It would change content to test the oracle. **Clearing `migrateState` on the derived epoch.** It would drop the 1.0.0 save path the shipped campaign carries.

### 2026-10-08 — `getStrings` returns the union of a session's live epochs, newest winning per key (red-team F3)
Context: red-team F3 (`design/redteam/2026-10-08-10-design.md`, STRUCTURAL). A client calls `getScene` on `e1`, and then another client's `resumeSession` adopts `e2`, which renamed a label key. The first client's `getStrings` then returned only the `e2` table, so its scene carried a key it could not resolve. Neither `Scene` nor `StringTable` carries an epoch, so the client could not detect this. The race is between completed calls, so the session lock cannot close it.
Chosen: `getStrings(sessionId)` returns the union of the string tables of the session's live epochs. Those are the starting version, or the last migration entry's `to`, and every content entry's `to` after it. Each key resolves from the most recent of those epochs that defines it. New invariant C27: a session's table never loses a key, so any key in any result the store returned for a session resolves in every later `getStrings`. A client whose cached table lacks a key fetches the table again. The union also covers a `submitAction` that adopts after commit, whose messages come from the old epoch while its scene comes from the new one. Accepted residual: a key both epochs define resolves to the newer wording, even on an older scene. No type, signature or MCP schema changes, and the union spans only epochs the log already names, which retention already keeps. The design is `16-content-epochs.md` §5.7 and Clients §2; the contract is `20-contract.md` C27 and §7.
Rejected: **A `campaignVersion` on `Scene` plus `getStrings(sessionId, campaignVersion?)`.** It is exact, but it adds a field to `Scene`, a parameter to a store operation and its MCP tool, and still leaves two epochs in one `SessionActionResult` when `submitAction` adopts after commit. **Current epoch only, as Revision 1 had it.** That rule is the defect.
Reversibility: before build, one pull request. After build, the self-describing alternative stays available as an additive change. Narrowing the union back would break C27 for clients that rely on it.

### 2026-10-15 — A campaign migration accepts every predecessor it can reach, and the adventure campaigns' accepts its own version
Context: align on #596. Adoption runs the *target* campaign's `migrateState` from the state's version (16 §5.4 step 5), so a content epoch that keeps its predecessor's migration is called with a version that migration has nothing to re-address. `migrateV1AdventureState` accepted `1.0.0` only, so every additive epoch over Bureaucracy pinned with `migration_failed` unless its author replaced the function. S132 recorded this as pinned behaviour and left the authoring rule out of scope. S135 worked around it with a wrapper in the replay suite.
Chosen: rule and code together. 04 §10.2 and 16 §5.4 now say that a campaign migration accepts every predecessor it can reach, not only those it re-addresses. `migrateV1AdventureState` accepts `2.0.0` and moves no id and re-derives no route. Any other version still fails. The S132 test that pinned `migration_failed` now expects adoption, and the S135 replay epoch inherits the shipped `migrateState` with no wrapper. Load changes with it: a `2.0.0` save now resolves under a later epoch that keeps this migration.
Rejected: **An engine-side skip of the migration for a predecessor.** Versions are opaque and carry no order (16 §8), so the engine cannot tell a predecessor from an unrelated version. **The rule alone, with no code change.** The one shipped migration would then break it.
Supersedes: the S132 entry *the real Bureaucracy campaign's `migrateState` pins every adoption onto an extension that keeps it*, in its rejection of changing `migrateV1AdventureState`.

### 2026-10-15 — Story-graph adoption refuses a carried value the target's declaration excludes
Context: align on #596. Under the S132 rule, adoption compared a carried variable's `VarType` only. A target that kept the type but narrowed the declaration therefore adopted a state its own validation of content values would reject. An `enum` that dropped a held member broke a later `copy` into another `enum`, which throws at that transition.
Chosen: a carried variable must hold a value the target's declaration admits. That means its `VarType`; for an `enum`, one of its `values`; and for an `int`, a value within its `min`/`max`. A narrowed `enum` and a narrowed `int` are both refused with `content_incompatible`, so one rule covers both. An author who narrows a declaration writes a `migrateState` that moves the excluded values. 20-contract §10.2 and 16 §5.5 carry the rule. No committed fixture crosses a narrowing edit, so no fixture changes.
Rejected: **Refusing only the narrowed `enum`.** That makes two rules where one suffices, and leaves an out-of-range `int` to clamp silently on its next write. **Keeping the type-only rule.** The `copy` failure surfaces later, at a transition far from its cause.
Supersedes: the S132 entry *story-graph adoption checks a carried variable's `VarType`, not its value against the target's declaration*.

### 2026-10-15 — The long-horizon deserialize test states its timeout
Context: align on #596. `the replay corpus deserializes (S126)` in `src/engine/src/campaigns/long-horizon.replay.test.ts` inherited vitest's 5 s default, with no explicit timeout and no vitest config. The win run takes about 2 s alone, and it timed out under full-suite load during S134.
Chosen: an explicit `{ timeout: 30_000 }` on that `it.for`. A temporary `100` made both cases time out, which confirmed vitest applies the option.
Rejected: **A suite-wide timeout in a new vitest config.** It would lengthen every test's failure detection to fix one. **Recording it as a lesson only.** That leaves a load-dependent red run for the next person to diagnose.

### 2026-10-15 — The design check's slash-command false positives are the kit's to fix
Context: align on #596. The kit's `test-design.ts` reports 13 `UnknownCommand` findings here, and 12 of them are not commands. In 5, a closing backtick followed by `/word` is read as an opening code span (`` `auto`/choice ``). The other 7 are the package subpath `` `/authoring` ``. The kit's #467 fixed HTTP routes and MCP methods but neither of these classes. The thirteenth finding, a stale `` `/slice` `` naming a retired kit command in the simulation kind's §7.11, was real and was fixed here as a transcription.
Chosen: no repository change for the 12. They are reported as [The-Running-Dev/SubZeroDev.AgentKit#468](https://github.com/The-Running-Dev/SubZeroDev.AgentKit/issues/468), and this entry exists so that the next `/agentkit:align` does not judge them again.
Rejected: **Rewording the design prose to dodge the pattern.** That bends correct prose around a checker defect, and every repository that writes `` `a`/b `` would have to do the same.

### 2026-10-16 — Capture refuses every `replayCompatible: false` session, not only a log with a migration entry
Context: the content-epochs red-team revision left 08 §2 refusing a session whose log carries a migration entry, and nothing in 08 checking `replayCompatible`. A session migrated before it ever adopted, or in kind shape only, carries no entry (16 §3.5), so capture would have accepted it.
Chosen: 08 §2 refuses a session whose record says `replayCompatible: false`, the same test `branchSession` applies (04 §7.4). The migration-entry refusal stays as the case of it readable from the log. Capture is unbuilt, so no code changes.
Rejected: **Refusing on the log alone.** A log with no epoch entry cannot show a migration, which is the gap. **Capturing a migrated session from its post-migration state.** A fixture is `{ config, submissions }` replayed from creation (07 §2), so it has no way to start from a migrated state.

### 2026-10-17 — A branch replays its source's recorded initialization, and no read sees an uncommitted write
Context: the 2026-10-17 repository review (P1, two findings). First, `branchSession` called `createGame` with `{ campaignId, seed }` only, so a session seeded from a profile's `kindProfileData` branched as an anonymous game and diverged from its prefix at the first state. §7.1 had said only that a branch does not re-seed. Second, `submitAction` and an adopting `resumeSession` changed the cached record before the write resolved. A lock-free read, or a branch snapshot, taken in that window could return a state persistence then refused.
Chosen: `StoredSessionRecord` and `StoredSaveRecord` gain `initialization?: SessionInitialization`, holding an owned copy of the `kindProfileData` given to `createSession`, and `{}` when there was none. It round-trips through save and load, and a branch inherits it. A missing wrapper means the record predates the field. Such a source branches with `{}` only where no profile could have seeded it, meaning it has no `profileId` or its kind declares no `profileData`. Otherwise it raises `invalid_state` before writing anything. The field is outside `GameState`, so `serialize()`, `GameState.formatVersion` and every golden and replay fixture are unchanged. For the second finding, the store builds the next record separately and applies it to the cache only after the write resolves. `branchSession` takes its source snapshot on the source's session lock. The contract is 20-contract §7.1, §7.2 and §7.4 with a new error row and B4, and `SessionInitialization` is a package-root export. Adventures' Postgres adapter needs a matching column.
Rejected: **Re-reading the profile at branch time.** The profile has moved on, so the branch would be seeded from data its source never saw. **Treating a missing `kindProfileData` as "none" with no wrapper.** That cannot tell an anonymous game from a legacy profiled one. **Putting the value in `GameState`.** It would change `serialize()`, bump `formatVersion` and rebaseline every fixture, to carry host input the engine never reads after `initialState`. **Restoring the cached record on failure, as before.** The window before the restore is the defect.
Capture follows the same rule: 08 §2 now takes a fixture's `config.kindProfileData` from the record's `initialization`, and refuses a legacy record where `branchSession` would. Capture is unbuilt, so no capture code changes.

### 2026-10-17 — The canonical path search gets a neighbour index and a binary heap, and returns the same path
Context: the 2026-10-17 repository review measured one corner-to-corner search on an empty 64×64 grid at about 4.6 s. `canonicalPathWithCost` sorted the whole open list on every expansion and scanned every edge in the map for each expanded cell. The owner approved a slice that changes no output.
Chosen: allowed edges are grouped by `from` once per call, each group stable-sorted by destination row-major, and the open list is a binary min-heap ordered by `g`, then position row-major (20-contract §9.3). Entries the comparator calls equal have the same position and cost, so the heap pops what the full sort did. `src/engine/src/kinds/world-graph/spatial.equivalence.test.ts` keeps the old search as an oracle and compares the two on hand-built cases and 400 seeded maps, half of them with shuffled edges. Measured on the same machine and Node version, before → after, median of 5–51 runs: 8×8 0.51 → 0.09 ms, 16×16 8.26 → 0.26 ms, 32×32 70.4 → 1.13 ms, 64×64 1146 → 4.65 ms. No golden or replay fixture changes.
Kept: the per-group sort. The equivalence test cannot detect its removal, because §9.3's ordered pops and row-major parent rule make the result independent of edge order. It stays because §9.3 states the ordering, and it is cheap.
Rejected: **A heuristic.** It needs a contract amendment, and the earlier prescription is not admissible on an explicit topology (register, *Found by the 2026-10-17 repository review*). **Index reuse across calls.** It needs invalidation that also tracks buildings and construction sites, before any benchmark shows it matters.

### 2026-10-25 — The next package candidate is `0.12.0`, cut fresh; `0.11.0` is a superseded candidate that was never published
Context: the 2026-10-17 repository review. `RELEASE.md` authorizes `0.11.0` at candidate `2b525d3` (2026-09-12), archive `sha256:53d5c178…`, and its §8 still reads as ready. Since then 116 commits have landed on `main`, W109–W113 among them ([#478](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/478), [#479](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/479), [#481](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/481), [#490](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/490), [#491](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/491)) — the units `RELEASE.md` §10 fenced out, saying that if one landed first "the whole matrix reruns against a new candidate." Nothing was published from that candidate: there is no `v0.11.0` tag locally or on the remote, no GitHub release, and the registry carries `0.4.0`, `0.5.0` and `0.8.0` only. CI on current `main` packs a different archive (`b1c4dddb…`). Separately, the W108 record's Adventures row ran `npm test` with no `DATABASE_URL` recorded, so Adventures' 15 database-gated test files — the Postgres session adapter and its compare-and-swap, the rebuild test, and authoritative offline replay — may all have skipped.
Chosen: three decisions, each signed off separately.
1. **The version is `0.12.0`.** `0.11.0` stays recorded as a qualified, superseded, never-published candidate bound to `53d5c178…`, and the version is never reused. W109–W113 ship in `0.12.0`, the release §10 already assigned them to. `src/engine/package.json` stays `0.11.0` until the candidate commit bumps it, because the bump is part of cutting the candidate, not of deciding it.
2. **The candidate is cut after [#602](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/602), [#603](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/603), [#604](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/604) and [#606](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/606) merge.** Each changes the archive — `dist/` or `src/engine/README.md` — and #602 is the committed-state correctness fix the review names. One candidate, one matrix run.
3. **Adventures' host evidence is a submodule-bump pull request in SubZeroDev.Adventures** pinning the exact candidate SHA, with its CI running against its own `postgres:17` service. The `0.12.0` record must show zero database-gated skips; the Postgres adapter, rebuild and compare-and-swap suites and authoritative offline replay passing; a replay through an offline runtime retained from before the bump; and the engine SHA, archive digest, Adventures commit, content snapshot digest and CI run URL, all bound together. The W108 Adventures row is not evidence of host composition.
Rejected: **Publishing `2b525d3` as `0.11.0`.** It is not today's tree, and every consumer is already ahead of it. **Requalifying the current tree as `0.11.0`.** That is valid semver, since `0.11.0` was never published, but `RELEASE.md`, the W108 record and this register already define `0.11.0` by the `53d5c178…` digest, and two artifacts under one version is the ambiguity a digest identity exists to rule out. **Cutting after #602 only.** That needs a second scope fence over three ready pull requests, or a second matrix run. **A local Adventures run against a throwaway database**, as W108's Platform row did. The evidence would then be a claim in a JSON file rather than a linkable CI run, and the skip count only as good as its report.
Reversibility: cheap until the candidate is cut — a version number and a merge order. After the cut, changing either means a new candidate and a full rerun, which §10 already requires.

### 2026-10-27 — `digestManifestResolution` identifies the verified content set, and 0.12.0 ships it as a recorded break
Context: the `0.12.0` companion sweep. GameOfLife's `scripts/export-content.ts` stopped typechecking against the candidate. Tracing it found that [#528](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/528) (2026-10-01), which was described as a dependency move onto `subzerodev-data-json`, also changed `digestManifestResolution` in three ways. First, its input changed from `readonly PackRef[]` to `readonly PortableManifestEntry[]`. Second, its recipe changed from the ordered `{id, version}` list to the ordered `{id, version, digest}` list, so every published manifest's `resolution` changes for the same content. Third, it became a package-root export, while 20-contract still said it was public only through `/authoring`. No entry here recorded any of the three, and the dependency change means a consumer pinning the engine by path must refresh its lockfile.
Chosen: keep #528's semantics and record them. The value now identifies a set whose files were each verified against their entry digest, so two manifests that agree on `{id, version}` but differ in bytes no longer share a `resolution`. A runtime host that fetched and verified content needs that identity, which is why the helper is on the root. File paths stay excluded as transport details. 20-contract's portable-format paragraph is amended to match. `RELEASE.md` names it as the third `0.12.0` break, for authoring pipelines that call the helper and for any reader comparing published `resolution` values. GameOfLife's re-export is a follow-up in that repository.
Rejected: **Restoring the `{id, version}` recipe and the `/authoring`-only export.** It changes `src/engine`, so it needs a new candidate and a full rerun of the matrix and Adventures' evidence pull request. It also brings back the defect the new recipe closes, where a digest-only edit kept the same set identity. Reversing this later is a further breaking change.
Reversibility: the helper is published from `0.12.0` onward. After that, changing the recipe again moves every `resolution` value a second time.

### 2026-10-28 — `forget` is on `SessionLayer`, a host type `createSessionLayer` returns, not on `SessionStore`
Context: plan 54, D3. A host that retires an epoch has to drop any cached session pinned to it without writing that session, or the cache keeps serving content the archive no longer resolves. The plan specified this as `SessionStore.forget(sessionId)`. `SessionStore` is the client surface, though, and 09 §4 keeps it one-to-one with the MCP tools: thirteen operations, thirteen tools. The ServiceContract package gates on the same set.
Chosen: `createSessionLayer` returns `SessionLayer extends SessionStore { forget }` (`10-design.md` 06 §4, `20-contract.md` §7). `forget` waits for any command that holds the session and any persistence read in flight, then drops the cached record without a write. `SessionStore`, the coverage checklist and the ServiceContract gate are unchanged. Eviction belongs to the host that owns persistence, which is the code that holds the `SessionLayer`. A client given only the `SessionStore` cannot reach `forget`.
Rejected: **`forget` on `SessionStore`, as planned.** It adds a fourteenth operation with no MCP tool, which breaks the one-to-one rule 09 §4 exists to keep, and it moves the ServiceContract gate for an operation no client should call. **A fourteenth MCP tool to restore the mapping.** That would hand cache eviction, a host concern, to every agent client. **A separate eviction object beside the store.** It would need its own access to the store's lock and cache, which is the internal state `createSessionLayer` already composes.
Reversibility: cheap before the code PR merges, since only the contract names it. After that, `SessionLayer` is a package-root type. Folding `forget` into `SessionStore` later is additive for callers but still moves the checklist and the gate.

### 2026-10-29 — Epoch identity's code: the choices C28 left to the implementation
Context: plan 54, step 1. 20-contract §4 and 10-design 16 §3.4 fix the stored form, its digest and `restore`'s three outcomes. Below that level the code made eleven choices. Each is tested, and each is recorded here so that a later reader does not take it for an accident.
Chosen:
- **Integrity failures reuse base codes.** The outcome is `integrity_failure`, and the codes under it already say what went wrong. A digest mismatch is `invalid_state` with `details.reason: "digest_mismatch"`. A key reserved at publication is `protected_string_key`. A held version under another digest is `content_version_conflict`.
- **`publication.reservedKeys` is the whole running catalog, sorted.** Publish refuses any authored key the catalog owns, so the intersection with what the epoch authored is always empty and would record nothing. The `core.reason.` prefix is checked by rule on both sides, not listed.
- **Restore's table is the catalog, then the authored strings.** Authored text wins its own key, and the engine's text answers under an alias (C29). **Publish's frozen table is the authored strings, then the catalog.** That order cannot matter while publish refuses reserved keys first; it fixes which side wins if that guard ever moves.
- **A restored epoch's registry holds its one campaign.** There is nothing to compose it with, and 16 §3.4 resolves by campaign version.
- **`~` is refused at publish only.** An epoch stored before the rule existed may carry one, and C29's `~n~k` form steps around it.
- **An unknown kind at restore is `unsupported`, not an integrity failure.** The bytes are intact, but this engine cannot run them, so `rejectedBy.kindVersion` is `""`.
- **Reserved-key and `~` refusals short-circuit publish** before `validateCampaign`. A kind never validates against a table where an authored key shadows its own message.
- **`content_provenance_missing` is reported once per campaign**, with `path` set to the campaign id.
- **`protected_string_key` takes `path` = the key**, with `campaignId` and `reason` in `details`.
- **An empty `includes` is not hashed**, so `[]` and an absent field give the same digest.
Rejected: **A code per integrity cause.** The host does the same thing for all three, which is to fail the boot, and `details` already separates them. **Recording only the keys an epoch touched as `reservedKeys`.** That set is empty by construction, so restore could never detect a historical collision.
Reversibility: free until a host persists a stored epoch. After that, `reservedKeys` and the digest recipe are on disk, and changing either means migrating stored epochs.

### 2026-10-29 — Response aliases' code: one authored carrier, an archive-wide scope, alert families by owner
Context: plan 54, step 1 (C29). 20-contract §7 fixes the alias form, the ownership table and the rule that no alias reaches state. The code made the choices below. Two of them were the owner's, marked as such.
Chosen:
- **Only story-graph's `requirementFailKey` needs an owner carrier.** It is the one field §7 marks "per value". Every other field has a single owner, so the kind either calls `ctx.engineRef` or does not. The carrier is a module-private `WeakSet` in `src/engine/src/core/kernel/aliases.ts`, and it never reaches a public type or `serialize()`.
- **The scope is archive-wide.** It covers every authored key of every held epoch, read per call. A restore that brings in a colliding key re-aliases every session at once, including those started before it. If the archive reports no keys, the scope falls back to the construction registry's provenance. If that is incomplete, it falls back to the registry's strings minus the catalog. That last level cannot see an authored key equal to an engine key, which is accepted: a registry built without provenance cannot be published (C28) either.
- **The catalog is shared.** `runningCatalog` builds the archive's reserved keys and the alias candidates, so the two cannot drift apart. `engineRef` aliases only a catalog key, in either mode.
- **No aliasing on `listCampaigns` or `StateChange` values.** The first carries authored title keys only. The second is a diff of state, and an alias in it would contradict the state it describes.
- **The in-memory store falls back to the identity map**, as does any store given an engine `createEngine` did not return. `createSessionLayer` refuses such an engine instead (06 §4).
- **Under `"all"`, `getStrings` omits bare engine keys**, because every engine key answers under its alias.
- **World-graph presentation keys join the catalog** (owner). `world-graph.action.*` and `world-graph.scene.*` become reserved and alias like any engine key.
- **Alert keys alias by family** (owner; §7 amended). `building_broken` and `scenario_resolved` carry `world-graph.alert.*` engine keys. An `incident_active` alert's keys come from content and stay as authored.
- **Kind-dependent C29 tests live outside `core/`.** The dependency-arrow lint bars a core test from importing a kind, so they sit in `src/engine/src/kinds/story-graph/aliases.test.ts` and `src/engine/src/campaigns/aliasCatalogGuard.test.ts`.
- **The collision sweep found nothing to correct.** The engine's 12 campaigns against its 222 catalog keys, and Adventures' 11 string tables (1,957 keys at `origin/main` `9676271`), gave 0 collisions and 0 keys containing `~`. Under the default `"colliding"` mode, no shipped response changes.
Rejected: **Aliasing every engine key by default.** It changes every response for content that collides with nothing, and the determinism fixture proves `"all"` changes no serialized byte only because aliases are presentation. **A per-response scope.** Two sessions would answer the same engine key differently, depending on which epochs they hold. **All alert keys authored**, which leaves the engine's text unreachable once content shadows it. **All alert keys engine-owned**, which would alias an incident's content key that happens to equal an engine key.
Reversibility: cheap. Aliases are presentation, so changing the scope or the families changes responses but no stored byte.

### 2026-10-30 — `building_completed` stays registered although every producer records it invisible
Context: `/agentkit:align` after plan 54. 20-contract §11 says a reason recorded only with `visible: false` is left out of the world-graph registry, and names five such reasons. `building_completed` is recorded only with `visible: false` too, yet `src/engine/src/kinds/world-graph/reasons.ts` registers it.
Chosen: the contract lists it as the one exception the other way. An invisible reason may be registered; a visible one must be. §11 now says so, and the registry comment names the reason.
Rejected: **Unregistering it.** That matches the rule today, but if a producer were later flipped to `visible: true` the reason would reach a client unregistered, which is the defect §11's rule exists to prevent.
Reversibility: free. Registration changes no state byte and no response.

### 2026-10-30 — A legacy authored key containing `~` restores with no warning
Context: `/agentkit:align` after plan 54. `10-design.md`'s failure-modes table listed "a legacy `~` key" among `restore`'s `historical_string_collision` causes. 20-contract §4 and the code warn only for a key reserved at publication; a `~` key is restored silently.
Chosen: the design row changes to match. No engine key contains `~`, so a legacy `~` key collides with nothing, and C29 steps an alias around it with the next free `~n~k`. The table gives it its own row.
Rejected: **Warning in code.** It needs a new warning shape and a contract amendment for a key that shadows nothing a client could lose.
Reversibility: free. Adding the warning later is additive to `restore`'s result.

### 2026-10-30 — `createInMemorySessionStore` refuses an unlinked engine, like `createSessionLayer`
Context: `/agentkit:align` after plan 54. 10-design 06 §4 said `createSessionLayer` throws for an `Engine` that `createEngine` or `withEmitter` did not return. `createInMemorySessionStore` instead fell back to the identity alias map (2026-10-29, *Response aliases' code*), so a wrapped engine answered unaliased even when a restored epoch made a key collide.
Chosen: both composition roots throw a `TypeError` naming 06 §4. This supersedes the 2026-10-29 entry's in-memory fallback. The design says both roots throw, and a test in `src/engine/src/core/kernel/aliases.test.ts` covers the in-memory root.
Rejected: **Exempting the in-memory store.** A restored collision would then answer silently unaliased there, which is the failure C29 exists to prevent, and only on the default host.
Reversibility: a 0.x behaviour change for a caller that passes a spread or proxied `Engine` to `createInMemorySessionStore`. No in-repository caller does. Restoring the fallback later is additive.

### 2026-11-01 — Session capture: acceptance is declaration
Context: `/agentkit:design` for session capture, the first *Carried Forward* item in `30-slices.md`. 08 §3.2 kept only the parameters a kind declares, but no kind declared its parameters anywhere the core could read. Capture reads the stored log, and a rejected action is never logged (04 §4), so a fixture holds only accepted actions. 04 §3 already forbade a kind from silently ignoring an undocumented parameter.
Chosen: **the kind's contract is the declaration, and `advance` enforces it.** Every kind rejects a `params` key its action table does not declare for that `actionId`, with its own `unexpected_params`, before it reads any value (04 §3). Every logged action therefore carries only declared keys, and capture copies params verbatim and filters nothing (08 §3.2). `10-simulation-kind` §4 now enumerates `plan.add`'s keys per `actionType`, and both `simulation` §10 and `world-graph` §11 list `unexpected_params` as specified but not yet produced. The rule covers keys, not values: value review stays per kind (08 §9). `simulation`'s `plan.add` stores `targetId` and `choiceId` unchecked until `end_week`, so capturing that kind waits on its value review.
Rejected: **A declared-parameter member on `Kind`.** It is a second copy of each kind's validator, which is the objection 12 §7 makes to `validateCommand`. Removing a published interface member later would be a contract break. **Filtering params at capture.** Dropping a key the kind read changes the outcome, so the fixture would not replay the session it came from. **Refusing to capture any params.** It would make every `simulation` and `world-graph` fixture unreplayable. **A shared `core.reason.unexpected_params`.** Per-kind codes match how every other rejection is registered; promoting them to one core code later is cheap.
Code drift, for the plan: `world-graph` ignores extra keys, and `simulation`'s `plan.add` copies them into `GameAction.parameters`, which is serialized kind state. Making both reject is plan work, and it carries a compatibility question: a stored log whose actions already carry an extra key would be rejected on replay, so the plan owes a kind-version or migration note.
Reversibility: cheap while no code dispatches the new codes. Once it does, relaxing the rule is additive; tightening it again is not.

### 2026-11-01 — S136: no `kindVersion` bump for simulation's undeclared-key refusal
Context: S136.7. The 2026-11-01 *acceptance is declaration* entry left the plan owing a kind-version or migration note. A stored log that already carries an undeclared key fails replay once `advance` refuses it.
Chosen: `simulation` stays `1.1.0`, with no migration. The rule changes `advance`, not state shape. It reaches only a log that already carries an undeclared key, and nothing committed does. The replay fixtures replay unchanged, and the committed `simulation-active` save loads and re-runs whole. `branchSession` now refuses such a log with `invalid_state` and writes nothing, the same way it refuses a recorded adoption the kind now declines. Before this, it threw a plain `Error`. A test in `src/engine/scripts/capture-save-fixtures.test.ts` covers both sides.
Rejected: **Bumping to `1.2.0` with a migration that strips the stray keys.** Removing a key the old resolver may have read changes the outcome, so the migrated log would not replay the session it came from. **Bumping without a migration.** It marks every existing save as needing migration, when none can need one.
Reversibility: cheap. A bump can still be added if a host turns up a stored log with a stray key.

### 2026-11-01 — S136–S137: the contract rows go in the align pull request, not the slice pull requests
Context: S136.5, S136.8 and S137.4 each finish with a `20-contract.md` row: 10 §10 and 12 §11 changed to dispatched, and a 04 §7.4 row for `branchSession`'s new refusal. A slice pull request touches `design/` only for its own Status line and this file.
Chosen: each slice pull request lists those rows under *Differs from design*. The `/agentkit:align` pull request that follows S137 makes all three edits together.
Rejected: **Editing `20-contract.md` in each slice pull request.** It breaks the convention every recent slice has kept, and spreads one reconciliation across two reviews.
Reversibility: free. Only the order of landing changes.

### 2026-11-01 — S137: no `kindVersion` bump for world-graph's undeclared-key refusal
Context: S137.6, the `world-graph` half of the S136 entry above.
Chosen: `world-graph` stays `1.0.0`, with no migration, for the same reason `simulation` does. The refusal changes `advance`, not state shape. Before S137 the reducers ignored an extra key, so no recorded outcome depended on one. The `world-graph-mvp-` fixtures replay unchanged, and the committed `world-graph-active` save loads and re-runs whole. A stored log that does carry a stray key is refused by `branchSession` with `invalid_state`, as S136 made it. The check runs after `session_ended` and before the action switch, so an action id 12 §6 does not name still answers `unknown_action`.
Rejected: the same two bumps the S136 entry rejects, for the same reasons.
Reversibility: cheap. A bump can still be added if a host turns up a stored log with a stray key.

### 2026-11-01 — Session capture: simulation checks an id when it is planned, not when it resolves
Context: `/agentkit:design` for capture's two remaining blockers. The first is 08 §9's value review. `simulation`'s `plan.add` stored `targetId` and `choiceId` without checking them, and `end_week`'s resolvers checked them only when the plan resolved. Until then, any string a caller sent sat in the plan and the log, and a capture would have kept it.
Chosen: **an issued-id check in `plan.add`.** A `targetId` must be in its `actionType`'s domain (10 §4). The domain is a content id, an instance in the state, or the id of an instance that an earlier entry still in the pending plan will create. A `choiceId` must be in the named response's `availableChoiceIds`. A miss is refused with the new `unknown_target` (10 §10). That check runs last, so no input that is already rejected changes code. The check asks only whether the id was *issued*. Affordability, requirements, active enrollment and plan order all stay with `end_week`. Numbers and booleans are outside the review. No `kindVersion` bump: the check narrows `advance` and not state shape, and a stored log holding an unissued id is refused on replay with `invalid_state` (04 §7.4), as S136 established.
Rejected: **A shape-only check** (a well-formed id, no lookup). `"x-" + anything` passes, so caller text still reaches the log. **Checking values at capture or promotion through a `Kind` member.** That is a second copy of each resolver's lookup — the objection 12 §7 makes to `validateCommand`. It also leaves the text in the live log and only hides it from the fixture.
Reversibility: cheap until the code dispatches `unknown_target`. Relaxing the check afterwards is additive; tightening it again is not.

### 2026-11-01 — Session capture: a type with no target declares no `targetId`
Context: found while writing the entry above. 10 §4 declared an optional `targetId` on every `actionType`, but twelve resolvers never read it: `work`, `work_overtime`, `search_for_work`, `negotiate_job_terms`, `eat`, `rest`, `exercise`, `pay_bills`, `borrow_money`, `repay_debt`, `deposit_savings`, `invest`. An issued-id check on those types has an empty domain, so the key was free text that the kind declared and then ignored, which 04 §3 forbids.
Chosen: those twelve types no longer declare `targetId`, so sending it is `unexpected_params`. This follows from the issued-id decision above rather than opening a new fork. No committed fixture or save carries `targetId` on any of them. The one in-repository use is a test in `src/engine/src/kinds/simulation/advance.test.ts`, which sends `rest` a `targetId`; the plan updates it.
Rejected: **Keeping the key and checking it against an empty domain.** That returns `unknown_target` for every value, which is the same refusal under a misleading code. **Keeping the key unchecked.** It is exactly the hole the value review closes.
Reversibility: cheap. Re-declaring the key is additive.

### 2026-11-01 — Session capture: `captureSession` is a host-only `SessionLayer` operation
Context: the second blocker. Neither `20-contract.md` nor `SessionStore` defined how a session becomes a fixture. The fixture carries the seed, and the seed never crosses the projection (04 §6).
Chosen: **`SessionLayer.captureSession(sessionId, name): Promise<ReplayFixture>`**, beside `forget` (06 §4; 04 §7.4, *Capturing a session*). It holds the session on its queue and passes `branchSession`'s gates, sharing the implementation rather than copying it. It replays the whole log and returns the replay's input as the fixture. It writes nothing. `config` is `{campaignId, seed, kindProfileData}` and nothing else, `campaignVersion` is the starting epoch, and `capturedUnder` is `ENGINE_VERSION`. Each content entry becomes an `AdoptionSubmission`. `name` comes from the caller, and the host must not derive it from identity. Consent, triggers, storage, retention and the capture-to-account mapping stay the host's (08 §8). The golden `Outcome` is made at promotion, by replaying under `capturedUnder` (08 §7), not at capture. New invariants F1–F4.
Rejected: **A pure function in the authoring entry point over a blob.** It bypasses the session queue, so it can read a write in flight, and it would need its own copy of every branching refusal. **Leaving capture to each host.** Each host would rebuild the replay and its refusals, and the first one to miss one would turn a migrated session into a false fixture. **Putting it on `SessionStore`.** That makes it an MCP tool and hands a client the seed. **Returning a baseline `Outcome` with the fixture.** Replay is deterministic, so a baseline adds nothing to the fixture, and the return value should hold nothing but replay input.
Reversibility: cheap while unbuilt. Once a host calls it, a change to the signature is a 0.x contract break, and adding to it is additive.

### 2026-11-01 — Session capture: a fault capture takes the log, not the faulting submission
Context: 08 §5 allows an automatic capture on an `error`-severity event. The submission that faulted was never accepted, so it is not in the log. 07's `Outcome` has no fault entry, and `runReplayFixture` would crash on a thrown guard such as story-graph's settle guard.
Chosen: **the logged history only.** The fixture reproduces the state the fault happened in, and the host's fault event records the call that faulted (08 §5). For a rejected save blob (`core.deserialize.rejected`), no submission reproduces the blob, so the capture covers the play, not the bad blob. A fixture that ends on its fault is in the open register (*A captured fixture cannot end on its fault*).
Rejected: **Appending the faulting submission, with the fault as the expected result.** It needs a fault entry in 07's `Outcome` and a runner that records a throw. It also stores params the kind never accepted, which reopens 08 §3.2. **Deferring the fault trigger entirely.** That leaves the one automatic trigger 08 §5 names with no defined result, and the capture operation itself does not depend on the choice.
Reversibility: cheap. Adding a trailing faulting submission later is additive to the fixture format, once 07 can score it.

### 2026-11-01 — S138: `custom` declares no `targetId` either
Context: 10 §4's key table lists the twelve untargeted types by name. `custom` is not in it, because `end_week` refuses `custom` before reading anything. Under S138 every declared `targetId` needs a domain to be checked against, and `custom` has none.
Chosen: `custom` does not declare `targetId`, so sending one is `unexpected_params`, the same as the other twelve. In `src/engine/src/kinds/simulation/advance.ts`, the issued-id table and the declared-key set come from one map: a type declares `targetId` exactly when it has a domain.
Rejected: **Declaring `targetId` on `custom` with an empty domain.** Every value would be `unknown_target`, which is the misleading refusal the earlier entry, *a type with no target declares no `targetId`*, already rejected.
Reversibility: cheap. Re-declaring the key is additive.

### 2026-11-01 — S138: the check reads the logged `targetId`, not the built action's
Context: `buildAction` copies a string `targetId` into the action and drops anything else. A check on the built action would accept `{targetId: 7}` as "no target", and the `7` would still be in the log, since the log holds the raw params.
Chosen: the check reads `params.targetId` and `params.choiceId` as they would be logged. A non-string value is `unknown_target`. A `choiceId` is checked only against the pending response that `targetId` names, so a `choiceId` with no valid named response is `unknown_target` too.
Rejected: **Checking `GameAction.parameters`.** It passes values that the log then keeps, which is the hole S138 closes. **Refusing a non-string with `unexpected_params`.** The key is declared; its value is what was not issued.
Reversibility: cheap while no client depends on a non-string `targetId` being accepted, and none can have relied on it doing anything.

### 2026-11-01 — S138: the minted-id prefixes have one home
Context: an id minted by a pending `shop`, `start_project` or `start_business` is valid for a later entry in the same plan. `plan.add` has to compute that id the same way the resolver will create it.
Chosen: `inventoryInstanceId`, `projectInstanceId` and `businessInstanceId` are exported from `src/engine/src/kinds/simulation/resolvers.ts`, and `advance.ts` calls them. They are module exports, not package exports, so 20-contract.md's public surface does not change.
Rejected: **Repeating the `inv-` / `project-` / `business-` prefixes in `advance.ts`.** Two copies of the rule would drift, and a drift would refuse every plan that buys then uses an item.
Reversibility: cheap.

### 2026-11-01 — S139: capture shares `branchSession`'s gates and replay, typed by operation
Context: the contract defines a capture as a whole-log branch that writes nothing. It has the same refusals as a branch, typed `"captureSession"`. Copying the gates would give two copies of the refusal order, and S138 has just shown that the order matters.
Chosen: two helpers in `createStore` in `src/engine/src/core/session/store.ts`. `planReplay(operation, source, atActionCount?)` runs the gates in `branchSession`'s order; leaving out `atActionCount` replays the whole log. `replayPlan(operation, engine, plan)` re-runs the log. `branchInitialization` takes the operation too. `branchSession` keeps its own refusals unchanged (S139.8).
Rejected: **Calling `branchSession` and discarding the branch.** That would write a record, which breaks F1. **A second copy of the gates.**
Reversibility: cheap. The helpers are internal.

### 2026-11-01 — S139: capture reads the record without caching or pinning it
Context: S139.4 requires that capturing a session the layer has not cached leaves it uncached. `holdSession` and `getSession` both cache what they read. S139.7 requires the capture to see the outcome of a write already in flight.
Chosen: a new `peekSession` reads in this order and caches nothing:
1. The cached record, without refreshing its LRU position.
2. A read already in flight.
3. Persistence, directly.
The capture then copies the record under `runExclusive` on the session's lock, taking the cached record when one exists. A commit publishes in place onto that record, and a failed write leaves it as it was, so the capture sees the outcome and never the attempt. A miss is `unknown_session` and a throw is `storage_failure`, both under `"captureSession"`. `branchSession`'s own read still reports `operation: "session"`.
Rejected: **`holdSession`.** It caches the record, which fails S139.4. **Pinning without caching.** A pin only matters while a record is cached.
Reversibility: cheap.

### 2026-11-01 — S139: the replay runs on a silent emitter, and its `gameId` is minted and discarded
Context: F1 requires that capture emits nothing and never asks the content channel. `withCommand`'s decorated engine stamps records through the clock and `RecordIdSource`, and its adoption point asks the channel.
Chosen: the capture replays on `engine.withEmitter({ emit: () => {} })`, with no decorator, clock, record sink or `adoptOffered`. The replay's `createGame` mints a `gameId` through `IdSource`, which `replayPlan` overwrites with the source's own, as a branch does. The fixture carries no `gameId`, so the minted id goes nowhere (F3, F4). S139.5 covers this under an `IdSource` that changes on every call.
Rejected: **A pinned `IdSource` for the replay.** It changes nothing observable, and it would need an engine built per capture.
Reversibility: cheap.

### 2026-11-02 — S140: the capture and record-sink types are root exports; the runner is not
Context: [issue 628](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/628). SubZeroDev.Adventures, the first host to call `captureSession`, had to rebuild `ReplayFixture` from the method's return type (`Awaited<ReturnType<SessionLayer["captureSession"]>>`) and `EmittedRecordSink` from `NonNullable<SessionHost["recordSink"]>`. Both were reachable from root types but had no root names. §19 put "replay-runner types" on `/authoring` wholesale, which lumped the runner's input together with the runner.
Chosen: §19's split rule applies to replay as it does to a kind. The root exports what a running host compiles against: `ReplayFixture`, `Submission`, `ActionSubmission` and `AdoptionSubmission`, and `EmittedRecord` and `EmittedRecordSink` beside `Emitter` and `EngineEvent`. `/authoring` keeps all four fixture types. The runner, its verdict and outcome types, and its context stay on `/authoring` only. The change is additive, and the next release candidate takes it as `0.14.0`. A slice does not bump the version: S136–S139 changed `src/engine` without one, and `RELEASE.md` §10 makes the bump a candidate's.
Rejected: **Moving every replay type to the root.** That moves the runner's vocabulary to the root with no runtime caller, and it is the opposite of the reason the subpath exists. **Leaving the types derived.** Each host derives them in its own words, and a derived name tracks a signature rather than the contract. **Exporting only `ReplayFixture`.** `Submission` is what a host iterates or stores, so it would still be derived.
Reversibility: cheap now. Removing a root export later is a 0.x contract break.

### 2026-11-02 — S140: `createReplayContext` takes the current registry; it does not resolve one
Context: the same issue. Adventures builds `ReplayRunnerContext` by hand, with `registry` set to `engine.content.resolve(campaignId, fixture.campaignVersion)`. 07 §6 reads withdrawal from the context's registry, and a registry resolved at the fixture's own version always holds the campaign. So that construction can never report `campaign_withdrawn`, and it replays a withdrawn campaign whose versions are still archived.
Chosen: an `/authoring` helper, `createReplayContext(engine, registry, options?)`. It takes `kinds` from `engine.kinds`, defaults `profiles` to a new in-memory store per call and `profileId` to `"replay"`, and requires `registry`, documented as the host's current publication. The `Engine` interface does not expose its current registry, so the helper cannot find it unaided.
Rejected: **`createReplayContext(engine, fixture)`, resolving the fixture's version.** It is the construction above, and it changes 07 §6 without saying so. **A note in the documentation, with no helper.** The user chose a helper on the issue's sign-off, because each host would otherwise repeat the hand-built context and the mistake. **Exposing the current registry on `Engine`.** That changes the kernel interface to save one argument.
Reversibility: cheap. The helper composes existing exports.

### 2026-11-04 — Align after S140: §19 contracts the runner's remaining shapes; 07 §6 and the S140 Touches line are corrected
Context: `/agentkit:align` against `1b17774..5c453f9`. The code matches §19 and both 2026-11-02 decisions. Three documents lagged it. 07 §6 said the runner "builds an `Engine` with a counting `IdSource`", but the runner takes the host's engine from its context, as §19 already says. S140's Touches line omitted `world-graph-mvp.replay.test.ts`, which holds S140.5. And §19 named `ReplayRunnerContext`, `ReplayResult`, `buildReplayOutcome` and `findDivergence` as `/authoring` exports without defining them.
Chosen: 07 §6 now says the runner runs against the engine and profile store its context carries, and points at `createReplayContext`. S140's Touches line lists the test file; its acceptance criteria are unchanged. §19 defines the four shapes beside `createReplayContext`, with the throw conditions and the `findDivergence` index rule copied from `runner.ts` and 07 §6.
Rejected: **Leaving the four as code-defined.** They are public on a contracted subpath, so a signature change would pass review unseen.
Reversibility: cheap. Documentation only; no code changed.

### 2026-11-26 — S141: published extensions are contracted upstream, as composition
Context: SubZeroDev.Adventures issue 27 asks that an extension be authored and published without touching that repository's build. Adventures merges extension JSON into a base campaign itself (`shared/campaign-extension.ts`), reading the portable story shape the engine does not contract. 16 §10 had already said attachments subsume it, but attachments existed only on the pack path, and no portable form carried them.
Chosen: the engine contract carries published extensions. An extension is a module campaign plus an attachment (04 §10.4, 03 §1.1), both portable, and a host composes them through the registry builder it already calls. The merge and its types retire downstream.
Rejected: **A host-side extension contract in Adventures.** Every other host would rebuild it, and the merge it formalises is the unstable reader the 2026-10-03 review flagged. **A narrow story-extension contract in the engine.** It duplicates composition, which already validates, renames ids and owns achievements.
Reversibility: moderate. Additive exports in a 0.x release. Withdrawing them would break every publisher that adopted them.

### 2026-11-26 — S141: attachments ride the manifest; modules publish as ordinary campaigns
Context: the same issue. An attachment names a host it does not own, so it cannot live in the host's campaign file, and the portable envelope had no includes.
Chosen: the story-graph arm of the portable campaign gains `includes?`. `PortableManifest` gains `attachments?`, in application order, with a `kindId` discriminator so a published schema closes per kind. `resolution` digests them, and is byte-identical to today's when there are none. A module is an ordinary campaign file, hidden from the catalog by `catalog.hidden` when it should be. `formatVersion` stays `2`. An old reader that ignores `attachments` builds a valid, standalone-validated set under honest per-campaign versions, losing only additive content, and one that recomputes `resolution` fails loudly. A bump would break every reader to protect against that.
Rejected: **Full pack documents in the publication.** Packs are the post-MVP resolution machinery (11), with fold rules, dependencies and a resolution stamp. Publishing them to carry one attachment brings all of that into the unpacked path. **Attachments inside the module's campaign file.** A campaign file is one campaign's content, and a module that attaches to two hosts, or to none, would need to say which. **Bumping `formatVersion` to 3.** It breaks every current reader for a loss bounded as above.
Reversibility: moderate. Optional members, so removing them later is a format change a reader would notice.

### 2026-11-26 — S141: the engine stamps an attached campaign's version at registry build
Context: content-addressing (16 §3.4) refuses a campaign whose content changed under its authored version, and an attachment changes its host's content. The pack path stamps every version with the resolution id. The unpacked path stamped nothing, so Adventures invented `<authored>+ext.<12 hex>` (plan 54, D2).
Chosen: in `buildValidatedContentRegistry`, every campaign an attachment reaches is stamped `<authored>+att.<12 hex>`, or `.att.<12 hex>` appended to existing build metadata. The hex is `canonicalDigest` over the attachments that reach it, transitively through the modules it composes, in application order. Include pins check the authored version. `att` as a build-metadata identifier in an authored version is refused, as `reserved_version_identifier`, in both validated entry points. A 12-hex collision is a `content_version_conflict` at archive publish. Campaigns no attachment reaches are unchanged, so every existing registry builds identically.
Rejected: **Leaving the version to the host.** Two hosts would derive different versions for one publication, and the archive's identity would not hold across them. **Covering only direct attachments.** A module's attachment changes every host that includes it, so a host would change under an unchanged version. **Stamping with the manifest's `resolution`.** It changes every campaign's version whenever any campaign changes, and so pins every live session on an unrelated republish.
Reversibility: moderate. The stamp is in every archived version an attached campaign publishes.

### 2026-11-26 — S141: sessions on the retired `+ext` epochs stay pinned
Context: getting-started's extension (`side_quest_landing`, `side_quest_end`, achievement `off_the_beaten_graph`) republishes as a module, whose ids gain its alias. A session that entered the old extension holds ids the new epoch does not have.
Chosen: no migration. Such a session fails 16 §5.5's adoption rule and stays on its archived `+ext` epoch until it ends. Sessions that never entered the extension adopt normally.
Rejected: **A `migrateState` that re-addresses the old ids to the alias-qualified ones.** It is migration code for optional content, written in a campaign every future epoch carries. The cost it avoids is that a profile which unlocked the hidden achievement under its old id, and unlocks it again under the composed one, shows it twice.
Reversibility: cheap. A migration can still be added to a later epoch, since a pinned session adopts whenever a target accepts it.

### 2026-11-29 — Align after S141: a manifest `resolution` is `sha-256:`-prefixed in both recipes
Context: `/agentkit:align` against `c84d6b2..e04538d`. 04 §19 said an attachment-bearing `resolution` is `canonicalDigest` of `{ campaigns, attachments }`, which is bare hex. S141's `digestManifestResolution` returns `sha-256:` + that hex, as the no-attachments recipe always has (PR #635). §19 never named the prefix, while a pack resolution id is bare hex.
Chosen: the document matches the code. §19 states once that both portable digest helpers return `sha-256:` + `sha256Hex(canonicalize(value))`, and the attachment bullet says "the same recipe". No code changed.
Rejected: **Dropping the prefix for attachment-bearing manifests.** Two shapes in one field, and 0.15.0 already publishes the prefixed form.
Reversibility: cheap for the document; changing the value would change every published manifest's `resolution`.

### 2026-11-29 — S142: content carrying none of a kind's fields is one root error
Context: S142.1 requires `{}` as `content` to return the kind's code at `content`, and S142.2 requires each missing top-level field to return it at `content.<field>`. `{}` is missing every field, so read literally the two criteria ask for different results on the same input.
Chosen: a plain object carrying none of the kind's top-level fields (all four for story-graph, all nineteen definition arrays for simulation) is one error at `content`, the same as a non-object root. An object carrying at least one is checked field by field. Both criteria then hold as written. A module's error in story-graph composition is prefixed `<host id>.<alias>.`, so its path names the include (S142.5).
Rejected: **Field errors for `{}`.** Four or nineteen errors for content that is not that kind's content at all, which contradicts S142.1. **A root error alongside field errors whenever any field is missing.** Two errors for one fault, and S142.2's single-field cases would no longer return one error.
Reversibility: cheap. The rule is one line in each shape check, and no committed content is near it.

### 2026-11-29 — Align after S141: host-accepted extensions keep Adventures' merge
Context: 16 §10 and the attachment-gap register said S141 retires Adventures' extension merge and its `+ext` stamp. On 2026-11-29 Adventures recorded that player-submitted and admin-source extensions keep both. An extension adds unprefixed nodes that `goto` base nodes, choices on many base nodes, base-campaign achievements and string overrides, and an attachment can do none of these.
Chosen: record it. 16 §10 says published content composes through the engine under `+att`, and host-accepted extensions keep a host-owned, uncontracted merge under `+ext`. The gap register lists all four gaps. The 2026-11-26 entries stand as history.
Rejected: **Leaving 16 §10's retirement wording.** The design would claim a retirement that did not happen. **Contracting a wider composition now.** No engine consumer needs it, and Adventures has no real users of player submissions yet.
Reversibility: cheap. Documentation only.

### 2026-11-30 — S143: the release Replay stage has no bypass
Context: S143 moves the cross-version replay comparison before Pack. Before it, the comparison ran in a separate tag-triggered `ci.yml` job, and passed with exit 0 when there was no earlier tag, when the baseline had no fixture directory, and when the directory held no pairs. A gate that compared nothing reported success.
Chosen: no parameter, variable or input skips the stage or any of its refusals. An intended change is named per fixture in `src/engine/fixtures/replay-acknowledgements.json`, against the baseline it was approved for, and an entry that no longer matches a change fails the release. The Negatives stage needs no bypass either: it builds each bad baseline as a temporary tag and states it as the only published version, so the stage resolves it the ordinary way (amended below, *S143 review*).
Rejected: **A `-SkipReplay` switch or `REPLAY_SKIP` variable for an emergency release.** A skip that exists will be used for a release that is merely inconvenient, and nothing would record which releases skipped. **A blanket "outcomes changed" flag.** It approves every pair at once, including ones nobody looked at. **Acknowledgements without a baseline.** One left behind would silently approve the same fixture's next change.
Reversibility: cheap. A bypass is one parameter if it is ever needed; recovering a failed tag is deleting it and tagging again, since nothing was published.

### 2026-11-30 — S143 review: the replay baseline is the newest published release at or below the candidate
Context: An independent review of PR #646 found three defects in S143 as first built. The baseline was the newest `v*` tag strictly below the candidate, and a tag survives a failed release: `v0.10.0` is on origin and was never published. Had this gate refused a tag, its outcomes would have become the next release's baseline without ever being released, which is the gate failing open. Validate mode named the manifest's version, `v0.15.0`, which is already released, so it previewed a comparison against `v0.14.0` that no release would make. The Negatives stage built its bad baselines from the real baseline, so an acknowledgement in force for a real change made the unacknowledged-rewrite case pass and the stage fail.
Chosen: the baseline is the newest `v*` tag at or below the candidate whose version the GitHub Packages registry reports as published. An unanswered registry is exit 2, never a fallback to the newest tag, and the stage reports each tag it passed over. "At or below" lets a validation run of the latest release compare against that release, which is what the next release will do. `--published` states the set instead of asking, for tests and for the Negatives stage, which now builds each bad baseline from the candidate's own commit and writes an acknowledgements file naming that baseline and approving nothing. Its baselines no longer have to sort between two real tags. This amends S143.2, S143.3 and S143.8, and 07 §7 and §8.
Rejected: **The newest tag, keeping strictly below.** It fails open on any refused release. **Deleting stray tags by convention.** A rule nothing checks; `v0.10.0` is proof it is not followed. **A GitHub release as the record instead of the registry.** A release can exist without a publish, and the registry is what consumers install from. **Validating against the manifest version's predecessor.** It previews a comparison no release makes.
Reversibility: cheap. The rule is one filter in `verify-release.mjs replay-baseline`; a local run needs `GH_TOKEN`, which the release workflow already supplies as `NODE_AUTH_TOKEN`.

### 2026-11-30 — Plan S148–S151: the engine measures its operating costs and sets no budget
Context: The 2026-11-09 engine audit (D05) asks for supported operating limits. The only benchmark times one world-graph `advanceTicks` call; nothing measures history growth, the session store, persistence, concurrency or cache churn. The engine has no consumer budget to measure against, and its first host with durable storage, SubZeroDev.Adventures, has set none.
Chosen: three owner decisions. **Measure now, budget later:** S148–S151 build the measurement and commit a baseline with `limitsEstablished: false`; the first consumer's owner sets budgets and a supported configuration against it, and D05 stays open on that one item. **A pluggable adapter flag:** the benchmark defaults to an instrumented in-memory `SessionPersistence`, and `--persistence <module>` loads a host's adapter factory, so Adventures runs the same matrix against Postgres from its submodule. Scripts are not in the package's `files`, so the flag adds no package export or public interface. **This development machine:** the baseline is recorded on the named machine, with no CI regression gate, because a shared runner is not a controlled environment.
Rejected: **Engine-set provisional budgets.** A number with no consumer behind it would be read as a promise. **In-memory storage only.** It would report the store's overhead and say nothing about the storage a real host pays for. **Shipping a Postgres adapter in the engine.** It adds a dependency the engine has no use for at runtime. **A CI performance gate.** Shared runners vary more than the regressions it would catch. **Optimising the action-log copy in the same programme.** The audit says measure before optimising; S151 registers what the run shows instead.
Reversibility: cheap. All four slices are scripts and documentation outside the package; dropping any of them changes no shipped behaviour.

### 2026-12-01 — S151: the baseline is the first of two recordings, and their spread limits what it can show
Context: S151 records the session benchmark on the development machine, and S151.3 repeats it from the same commit. The repeat matched every final-state digest and count. The timings did not match. Across the 225 statistics, the median move was 14.6 % and the largest 231 %, in a 35-sample tail. Across the 75 p50s, the median move was 14.9 % and the largest 119 %.
Chosen: run 1 is the baseline and run 2 is its spread, and both JSON files are committed. A path goes in the register as superlinear only when its growth exceeds that spread. The register gains the store's whole-state round trip, a path the 2026-11-09 audit did not name. The action-log copy keeps its register bullet, recorded as *not observed at 1,066 actions*, because the run is too short to exclude it. Nothing is optimised.
Rejected: **Averaging the two recordings.** A mean of two runs hides the spread that decides which differences mean anything. **More recordings until the timings settle.** This is a development machine with other work running, and no number of runs makes it a controlled environment. A budget's owner should see the spread rather than a figure smoothed to look precise. **Removing the action-log bullet.** Not observed over a short history is not the same as absent.
Reversibility: cheap. Documentation and committed measurement only. A later recording can replace the baseline without changing anything in the package.

### 2026-12-01 — D09: two of the audit's three documentation claims were already corrected; the third was wrong in three places
Context: The 2026-11-09 engine audit (D09) names three claims that overstate the code. **Pathfinding:** `20-contract.md` §9 already states the shipped search as uniform-cost Dijkstra with row-major ties, explains why the earlier A\* prescription was withdrawn, and says what a future heuristic must show: admissibility on every accepted topology and the same committed path, not only the same cost. **Long-horizon coverage:** the W89.4 comment in `src/engine/src/campaigns/long-horizon.replay.test.ts` already says thirteen of sixteen, and the test checks the exercised and excluded lists together against `END_OF_WEEK_SYSTEM_IDS` (13 + 3 = 16), fixed by [#640](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/640). **Runtime dependencies:** still wrong. The MCP header in `src/engine/src/mcp/server.ts` said the package has none, and `00-brief.md`'s Portable criterion and `10-design.md`'s checksum section named `@noble/hashes`. The package's one runtime dependency has been `subzerodev-data-json` since [#528](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/528).
Chosen: correct the three dependency statements to name `subzerodev-data-json`, and change nothing for the first two claims. No test asserts prose.
Rejected: **Rewriting the pathfinding section again.** It already says what D09 asks for, and a rewrite would only churn a settled paragraph.
Reversibility: cheap. Prose only.

### 2026-12-01 — Plan S152–S155: the release proves itself against named consumer revisions, pulled read-only
Context: D08 of the 2026-11-09 engine audit. The release workflow proves the archive against one packed consumer in this repository. The companion runs `RELEASE.md` cites as host evidence were gathered by hand, and nothing checks that they used the archive being published. A failed companion run cannot block publication. The pack is reproducible: Platform found a byte-identical archive for `0.15.0`, and CI on Linux under Node 24 packed the same digest as a local Node 26 run. ServiceContract and Platform vendor the engine tarball; Adventures builds it from a pinned submodule. Every companion repository is public.
Chosen: three decisions signed off by the owner, and two judgement calls made in planning.
1. **The engine pulls, read-only.** The release workflow checks out each consumer at the revision a committed record names, verifies the candidate archive, and runs that consumer's own commands. No companion repository changes and no cross-repository token exists. The verdict blocks the publish job.
2. **Owners prepare candidate revisions.** Each companion's owner bumps pins and `engineVersion` in that repository's own pull request, where any golden-transcript change is reviewed as a semantic diff. The record names those commits. ServiceContract's `EngineVersionMismatch` is the incompatible-pair negative.
3. **The required set is the archive proofs plus the Adventures server.** Required: the engine's packed consumer; ServiceContract's verify; Platform's game service and its isolation job; Adventures' typecheck, unit and server tests, recorded as a source pin rather than an archive install. Optional, with the reason recorded and not run: Adventures' browser, offline and visual tests, which are Chromium tests and prove no engine claim; Platform's `adventures-proof`, which runs Adventures without the candidate's engine.
4. **Judgement call: the tag goes on the commit that carries the record.** `RELEASE.md` tags the candidate commit. The record holds the candidate's archive digest, so it cannot be in the candidate commit, and a tag at the candidate cannot see it. The publish run instead requires the tagged commit's `src/engine` tree to equal the candidate's, which is the property tagging the candidate was protecting. The record lives at the repository root, outside that tree.
5. **Judgement call: the publish credential moves to its own job.** The job that builds and tests drops to `packages: read`; a separate publish job holds `packages: write`, needs the matrix verdict, and publishes the archive the earlier job verified without packing again. No consumer code runs beside the credential.
Rejected: **Consumers take the candidate as an input**, through a dispatch or reusable workflow in each repository. That needs a cross-repository token and a change in every companion before the first proof. **Candidate branches gathered by hand.** That is today's process, and it is what lets an unrelated green run stand in for the candidate's. **Running each consumer's `main` and adapting it to the candidate.** The run would then prove a revision nobody reviewed, and a regenerated golden would pass silently. **Archive proofs only.** Adventures is the only host on Postgres through the engine's own ports, and leaving it out would drop the strongest host evidence the 0.12.0 rules asked for. **Everything required.** Chromium screenshots would block an engine release on a claim the engine does not make. **Tagging the candidate and reading the record from `origin/main`.** A tag would then not determine what it publishes. **Running consumers inside the job that holds `packages: write`.** Consumer code would share a job with the publish credential.
Reversibility: moderate. The record and the matrix jobs are release tooling and can be removed without touching the package. The tag rule and the job split change how the next release is cut; reverting either means restoring the single-job workflow and the tag-at-candidate rule in `RELEASE.md`.

### 2026-12-01 — D11: zero required approvals, and what a high-risk change carries instead
Context: D11 of the 2026-11-09 engine audit. Ruleset `Main` (19779713) requires zero approving reviews, resolved review threads, stale reviews dismissed on push, and the two checks `engine / Result` and `docs / Build`, with `strict_required_status_checks_policy` off. `CLAUDE.md` records zero approvals and manual merging as deliberate, but no decision says why, or what stands in for an approval on a change that is hard to reverse. The repository has one maintainer, so a required approval could only be self-approval.
Chosen: keep zero required approvals and state the substitute.
1. **High-risk classes:** persistence and save formats, replay and its fixtures, the portable format and the package's public API, and the release workflow and its records.
2. **A high-risk pull request carries an independent review:** a fresh session, or a model from a different vendor, given the diff and the contract rather than the author's reasoning. Its pull request cites the review and what it found in its *Verified* section. The precedent is the review of PR #646, which found three defects in S143 as first built (*S143 review*, above).
3. **Automated review is not independent.** The `claude-code-action` review that runs on every pull request is a check the author's own tooling runs. It can find defects, and its threads must be resolved, but it does not count as the review in 2.
Rejected: **One required approval.** With one maintainer it is either self-approval, which proves nothing, or a block on every merge. **Counting the automated review as approval.** It shares the author's blind spots on exactly the changes where independence matters. **Requiring the independent review on every pull request.** Documentation and test-only changes would pay its cost for no reversal risk.
Not decided here: turning on `strict_required_status_checks_policy`. It would make the required checks prove the merged result rather than only the branch, at the cost of an update before every merge. It is a repository setting and a separate decision.
Reversibility: cheap. A convention and its record; the ruleset is unchanged.

### 2026-12-01 — S157: a profile store with more than one writer merges achievement and terminal records
Context: S156 registered D06 of the 2026-11-09 engine audit. `ProfileStore` is whole-profile `load` and `save`, and §7's `profileId` lock domain holds only within one session store instance. A host running two instances could implement `save` as a replace, lose an unlock whenever two sessions on one profile unlocked at once, and still conform. Adventures already merges, by insert-only achievement rows. The owner approved stating the requirement in the contract.
Chosen: one rule in `20-contract.md` §7.1. A store written through more than one session store instance keeps achievement and terminal records as a union keyed by `(campaignId, achievementId)` and `(campaignId, terminalId)`, without duplicates. It replaces `kindData` record by record per `kindId`, keeps records the save does not carry, and holds P5 order; it never merges inside a slice, because only the kind can interpret it. A whole-document replace conforms only with one session store instance per profile, which is the in-memory store's case when one session store holds it. The rule is enforced by instruction, and the host's adapter test proves it. An independent fresh-session review (D11) tightened the first draft from "store instance" and "process" to the session store boundary the code has, and added the record keys and the `kindData` per-record handling.
Rejected: **A port change, such as a `merge` or conditional `save`.** It would break every adapter for a requirement one sentence states, and no host has asked for it. **A conflict brand like `SessionPersistenceConflict` for profiles.** A profile is a mirror whose failed write is already only a warning (P4), so a detected conflict has nothing different to do. **Merging `kindData` too.** The core would have to read inside a slice it is contracted never to interpret; a kind-owned merge would be a new seam member with no consumer. **Leaving it in the register only.** A second host would read the contract, not the register.
Reversibility: cheap. One contract bullet and its guide line; removing them changes no code.

### 2026-12-01 — S158: third-party actions are pinned to commits, and Dependabot proposes the next pin
Context: D12 of the 2026-11-09 engine audit. Every `uses:` in the six workflows named a major tag, which the action's owner can move to any commit, so what CI and the release ran could change with no change here. No Dependabot or Renovate configuration existed, and `actions/checkout` was on `@v4` in the two Claude workflows and `@v7` elsewhere.
Chosen: every `actions/*`, `docker/*` and `anthropics/*` action is pinned to the commit its major tag named on 2026-12-01, each with a `# vX.Y.Z` comment. Every tag's tip was its newest release, so the pins change no behaviour; the two `@v4` checkouts move to v7. `.github/dependabot.yml` proposes pin updates weekly for `github-actions`: minor and patch updates in one grouped pull request, each major update in its own. The Claude review job skips Dependabot's pull requests, which receive no Actions secrets. The host-image smoke does not: it needs `REGISTRY_TOKEN` to pull `docs-template`, so it fails on a Dependabot pull request until the owner adds that secret under Dependabot secrets. It is not a required check, and it is the only one that exercises a `docker/*` update, so it stays visible rather than skipped.
Left on tags, for the owner to decide: `The-Running-Dev/GitHub-ActionTemplates@v1` and the `docs-template:latest` base image in `Dockerfile` and `docs/Dockerfile`. Both are the owner's own, and pinning them would make every template change a pull request here. The `node` and `dotnet` base images in `Dockerfile` also stay on tags; pinning images by digest is a separate decision with its own Dependabot ecosystem.
Rejected: **Renovate.** It runs as an installed app or as a scheduled workflow with a token of its own to maintain; Dependabot is built into GitHub and needs neither. **Pinning without an updater.** Pins nobody advances go stale and miss security fixes. **One pull request per action for every update.** Nine actions would open up to nine weekly pull requests, each needing the two required checks. **Grouping majors with the rest.** One breaking major would hold every patch back. **Skipping the host-image smoke on Dependabot's pull requests.** It would hide the only test of a `docker/*` update.
Reversibility: cheap. Configuration only; restoring the tags is one edit per line.

### 2026-12-01 — S159: the docs base image is pinned to a digest; the owner's action templates stay on `@v1`
Context: S158 left two owner-controlled references on tags for the owner to decide. `Dockerfile`'s docs stage and `docs/Dockerfile` built on `ghcr.io/the-running-dev/docs-template:latest`, so the host image this repository publishes as immutable changed with every template release and could not be rebuilt from its own commit. The workflows call `The-Running-Dev/GitHub-ActionTemplates@v1`. The owner chose to pin the first and leave the second.
Chosen: both docs-template references name `1.0.0-4b4732d@sha256:209598bc290210f523e7a625c32152137d72ed15d2dd27674927f1b1e1835dad`, the release and digest `:latest` named on 2026-12-01, so the pin changes no behaviour. The tag says which release it is; the digest is what pulls. A template release reaches this build only through a pull request that bumps both references, made by hand: Dependabot's `docker` ecosystem would not update the `ARG BASE_IMAGE` default, and turning it on would also propose `node` and `dotnet` updates, which are a separate decision. `GitHub-ActionTemplates@v1` stays on its major tag: it is the owner's own repository under the same control as this one, and a pin would make every template change a pull request here for no gain in trust.
Rejected: **Pinning the tag alone (`:1.0.0-4b4732d`).** A tag can be re-pushed; only the digest is immutable. **The digest alone.** It pulls the same bytes but no longer says which release it is. **Dependabot's `docker` ecosystem.** It misses the `ARG` default and widens the change to the base images left out of scope. **Pinning `GitHub-ActionTemplates` too.** See above.
Reversibility: cheap. Two lines; restoring `:latest` is one edit each.

### 2026-12-01 — S160: a pull request must be up to date with `main` before it merges
Context: S156's D11 entry left `strict_required_status_checks_policy` as a separate decision. With it off, `engine / Result` and `docs / Build` proved a pull request's branch, not that branch merged with the current `main`, so two pull requests that each passed alone could break `main` together, and nothing caught it until the run on `main` after the merge. The owner chose to turn it on.
Chosen: ruleset `Main` (19779713) sets `strict_required_status_checks_policy` to `true`, changed through the rulesets API on 2026-12-01; every other rule and parameter is unchanged. Slices land one at a time from a fresh `main`, so most pull requests are never behind and pay nothing. One that is behind, such as the second of two Dependabot pull requests or work from a parallel session, needs its branch updated and its checks run again. The kit's merge script needs no change: a behind branch makes `gh pr merge` fail, which the script reports as `MergeRejected` without merging. The recovery is `gh pr update-branch <n>`, which adds a merge commit from `main` rather than rewriting the branch, then running the script again with the new head SHA. Dependabot rebases its own pull requests.
Rejected: **Leaving it off.** It keeps the gap above for a cost this workflow rarely pays. **A merge queue.** It proves the merged result too, but it adds a `merge_group` trigger to every required workflow and queue machinery that one maintainer merging one slice at a time does not need.
Reversibility: cheap. One ruleset parameter; turning it off is one API call.

### 2026-12-01 — D10: the documentation front door is designed whole, in this session
Context: D10 of the 2026-11-09 engine audit restates the register entry *The documentation front door is too expensive*: a capability map and a first author journey, plus four further items. Plan 55 §2.5 recommended running `/agentkit:design` in a fresh session. The owner chose to do it here, after S160, and settled four premises before design.
Chosen: one design, `10-design.md` *Documentation Front Door*, covering all six register items (P1). *Exercised by a consumer* means a named repository built against a released version in a recorded passing run, which today is Adventures on `story-graph` alone, and *externally playtested* needs a recorded outside source, so that column ships empty (P2). The map is generated from a checked data file whose every citation a gate verifies (P3). The journey's reader is an outside author holding only the published package, and closing the gap that stops them checking and playing their own campaign is in scope (P4).
Judgement call: the design adds one block to `10-design.md`, one amendment to `20-contract.md` §19 and these entries, instead of rewriting either file whole as the kit's design skill describes. Both files are shared by every block, and a rewrite would put fifteen unrelated pages in this review. `/agentkit:plan` runs next, in a fresh session.
Rejected: **The map and the journey only.** Items 3 to 6 would stay in the register, and item 4 is what makes the map's contract links land on something readable. **A fresh session for the design.** The owner's call; this session had already read the corpus the design depends on.
Reversibility: cheap until implemented. The design and its entries are documents; nothing has shipped.

### 2026-12-01 — D10: contract pages partition into generated topics, and their old URLs become anchor-preserving indexes
Context: Four generated contract pages are over 170 KB, and 1,327 `§N.M` citations point into them. Register item 4 asks for bounded, linkable topics produced by the generator. The site is static on GitHub Pages, and every Docusaurus link check, anchors included, throws.
Chosen: a block opts in with `partition="h2"`. Each `##` section becomes a topic page under an unprefixed folder named for the page (`engine/core/<NN>-<slug>.md`), split again at the next heading level while it exceeds a 64 KB budget. The original path stays as a generated index whose every old heading anchor survives as an inline `<a id>` pointing at its topic, the same device the `TODO` rows use for W anchors. Section numbers stay in topic headings. Links in generated output are rewritten to topic pages; links in authored pages still resolve to the index and are reported as warnings. A generated topic index gives each topic's canonical line range, so an agent can read one slice of `20-contract.md`. v1 partitions `04-core`, `10-simulation-kind` and `12-world-graph-kind`; `TODO` and `OPEN-QUESTIONS` are budget exemptions until a per-entry splitter exists.
Rejected: **A redirects plugin.** A new dependency, and a fragment never reaches a redirect. **Splitting the canonical files.** It breaks the kit's five-file layout every command reads. **Hand-written topic pages.** A second copy of the contract. **One partition depth for everything.** `04-core` §7 alone is 75 KB, while most sections are under 25 KB.
Reversibility: moderate. Removing the attribute restores the single page at the same URL; topic URLs linked from outside would then break.

### 2026-12-01 — D10: the capability map is a checked data file, with status derived from cited evidence
Context: The guide's *What exists today* prose lists session capture as unimplemented, though it is built. Register item 1 asks for a map that separates four levels of evidence, and item 6 for volatile facts to be generated.
Chosen: `.config/Capabilities.psd1`, beside `DocumentationRules.psd1`. Each row cites a contract anchor and evidence per column: test files with optional test names that must occur in them; a consumer-matrix results file and entry that must have passed; a playtest record with a `Source:` line; a slice or register anchor. Status is the highest column with a citation, never written by hand, and a row with none fails. The generator renders the map and four audience pages (player, author, implementer, history) from it. Marked fact and example spans in any scanned Markdown file are rewritten by the generator and fail `-Check` when stale; v1 facts are only those PowerShell can compute offline from the tree. `CLAUDE.md` and `agent.md` get size budgets (16 KB and 8 KB), so moving incident narratives into dated entries here is enforced rather than hoped for.
Rejected: **Prose in the guide.** It already rotted. **The data in `design/` or JSON.** `design/` is the kit's layout, and JSON carries no comments while the gate's rules are already PowerShell data. **Citing "the latest" consumer record.** A release that did not rerun a consumer would then silently claim the new version. **Export lists as v1 facts.** They need TypeScript-aware extraction; deferred.
Reversibility: cheap. Data, a generator stage and gate rules; removing them leaves the docs as they are today.

### 2026-12-01 — D10: `/authoring` exports the reachability check and a playtest helper
Context: The Tier-3 reachability search lives in `src/engine/scripts/validate-campaign.ts`, outside the published package, and knows only committed campaigns. Playing and replaying an author's own campaign means composing the engine, session layer, capture and replay runner by hand. The journey's reader holds only the package (P4).
Chosen: `checkCampaignReachability(campaign: BuiltCampaign)` with its report types and `reportHasFailures`, and `createPlaytest(campaigns, options?)` returning an in-memory `Playtest` with a `TextClient`, its `SessionLayer`, `record` and `replay`, all on `/authoring` and contracted in `20-contract.md` §19. The search moves into `src/` unchanged, under the determinism guard; the script becomes a thin CLI over it. Tier 3 stays out of registry load. The journey's code is a checked example under `src/engine/examples/first-campaign/` that imports by package name, runs in the engine job and the consumer smoke, and is inlined into the journey page by example spans.
Rejected: **A `bin` command.** Loading an author's TypeScript needs a loader dependency, and two functions compose better with an author's own test runner. **Root exports.** §19 puts author-time code on `/authoring`. **Running Tier 3 inside `buildValidatedContentRegistry`.** A bounded search on every load is a runtime cost for an author-time question. **Exporting the search caps.** They are tuning; exporting them would make raising one a breaking change.
Reversibility: moderate once released. Additive exports in a minor version; removing them later is a breaking change.

### 2026-12-01 — S161: the JSON import held, and settling D10's open question edits one sentence of D10
Context: S161.9 had `docs/sidebar.ts` import a generated topic list, with D10's open question *JSON in `sidebar.ts`* to record whether Docusaurus's own module loader accepts a JSON import, and a generated `.ts` module as the fallback. S161.9 therefore edits `design/10-design.md`, which S161.2 says must not change `docs/docs/engine/17-documentation-front-door.md`.
Chosen: the import held. `pnpm run build:prod` in the pinned docs image loads `docs/sidebar.topics.json` from `docs/sidebar.ts` and passes with `onBrokenLinks`, `onBrokenAnchors` and `onBrokenMarkdownLinks` at `'throw'`, so the generated file stays JSON and no `.ts` module is written. The open question's bullet gains one sentence saying so. S161.2 is read as a statement about the generator, not a freeze on D10's text: before that sentence was written, regenerating with the new scanner left page 17 byte-identical, and the sentence is the only change to it afterwards.
Rejected: **Writing the answer only here.** S161.9 names the open question as the place it is recorded, and an open question that reads as open after it is settled is the drift this repository keeps correcting. **A `.ts` module anyway.** It would answer a question the build had already answered, and cost a second generated file type.
Reversibility: cheap. A `.ts` module is a one-function change in the generator and one import line.

### 2026-12-01 — S161: topic pages hide their title, and a partitioned heading may not carry characters the slugger does not model
Context: A topic page's first line is its section's `##` heading, and Docusaurus also renders the front-matter title, so each page would show the heading twice. Separately, the index page's inline `<a id>` and every rewritten link depend on the generator computing the same anchor Docusaurus will, and github-slugger's treatment of markup inside a heading is not worth reimplementing.
Chosen: topic pages carry `hide_title: true` beside `title` and `sidebar_label`, so the `##` heading is the only one shown and its anchor is unchanged. A heading in a partitioned block containing any of `_ ~ [ ] < > { }` fails the generator naming the page and the heading, rather than guessing its anchor; none of the core's 48 headings does. Relative links inside a topic page are rebased for the extra directory depth, and links are rewritten in generated pages only.
Rejected: **Letting the title render twice.** A visible defect on every topic. **Modelling markup in slugs.** Code and tests for characters no heading has used. **Rewriting authored pages.** The generator owns generated output only, which is why the gate reports them as warnings instead.
Reversibility: cheap. Both are generator behaviour; the guard can be widened when a heading needs it.

### 2026-12-01 — S162: an exemption without a reason does not exempt, and the page budget is measured in bytes
Context: S162.2 puts the engine-page budget in `.config/DocumentationRules.psd1` and requires each exemption to carry its reason, and S162.3 requires the gate to fail on one without it. The open choice was what a reasonless exemption does to the file it names, and what unit the budget is in.
Chosen: the budget is 65,536 bytes, the file's length on disk, because the gate can read it exactly and the 64 KB figure in D10 §3.5 is already a byte count. An exemption with a missing or blank `Reason` is an Error naming the rules file and the exemption, and it does not exempt: the file it names is checked against the budget as well, so removing a reason can never turn a failing gate green. Both generated kind contracts partitioned without tripping the heading-character guard of S161, and their largest topic is 58,836 bytes.
Rejected: **Counting characters or tokens.** The gate would need a tokenizer to be exact, and bytes bound both. **Letting the reasonless exemption still exempt.** Then the second Error would be the only signal, and fixing it by deleting the entry would hide the file.
Third exemption found in CI: `docs/docs/engine/CHANGELOG.md` is regenerated by the shared docs workflow before the gate runs and reached 83,076 bytes there, against 8,165 in the committed copy, so the first run of the budget failed on a page this repository does not author. It is exempted with that reason; S162.2 named two exemptions and was written without seeing a CI-only file.
Reversibility: cheap. The budget and the exemptions are one entry in the rules file.

### 2026-12-02 — S163: spans are scanned in authored files only, and a generated page gets its spans from its source
Context: S163.1 rewrites every fact span "in the Markdown files the gate scans", and the generator also writes pages (`docs/docs/engine/`, the homepage) from sources that are themselves scanned. Scanning a generated page would make one stale span fail twice, once in the source and once in each copy.
Chosen: the scan covers the files `build/Test-Documentation.ps1` scans, less `docs/docs/engine/` and the generated files `.config/DocumentationRules.psd1` registers. A span in a canonical `design/` file is rewritten before blocks are extracted, so a generated page carries the corrected text and `-Check` reports the stale span once, at the source line. Spans inside fenced or inline code are syntax documentation and are never spans. A marker with no partner on its line is a failure, though S163.3 names only the stale and unknown-name cases. `live-slices` counts every `## S<n>` heading above `## Landed`, done or not, because that is what D10 §3.4 names. The homepage keeps the markers as HTML comments, which the site build drops from the rendered page.
Rejected: **Scanning generated pages too.** Duplicate failures for one cause. **A second span syntax for a block.** Not needed by any of the five facts, and S167 owns example spans.
Reversibility: cheap. The scan list and the table are both in the generator.

### 2026-12-02 — S164: the map links to GitHub for what the site does not build
Context: S164.3 asks for a contract link and four evidence columns. `design/` and `src/` are not in the docs build (`docs/` is the whole Docker context), so a relative link out of the map would break the production build under `onBrokenLinks: 'throw'`, and the contract's anchors live on topic pages that S161 renamed.
Chosen: a contract, planned, implemented or record link is a `https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/<path>` URL, which the build does not check and GitHub slugs the same way the gate does. A consumer citation links its results file the same way and the entry's repository commit on that repository. Links to site pages (`/docs/capabilities#<id>`, the audience `Start` lists) are site-absolute, so Docusaurus checks them. The generated pages open with front matter, so the first-line obsolete scan cannot find them; `docs/docs/start/` is pruned by directory instead, as topic directories are. A capability is an `###` heading with an explicit `{#<id>}` followed by its five evidence lines, not a row of a table: the production build's anchor check did not resolve the `<a id>` precedent from the retired W anchors inside a table cell on this page (it failed all 21 links from the audience pages), and a heading id is what it resolves. S164.3 asked for one table per `Area`; the `Area` is still the `##` section.
Rejected: **Linking contract sections to their topic pages.** It ties the map to S161's file names and breaks silently when a section moves. **Reading the repository state from git for the "main" branch.** The map would then differ between checkouts and `-Check` could not be offline.
Reversibility: cheap. The links are one scriptblock in `Get-CapabilityOutput`.

### 2026-12-02 — S165: the checker's settle cap is the engine's, one step tighter than the script it came from
Context: contract §19 says the Tier-3 search moved into the package unchanged, and S165.2 says it respects `SETTLE_STEPS`. The script's comparison, carried over by S165, skipped a state only when its auto/random chain was longer than `SETTLE_STEPS`. `settle` looks at no more than `SETTLE_STEPS` nodes, the landing node included, so a chain of exactly `SETTLE_STEPS` pass-throughs throws in real play while the checker reported its ending `reachable` with `bounded: false`. The independent review of the S165 pull request found it.
Chosen: the checker stops a path at `SETTLE_STEPS` pass-throughs, so such an ending is `unknown` and the report is `bounded`, as for any other path that would trip the guard. This departs from "unchanged" by that one comparison. The two committed campaigns print the same reports as before.
Rejected: **Keeping the script's comparison.** The checker would call an ending reachable that no session can reach. **Reporting it `unreachable`.** The search treats every cap alike, and a separate verdict would be a contract change.
Reversibility: cheap. One comparison and two tests.

### 2026-12-02 — S167: the example typechecks against source and runs against the package
Context: S167.1 lets the example import only the two published entry points, S167.2 asks `npm run typecheck` to cover it, and S167.3 runs it against the built package and the packed archive. CI typechecks before anything is built, so at that point the package's own name resolves to no type declarations. D10 does not say how a span marker is recognised, or which file types have a fence.
Chosen: `src/engine/tsconfig.examples.json` maps the two package names to `src` for typechecking only; the two runs resolve the published `exports`. The packed run is a separate `example` script in `consumer-smoke/` that copies the folder in, so its imports resolve to the installed archive and the release flows that run the smoke are unchanged. The example's check step fails on `reportHasFailures` alone, so an `unknown` verdict passes. A span marker is a whole line starting at column 0, a marker elsewhere outside code is a failure, only `.ts`, `.js` and `.mjs` files can be inlined, and region markers nested inside a named region are dropped. The journey page names `0.16.0`, the next minor after the published `0.15.0`, as the first release carrying the two exports.
Rejected: **Building before typechecking.** It reorders the shared CI workflow for one folder. **Typechecking the example only in the package gate.** S167.2 names `npm run typecheck`. **Running the example inside the existing consumer smoke script.** Every release flow that runs the smoke would then run it. **Naming no version on the page.** S167.5 asks for one.
Reversibility: cheap. All of it is build configuration and one sentence of the page, which is wrong if the next release takes another number.

### 2026-12-02 — S168: the working instructions are cut to their budgets by moving, and the imported-rules record lives here
Context: `CLAUDE.md` was 38.6 KB and loaded into every session, and `agent.md` was 14.4 KB and read before every change. D10 §3.5 sets 16 KB and 8 KB. S168.2 requires each removed section to have one named home and a link to it.
Chosen: reference and narrative moved to a new authored guide page, `docs/docs/guide/repository-notes.md`; what concerns building the site moved to `docs/docs/guide/documentation-site.md`; what the kit's shared rules already say is left to them. The rules that stay are not reworded. Both budgets are in `SizeBudgets` at severity Error. The record of what was imported from the blog repository is history rather than a standing instruction, so it moves to this entry, as written, under *The imported-rules record* below. Its second item counts three required checks where `CLAUDE.md`, *Validation*, names two; that is not reconciled here.
Rejected: **A decision entry for every moved section.** Most of it is reference a reader looks up, and this file is already long. **A larger budget or an exemption.** D10 set the figures, and an exemption on the file the budget exists for would make it decoration. **Rewording the rules to save bytes.** Out of scope, and a quiet change of meaning is the risk of a size cut.
Reversibility: cheap. The text is moved, not discarded, and each budget is one entry in the rules file.

**The imported-rules record**, from `CLAUDE.md`, *Imported From the Blog Repository — and What Did Not Transfer*:

The conventions above were reconciled from `The-Running-Dev`'s blog-repository guidelines.
Recorded here so the same reconciliation is not redone, and so the non-transferring rules are
not re-imported by someone reading that document next to this one.

**Two of its rules are inverted here and must not be adopted:**

1. *"Do not restore `build/ConvertTo-DocumentationHomepage.ps1` or `docs/src/pages/index.md`"*
   — correct there, because its blog owns `/`. **Both are load-bearing here**: `routeBasePath`
   is `'docs'`, so the README *is* the site root, generated into `docs/src/pages/index.md` and
   drift-checked by `.config/DocumentationRules.psd1`.
2. *"Required PR checks are"* — it lists two. This repo requires **three**; `engine` has no
   equivalent there and is this repository's most valuable gate.

**Absent here, so the rules referencing them do not apply:** `tools/blog-mcp/` (and every
`blog_*` tool), `docs/blog/`, `docs/src/pages/blog/`, `MILESTONES.md`, `.config/blog.json`,
`build/Test-DocumentationArtifact.ps1`, `.agents/workflows/`. There is no blog, no
front-matter/tag/slug contract, and no `/welcome/` route — this repository publishes specs
under `/docs/`.

### 2026-12-03 — #688: the S168 leftovers are settled by pointing at the kit's rule, and the contradictions by the owner's calls
Context: the independent review of the S168 cut found rules held in two places, references to text that had moved, and three contradictions between `CLAUDE.md` and the kit's `AGENTS.shared.md`: who merges, who resolves review threads, and how many checks are required.
Chosen: `CLAUDE.md` states that a pull request merges only through the kit's `tools/merge-pull-request.ts` as part of an assigned plan, and that auto-merge is never enabled. A review thread that a validated fix satisfies may be resolved by the agent; an ambiguous finding stays open and is reported; posting a reply still needs authorization. Branch protection on `main` requires exactly two checks, `engine / Result` and `docs / Build`, strict, read from the repository's protection settings; this corrects the S168 entry, which counted three required checks in its imported-rules record and left the disagreement with `CLAUDE.md` unreconciled: the count is two. The S168 entry is left as written. The repository notes drop the model-tier table and the `max` rule, which the kit's *Models* holds, and the staging rule, keeping only the near-miss. `invoke-done-housekeeping.ts` is the kit's delegated branch deletion; `invoke-housekeeping.ts` wraps it and is what `/agentkit:next` runs.
Rejected: **Editing the S168 entry or annotating it in place.** Decision entries are append-only, so this entry carries the correction. The record's "The conventions above" is likewise left as written: it referred to `CLAUDE.md`'s Working Conventions, where the text stood before it moved. **Keeping the user as the merger.** The kit delegates the merge to its script, and the assignment that starts a plan already authorizes it.
Reversibility: cheap. Wording in four files.

### 2026-12-03 — S169–S174: two private assessments are sliced, and the owner settles capture freshness and legacy replay
Context: the 2026-11-29 engine assessment and the 2026-11-30 research findings, held in private notes, were matched against `main` at `760efb7`. F1 (registry ownership) was done by S147, F4 (the replay gate's missing suites) by S143, and the World-Graph budgets and consumer exact-archive checks are done on the engine side by S148–S155. F2, F3 and F5, recommendation 4 and the first two research experiments were open.
Chosen: six slices. S169 makes a capture read the stored record and take it when its `revision` is newer than the cached one; the owner chose this over documenting that capture is cache-first. It supersedes, for capture only, the S139 entry *capture reads the record without caching or pinning it*, whose cache-first order assumed one layer per persistence. S170 gives a logged action the kind now refuses its own code, `history_not_replayable`; the owner chose a new code over keeping `invalid_state` and documenting it, because a host cannot otherwise tell a lineage that can never be branched from a log written before a kind tightened its params. S171–S174 are the demo, the continuation parity test, the trace checker and the session diagnostics, all four of which the owner chose to slice. Experiments 3–5, a branch's stale read, archive restore time and the Hollow Moon kind request go to the register, *Found by the 2026-11-29 and 2026-11-30 assessments*.
Rejected: **Documenting capture as cache-first.** The fixture would still omit committed history without saying so. **`invalid_state` with a detail field.** `SessionStoreError` carries `code` and `operation` only, and every client renders `code`; a field would be a second, unregistered vocabulary. **Slicing the Hollow Moon kind now.** A new kind is design-tier, and its implementation is not approved.
Reversibility: cheap until S169 and S170 land. After S170, the code is a registered reason code, which is additive and never renamed.

### 2026-12-03 — S169: a capture reads the durable record under the session lock and takes the newer revision
Context: the S139 entry *capture reads the record without caching or pinning it* took the cached record whenever one existed. With two layers over one persistence, a layer holding a stale entry captured a session without the other layer's committed submissions. The owner chose on 2026-12-03 to read the durable head rather than document capture as cache-first.
Chosen: for capture only, this supersedes the S139 read order. With persistence, `captureSession` reads the stored record inside `runExclusive` on the session's lock and takes it when its `revision` is higher than the cached record's, else the cached one. It never calls `peekSession`, so a read already in flight is not joined; the locked read is newer than it. A throw is `storage_failure` and a miss in both is `unknown_session`, under `"captureSession"`. Without persistence the S139 path is unchanged. Nothing is cached and the cached record is not replaced, so a capture changes no later command's read.
Rejected: **Refreshing the cache with the newer record.** It would make capture a write to the layer's state, which S139.4 forbids, and would hide the staleness from the commands that own refreshing. **Taking the stored record at an equal revision.** The cache and the store agree at an equal revision unless something wrote behind the layer, and the cache is the record a commit publishes in place.
Reversibility: cheap. One branch in `captureSession`; the contract sentence states the guarantee. Not covered, and unchanged from S139: when another layer has deleted the stored row, a layer still caching the session captures its cached record rather than refusing with `unknown_session`. Revisit when a host deletes sessions while another layer may still hold them.

### 2026-12-03 — S170: a logged action the kind now refuses is `history_not_replayable`, not `invalid_state`
Context: a kind can narrow what it accepts without a `kindVersion` bump (S136–S138). A save written before that loads, continues and reads `replayCompatible: true`, but re-running its log fails, so `branchSession` and `captureSession` refused it with `invalid_state`, the code they also use for a migrated or non-replay-compatible lineage. A host could not tell the two apart. The owner chose on 2026-12-03 to give the case its own code.
Chosen: `history_not_replayable` joins `SessionStoreErrorCode` and `BASE_REASON_CODES`, in the session-lifecycle group beside `invalid_fork_point`, with a shipped `core.reason.history_not_replayable` string that registry construction protects. The shared replay plan raises it when a logged action is refused, for branching and capture alike. A recorded content entry that no longer adopts stays `invalid_state`, because it is 07 §6's divergence, a different cause. Proven on a save written by the published `0.13.0` package, committed as `fixtures/saves/world-graph-0.13.0-undeclared-key.json`.
Rejected: **`invalid_state` with a detail field.** `SessionStoreError` carries `operation` and `code` only, every client renders `code` through the string table, and a field would be a second, unregistered vocabulary. **Keeping `invalid_state` and documenting the ambiguity.** An operator still could not count the case, and a host could not tell a player their save plays on. **Raising the new code for a refused adoption too.** That would merge two causes the contract separates.
Reversibility: additive and permanent. A registered reason code is never renamed or removed; a host that matched `invalid_state` for this case sees the new code from this release.

### 2026-12-03 — S174: the session layer records replay, persistence and capture, and S174 runs before S173
Context: S174 sliced four `session.*` records. Planning it against S173 showed that the trace checker's lifecycle model (S173.3) needs save and load in the trace, and nothing records a load; `core.migration.applied` is contracted (05 §8) but has no emit site. The owner chose on 2026-12-03 to wire both: S174 adds a fifth record, `session.load.completed {replayCompatible}`, and runs first; S173 depends on it, reads save and load from S174's records, and emits `core.migration.applied` on a migrating load in `engine.ts`, which needs no contract change.
Chosen: five records, all `scope: "system"`, in 05 §8.1. Replay, save, load and capture completion are `info`, which 05 §7 already lists for "save written"; a refused replay is `warn`, since it is recoverable and worth noticing and is not an engine fault. A branch's replay records are attributed to the source session and attempt, because the replayed history is the source's, and the branch command takes one span, so the branch's own engine records share its trace. A capture emits no `session.replay.completed`: S139.4's silence covers the replay, and the capture's own record says what it took. `storedNewerThanCached` is `false` when nothing was cached. `durationMs` is two `Clock` readings parsed by hand in `core/session/events.ts`, and is omitted when either is not ISO-8601. S139.4's test is amended from "emits nothing" to "emits only `session.capture.completed`", as S174.4 states.
Rejected: **A lint exception for `Date.parse`.** The determinism guard keeps `Date` out of `src/`, and the clock's own module is its one sanctioned reader; a forty-line integer parser keeps the guard whole. **Attributing replay records to the new branch.** The branch's id does not exist until the replay succeeds, so a refusal would have no session to name. **`storedNewerThanCached: undefined` when uncached.** An absent field reads as unknown; with nothing cached the stored record is not newer than anything.
Also: `durationMs` is omitted when the clock steps backwards, and the parser refuses a day past its month's end or an out-of-range zone offset, so the "no duration rather than a wrong one" claim holds. Contract F4's enforcement note said capture "reads nothing a clock or `IdSource` supplies"; capture now stamps its own emitted record with both, so the note is narrowed to what F4 guarantees: nothing they supply reaches the fixture. F4's guarantee is unchanged.
Reversibility: additive. Event names are never renamed (05 §3.1); the fields may grow.

### 2026-12-03 — S173: a migrating load records each migrator, and the trace checker reads stages from event names
Context: S173's trace checker needs a migration in the trace, and the S174 entry placed `core.migration.applied` in `engine.ts`. `Engine.migrateState` is a pass-through to `deserialize`; a save is migrated in `resolveSaveEnvelope`, which can run a kind migrator, a campaign migrator, or both, and returns only the migrated state. The owner chose on 2026-12-03 one record per migrator over one per load.
Chosen: `resolveSaveEnvelope` returns the migrators that ran, in dispatch order, and `loadGame` emits one `core.migration.applied` for each, kind first, with an additive `migrator` field beside `fromVersion` and `toVersion`. The records are game-scoped at the seq the migrated state stands on, including a restamp entry, and precede `session.load.completed` in the load's span. They are emitted only once the loaded session is written, so a load that fails leaves no record of a migration into a session that never opened. `session.load.completed` gains `migrations`, the count it emitted, because a dropped migration is otherwise invisible: a load that migrated nothing and one whose record went missing read the same. The checker's world-graph stage is the tick-pipeline system that emits an event, read from `tick/order.ts`; the kind emits no per-system event, so a name two systems emit maps to both stages and the checker takes the earliest one not behind the current stage. A session's records before the one that opens it are allowed only inside the opening resolution's span, and are then held to the same seq rules as any later record: `createGame` derives a stream and runs the kind's `init` before `core.game.created`, and a migrating load can adopt offered content before `session.load.completed`, which moves the seq the next action stands on. A load's migrations must run kind before campaign, each at most once, at one seq. A session that never opens may leave diagnostics but no progress: an action, an ending, a migration or a save.
Rejected: **Emitting in `engine.ts`.** Nothing there migrates a save. **One record per load naming both version pairs.** It would need a second shape for the two-migrator case, and the §8 row already names one `fromVersion` and `toVersion`. **Inferring a dropped migration from `replayCompatible: false`.** A save written non-replay-compatible reads the same with nothing migrated.
Also: a branch's replay records belong to the source session (05 §8.1), so the lifecycle model does not cover `branchSession`; replay equivalence holds branches to their source. Detecting a reordered `tick.finalized` relies on the next pipeline event, since `alert.raised` carries no tick, so the checker names the first record that makes the trace impossible rather than the moved one.
Reversibility: additive. Event names and their fields are never renamed (05 §3.1); `migrator` and `migrations` may only grow.

### 2026-12-03 — S175: the packed consumer is credited only for the archive it installed, and 0.15.0's evidence is its publish run
Context: the consumer-matrix verdict credited `consumer-smoke` to the release job's result alone, so the retained `0.15.0` verdict counted a smoke that installed the validation run's later `src/engine` archive (`2dee41e1…`), not the record's (`e3da18dd…`) (#700).
Chosen: `consumer-smoke/install-engine.mjs` hashes the exact file it hands to `npm install`, before the install, and writes the digest to the file `ENGINE_INSTALLED_SHA256` names; the Consumer stage publishes it as the release job's `installed` output, and the aggregator's `--engine-archive` passes the entry only when the job succeeded and the digest is the record's `archiveSha256`. The Negatives stage runs the aggregator against a record prepared for this archive, once as a control that must credit the entry and once with the digest replaced, which must exit 1 naming both. `0.15.0` is reconciled from publish run 45878037211, whose Consumer stage installed the archive recorded as `e3da18dd…` before the smoke and re-checked after it; the retained file keeps validation run 46702173657 and its note unchanged and gains that evidence on the entry.
Rejected: **Hashing in the PowerShell stage before `npm run install:engine`.** It would hash a path the install script then resolves on its own, so a resolution difference would credit one file and install another. **Re-running a validation for `0.15.0`.** A dispatch packs the branch's `src/engine`, which has moved on, so it cannot produce the record's archive; the publish run already holds exact-archive evidence.
Also: a validation run between releases never installed the record's archive, so its `consumer-smoke` row is not credited. How that surfaces is the next entry.
Reversibility: the `installed` output and `--engine-archive` are additive; dropping the binding restores the job-result-only credit #700 found wrong.

### 2026-12-03 — S175: a validation run reports the packed consumer's archive mismatch, and a publish run fails it
Context: S175's first validation run (47169292595) failed the `consumer-smoke` row as designed, and with it the `consumer matrix verdict` check. That check is not required, but the kit's merge script refuses a pull request with any failed check, so every pull request touching the release paths between releases would have been unmergeable until the next record was prepared.
Chosen: the aggregator takes `--mode validate|publish`, passed from the release job's resolved mode. In `publish`, or when the mode is empty or omitted, an installed archive that is not the record's fails the entry. In `validate` the entry reads `would-refuse`, the summary names what a publish would refuse, and the verdict holds. A failed release job or a missing installed digest fails in every mode. This is the matrix guard's own rule in `verify-release.mjs`, which already reports in a validation run what a publish would refuse. The Negatives stage runs the replaced-digest case in both modes.
Rejected: **Merging such pull requests by hand.** It bypasses the one merge path this repository allows, every time. **Making the verdict job optional or `continue-on-error`.** It would hide a failure in publish mode as well, where the row must block. **Defaulting the mode to `validate`.** A caller that forgets it, or a release job that failed before resolving its mode, would get the lenient verdict.
Reversibility: dropping `--mode` restores strict failure in every run; the `mode` and `wouldRefuse` fields on the aggregate record are additive.

### 2026-12-03 — Plan S176: checkpoint and event digests are adopted for captures, recorded live on the session record
Context: #699 asked which replay workflows need exact checkpoint or event comparison, and whether to adopt digests or defer them. The `Outcome` oracle (07 §3) is deliberately small so it survives versions; it says that a fixture diverged and at which decision, never which step's state first differed. `captureSession` rebuilds a fixture by replaying the stored log (08 §2) and does not compare the result with the stored state, so a digest taken during capture is replay output and can never disagree with a later replay under the same engine.
Chosen: the owner adopted digests for captured fixtures on 2026-12-03, and chose on the same day to record them live. Each committed log entry appends a checkpoint (`seq`, engine version, `state` and `events` digests) to `StoredSessionRecord`; capture and branch copy them; an `/authoring` comparison replays a fixture and names the first differing entry among checkpoints recorded under the running `ENGINE_VERSION`, beside an unchanged verdict. The workflow that needs exact comparison is diagnosing a captured production session: which step a same-version replay first stopped matching what was played. Version scope is per checkpoint, not per fixture, because a session can continue across an engine upgrade. Host timestamps are outside both digests by construction (engine events, not stamped records); `gameId` is normalized; private payloads are present only as digests of state the fixture's seed and submissions already reproduce.
Rejected: **Deferring.** The owner chose to adopt. **Digests taken during capture's replay.** No storage change, but they only catch a different machine or run of the same version disagreeing with the capture, never production disagreeing with replay. **Digests in golden files or the determinism harness.** The harness compares a build against itself, and its golden serialize files already compare bytes; a digest would add nothing there. **Digests in the save envelope.** It would change a persisted, versioned format for a diagnostic; a loaded session starts without checkpoints instead. **Letting a checkpoint mismatch change the verdict.** Every engine upgrade would turn checkpoints into divergences, which is what 07 §3.4 exists to prevent.
Reversibility: the record and fixture fields are optional and additive, so dropping them leaves every existing record and fixture valid; removing the comparison from `/authoring` would be a breaking export change once released.

### 2026-12-03 — S176: a checkpoint is taken beside the commit it describes, and a comparison that cannot replay says so
Context: the S176 plan entry fixed what a checkpoint holds and who may write one. Implementing it left four choices the plan did not settle: where the events an entry emitted are collected, what happens when an entry cannot be digested, what `compareCheckpoints` returns for a fixture whose content is gone, and which submission a missing entry is attributed to.
Chosen: an event tap sits between the engine and the session's own emitter, and every commit site, including an adoption that commits in an action's write, takes the events the tap collected around exactly one engine call; the replay runner builds its checkpoints through the same function over the same tap, which is what keeps a live digest and a replayed one comparable. An entry whose events cannot be digested (a non-finite number in a kind's event data) gets no checkpoint and its commit proceeds, because a diagnostic must never refuse a player's action. `CheckpointComparison` gains `unrunnable`, mirroring `ReplayResult`, rather than throwing on withdrawn content. When the replay committed nothing at the first recorded `seq`, `actual` is `null` and `index` is the first submission that tried to commit there, or `submissions.length` if none did. The corpus test captures all 26 committed fixtures with checkpoints and compares them: an RNG-order mutation in the simulation and story-graph kinds is named at a `state` digest in the same entry the verdict diverges at, and an event-payload mutation that leaves every verdict a match is named at an `events` digest in all 15 simulation fixtures.
Rejected: **Collecting events from the host sink.** It sees stamped records, so a digest would include a timestamp or span. **Refusing the commit when the digest throws.** It turns a diagnostic into a new way to lose an action. **Throwing on withdrawn content.** A host diagnosing a captured session would then need two error paths for one condition the runner already names.
Also: four RNG draws are exercised by no committed fixture (world-graph `effects.ts` and two in `pipeline.ts`, simulation opportunities in `endOfWeek.ts`), so a mutation there is caught by neither the verdict nor checkpoints until a fixture reaches them. Digesting the full canonical state costs about 3 ms a commit in pure JavaScript; the 1,066-entry long-horizon fixture takes about 4.8 s against 1.5 s without.
Reversibility: `unrunnable` and the `index` rule are part of the `/authoring` export once released; the tap is internal.

### 2026-12-03 — Plan S177–S183: Hollow Moon's journey extends story-graph, and its implementation waits on a brief amendment
Context: #698 asks the engine to own Hollow Moon's journey for one route, Briarhaven to Debt-Fang, while the game keeps its arena. The register entry *Hollow Moon asks for an engine-owned kind* assumed a new kind, because story-graph has no travel, equipment, pending encounter or typed result. Read against 10 §1a, most of that is data story-graph already interprets: locations, items, equipment and gold are variables, and travel and secret encounters are choices with requirements. Three things are not: a choice that takes a typed value (the health a wave ended with), a branch on state with no player choice (the last wave, a level-up, a health cap at the current maximum, all without comparing two variables, which 20-contract §18 forbids), and accepting a reported result exactly once. A fourth is a baseline for a save the game wrote before the engine owned its journey. The game's own code, read at HollowMoon `05932437`, draws from its random generator only for a 30% purse on first visiting a location with no waves, so the route draws nothing.
Chosen: the owner chose, on 2026-12-03, to extend story-graph rather than add a fourth kind, to amend the brief first, and to slice the whole issue now. S177 characterizes the route from the game's code and changes no engine code. S178 gives a choice declared, bounded parameters, with bounds that may read a variable, and a consequence that writes one. S179 adds a branch node that settle resolves. S180 makes a choice keyed by a run accept one result per run and step, refusing a retry with `already_accepted`, an old run or step with `stale_result` and a different result with `conflicting_result`. S181 is the `hollow-moon` campaign, first route only, with every authored id and number kept. S182 imports a pre-engine save as a logged choice at the start, and discards the game's `rngSeed`: the engine's stream starts from the session seed, which changes nothing on a route that never draws. S183 packs the candidate without publishing it and records its digest for HollowMoon #11. S178–S183 wait on the brief: 00 §4 says a client never computes an outcome, and here the host's arena computes the health a wave ended with. The amendment is the owner's, through `/agentkit:brief`. S177 does not wait.
Rejected: **A fourth kind.** Recommended to the owner and declined: it would add a `KindId`, a registry entry and a second content model for what is mostly story-graph's own data, and the brief's "v1 ships three kinds" would need amending too. **Comparing variables in a `Condition`.** 20-contract §18 keeps the operator set closed; a branch node over constant comparisons, generated per level by the campaign's author, covers the level curve and the health cap. **Carrying the game's `rngSeed` into the engine.** It would make one campaign's random stream differ from every other campaign's for no route behaviour. **Characterizing first and designing after.** Recommended to the owner and declined in favour of the full set now.
Also: the run id is a counter in the state, not a random draw or a host value, so it survives a save and reload, and an abandoning choice moves it on. Arena input replay and the rest of the map are separate work, as #698 says.
Reversibility: S178–S180 are additive to story-graph: every new field is optional, every new code additive, and every existing campaign, state and golden stays byte-identical. Removing them after release is a breaking change to the story-graph contract. The campaign is content and can be withdrawn.

### 2026-12-03 — S177: Hollow Moon's route is read from the pinned commit, and the transcript records a wave the game resolves after death
Context: S177.1 asked the script to refuse a checkout whose `HEAD` is not the pinned commit. The owner's checkout sits on a later commit with uncommitted edits, including to `campaign.ts`, and is theirs to keep that way. HollowMoon is private, so CI cannot hold the game. And S177.4 expected every journey call after a death to refuse, but the game's `resolveWave` does not check its defeat flag.
Chosen: the script reads `outputs/moonstone-mvp/src/campaign.ts` with `git show` at `05932437`, whatever the checkout's `HEAD` or working tree, and refuses when the commit is absent or the file's SHA-256 is not the characterized one; it writes the file to a temporary directory outside the checkout and imports it with Node's type stripping, so it runs under `node`, not `tsx`. The committed transcript holds 17 steps across nine paths, 7 of them refusals. CI checks the transcript against the slice's numbers and against arithmetic recomputed in the test (the generator's first eight states, the rewards, the potion, every refusal leaving its state untouched); regenerating it from the game runs only where `HOLLOW_MOON_REPO` names a checkout. The wave after a death is recorded as the game does it: it pays the road's reward while the defeat flag stays set. The game's own client never calls it, because loading a dead save shows the death screen.
Rejected: **Refusing on `HEAD`.** It would make the owner move their checkout to run a read-only script, and binding to the file's hash already proves the bytes are the pinned ones. **Vendoring `campaign.ts` so CI can run the game.** It copies a private repository's source into a public one. **Recording the wave after death as a refusal.** The transcript is what the game does; S181 must refuse it, with a reason code, because the engine has no client to rely on.
Reversibility: a script, a fixture and a test; nothing ships in the package.

### 2026-12-03 — Brief: a trusted host may report a bounded encounter result, and no client may
Context: 00 §4 said a client never computes an outcome. Hollow Moon, the example that prompted this, keeps its arena outside the engine, and the arena works out the health a wave ended with, so S178–S183 waited on the owner's amendment of §4. `/agentkit:brief` on 2026-12-03 found §4 readable two ways at very different cost (every outcome from the engine, or a bounded result from outside it), the brief silent on whether an application that embeds the engine is a client, on whether a choice may carry values, on what "the identical game" means for an AI where an outside result is needed, and on whether replay needs those results; and the MVP's Honest criterion ("a client contributes nothing but the order of the actions it submits") false as written once §4 loosened.
Chosen: the owner's decisions of 2026-12-03, written into 00 §4 and the MVP's Honest criterion. The engine owns its state, rules and consequences. A campaign may explicitly declare a bounded result from gameplay a trusted host runs; the engine validates it and decides what it means. Browser, text and MCP clients present and submit player choices; only the trusted host integration reports an encounter result, a separate category of input from a choice, accepted once for the pending step, with an invalid, duplicate, stale or conflicting report rejected. A player choice may carry values the campaign declares. The same ordered inputs produce the same decisions for a human and an AI; where a live encounter needs a host result both depend on the same host, and an AI has no path of its own to supply one. Accepted results are recorded engine inputs, and replay uses them. The Honest boxes stay scoped to the Bureaucracy arc; a campaign that accepts host results must prove that no client can submit one and that the engine validates and applies each once. That requirement is prose, not a new box, so the MVP's "every box is checked" stays true. The owner also decided, without brief text: the three v1 kinds may gain additive features during stabilization, and the three game directions in Vision §2 are flagships, not a closed list.
Rejected: **The absolute reading of §4.** Moving the arena's rules into the engine would pull live combat into a text-first engine to host one game. **Letting any client submit the result as a parameterized choice.** An MCP agent could then supply its own health value, which is the special AI path the owner ruled out.
Also: the plan's S178, S180 and S181 carry the wave result as a choice parameter that every client is offered (S181.2 resolves the pending wave with `{ run, step, hp }`, S180 keys a receipt on a choice). The amended §4 makes the host result a separate input no client can submit, so those slices no longer match the brief as written; their blockers are left in place until the owner decides how they change. The other `/agentkit:brief` findings of 2026-12-03 stay open: the platform and cross-machine assumptions, concurrency within one session, the trust boundary, done criteria beyond the MVP, and the unchecked "new games without touching the engine" goal.
Reversibility: brief text; reverting it re-blocks S178–S183. Once a host-result input ships in the contract, removing it is a breaking change.

### 2026-12-03 — Plan S184–S185: a host result travels through an input only the host holds, and S180 is dropped
Context: the brief amendment of 2026-12-03 made a host-reported encounter result a separate category of input that no browser, text or MCP client can submit. The plan written before it carried Hollow Moon's wave result as a choice parameter every client is offered: S181.2 resolved the pending wave with `{ run, step, hp }`, and S180 keyed a once-only receipt on that choice, with the run and step held in campaign variables. The owner asked for S180 and S181 to be re-planned for host-only results.
Chosen: **a host-only result channel beside the action log, sliced as S184 and S185.** The contract gains `ResultReport` and `PendingResult`, a `LoggedResult` entry (`system: "result"`), optional `Kind.pendingResult` and `Kind.acceptResult`, and `Engine.pendingResult` and `Engine.reportResult`. The session-facing door is `SessionLayer.pendingResult` and `SessionLayer.reportResult`, never `SessionStore`: the layer is already where host-only operations live (`forget`, `captureSession`), and `SessionStore` stays one-to-one with the MCP tools, so no client is handed a way to report. Story-graph declares an awaited result on a choice node (`awaits`), reusing S178's value declarations, so a player's values and a host's are checked by one rule. The engine keeps the ticket that names the step waiting on a result, counting transitions onto an awaiting node, so a campaign declares no run or step variables and abandoning a wave is a choice that re-enters the node. S184 delivers the channel, validation, `no_pending_result`, `invalid_result` and `stale_result`, and replay; S185 adds the remembered last result that tells `already_accepted` from `conflicting_result` across a save and reload. A log carrying a result is `formatVersion: 3`, so an engine that predates S184 refuses it rather than reading the entry as an epoch, which `isEpochEntry` (`"system" in entry`) would. S180 is `dropped`, its criteria retired; S181.1–S181.4 are retired and restated as S181.7–S181.10; S178 and S179 lose the brief blockers, and S178's motivation now names the player's values and S184's reuse of them. S181.10 states the one expected difference from the S177 transcript: the game resolves a wave after death and the engine refuses it.
Rejected: **A `by: "host"` flag on `LoggedAction`.** It would keep a host result inside the action path every client drives, where the next client surface could reach it by omission; the brief makes it a separate category, and a separate entry type keeps it one. **Keeping S180 and gating the receipt choice by caller.** The engine has no caller identity to gate on; the only boundary it can enforce is which object a host hands out. **Campaign-declared run and step variables.** They let content forget to advance the step, and they put an engine guarantee (one result per pending step) in the campaign's hands. **One slice for S184 and S185.** The core channel ripples through every log reader (kernel, persistence, session, replay, checkpoints, harness), which is already one sitting; telling a duplicate from a conflict is separable and small.
Also: S182 still imports a pre-engine save through a parameterized choice offered at the start, so any client could submit arbitrary imported values, the same opening the amended §4 closed for wave results. It is not changed here; whether the import becomes a host-only input too is the owner's call before S182 starts. What makes a host trusted stays a deployment decision outside the engine (the brief's open trust-boundary finding).
Reversibility: plan text only until S184 lands. Once it ships, `LoggedResult` and `formatVersion: 3` are in saves and logs, and removing them is a breaking change.

### 2026-12-03 — Plan S182: a pre-engine save imports through the host-only input, not a choice
Context: the S184–S185 plan left S182 importing a pre-engine Hollow Moon save through a parameterized choice offered at the start, so any browser, text or MCP client could submit arbitrary imported values: the opening the amended 00 §4 closed for wave results. The owner decided the import becomes a host-only input too.
Chosen: **the import is an S184 result.** The campaign's start node awaits result `import`, whose values are S178 declarations limited to the route's ids; Hollow Moon translates its save into that report and sends it through `SessionLayer.reportResult`. An out-of-route save is `invalid_result`; an import after the session leaves the start node is `no_pending_result`; a retry is `already_accepted` (S185); a client submitting it as an action is refused as S184.5 requires. S184 gains S184.9 so a start node may await a result from the first state (ticket 1); a start node that awaits nothing leaves the ticket at 0, so no existing state changes. S182.1 and S182.4 are retired and restated as S182.6–S182.8; S182.2, S182.3 and S182.5 stand. S182 now depends on S184 and S185 as well as S181, and its duplicate `Depends on` line is removed. A session that never imports plays as S181 ships it, so S181.10 is unchanged.
Rejected: **Keeping the import a choice.** Any client could hand itself an arbitrary journey, and it would be the one client-reachable input setting state the brief says only the host may report. **A separate import operation on the session layer.** It would be a second host-only door with its own refusals and logging, where the S184 channel already validates, logs, replays and dedupes a bounded host report.
Reversibility: plan text only until S182 lands; the import then lives in the campaign, and changing it is a campaign version bump, not a contract change.

### 2026-12-04 — S178: a parameter's variable bound must be visible, and params are checked before the choice is resolved
Context: S178 lets a story-graph choice declare integer, boolean and enum parameters, an integer's bounds constants or a declared variable's current value, and adds `set_param`. The slice left five things open: which variables may serve as a bound, which refusal a hidden or unknown choice's params get, which choices the view describes, what a variable bound that has passed the other bound means, and whether `set_param` may appear outside a choice's own effects.
Chosen: a `{ var }` bound must name a declared **visible** `int`; anything else is `invalid_param_declaration`, and an undeclared one is `undeclared_variable`. Step 0 checks params against the named choice's declarations before the node kind or the choice is resolved and before anything is emitted, and a `showWhen`-hidden or unknown choice declares nothing, so any key it is sent is `unexpected_params`. `choiceParams` in the view covers every shown choice that declares parameters, requirement-gated ones included, and is absent when there are none and at an ending. A variable bound that moves past the other leaves an empty range, so every submission is `invalid_param` until it moves back. `set_param` in an auto node's or random transition's effects is `undeclared_param`, since only a choice declares parameters.
Rejected: **Any `int` as a bound.** The view shows resolved bounds, and probing `invalid_param` would reveal them anyway, so a hidden variable as a bound hands its value to the client. **`unknown_action` for params sent to a hidden choice.** A client probing with params would then tell a hidden choice from a missing one by which refusal came back. **Describing only available choices.** A client could not render a gated choice's inputs disabled, and `AvailableAction` already lists gated choices. **Rejecting a moved bound at validation.** The range depends on play, not content; Tier 1 rejects only constant bounds with `min` above `max`.
Reversibility: additive. A choice without `params` behaves and projects exactly as before, so removing the feature only breaks content that adopted it.

### 2026-12-04 — S179: a branch node is a pure function of state, and only the authoring search follows the arm a state takes
Context: S179 adds a story-graph node that settle resolves by the first arm whose condition holds, or `otherwise`. The slice left open whether a branch emits its own event, whether it advances `turn`, how each reachability analysis treats arms, what an empty `branches` means, whether `set_param` may appear in an arm, and how the campaign graph labels its edges. It also names the discriminator `type: "branch"`, where every story-graph node uses `kind`.
Chosen: the node is `kind: "branch"`, matching the union it joins. It draws no RNG and adds no event: `settle.step` (with `nodeKind: "branch"`) and `node.entered` already show the path, and the arm's consequences emit the usual state changes. It increments `turn` and counts against `SETTLE_STEPS` as `auto` and `random` do, so a branch cycle trips `settle_guard_tripped` with the existing event. A branch with no arms is `empty_branch` at Tier 1, pathed at the node id; at runtime such a node would take `otherwise`. Tier 2 reachability reads content, not state, so it follows every arm and `otherwise`; the Tier 3 authoring search follows only the arm each explored state takes, exactly as settle does, so an ending behind an arm no reachable state satisfies is reported there, not at load. `set_param` in an arm or in `otherwise` is `undeclared_param`, since only a choice declares parameters. Composition prefixes every arm's condition, consequences and `goto`, and an arm condition reading `ending` makes a module `include_not_module`, as a choice condition does. The campaign graph labels a branch's edges `arm 1`, `arm 2`, … and `otherwise`.
Rejected: **`type: "branch"` as the slice wrote it.** It would make one node the only one discriminated by a different field. **A `branch.taken` event.** It would duplicate what `node.entered` already records and add a catalogue entry no consumer reads. **Not advancing `turn`.** Every other pass-through advances it, and a turn-gated condition would then read a branch chain as one step. **Tier 2 evaluating arm conditions.** Tier 2 has no state; evaluating against initial variables would wrongly call a node unreachable that a later state reaches.
Reversibility: additive. A campaign without branch nodes validates, settles and projects exactly as before; every existing golden and replay is unchanged.

### 2026-12-04 — S184: a host result is a separate log entry with its own ticket, stream and format version
Context: S184 adds the host-only result input the brief amendment and the S184–S185 plan call for. The slice left open where the ticket lives, which RNG stream a result's settle draws from, whether a result emits its own events, which refusal a malformed report or an inactive game gets, how `formatVersion` marks a log that carries both an epoch entry and a result, whether the three codes are base or kind-owned, what `Kind.pendingResult` needs to resolve bounds, the order of the checks, what the view shows, how composition treats a result id, and how capture records a result.
Chosen: the ticket is optional story-graph kind state, absent meaning 0, bumped by `enterAndEmit` on every entry onto an awaiting node, so the start node, a self-loop and a result's own `goto` all issue a fresh one. A result's settle draws from `system:result:<seq>`, never the action stream at the same position. No new event: refusals emit nothing, and an accepted result emits what a choice's resolution would. A malformed report is `invalid_result` and an inactive game or a kind without `acceptResult` is `no_pending_result`, both raised by the engine before any kind is asked, which is why the three codes are base rather than story-graph's. `formatVersion` is 3 whenever the log carries a result, whatever epoch entries it also carries, and `deserialize` refuses a version 3 state without one as `invalid_state`. `Kind.pendingResult` takes the campaign as well as the state, since a bound may read a variable and the declarations live in content. Checks run id, then ticket, then values, so a late report is `stale_result` whatever it carries. The view gains only `awaitedResult`; the ticket and bounds are the host's. A result id is not prefixed under composition, because it names the host's encounter, not a node. The session layer shares one `commitCommand` between actions and results, and capture records a result as a `ResultSubmission` in `submissions`; `acceptedActions` counts actions only. `envelope.ts` and `checkpoints.ts` needed no change, since both already treat the log as opaque entries. Validation adds `empty_result_values`.
Rejected: **The ticket on the envelope.** A wait is this kind's concept; the envelope would carry a field four kinds never use, the duplication the project ledger tracks. **Reusing the action stream.** A result arriving where a choice could have would replay the choice's dice. **A `result.accepted` event.** The log entry and the state changes already record it, and no consumer reads one. **Kind-owned codes.** The engine refuses malformed reports before any kind runs, so it would be raising codes no kind registered. **Values checked before the ticket.** A host retrying a late report would be told its values were wrong rather than that it was late.
Also: the slice text wrote `Kind.pendingResult(state)`; the contract has `pendingResult(state, campaign)`. Tier 3 reachability does not follow an `awaits` `goto`, registered under "Found by S184".
Reversibility: additive for every existing campaign, save and fixture: a log without a result serializes byte-identically. Once a version 3 save exists, removing `LoggedResult` is a breaking change.

### 2026-12-04 — S185: the receipt is checked first, even on an ended game, and only the ticket names the step
Context: S185 makes a repeated host report harmless. The slice left open whether `resultId` takes part in the comparison, what "the same values" means, whether the two codes are base or kind-owned, which file the check lives in, and what a retry of the result that ended the game gets, since S184 had the engine refuse every report against an inactive game as `no_pending_result` before asking the kind.
Chosen: `lastResult` is optional story-graph kind state holding the accepted ticket and an engine-owned copy of the values, written by `acceptResult` in the accepting commit. Step 0 of `acceptResult` compares a report's ticket with it before every other check: equal values (the same keys, each `===`) are `already_accepted`, anything else `conflicting_result`. `resultId` is not compared: the ticket alone names the wait, and a retry that changed the id is still a report for a settled step. Both codes are story-graph's, since only this kind keeps a receipt. `Engine.reportResult` now asks the kind for an inactive game too, with emitters that record nothing, and returns the kind's refusal if it has one; anything the kind would accept there is still `no_pending_result`. The check lives in `result.ts`, where S184 put `acceptResult`, not `advance.ts` as the Touches line wrote, and the engine change is outside the Touches line. `validateState` refuses a `lastResult` whose ticket is ahead of the current one or whose values are not flat primitives.
Rejected: **Comparing `resultId` as well.** A changed id for an accepted ticket would fall through to `no_pending_result` or `stale_result`, and the host would not learn it had sent a second report for a settled step. **Base codes.** The engine never raises them; registering them on the core would ship messages for a kind concept. **Leaving the engine's inactive-game refusal first.** A host whose result ended the game would be told nothing is awaited on its retry, which S185 exists to prevent. **Keeping every accepted receipt.** Every earlier ticket is already `stale_result`, so the history would only grow saves.
Reversibility: additive. A state that never accepted a result serializes byte-identically; once saves carry `lastResult`, removing it leaves them loading with an unread field only if `validateState` keeps tolerating it.

### 2026-12-04 — S181: Hollow Moon's route is a catalogued story-graph campaign, exported nowhere yet, and a wave after death is refused
Context: S181 ships the `hollow-moon` campaign for the first route. The slice left open which surface a host loads it from, given that 20-contract §19 keeps narrative campaigns off the root and Content owns published narrative; whether the demo lists it; how the game's refusals map to the engine's codes; and what happens to the S177 step `wave-after-death`.
Chosen: the campaign lives in `src/campaigns/hollow-moon.ts` with every id and number from the S177 transcript, and is registered in the content checker's catalogue, the replay corpus (`hollow-moon-route`: one abandoned wave, one retried report), the S176.3 session-layer corpus check, which now reports a fixture's host results through the layer instead of skipping them, and the S147 ownership test. It is exported from neither the root nor `/authoring`, so S181 adds no public interface; §19 records it as a pilot, and the surface is decided before S183 packs a candidate. The demo does not list it: a text client cannot report a wave, so the first wave would be a dead end. The game's refusals map to the engine's codes: travelling while a wave is pending and a potion at full health are `requirement_unmet`; an unconnected destination and the toll before the road is cleared are `unknown_action`, because the choice is not on that node; anything after an ending is `session_ended`. S181.10 plays 16 of the transcript's 17 steps through the session layer, compares every recorded value after each, and finds no draw. `wave-after-death` is the one difference the slice names: the game pays the road's reward to a dead player, and the engine refuses, `no_pending_result` for a new ticket and `conflicting_result` for the death's own ticket with other values, leaving the state unchanged. Building the campaign found that the story-graph source builder dropped a choice node's `awaits`; it now keeps it, with a regression test that fails without the fix.
Rejected: **A root export as a second story-graph reference campaign.** §19 says a second reference campaign for one kind wants its own decision, and this one is narrative, which the root's rule and `authoring.test.ts` forbid. **An `/authoring` export now.** A runtime host should not import authored source to play (§19), and S183 is where the pilot's need is concrete. **Listing it in the demo.** It would offer a session no text client can finish.
Also: the Tier 3 search still does not follow an `awaits` `goto` (*Found by S184*). Its revisit trigger has fired, since this route gates the toll and its ending behind results; the content checker runs Tiers 1 and 2 only, so nothing fails, and the entry stays open. Abandoning a wave or drinking a potion mid-wave re-enters the wait and issues a new ticket, so a host must read `pendingResult` again after either. The session compacted four times while this slice was built (the twelfth to fifteenth of this run), which says the slice was large for one context.
Reversibility: a campaign, its tests and a fixture; nothing reaches a public surface. Changing its numbers later changes the replay fixture's outcome, which is the point of the fixture.

### 2026-12-04 — S182: a save imports through a new start node, with `max_hp` derived and the game's `rngSeed` discarded
Context: S182 lets a journey the game saved before the engine owned it continue in the engine, as an S184 result. The slice left open where the import waits, how a value whose bound is another value is bounded, what bounds a count with no maximum, and how the campaign version and the S181 fixture move.
Chosen: a new start node, `start`, offers the town's two choices, the road and a potion, and awaits result `import` (S184.9). The import's declarations derive from the campaign's variable schema, so a variable added later is importable unless it is excluded by name: enums keep the route's ids, booleans stay booleans, and integers keep their declared bounds. Counts with no maximum (gold, experience, potions, the journey turn) are capped at `IMPORT_COUNT_CEILING`, 9,999; the whole route pays 50 gold and 54 experience. The import's effects set every variable from its parameter. Three branch nodes then derive `max_hp` from the imported level, cap health at it, and resume the journey: zero health is `fallen`, a won toll is `debt-fang`, a pending wave re-enters its wave under a new ticket, and otherwise the journey resumes in town or on the road. The cutover (S182.3): the game's `rngSeed` is discarded and the engine's stream starts from the session seed. No route behaviour changes, because S177 measured zero draws; any later content that draws must start from the engine stream. The campaign moves to 1.1.0, and `hollow-moon-route` is re-recorded under it with every wave ticket one higher; 1.0.0 was never exported or packed. A second fixture, `hollow-moon-import`, imports the journey at the Tollkeeper's door, retries the import, abandons the wave and wins it.
Rejected: **Awaiting on `town`.** The town is re-entered after the road, which would issue a fresh import ticket mid-journey. **Importing `max_hp`.** A bound cannot relate two values, so an imported maximum could disagree with the imported level; derived, it cannot. **Uncapped counts.** S178 requires every integer to be bounded.
Also: a session that never imports plays the same steps with none added, so S181.10 passes unchanged, but its first wave's ticket is 2, not 1; the S181 tests that name tickets now name the shifted ones. The session compacted twice while this slice was built (the sixteenth and seventeenth of this run).
Reversibility: a campaign version, its tests and two fixtures; nothing reaches a public surface. Moving the import to another node shifts the tickets again, which both fixtures would show.

### 2026-12-04 — S183: the package carries `hollow-moon` as a portable file, and the pilot candidate is 0.16.0
Context: S183 packs one exact engine build for Hollow Moon's Windows pilot. The open register held two things it needed first: how a host loads `hollow-moon`, which no export carried (*Found by S181*), and which version the candidate carries, since `0.15.0` is published and the release workflow's tag guard requires the manifest version to equal the tag it validates.
Chosen: the owner chose a portable JSON file. The package carries `campaigns/hollow-moon.campaign.json`, `toPortable` of the built campaign with a hidden catalog entry, under the exported subpath `./campaigns/hollow-moon.campaign.json`; `files` gains `campaigns`. `scripts/export-hollow-moon.ts` writes it and `export-hollow-moon.test.ts` holds it to the builder. The candidate is `0.16.0`, the version a later publication of this exact archive would carry, so the record's digest is the one S183.3 compares a published archive against. It is bumped in the same pull request as the file, so the merge commit is the candidate, and the record follows in a pull request that changes nothing under `src/engine`.
Rejected: **A root or `/authoring` export of the builder.** The root publishes no narrative campaign (§19, enforced by `authoring.test.ts`), and `/authoring` is for authoring pipelines, not a game loading content. **Content publishing it.** The campaign keeps the game's ids and numbers, so its source is the engine's, and the pilot would wait on another repository's release. **Packing at `0.15.0`.** An archive that differs from the published `0.15.0` under the same version is exactly what the release rules forbid. **A prerelease such as `0.16.0-pilot.1`.** Publishing would then repack under another version, so no published archive could ever match the record.
Also: the open register's *Found by S181* entry is closed by this one. The archive gains one entry outside `dist/`; the release workflow's archive guard accepts it unchanged, since it rejects only `src/`, `tsconfig` and test files. The `package-version` fact tracks `package.json`, so it now names the unpublished candidate; the README and the package guide no longer call it the latest published, and `first-campaign.md` names `0.15.0` as plain text. The session compacted once before this slice started work and once during it (the eighteenth and nineteenth of this run).
Reversibility: removing the subpath is a breaking change for any host that imports it, so it waits for a minor version; until Hollow Moon pins the candidate, nothing reads it. The version bump is spent either way.

### 2026-12-04 — S183: the pilot record lives in `release/`, and the consumer matrix stays at 0.15.0
Context: S183.1 and S183.2 need the merged candidate (`68b8acb`, #722) packed by the release workflow's validation mode, and a record naming that run, the digest and the Hollow Moon revisions checked. Earlier candidate records live in `.claude/release-candidate-<version>.json`; S183's `Touches` names `release/`.
Chosen: the record is `release/hollow-moon-pilot-0.16.0.json`, beside the consumer matrix, and `RELEASE.md` §11 points to it. Run 47341563423 packed `the-running-dev-game-engine-0.16.0.tgz`, 385 entries, SHA-256 `6ae69e3e…cebda79`; a local Windows pack of the same engine tree has the same digest. Three Hollow Moon revisions were checked read-only (main at the S177 commit and both `feat/buildagent-build` heads) and all match. An uncommitted working-tree change there is recorded as not checked, since it is not a revision.
Rejected: **A `.claude/release-candidate-0.16.0.json` record.** Those records are full release matrices for a publication; this one is a pilot's pin, with no gate matrix and no publication. **Preparing the committed consumer matrix for `0.16.0`.** That is a publication step, and the validation run's consumer jobs already ran against this archive.
Also: the record's `archiveArtifact` expires on 2026-12-11; after that, the digest is the identity, and a repack at `68b8acb` reproduces it. The session compacted once more before this record was written (the twentieth of this run).
Reversibility: a record file and a checklist section; deleting them loses the evidence, not behaviour.

### 2026-12-09 — Tier 3 takes parameters and host results as the runtime accepts them
Context: the 2026-12-09 repository review reproduced two Tier 3 defects at `4210066`. A choice with a parameter and a `set_param` effect made `checkCampaignReachability` throw, because the search applied effects with no parameters; the runtime accepts `{confirm: true}` and reaches the ending. An ending reachable only through a host result was reported `unreachable` with `bounded: false`, a definite false verdict (*Found by S184*).
Chosen: the search enumerates each choice's assignments with `resolveParams` against the state the choice is taken in, so a variable bound and an impossible bound behave as `invalid_param` would, and applies effects through the runtime's `applyConsequences` with those parameters. A node that `awaits` a result is left once per acceptable value set, through the result's effects and `goto`, with achievements evaluated after the settle as `acceptResult` does; tickets are not searched, since every entry issues a fresh one. Only parameters a `set_param` reads are enumerated, since any accepted value of another leaves the state the same. At most 1,024 assignments are built per choice or result, and a state is deduplicated and counted when it is queued, so neither the queue nor `exploredStates` passes 20,000; either cap sets `bounded`, so a verdict that needed the rest is `unknown`, while a proved reachable stays reachable. Hollow Moon's import alone declares nineteen values no search can enumerate, so its report is `bounded`, with both endings, `fallen` and `debt-fang`, proved reachable and four choices `unknown`.
Rejected: **Sampling each domain's endpoints only.** It misses a gate on an interior value and would report a definite `unreachable` it never proved. **Raising the explored-states cap for Hollow Moon.** Its import domain is astronomically large; no cap turns its unknowns into proofs, and the search's cost would rise for every campaign. **Leaving results out and calling result-only nodes `unknown`.** The host-only boundary is about who may report, not what an author may check; Tier 2 already follows the edge.
Also: Tier 3 stays opt-in and outside registry load; no type, signature or save format changes.
Reversibility: one module and its tests; reverting restores the throw and the false `unreachable`.

### 2026-12-09 — D05's budgets are proposed from a host's durable storage, for the owner to accept
Context: GE-05 of the 2026-12-09 repository review asked for D05's durable-adapter matrix against the owner's budgets. No budget was recorded, and S151's baseline measured only the in-memory adapter (*No supported operating envelope*). Adventures is the one host that stores sessions durably, in Postgres. S186 ran the full matrix through its `SessionPersistence` and through the in-memory adapter, from Linux Node 24 beside Postgres 17 on the development machine, twice for Postgres. Every digest, byte count and call count matched S151's. The results and their limits are in `src/engine/benchmarks/results/README.md`, *Recorded durable-adapter run*.
Chosen: record the measurements and **propose**, not set, a supported configuration and budgets. The owner of the first consumer accepts, changes or rejects them; D05 stays open until that is recorded. The proposal:

- **Configuration.** Adventures' Postgres `SessionPersistence` with its publication fence on, PostgreSQL 17, Node.js 24 on Linux, and one engine session store per host instance. Story-graph sessions, simulation sessions to about 1,000 actions, and world-graph sessions on maps to 32×32 and to about 1,000 actions.
- **Command budgets,** as p95 of `store.submitAction`, each about twice the p95 measured: story-graph 15 ms; simulation 60 ms; world-graph 40 ms on an 8×8 map, 100 ms on 16×16, 300 ms on 32×32.
- **Many sessions.** At least 100 commands per second through one store with four or more 8×8 sessions. A p95 of 400 ms with four sessions' commands arriving at once. A cache limit of 16 sessions per instance, budgeting 64 KiB of heap per cached session and 256 KiB per session pinned over the limit.
- **Outside the configuration:** 64×64 maps, whose one-tick command took 433–570 ms at p50, of which storage was 92–130 ms; histories past about 1,000 actions, which nothing measured; and 16 or more sessions' commands arriving at once, whose p95 reached 700–846 ms.

Rejected: **Setting the budgets in the engine.** D05 assigns them to the consumer's owner, and an engine that sets its own budgets grades its own work. **Waiting to measure until the owner names budgets.** The owner needs the measurements to name them; GE-05 asks for this order. **Budgets from the Windows run.** Docker Desktop's port forward stalled writes of 16–64 KiB at about 48 ms; it measured the transport, not storage. **Optimising the whole-blob write or S176's checkpoint digest first.** Both are registered growth paths; measuring before optimising is D05's own rule.
Also: the run leaves out the publication fence, a network hop and a tuned database, so the proposed budgets assume production costs more than this run. Before accepting them, the owner should have the matrix rerun with the fence on, on the production database class. Still open, each for its owner:

- D05's budgets and configuration: Adventures' owner.
- Retention of captured fixtures, how long and in what form: the host's owner (S187).
- D13's consumer, kind and scenario: the owner. Sun Trap has documents and no code, so no world-graph consumer exists yet.
- Fault injection around a commit, and an unknown commit: host-owned (*Durable adapter recovery is unproven*).
- The `kindData` fold under two instances: host-owned (D06).
- Hollow Moon #11 and #12: Hollow Moon's own issues, gated on its owner.

No MCP smoke ran. No host calls the engine's MCP tools: Adventures' only mention is a comment in `src/play/remote-store.ts`.
Reversibility: measurement files, documentation and one adapter folder outside the package; nothing ships. The proposal binds nothing until the owner records it.

### 2026-12-09 — Capture and replay are timed beside the commands, and retention stays the host's
Context: GE-05 also asked for capture and replay time and for retention; S186 measured commands only. S187 adds both timings to every single-session row and reruns the Linux matrix, in memory and over Adventures' Postgres, at clean commit `b59aa470`. Every final state, byte count and write matched S186's. The results are in `src/engine/benchmarks/results/README.md`, *Capture and replay*.
Chosen: after the last action and save, each run captures through `SessionLayer.captureSession`, timed with its adapter calls; a capture that writes fails the run. Once every run agrees, each fixture is replayed through `buildReplayOutcome` and its checkpoints compared through `compareCheckpoints`, each on a fresh engine and timed. The replay must reach the store's final status and action count, every checkpoint must compare equal, and every run's fixture must serialize to one SHA-256. The report, now schema 4, gives the fixture's bytes, submissions and checkpoints. The run found that a capture costs a whole replay, 54 ms for simulation's 1,066 actions and 19 s for 100 actions on a 64×64 map, run synchronously on the host's event loop; the open register records it (*A capture or branch stalls every session on its instance*). A fixture is 250–270 bytes per action.
Rejected: **Measuring retention.** How long a host keeps fixtures, and in what form, is its policy (08 §8; S139), so there is nothing engine-owned to time; it joins the owner list above. **Timing `branchSession`.** It replays through the same plan; the review asked for capture and replay. **Replaying inside each run, before the runs are compared.** The checkpoint comparison then caught a non-repeatable state before the final-state check did, so that check's own test could no longer fail it; replays now run after the runs agree. **Making capture asynchronous or chunked.** That is optimisation, and D05 measures first.
Also: adapter call counts now include the capture's one `sessions.get`, so a schema 4 row's read count is one higher than S186's. The full test suite's git-spawning release tests timed out under this machine's load and pass alone; S187's two slowest benchmark tests have explicit 30 s timeouts.
Reversibility: benchmark scripts, tests, measurement files and documentation; nothing ships.

### 2026-12-09 — The owner settles the review's open items
Context: S186 and S187 left six items for their owners (the S186 entry above). The owner decided each on 2026-12-09, one at a time, from a recommendation and its alternatives.
Chosen:

- **D05.** S186's configuration and budgets are accepted as the pilot envelope, provisional until the matrix reruns with the publication fence on, against the first production database class (*No supported operating envelope*).
- **Retention.** A host captures a fixture only on a fault or a support request, stores it compressed and deletes it after 90 days. A fixture kept longer must first be promoted into a regression corpus with the player's identity removed. The policy is the host's, so the engine records it and enforces nothing.
- **D13.** Adventures hosts the engine's own `world-graph-mvp` campaign (`buildWorldGraphMvpCampaign`, exported from the package) through its Postgres store. The slice plays one bounded objective from a seed, restarts the host, resumes, and replays to the same digest and projection. It lives in Adventures; the engine records defects it finds.
- **Commit faults.** One Adventures slice of in-process fault tests (*Durable adapter recovery is unproven*).
- **The `kindData` fold.** Dormant until a host serves `simulation`'s profile data from more than one instance (D06).
- **Hollow Moon #11 and #12.** #11 starts now in the Hollow Moon repository, in parallel with the Adventures work; #12 follows it, as that issue already requires.

Rejected: for D05, **holding acceptance until the fence-on rerun**, which has no database class to run against yet, and **deferring D05**, which leaves releases with no envelope. For retention, **keeping fixtures indefinitely**, which keeps players' inputs with no deletion date, and **capturing routinely**, which makes every session pay a full replay that stalls its instance. For D13, **starting Sun Trap or GameOfLife**, both design-only, which would need a consumer built before anything is proven. For commit faults, **a network fault proxy**, a new dependency for little extra realism. For the fold, **contracting a single routing instance or a revision on each slice**, both binding hosts that do not exist.
Also: Sun Trap and GameOfLife have design documents and no code as of 2026-12-09. D13's slice proves the host path, not a game's design; a game's own played slice is still wanted when one exists.
Delivered: D13's slice merged as Adventures #155 (`0d0bf81`, CI run 48330577328). It plays `world-graph-mvp` to its objective across a host restart, then replays on a third host to the same outcome, checkpoints and player view. It found no engine defect. It found that the host's adapter dropped `checkpoints`, which the host fixed; the engine-side gap is registered (*Nothing lets a host check its `SessionPersistence` against the port*). Commit faults merged as Adventures #156 (*Durable adapter recovery is unproven*).
Reversibility: register and decision-log text only. Each choice can be reopened by its owner.

### 2026-12-09 — S188: a wave's draught heals from the arena's health, and at its maximum is accepted and kept
Context: Hollow Moon's Windows pilot found two defects in `hollow-moon` 1.1.0 (issues 738 and 739). The projection showed six stats, so a host read place, equipment and cleared encounters from `kindState`. Mid-wave, the engine's `hp` stays at its value before the wave until the wave is reported, so a draught was refused at the engine's maximum while the knight was hurt in the arena, and healed from the wrong value when it was accepted.
Chosen: the journey variables a host draws become visible, with labels. A wave's `use-potion` declares `hp`, an `int` from 1 to `max_hp`, sets `hp` from it and goes to a branch that heals only below the maximum. A requirement reads variables, not parameters, and parameters are checked before requirements, so at the arena's maximum the action is accepted, drinks nothing and keeps the draught, and the wave is owed under a new ticket; the host greys out its own button. Outside a wave nothing changes: the engine's health is the knight's. The campaign goes to `1.2.0`. The wider wave fan-out left `debt-fang` `unknown` within Tier 3's 20,000-state cap, so the owner raised the cap to 50,000, which the contract allows in a minor; the packaged campaign's reachability test takes about 25 seconds instead of 7.
Rejected: **refusing the draught at the arena's maximum**, which needs requirements to read parameters, a kind and contract change for one campaign. **Drinking and capping at the maximum**, which spends a draught for nothing, unlike the game. **Leaving `debt-fang` `unknown`** with the replay route as its only proof, which the owner declined in favour of keeping Tier 3's verdict on the packaged campaign. Projecting `visited_*`, `pending_encounter`, `pending_wave` and `journey_turn`: no host asked for them.
Also: a host that sends a mid-wave `use-potion` without `hp` is now refused with `invalid_param`. Hollow Moon pins 0.16.0 and 1.1.0's digest, so nothing changes for it until it adopts a release carrying 1.2.0. `location` stays `road` after the Tollkeeper is won; the toll is a secret on the road, so that is correct. The two Hollow Moon fixtures are the first pairs a published release carried to change, so `replay-acknowledgements.json` now names `v0.16.0` and both of them, with the version bump as the reason.
Reversibility: campaign content, its packed file, two replay fixtures' version, one search cap and documentation. A host that adopted 1.2.0 would have to stop sending `hp` to go back.

### 2026-12-09 — S189: `hollow-moon` carries the whole journey of Hollow Moon's released main, and the King's fall ends it
Context: Issue 741. `hollow-moon` 1.2.0 carried only the pilot route, so Hollow Moon's criterion for a complete journey and hidden route on the engine (its issue 12) could not be met. The game has two candidate revisions: released main, which the S177 characterization pins (13 places, the King's fall the last thing the journey offers), and an unmerged branch (its pull request 9) that adds the Wick Coast after the King.
Chosen: the owner chose **released main**. The campaign ports the game's rules at the pinned commit, including its `secretKnown` and `beginSecret` exactly, and ends at `king-fallen` on the King's last wave, because past it the game refuses every road, search and secret. The version is overwritten as `1.2.0` rather than bumped, since no release has published it. The proof is by playthrough: the S177 transcript gains a 63-step `journey` path and six refusals, recorded from the game and replayed through the session layer; Tier 3 reports `king-fallen` `unknown` within its cap, which the transcript covers. Both Hollow Moon replay fixtures are re-recorded and stay acknowledged against `v0.16.0`, with S189 as the reason.
Rejected: **the Wick Coast branch**, which is not released and may still change; a follow-up issue ports it once it merges. **Bumping to `1.3.0`**, which would leave a `1.2.0` no one ever ran. **Raising Tier 3's cap again** until it proves the King's fall: the journey's state space is far larger than the pilot's, and the transcript is the stronger proof.
Also: the issue says all four secrets are gated on the crypt being broken. The game's code does not do that: the toll is known once the road is cleared, the hunt, bell and moth once their place is cleared and searched, and the bell needs the toll won. The engine follows the code. The issue's named secret rewards are the game's relics; each secret also pays an item (arming, charm, plate, elixir), which the campaign carries.
Reversibility: campaign content, its packed file, two replay fixtures and the transcript. Nothing published carries this `1.2.0`.

### 2026-12-09 — S190: the beacon ends Hollow Moon's journey, and the King's fall becomes an achievement
Context: Issue 744. Hollow Moon's pull request 9 merged the Wick Coast after the King (commit `2dc34fa`): past the King's fall the game opens the coast road and the March, and the Widowlight Beacon's last wave wins the game. `hollow-moon` 1.2.0 ended the journey at `king-fallen`, so it could not follow.
Chosen: the owner chose **the beacon ends it**. `beacon-lit` is the campaign's one win, after the beacon's last wave; the King's fall is no longer an ending but the achievement `king-fallen`, which a host reads from the session's achievements. The coast's four places, the ferry's discoveries and its two relics are ported with the game's ids and numbers, and the version goes to `1.3.0`, since `1.2.0` is published in 0.17.0. The S177 characterization is re-pinned to the merged commit; its `campaign.ts` digest is unchanged from the branch. Both replay fixtures are re-recorded to `beacon-lit` and acknowledged against `v0.17.0`. Tier 3 reports `beacon-lit` `unknown` within its cap, and the journey transcript is the proof.
Rejected: **two win endings**, `king-fallen` and `beacon-lit`, which would end the session where the game plays on. **Keeping `king-fallen` as the ending** and leaving the coast out, which leaves the engine short of the released game again.
Also: a host on 1.2.0 that read `endingId === "king-fallen"` must read the achievement instead once it adopts 1.3.0. The game's travel text to a cleared place reads "The March remembers your victories" on the coast too; the engine keeps it.
Reversibility: campaign content, its packed file, two replay fixtures and the transcript. Going back means a `1.4.0` that ends at the King again.

### 2026-12-10 — The brief positions the engine MCP first, ahead of a named customer
Context: Since 2026-08-06 the thesis that the engine is an agent-playable environment, reached first through MCP, lived only in chat and in agent memory. The brief listed MCP as a first-class client (§3) and said an agent plays the same game as a human (§4), but its bet ended "The engine is the product. Campaigns are the catalogue.", and §1 said the platform asks whether gameplay itself can be reusable. The code reuses plumbing, not mechanics: each kind writes its own rules, and what every kind gets from the core is determinism, saves, replay, the projection and the MCP surface. The August advice was to find one person who wants deterministic agent-playable environments before changing the brief.
Chosen: the owner amended the brief now. §1 gains a positioning paragraph: agents are the lead audience, a game played through MCP is deterministic, refuses illegal moves with a typed reason and replays byte for byte, humans play the identical game through the same API, and what a new game reuses is the plumbing, not its mechanics. §3's MCP goal and §6's last line say the same. No design or contract text changes: the MCP surface, the API every client shares and replay already exist, and no capability is added for agents alone.
Rejected: **an open question until a named person wants it**, the August advice, which the owner declined; the brief now states a positioning that no customer has yet confirmed. **Dropping it**, which would leave the thesis in chat, where this repository's own rule says a decision does not exist.
Reversibility: brief text, cheap to revert. The cost of being wrong is in what gets planned against it, so a slice justified by this positioning should cite this entry.

### 2026-12-10 — The portable format is the JSON authoring direction, and S191 publishes a JSON Schema for it
Context: The second August thesis was that campaigns are authored as JSON validated against a schema, not as TypeScript modules. Most of it has since landed under other names: the portable campaign format was specified (2026-08-09) and graduated to format version 2 (2026-08-11), published narrative content moved to Adventures through an authoring seam (2026-08-12), and Hollow Moon's campaign ships as `campaigns/hollow-moon.campaign.json`, read by `fromPortable`. What was never recorded is that this is the authoring direction, and nothing lets an editor or a model check a document before the engine reads it: the repository has no JSON Schema and no schema library.
Chosen: the portable campaign document is the JSON interchange and authoring format. `fromPortable` and the validator stay the authority on whether a document is a campaign. S191 adds a JSON Schema for the document as a pre-check for editors and models; a document the schema accepts can still be refused by the engine.
Rejected: **recording it as settled with no schema**, which leaves authors nothing to check against short of running the engine. **Leaving the thesis unrecorded**, since the portable-format entries describe a format, not a direction.
Reversibility: the direction is decision text. The schema becomes public once a release ships it, so removing it after that is a breaking change to the package's files.

### 2026-12-10 — S191 is dropped: the portable campaign schema already exists in ServiceContract
Context: The entry above says the repository has no JSON Schema and plans S191 to ship one in the engine package. That is true of this repository but misses the companion that already builds one: `SubZeroDev.ServiceContract`'s `scripts/generate-content-contract.ts` writes `dist/content-contract.json`, whose `campaign` document (`src/documents.ts`) is generated from `PortableCampaign` with ts-json-schema-generator, closed per kind (`src/content-merge.ts`) and checked with ajv. The engine's own source says so: `src/engine/src/portable/format.ts` leaves the wire-format checks to "the published JSON Schema", and `src/engine/src/index.ts` names ServiceContract's content contract as its projection. Found when S191 was started, before any code.
Chosen: drop S191. ServiceContract's campaign schema is the one schema for the portable document, and the JSON authoring direction above stands with that schema as its pre-check; `fromPortable` and the validator stay the authority. Making that schema reachable to an editor or a model, as a standalone file, is ServiceContract's work: [ServiceContract issue 24](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/issues/24). That issue landed the same day ([ServiceContract pull request 25](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/pull/25)): the campaign and manifest schemas are committed at `schemas/content-contract/v2/campaign.json` and `manifest.json`, each at the path its `$id` names, with a `$comment` naming the engine version they were generated from. An author points `$schema` at the raw file pinned to a ServiceContract commit; the package is still not on npm.
Rejected: **building S191 as planned**, a second schema generated from the same types, which this repository's single-ownership rule forbids and which would drift from ServiceContract's. **Moving ownership to the engine**, generating the schema here and having ServiceContract consume it: two repositories change, the engine takes a schema-generator dependency, and ServiceContract's check that the schema covers every kind (`KNOWN_KIND_IDS`) would have to be rebuilt here, all to move a schema that already works.
Reversibility: cheap. Nothing was built; a later slice can still move ownership to the engine with its own decision entry.

### 2026-12-10 — S192 lands: an agent reaches an ending in every kind from the tools' own results
Context: The brief puts agents first and claims that a game played through MCP refuses illegal moves with a typed reason and replays byte for byte (the MCP-first entry above). S192 tested that with a test agent, `src/engine/src/mcp/tools-only-agent.ts`, whose only imports are type-only ones of `./server.js` and `../index.js`; `agent-journey.test.ts` fails if that changes. From a fixed seed it found each campaign in `list_campaigns`, played the Bulgaria Bureaucracy (7 moves), Stable Life (9) and the world-graph MVP (4) to ended scenes, and resolved every `…Key` string in every scene and view through `get_strings`. An unoffered action id, and in Stable Life an unoffered plan type, came back `ok: false` with a registered `core.reason.*` code and left `get_scene` and `get_state` unchanged. Each session, captured on the host, compared equal to its replay, and two same-seed runs produced the same JSON for all of their tool results.
Chosen: no tool, argument or contract type changes. The agent reads each kind's parameter domain from its view, which 20-contract.md already makes the projection's job: `AvailableAction` names a verb, not its parameters. That is the one thing the agent knows per kind, and any client of the tools needs the same knowledge. The one gap it found, a simulation plan that `end_week` refuses without naming the move, is recorded in the open register under *Found by S192* as a contract question, as the slice required, rather than fixed here. The agent is excluded from `tsconfig.build.json`, so the package does not ship it.
Rejected: **a generic agent that probes parameters blind**, guessing keys and values from refusals, which the tools cannot support because a parameter domain is a view field and not something a refusal describes. **Giving `AvailableAction` a parameter schema**, a contract change the slice ruled out, and one that is combinatorial for the world-graph's map.
Reversibility: cheap. The change is test code plus two register entries; nothing a host consumes moved.
