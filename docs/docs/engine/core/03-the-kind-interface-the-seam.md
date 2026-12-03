---
title: '3. The Kind Interface — The Seam'
sidebar_label: '3. The Kind Interface — The Seam'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 3. The Kind Interface — The Seam

A **kind** is engine-owned code that teaches the core how one category of game
plays. Every kind implements this interface; the core drives it without knowing
which kind it is.

```typescript
interface Kind<KState> {
  readonly id: KindId;
  readonly version: string;                      // manually maintained semver (§10.2, W31)
  readonly reasonCodes: readonly ReasonCode[];   // codes this kind adds to the base set (§12)
  /** The kind-owned half of the string table: registry assembly merges it alongside the
   *  core's protected `core.reason.*` set (§10.1), and validation checks it for completeness
   *  before assembly runs (§11, §12). A kind ships its own messages for the same reason the
   *  core ships the base set's — the codes are useless to a client that cannot render them.
   *
   *  It must carry a `${id}.reason.<code>` entry for **every** member of `reasonCodes`; the
   *  completeness check is `registered → has a message` and nothing more. It may carry
   *  others, and this is a channel rather than a leak: a kind's own engine-created content
   *  can reference a `LocKey` no campaign collection exists to author — `simulation`'s
   *  `simulation.finance.investment.label`, on the fixed investment account its `invest`
   *  resolver creates — and `reasonMessages` is a `Kind`'s only route into the merged
   *  registry. Such a key is namespaced under the kind like any other and is not a reason
   *  code; nothing resolves it as one. */
  readonly reasonMessages: ReadonlyMap<LocKey, string>;
  readonly eventNames: readonly EventName[];     // events this kind may emit (05 §9)

  /** Build the starting kind-state for a fresh game of this campaign. `profileData` is this
   *  kind's own cross-game slice, already resolved and migrated by the session store before
   *  the pure engine ran (§5, §7.1). It is absent for an anonymous session, for a kind that
   *  declares no `profileData` member, and for a replay whose `NewGameConfig` carries none —
   *  a kind that reads it must treat absence as "no cross-game history", never as an error. */
  initialState(campaign: Campaign, ctx: KindContext, profileData?: unknown): InitialStateResult<KState>;

  /** What the player can do right now — generic actions for the current scene (§6). Takes
   *  `ProjectionContext` (§3.1): an engine-owned `LocKey` it emits passes through
   *  `ctx.engineRef` at the point it is produced. */
  availableActions(state: KState, ctx: ProjectionContext): AvailableAction[];

  /** Render the current situation into a generic scene body (§6). Takes `ProjectionContext`
   *  for the same reason as `availableActions`. */
  scene(state: KState, ctx: ProjectionContext): SceneBody;

  /** Resolve one player action. Pure: same (state, action, params, ctx) → same result. */
  advance(
    state: KState,
    actionId: string,
    params: ActionParams | undefined,
    ctx: KindContext,
  ): AdvanceResult<KState>;

  /** Narrow kind-state to the visible projection for an audience (§9). May return values
   *  that alias `state`; the core copies at the boundary (§9.1). The one requirement is
   *  that the result be plain, structurally cloneable data. An engine-owned `LocKey` in the
   *  result passes through `ctx.engineRef` (§3.1). */
  project(state: KState, audience: ProjectionAudience, ctx: ProjectionContext): unknown;

  /**
   * Tiered content validation of a campaign of this kind (§11). `strings` is the
   * registry's built string table — checking a `LocKey` resolves, or that rendered text
   * interpolates only a declared, visible variable, needs the table itself, not just the
   * kind's opaque `content`.
   */
  validateCampaign(campaign: Campaign, strings: ReadonlyMap<LocKey, string>): ValidationResult;

  /**
   * Whether a `kindState` arriving from outside the engine is one this kind can run against
   * `campaign`. The core checks `kindState` for presence only — its shape is the kind's to
   * state — so `deserialize` asks here after its own checks (§4), and the save boundary asks
   * again after any migration (§10.2). Pure and total over `unknown`: same input, same
   * answer, and a throw is read as `false`. Never consulted on a state the engine produced.
   * A kind checks the records under its state, not only the top level: each record's fields
   * by type, each literal union by membership, and a number's bounds where the kind's code
   * relies on them. A field typed `unknown` is not checked.
   */
  validateState(kindState: unknown, campaign: Campaign): boolean;

  /**
   * A minimal, cross-version-stable terminal identity — published ids only, never
   * values ([`07-replay.md`](07-replay.md) §3.3). Every kind returns at least
   * `KindOutcome` (§3.2) and may widen it with its own published ids.
   */
  outcome(state: KState): KindOutcome;

  /**
   * How many distinct `terminalId`s (§3.2) a campaign of this kind declares, for progress
   * display (§7.3). Optional: a kind whose terminal set is not a bounded, countable
   * property of its content omits it, and the core reports no total rather than a wrong
   * one. Pure over content — it reads `campaign`, never state, and never a profile.
   */
  terminalCount?(campaign: Campaign): number;

  /**
   * Migrates a `KState` produced under an older `version` forward, when this kind's own
   * state shape changed (§10.2). Optional — most version bumps don't change the shape a
   * save references. Invoked only at the save-load boundary (`SessionStore`), never by
   * `advance`; a missing function on a version mismatch fails the load rather than
   * silently handing this version a state it wasn't written to read.
   */
  migrateState?(oldState: unknown, fromVersion: string): CommandResult<KState>;

  /**
   * Whether a running `state` can move from campaign `from` to campaign `to`, two published
   * epochs of the same campaign id, and what it becomes (16 §5.4).
   * Called by `Engine.adoptContent` after the target campaign's `migrateState` ran. Optional:
   * **absent means every session of this kind stays pinned** to the epoch it started on, which
   * is the safe default. Pure; reads neither the archive, the channel nor the log; draws no
   * randomness. A throw is read as a refusal with `content_incompatible`.
   */
  adoptContent?(state: KState, from: Campaign, to: Campaign): AdoptDecision<KState>;

  /**
   * This kind's cross-game profile slice (§7.1). **Absent means the kind owns no profile
   * data at all** — no `KindProfileRecord` is ever written for it, `initialState` never
   * receives a `profileData` argument, and nothing about profiles reaches it. That is the
   * state every kind is in until it declares this member, and it is the reason the whole
   * mechanism is one optional property rather than three correlated ones: a kind cannot
   * declare a version without a fold, or a fold without a version.
   */
  readonly profileData?: KindProfileData;

  /**
   * The result `state` waits on, or null (S184). Optional: absent means the kind never waits on
   * a host. Pure; reads only `state` and the campaign it runs.
   */
  pendingResult?(state: KState, campaign: Campaign): PendingResult | null;

  /**
   * Accepts or refuses a trusted host's report (S184), with the purity of `advance`: a refusal
   * sets `error` (`no_pending_result`, `invalid_result` or `stale_result`, §12, or a kind's own
   * code — story-graph's S185 receipt codes) and returns `state` unchanged. Called for a game
   * that is not `active` too, so a kind can recognise a retry of the result that ended it.
   * Optional: absent means every report is `no_pending_result`.
   */
  acceptResult?(state: KState, report: ResultReport, ctx: KindContext): AdvanceResult<KState>;

  /**
   * Merges included modules and pack attachments into a host campaign's content (§10.4).
   * Optional: a kind without it cannot host an include or receive an attachment, and a
   * campaign of that kind that declares either fails with `compose_unsupported`. Called by
   * registry assembly **before** `validateCampaign`, once per host, with every module already
   * composed depth-first — so it only ever merges one level. Pure over content: the result
   * replaces `host.content` in the registry and is what validation and play both see.
   */
  composeContent?(
    host: Campaign,
    modules: readonly ComposedModule[],
    attachments: readonly ComposedAttachment[],
  ): CommandResult<unknown>;
}

/** How an encounter the host ran itself ended (S184). Reported through `SessionLayer` (§7),
 *  never `SessionStore`, so no client can submit one. */
interface ResultReport {
  readonly resultId: string;       // the result the state awaits
  readonly ticket: number;         // the wait it answers — PendingResult.ticket
  readonly values: ActionParams;   // judged against PendingResult.values
}

/** The result a state waits on: which one, the ticket a report must carry, and the values it
 *  must supply, every bound read from the current state. */
interface PendingResult {
  readonly resultId: string;
  readonly ticket: number;
  readonly values: Readonly<Record<string, ResolvedValueDecl>>;
}

type ResolvedValueDecl =           // S178's resolved parameter shape (03 §9), shared
  | { readonly type: "int"; readonly min: number; readonly max: number }
  | { readonly type: "bool" }
  | { readonly type: "enum"; readonly values: readonly string[] };

/**
 * The kind-owned half of §7.1's cross-game data. Engine-owned code, never a host-supplied
 * port: it decides what a profile records and how a recorded value reads back, and 06 §2's
 * rule admits a host only where it cannot change `serialize()` output. A seeded slice reaches
 * `initialState`, so this one can.
 */
interface KindProfileData {
  /** The shape version of this kind's `KindProfileRecord.data`. A positive integer, moving
   *  only when that shape changes. **Deliberately not `Kind.version`**: a kind's code moves
   *  far more often than its profile slice's shape does, and sharing the stamp would demand a
   *  profile migration for every unrelated bump. */
  readonly version: number;

  /**
   * Fold one successful action's audit records into this kind's slice. Pure and total — same
   * `(current, campaign, changes)` gives the same result, it performs no I/O, and it must not
   * throw; the store treats a throw as a refused write (§7.1) rather than letting it reach the
   * player, exactly as `resolveSaveEnvelope` already treats a throwing `migrateState`.
   *
   * **It must be idempotent**: folding the same `changes` twice must equal folding them once.
   * That is what makes a transition survive a reload, a branch, or a re-submitted action
   * without a duplicate entry, and it is why the recorded shapes below are maxima and sets
   * rather than sums.
   *
   * `current` is `undefined` the first time this profile records anything for this kind.
   * Returning a value whose canonical serialization equals `current`'s means "nothing to
   * write", and the store skips the write — which is how idempotence becomes observable
   * rather than merely claimed.
   */
  fold(current: unknown, campaign: Campaign, changes: readonly StateChange[]): unknown;

  /**
   * Migrate a slice written under an older `version` (§7.1). Optional, and its absence is a
   * *degradation* rather than a failure: a version mismatch with no migration drops the slice
   * and warns, because a profile is a mirror of games already played and the game is the
   * system of record. This is the one place a migration may be missing without failing —
   * §10.2's save-side mismatch fails loudly, because there the payload *is* the record.
   */
  migrate?(data: unknown, fromVersion: number): CommandResult<unknown>;
}

interface AdvanceResult<KState> {
  state: KState;                 // the new kind-state
  status: "active" | "ended";    // advance never yields "abandoned" — that is session-only (§7)
  changes: StateChange[];        // audit records (§12) — for history and transparency
  messages: OutcomeMessage[];    // player-facing, localized (§12)
  error?: ValidationError;       // set iff the action was rejected; state is unchanged
}

interface InitialStateResult<KState> {
  state: KState;                 // the starting kind-state
  status: "active" | "ended";    // a kind that settles at start may already be ended
  changes: StateChange[];
  messages: OutcomeMessage[];
}

type AdoptDecision<KState> =
  | { adopt: true; state: KState }        // the kind-state on the new epoch
  | { adopt: false; reason: ReasonCode }; // stays pinned; a base or this kind's own code
```

