---
title: '19. Published Narrative Authoring'
sidebar_label: '19. Published Narrative Authoring'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 19. Published Narrative Authoring

The package root is the runtime contract. `@the-running-dev/game-engine/authoring` is the
separate author-time contract for repositories that own campaign source. It exports the
generic campaign builder, the story-graph source builder, the simulation source builder with
its content-definition source types, the shared adventure builder with its source factory and
its migration helper, portable serialization and manifest digests, the replay runner with its
types and its context helper, and an author's reachability check and playtest (below). It is deliberately a subpath: a runtime host must not import authored
campaign source merely to play published portable JSON.

A kind's export split follows one rule regardless of which kind it is: the builder and its
source types are author-time and belong on `/authoring`; the campaign, state, view and outcome
types are what a runtime host compiles against and belong at the root
(design/30-slices.md, W88). `buildWorldGraphCampaign`'s root placement predates the subpath
and is an exception noted here rather than moved.

**What a capturing host compiles against is at the root too; the runner stays on
`/authoring`** (design/30-slices.md, S140). The same rule applies to replay. A host that calls
`SessionLayer.captureSession` (§7.4, *Capturing a session*) receives a `ReplayFixture`, which
holds `Submission` values (`ActionSubmission`, `AdoptionSubmission` or, since S184,
`ResultSubmission`). The root exports those five types, and `/authoring` keeps exporting them. `SessionCheckpoint` (§7.2), which a fixture's
optional `checkpoints` and a `StoredSessionRecord` both carry, is exported from both surfaces.
`createSessionLayer`'s `recordSink` port
(`10-design.md` 06 §4) is the host's to supply, so `EmittedRecord` and `EmittedRecordSink` join
`Emitter` and `EngineEvent` at the root. The runner and its vocabulary stay on `/authoring`
only, because judging a fixture is a corpus pipeline's job and not a running host's:
- `runReplayFixture`, `buildReplayOutcome`, `findDivergence` and `compareCheckpoints`;
- `Outcome`, `Decision`, `ActionDecision`, `AdoptionDecision` and `ResultDecision`;
- `ReplayVerdict`, `ReplayResult`, `ReplayRunnerContext` and `CheckpointComparison`.

`/authoring` builds the runner's context in one call:

```typescript
function createReplayContext(
  engine: Engine,
  registry: ContentRegistry,
  options?: { readonly profiles?: ProfileStore; readonly profileId?: string },
): ReplayRunnerContext;
```

The returned context is `{ engine, kinds: engine.kinds, registry, profiles, profileId }`:
- `profiles` defaults to a new `createInMemoryProfileStore()` on each call.
- `profileId` defaults to `"replay"`.

The runner's remaining shapes, all on `/authoring` only:

```typescript
interface ReplayRunnerContext {
  readonly engine: Engine;
  readonly kinds: KindRegistry;
  readonly registry: ContentRegistry;
  readonly profiles: ProfileStore;
  readonly profileId: string;
}

type ReplayResult =
  | { readonly kind: "outcome"; readonly outcome: Outcome }
  | { readonly kind: "unrunnable";
      readonly reason: "campaign_withdrawn" | "campaign_version_missing" };

function buildReplayOutcome(ctx: ReplayRunnerContext, fixture: ReplayFixture): Promise<ReplayResult>;
function findDivergence(expected: Outcome, actual: Outcome): number | undefined;

type CheckpointComparison =
  | { readonly kind: "equal"; readonly compared: number; readonly skipped: number }
  | { readonly kind: "differs"; readonly index: number; readonly seq: number;
      readonly digest: "state" | "events"; readonly expected: string; readonly actual: string | null }
  | { readonly kind: "not_comparable"; readonly skipped: number }
  | { readonly kind: "unrunnable";
      readonly reason: "campaign_withdrawn" | "campaign_version_missing" };

function compareCheckpoints(ctx: ReplayRunnerContext, fixture: ReplayFixture): Promise<CheckpointComparison>;
```

- `buildReplayOutcome` throws on a fixture with no string `config.seed`, on an adoption naming the
  version the game is already on, and when `createGame` rejects a fixture whose versions resolved
  (07 §6). It does not stop at a rejected action.
- `findDivergence` returns the `index` of the first differing `Decision`, never a `seq`. When every
  `Decision` matches but `finalStatus`, `acceptedActions`, `achievements` or `terminal` differ, it
  returns `expected.decisions.length`; `undefined` means a match. `runReplayFixture` is these two
  composed, and its `ReplayVerdict` `at` is that value.