> **Why `AdoptDecision` carries no changes or messages.** Adoption is not play: nothing about it
> may reach the profile fold (§7.1) or claim a turn happened (C24). A kind that wants the player
> told renders it in the next scene from state, which the client re-renders anyway.

> **Why `initialState` returns a result, not a bare `KState`.** A kind that settles at
> start (story-graph, 03 §8.2) can land on an ending before the player acts — a valid
> campaign (§11, Tier 2 warns). The core cannot discover this by inspecting `kindState`,
> which is `unknown` to it by design (§2), so the kind must *say so*. `InitialStateResult`
> is deliberately `AdvanceResult` minus `error`: a campaign is pre-validated before the
> registry is frozen, so starting a game cannot fail the way an action can.

> **Why `advance` receives `params`.** `submitAction` writes `params` into the replay log
> (§2), so anything they affect must be reachable from the kind — otherwise the log
> carries data that provably cannot change replay. A story-graph action is a
> choice id, and a choice takes only the parameters it declares (03 §4, S178); any other key
> returns a `ValidationError`. Undocumented parameters are never silently ignored.
>
> **This holds for every kind, and a kind's contract is its declaration.** Each kind's action
> table (03 §8.2, 10 §4, 12 §6) names the keys each `actionId` accepts. `advance` rejects a
> `params` object carrying any other key with the kind's own `unexpected_params`, before it
> reads any value. A rejected action is never logged (§4), so every logged action carries only
> declared keys, which is what lets `08-session-capture.md` §3.2 copy logged params without
> filtering them. The declaration is not a member of `Kind`: a schema the core could read
> would be a second copy of the validator `advance` already is (12 §7).

> **A rejection also returns a message.** `error` tells the core and client *that* the
> action failed and why (`ReasonCode`, `messageKey`); `messages` is what tells the
> *player* — a rejected `AdvanceResult` attaches one `OutcomeMessage` built from the same
> `messageKey` the error already carries (`{ key: messageKey, visible: true }`), so a
> rejection is never silently swallowed by a client that only renders `messages`. Every
> kind's rejection path follows this convention (world-graph's `actions/common.ts`
> `rejected` helper and the story-graph kind's own, §8.3).

`advance` is where a kind's whole ruleset lives. For the story-graph kind it is
`submitChoice → settle` ([`03-story-graph-kind.md`](../03-story-graph-kind.md) §8.2); for
the simulation kind it is the weekly resolution (`games/04-engine-specification.md`). The core calls it and
never looks inside.

> **One action model, three kinds.** The core's action is a string `actionId` plus
> optional params. For the story-graph kind an action *is* a choice id, and it declares no
> params at all. For the simulation kind, actions map to its richer verbs (submit a plan,
> end the week). For the world-graph kind they are richer still — `build` carries a
> definition, a position and a rotation; `advance_ticks` carries a tick count
> ([`12-world-graph-kind.md`](../12-world-graph-kind.md) §6). The core does not care — it
> forwards the `actionId` and the kind interprets it. This is what lets one API (§7) and
> one MCP surface (§13) serve all three, and the spread from *no params* to *four* is the
> evidence that the model scales rather than merely fitting the two it was drawn from.