- `compareCheckpoints` is a diagnostic beside the verdict, never a second oracle (07 §6). It
  compares only the fixture's checkpoints whose `engineVersion` is the running `ENGINE_VERSION`
  and counts the rest as `skipped`. With none left it returns `not_comparable` and replays
  nothing. Otherwise it replays the fixture on `ctx.engine` rebound to an emitter of its own,
  takes each committed entry's checkpoint by §7.2's recipe, and walks the recorded ones in log
  order. `differs` names the first whose `state` (checked first) or `events` digest is not the
  recorded one: its `seq`, and the submission `index` that committed it. When the replay
  committed no entry at that `seq`, `actual` is `null` and `index` is the first submission that
  tried to commit there, or `submissions.length` if none did. A replayed entry that cannot be
  digested also reads `actual: null`, with `digest: "state"` and its own `index`. It shares `buildReplayOutcome`'s
  `unrunnable` gates and throws where it throws, writes nothing to `ctx.profiles`, and changes no
  `ReplayVerdict`: `runReplayFixture` never reads `checkpoints`.

**`registry` is the host's current publication.** It is the registry that 07 §6 reads
withdrawal from. It is not `engine.content.resolve(campaignId, fixture.campaignVersion)`: a
registry resolved at the fixture's own version always holds the campaign, so a withdrawn
campaign whose versions are still archived would replay instead of reporting
`campaign_withdrawn`. The engine is a parameter rather than built here because the runner
resolves every named version through `engine.content` (07 §6), and only the host's engine
holds its archive. Achievements accumulate in `profiles` across runs, so a context serves one
`runReplayFixture` call: calling the helper once per fixture gives each run its own store.

`SubZeroDev.Adventures.Content` owns the canonical source and publication of narrative
campaigns. GameEngine owns kinds, validation, portable hydration and authoring primitives.
GameEngine may retain a frozen campaign solely as a regression fixture; such a fixture is not
published and not listed in a manifest. Frozen fixtures left the package root in the breaking
0.9.0 release (design/30-slices.md, W74c), which has shipped — `src/engine/package.json` reads
`0.10.0`. That peg moved once before it landed: this section originally named 0.8.0 as the
breaking release, and 0.8.0 was then spent on an additive one. A version reserved by this
section is a name to check against `src/engine/package.json` before a bump, not after.

A third category is sanctioned and is neither of the two above: **a kind's own reference
campaign** — engine-owned content that exists to make the kind registrable and exercisable,
never authored by Content and never a frozen fixture — is a package-root export. The instance is
`buildWorldGraphMvpCampaign` / `WORLD_GRAPH_MVP_CAMPAIGN_ID`, the only content a host can
register the `world-graph` kind against. The line that keeps this from swallowing the rule: the
root publishes no *narrative* campaign, which is the claim `src/engine/src/authoring.test.ts`
enforces in both directions. A second kind adding a reference campaign to the root follows this
sentence; a second reference campaign for one kind does not, and wants its own decision.

**`hollow-moon` is engine-owned content in a fourth position: a pilot, packed as a portable
file rather than exported as code** (design/30-slices.md, S181, S183, S189, S190). It is the story-graph campaign for Hollow Moon's
whole journey — Briarhaven, the thirteen places of the March, the four secrets, the Hollow King,
whose fall unlocks the achievement `king-fallen` and opens the coast road, and the four places of
the Wick Coast, whose beacon's last wave ends it at `beacon-lit` — built by `buildHollowMoonCampaign`
with id `HOLLOW_MOON_CAMPAIGN_ID` (`"hollow-moon"`) at version `1.3.0`. It keeps the game's own ids and
numbers, so its source is the engine's rather than Content's. Its waves are S184 results: each
awaiting node waits on result `wave`, whose one value `hp` is an `int` from 0 to the variable
`max_hp`, and only a host's `SessionLayer.reportResult` supplies it. A wave's `use-potion` takes
the arena's current health as the parameter `hp`, an `int` from 1 to `max_hp`, and heals from
it; at the maximum it is accepted, drinks nothing and keeps the draught, and the wave is owed
under a new ticket (S188). Its journey variables are visible — place, weapon, armor, items and
the two cleared encounters beside the six stats — so a host reads them from the projection
rather than from `kindState` (S188). Its start node awaits
result `import` (S182), whose values are the journey variables a save can hold,
each bounded to the journey's ids; `max_hp` is derived from the imported level rather than
reported, and the first player action ends the wait. It is in the content
checker's catalogue, the replay corpus and the S147 ownership test. Its builder is on neither the
root nor `/authoring`, so the root still publishes no narrative campaign. A host loads it the way
it loads a published campaign: the package carries its portable form at
`campaigns/hollow-moon.campaign.json`, exported as the subpath
`./campaigns/hollow-moon.campaign.json`, which `fromPortable` hydrates and
`digestPortableCampaign` verifies (S183). The file's catalog entry is `hidden`, because a client
that cannot report a wave stops at the first one. `scripts/export-hollow-moon.ts` writes it, and
`scripts/export-hollow-moon.test.ts` fails when the file and the builder differ. The subpath is
a pilot's, not a pattern: a second engine-owned campaign in the package wants its own decision.