### 3.1 KindContext

Everything a kind needs to resolve, supplied by the core:

```typescript
interface KindContext {
  readonly registry: ContentRegistry;   // §10 — the campaign and shared content
  readonly campaign: Campaign;           // this game's campaign, resolved
  readonly rng: RngHandle;               // handle on this resolution's own stream (§8)
  readonly derive: (streamId: StreamId) => RngHandle;   // any other stream, same seed (§8)
  readonly seq: number;                  // current action sequence number
  readonly emit: ResolutionEmitter;      // this resolution's event handle (05 §4)
}
```

The kind draws randomness only from `ctx.rng` — a handle on the stream derived for
*this* resolution from `(seed, streamId)` — or from `ctx.derive`, for the streams that are
keyed by something other than the action. Either way the handle is discarded when `advance`
returns; nothing is written back, because the next resolution derives its own stream
from the seed again (§8). The kind stays pure and every draw stays reproducible.

> **Why `derive` exists.** §8 defines four `StreamId` variants, but only a kind is ever in a
> position to use three of them — the core cannot know that a draw belongs to *this guest's
> fifth decision* rather than to the action in flight. Without `derive`, `ctx.rng` was the
> only reachable stream and those variants were unreachable by construction. `derive` closes
> over the game's `seed` and nothing else: it is pure, it persists nothing, and
> `{ seed, actionLog }` remains the complete replay input. The kind that forced this is
> `world-graph`, whose correctness depends on draws keyed by simulated time rather
> than by how a client batched its requests
> ([`12-world-graph-kind.md`](../12-world-graph-kind.md) §5).

`ctx.emit` is the same shape for the same reasons: a handle scoped to this resolution,
used and discarded, carrying nothing back into state. It reports what the kind is doing to
whatever sink the host attached, and `emit` returns `void` precisely so that nothing about
the sink can reach the game ([`05-observability.md`](../05-observability.md) §2). Removing
every event must leave `serialize()` byte-identical — the determinism harness asserts it
(§14).

The three projecting members — `availableActions`, `scene` and `project` — receive a wider
context; `initialState`, `advance` and `migrateState` never do:

```typescript
interface ProjectionContext extends KindContext {
  /** Maps an engine-owned `LocKey` to the key a response carries for it (§7, response
   *  aliases). The identity in production unless an authored key in the archive collides
   *  with an engine key; every engine-owned key under the forced-alias test context. */
  readonly engineRef: (key: LocKey) => LocKey;
}
```

A kind calls `engineRef` at the point it produces an engine-owned reference — a
`world-graph.action.*` label, a kind `reasonMessages` key, a story-graph requirement failure
with no authored `requirementFailKey` — and never on a key that came from content or
`kindState`. Aliasing by text match is not available, because the same string can be both
(16 §5.7). The member's absence from `KindContext` is the enforcement of **C29**: an alias
cannot reach state when nothing that writes state can produce one.

### 3.2 `KindOutcome` — Terminal Identity a Host Can Read

`Kind.outcome` returned `unknown`, so a host holding a finished session could learn nothing
from it without knowing which kind produced it. That is the one place the seam leaked its own
purpose: terminal identity exists to be the **cross-version-stable vocabulary**
([`07-replay.md`](../07-replay.md) §3.3), and a vocabulary only one reader can parse is not one.
The floor is now typed.

```typescript
interface KindOutcome {
  readonly terminal: boolean;           // false while the game is still active
  readonly terminalId: string | null;   // the published id naming how it ended; null while active
}
```

**`terminalId` is a published id, and `terminal` is not derivable from it being non-null** —
they are two facts, and a kind that ever ends without naming a terminal keeps them
distinguishable rather than forcing `null` to mean two things. `terminal` is the field a host
branches on; `terminalId` is the field it indexes, stores and compares.

**Each shipped kind widens this rather than replacing it**, so nothing already in a kind's
outcome moves or is lost:

| Kind | `terminalId` is | Widened with |
|---|---|---|
| `story-graph` | `endingId` (03 §8.5) | `endingId` |
| `simulation` | `resolution` — `goals_met` / `failed` / `week_limit_reached` (10 §12) | `resolution`, `goalsMet`, `goalsFailed` |
| `world-graph` | `resolution` — `objectives_met` / `failed` (12 §8) | `resolution`, `objectivesMet`, `failureId` |

**The two columns are not one vocabulary, deliberately.** A story-graph terminal is an
*authored* id drawn from campaign content; a simulation or world-graph terminal is a *declared*
id drawn from a closed set this contract fixes. Flattening them would mean either inventing
authored resolutions the two mechanical kinds do not have, or collapsing every ending a
campaign ships into three buckets. What a host actually needs is weaker and is what is
guaranteed here: **`terminalId` is stable across engine versions, unique within its campaign,
and safe to persist and compare** — which is enough to index a finished session, count distinct
terminals reached (§7.3), and detect a replay divergence, none of which require knowing what
the id *means*.

**A host still may not read a widened field without knowing the kind.** That is not a
concession; it is the same rule as `kindState` (§2). The base is a floor, not a lowest common
denominator that kinds are then discouraged from exceeding.

**Balance-sensitive values remain excluded, unchanged.** Nothing here loosens
[`07-replay.md`](../07-replay.md) §3.4: no money, no needs, no tick or week counts, no satisfaction
score. `KindOutcome` adds a boolean and an id, both of which a rebalance leaves alone.

> **Why not a win/loss disposition on the base.** It is the field a host wants next and it was
> deliberately left out. `Kind.outcome` receives `KState` and no campaign — the same constraint
> 10 §12 already records for `weekLimit` — and story-graph's win/loss lives on `EndingNode`
> ([`03-story-graph-kind.md`](../03-story-graph-kind.md) §3), in content the function cannot reach.
> Supplying it would mean persisting the disposition into `StoryGraphKindState`, which is a kind-
> state shape change: a `kindVersion` bump and a `Kind.migrateState` (§10.2) for every existing
> save. That is a defensible unit of work and it is not this one. Recorded rather than dropped —
> a host that needs win/loss today reads `StoryGraphView.ending.outcome` (03 §9), which has
> carried it all along.

---