Portable campaign documents remain format version 2. `toPortable` is public only through
`/authoring`; `fromPortable` remains a runtime-root export. Both digest helpers are exported from
both surfaces: the root, for hosts verifying fetched content, and `/authoring`, for authoring
pipelines digesting campaign source before publication. Both return
`"sha-256:" + sha256Hex(canonicalize(value))` — `canonicalDigest` (§4) with a `sha-256:` prefix,
unlike a pack resolution id (11 §6), which is bare hex. `digestPortableCampaign` digests one
campaign file. `digestManifestResolution(entries, attachments?)` digests the ordered list of
`{ id, version, digest }` taken from the manifest's entries, so it identifies a content set whose
files a host has each verified against their entry digest; with attachments it covers them too
(below). File paths are excluded as transport details. The recipe includes `digest` from `0.12.0`; until then it was the
ordered `{ id, version }` list over `PackRef[]`, so a manifest's `resolution` changes for
unchanged content ([`OPEN-QUESTIONS.md`](../OPEN-QUESTIONS.md), 2026-10-27).

**Published composition: includes on the campaign, attachments on the manifest**
(design/30-slices.md, S141). A campaign that composes modules and a publication that attaches
one to a campaign it does not own both travel as portable JSON, so a host builds them with no
authored source:

```typescript
/** `CampaignInclude` (§10.4) with the story-graph binding (03 §1.1) on the wire. */
interface PortableStoryGraphInclude {
  readonly alias: string;
  readonly ref: CampaignRef;
  readonly binding: StoryGraphIncludeBinding;
}

/** `CampaignAttachment` (§10.4) on the wire. `kindId` exists so the published schema closes per
 *  kind; one arm today, because only story-graph implements `composeContent`. */
type PortableCampaignAttachment = {
  readonly kindId: "story-graph";
  readonly hostCampaignId: string;
  readonly include: PortableStoryGraphInclude;
  readonly payload: StoryGraphAttachment;
};

// The story-graph arm of `PortableCampaignBody` gains, beside `migration`:
//   readonly includes?: readonly PortableStoryGraphInclude[];

interface PortableManifest {
  readonly formatVersion: 2;
  readonly campaigns: readonly PortableManifestEntry[];
  /** In application order — the order composition applies them (§10.4). Absent means none. */
  readonly attachments?: readonly PortableCampaignAttachment[];
  readonly resolution: string;
}

function digestManifestResolution(
  entries: readonly PortableManifestEntry[],
  attachments?: readonly PortableCampaignAttachment[],
): string;
```

- **Includes ride the story-graph arm**, as `migration` does, because a binding is kind-shaped
  and only that kind composes. `fromPortable` sets `Campaign.includes` from them; `toPortable`
  writes them, and throws on a non-story-graph campaign that has any.
- **A module publishes as an ordinary campaign file**, listed in `campaigns` like any other. A
  publisher that wants it reachable only through its host marks it `catalog.hidden`.
- **A host passes `manifest.attachments` to `buildValidatedContentRegistry` unchanged.** A
  `PortableCampaignAttachment` is assignable to `CampaignAttachment`; the kind already rebuilds a
  binding's maps before reading them, so no hydration step is added.
- **`resolution` covers the attachments.** With `attachments` absent or empty the recipe is the
  one above, byte for byte, so every existing manifest keeps its `resolution`. Otherwise it is
  the same recipe — `sha-256:`-prefixed, so every `resolution` has one shape — over
  `{ campaigns, attachments }`, where `campaigns` is that same ordered `{ id, version, digest }`
  list. Reordering attachments changes it, as it changes the content.
- Both types are exported from the root and from `/authoring`, beside the other `Portable*`
  types.

**The manifest stays at format version `2`, and here its silent-loss case can happen.** A `2`
reader that predates `attachments` ignores the member and builds the publication without them:
every host campaign uncomposed and every module standalone. The precedent above did not have to
accept that, and this one does, because what is lost is bounded:
- The result is a valid publication. Every campaign was validated standalone at publish
  (§10.4), and each keeps its authored version, which names exactly the content that reader
  plays, so no archive identity is wrong.
- What is missing is additive content, never a changed or removed path.
- A reader that recomputes `resolution` before accepting it still fails loudly.

An `includes` a `2` reader drops is loud on its own: the host's `goto` to the alias names a
node that does not exist uncomposed, and validation fails.

**`PortableCampaignBody`'s simulation arm gains an optional `migration`, and the format version
does not move.** Until now `migration` existed only on the story-graph arm, which
`src/engine/src/portable/format.ts` documented as a structural fact rather than an omission —
correct while `migrateFromContent` was the only reattachable migration there was. It is not a
structural fact about the *format*; it was one about how many kinds had a declarative migration
written, and the simulation kind now has one
([`10-simulation-kind.md`](../10-simulation-kind.md) §16). `toPortable`'s throw narrows
accordingly: it still refuses a migration for `world-graph`, which has none.

**`toPortable` refuses a migration of the wrong shape for the campaign's kind** (S144). Each arm
accepts one shape:

| Arm | Accepts | Refuses |
|---|---|---|
| `story-graph` | `PortableMigration`: `fromVersion`, optional `nodeMap` and `endingMap` | any migration with a `steps` member |
| `simulation` | `SimulationMigration`: `fromVersion` and a `steps` array | `steps` absent or not an array; a `nodeMap` or `endingMap` member |
| `world-graph` | no migration | any migration |

On any other shape `toPortable` throws an `Error` whose message starts `toPortable:` and names
the campaign id and the shape the arm expected. Its parameter type is the union of both shapes,
so the compiler cannot catch a story-graph migration handed to a simulation campaign. Before this
check that export succeeded, and the hydrated walk failed with `TypeError` the first time a
player's save loaded. The check is structural only: it does not inspect `steps`' contents or the
maps' entries, and `fromPortable` does not validate a fetched document's migration. The types,
the signature, the wire format and the digest of every valid export are unchanged.

The version stays at `2` because the change is additive **and its silent-loss case cannot
happen**. A `2` reader handed a document carrying a simulation `migration` ignores the member
and attaches no `migrateState` — which matters only when `campaignVersion` actually moved, and
that is precisely when `resolveSaveEnvelope` rejects the load with `save_requires_migration`
(§10.2). The old reader fails loudly at the exact moment the dropped field would have mattered,
so bumping to `3` would buy a louder failure for documents that load correctly and nothing for
the ones that do not. `formatVersion` is a literal type, so a bump also breaks every reader
including the ones that would have been fine.

**`/authoring` carries an author's check-and-play loop** (D10; design in
[`17-documentation-front-door.md`](../17-documentation-front-door.md) §3.6). An author holding only
the published package could build a campaign but not check that its endings are reachable, nor
play and replay it without composing the engine, session layer, capture and replay runner by
hand. Two exports close that, both author-time and both on `/authoring` under this section's
rule:

```ts
// @the-running-dev/game-engine/authoring
export type ReachabilityStatus = "reachable" | "unreachable" | "unknown";

export interface EndingCheck {
  readonly endingId: string;
  readonly nodeId: string;
  readonly status: ReachabilityStatus;
}

export interface ChoiceRequirementCheck {
  readonly nodeId: string;
  readonly choiceId: string;
  readonly status: "satisfiable" | "unsatisfiable" | "unknown";
}

export interface CampaignCheckReport {
  readonly endings: readonly EndingCheck[];
  readonly choiceRequirements: readonly ChoiceRequirementCheck[];
  /** true when a search cap stopped the search; affected verdicts are "unknown". */
  readonly bounded: boolean;
  readonly exploredStates: number;
}

export function checkCampaignReachability(campaign: BuiltCampaign): CampaignCheckReport;
export function reportHasFailures(report: CampaignCheckReport): boolean;

export interface PlaytestRecord {
  readonly fixture: ReplayFixture;
  readonly outcome: Outcome;
}

export interface Playtest {
  readonly client: TextClient;
  readonly sessions: SessionLayer;
  record(sessionId: string, name: string): Promise<PlaytestRecord>;
  replay(record: PlaytestRecord): Promise<ReplayVerdict>;
}

export function createPlaytest(
  campaigns: readonly BuiltCampaign[],
  options?: { readonly profiles?: ProfileStore },
): CommandResult<Playtest>;
```

Invariants:

- **`checkCampaignReachability` is pure and deterministic.** The same campaign gives the same
  report, field for field and in the same order. It is the Tier-3 search moved into the package from
  `src/engine/scripts/validate-campaign.ts`, now a command line over it, with one difference: a path
  also stops after as many consecutive pass-through settle steps as the engine allows
  (`SETTLE_STEPS`), so what lies only beyond that is `unknown` and the report `bounded`
  (`90-decisions.md`, S165). It is a breadth-first search over every random branch and every
  visible, satisfiable choice, deduplicated by node, variables, visits and achievements, never by
  turn. A choice that declares `params` is taken once per assignment the runtime accepts, its
  bounds resolved against the state it is taken in, so an impossible bound takes it never; a
  node that `awaits` a result is also left once per acceptable value set, through the result's
  `effects` and `goto`, as `acceptResult` applies them. Only parameters a `set_param` reads are
  enumerated, and at most 1,024 assignments per choice or result; past that the report is
  `bounded`. Achievements are evaluated where the engine evaluates them — after the settle that
  follows a choice or a result, never after `initialState`'s — so a choice gated on
  `achieved.<id>` is judged as real play offers it. It explores at most 50,000 states to at most
  200 turns; a state is counted when it is first queued, and none is queued past the first cap,
  so `exploredStates` never exceeds it. Those caps are not exported and may rise in a minor
  version, which can turn an `unknown` into a definite verdict but never one definite verdict
  into the other.
- **The campaign is checked as given.** Composition (§10.4) is the registry build's and needs
  the modules a host includes, which a `BuiltCampaign` does not carry. A host with `includes`
  is checked as a validated registry holds it: `content` composed, `includes` kept as provenance.
- **Tier 3 stays out of registry load.** Neither `buildValidatedContentRegistry` nor
  `createPlaytest` calls the checker. An author runs it, typically in their own tests.
- **`reportHasFailures` is true exactly when some ending is `unreachable` or some choice
  requirement is `unsatisfiable`.** `unknown` is not a failure: a bounded search proves nothing
  either way, and the report's `bounded` flag says so.
- **`createPlaytest` holds nothing but memory.** It registers all three engine kinds, builds the
  registry through `buildValidatedContentRegistry`, and composes `createEngine` with
  `createSessionLayer` over no persistence. `client` is a `TextClient` over `sessions`. Discarding
  the `Playtest` discards everything it played.
- **`record` captures, then proves the capture replays.** It calls `sessions.captureSession`,
  then builds the fixture's `Outcome` with `buildReplayOutcome` against a fresh replay context
  over the same engine and registry. The record pairs the fixture with that outcome.
- **`replay` shares no state with the playtest's sessions.** Each call builds a fresh context
  with `createReplayContext` and returns `runReplayFixture`'s verdict against the record's
  outcome. A record replayed against an edited campaign is the author's regression test.

Errors:

| Call | Condition | Result |
|---|---|---|
| `checkCampaignReachability` | `campaign.campaign.kindId` is not `story-graph` | Throws an `Error` whose message starts `checkCampaignReachability:` and names the `kindId` |
| `checkCampaignReachability` | The search reaches a node id the campaign's `content.nodes` does not hold — as a host whose `includes` were never composed does | Throws an `Error` whose message starts `checkCampaignReachability:` and names the campaign id and the node id; when the campaign declares `includes`, it says they are not composed |
| `createPlaytest` | Any campaign fails registry validation | `ok: false` with the registry build's `errors`; nothing is constructed |
| `record` | `captureSession` refuses | Rejects with that error unchanged |
| `record` | The captured fixture is unrunnable against the playtest's own registry | Rejects with an `Error` whose message starts `createPlaytest.record:` and names the reason |
| `replay` | The record's campaign is no longer in the registry | Resolves to the runner's verdict, as `runReplayFixture` would; it does not throw |

Unresolved: reachability for `simulation` and `world-graph`, which have no Tier-3 search; and
choice requirements on choices never visible in any reached state, which the search cannot judge.
Both are register items, not part of this amendment.

---
