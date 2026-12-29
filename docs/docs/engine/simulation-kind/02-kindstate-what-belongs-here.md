---
title: '2. KindState — What Belongs Here'
sidebar_label: '2. KindState — What Belongs Here'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 2. `KindState` — What Belongs Here

**The upstream `GameState` is not this kind's state.** It was written before the envelope
existed and carries seven fields the core now owns. Reproducing it verbatim would be the
envelope-duplication defect `CLAUDE.md` names as this project's recurring one — already
caught three times, in 03 §8.1, 04 §10.1 and 03 §9 — the last on the *view* side.

| Upstream field | Where it belongs now |
|---|---|
| `version` | `GameState.formatVersion` — the envelope (04 §2) |
| `gameId` | The envelope, from the `IdSource` port (06 §5.1) |
| `seed` | The envelope — the *only* randomness state |
| `status` | The envelope — but narrowed. Upstream's `GameStatus` is `"active" \| "completed" \| "failed" \| "abandoned"`; the envelope's is `"active" \| "ended" \| "abandoned"` (04 §2). `completed` and `failed` both map to `ended` — **the core has no concept of winning**, the same resolution [`12-world-graph-kind.md`](../12-world-graph-kind.md) §8 gives the identical upstream conflict. The win/loss/week-limit distinction lives in `outcome()` (§12), not here |
| `actionLog` | The envelope — the replay spine |
| `metadata` | The session-store record, outside replayable state (04 §7) |
| **`rng: RngState`** | **Nowhere.** 04 §2 bans persisted generator state outright: streams derive from `(seed, streamId)`, so a stored `RngState` is a field written every action and read by nothing, free to drift from the derivable truth |

What remains is the kind's own:

```typescript
interface SimulationKindState {
  calendar: CalendarState;                     // §2.1
  player: PlayerState;                         // §6
  economy: EconomyState;                       // §2.5
  world: WorldState;                           // §2.2

  activeEffects: StatusEffect[];                // §2.3
  activeOpportunities: Opportunity[];           // §2.3
  scheduledEvents: ScheduledEvent[];            // §2.3
  pendingEventResponses: PendingEventResponse[]; // §2.3

  goals: GoalState[];                          // §2.4
  resolution: SimulationResolution | null;     // §12 — immutable once the `week_limit` system sets it
  plan: WeeklyActionPlan | null;               // §4.1 — the week being assembled
}
```

> **Two upstream fields are deliberately absent, and both need a decision before this
> contract is complete.**
>
> **`history: HistoryEntry[]`** — a narrative record of what happened. That is very close to
> what `StateChange[]` already returns from `advance` (04 §12) and to what the event stream
> carries (05). Three overlapping records of the same events is exactly the duplication rule
> §2 exists to prevent, so `history` is not adopted until it is established what it holds
> that `StateChange` does not. Recorded in `90-decisions.md` §2.
>
> **`WeeklyActionPlan.totalTimeCost` / `totalMoneyCostCents`** — marked "engine-computed"
> upstream. Derived values do not belong in serialized state: they can disagree with the
> actions they summarise, and a disagreement is unresolvable. They are computed on read (§4.1).

**`resolution` is new against upstream, not carried from it, and mirrors a settled pattern
rather than inventing one.** `Kind.outcome(state: KState): unknown` (04 §3) takes only state
— no campaign, no `ScenarioDefinition` — so a scenario's `weekLimit` (§7.8) is invisible to
`outcome()` unless the fact of having crossed it is captured while campaign data is still in
scope, during `end_week`'s own resolution, and persisted onto state for `outcome()` to read
back. `12-world-graph-kind.md` §8 already carries the identical shape (`WorldGraphKindState
.resolution`, written once by its terminal system, read verbatim by `outcome()`) for the
identical reason. §12 below defines `SimulationResolution` and the `week_limit` system that
writes it.

**`validateState` (04 §3) checks every record under this interface, not only the top level.**
Each record type has one check table in `src/engine/src/kinds/simulation/validateState.ts`,
typed against its interface wherever this document declares it (here, §4.1, §6, §7.1, §7.7
and later), so a field added to an interface and not to its table fails the build. That reaches
41 interfaces; `ContestClaim` (§2.2) and `NPCRelationship` (§7.7) are declared but held by no
state field, so nothing reaches them.
`AvailabilityRule.condition` is the core `Condition` tree (04 §8), checked by its own
recursive check. Strings, numbers and booleans are checked by type, every string-literal union
by membership, and `GameAction.type` against the action types §4.2 names. Every number must be
finite. It is bounded further by class, where simulation code relies on the class:

| Bound | Fields | Code that relies on it |
|---|---|---|
| Non-negative integer | `calendar.currentWeek`; every week stamp — each `*Week` field, `NPCMemory.week`, `WeeklyActionPlan.week` — and every `eventCooldowns` value | `endOfWeek.ts` and `resolvers.ts` compare week stamps with `currentWeek` and subtract them from it: tenure against `minimumWeeksInRole`, opportunity and effect expiry, scheduled events firing at `scheduledWeek`, event cooldowns, availability windows |
| Non-negative integer | Week spans and counters: `weeksCompleted`, `weeksAtCurrentPay`, `totalWeeksEmployed`, `weeksOperated`, `weeksSinceMaintenance`, `consecutiveWeeksSatisfied`, `requiredDurationWeeks`, `Modifier.durationWeeks`, `attendedUnits`, `studyUnits`, `missedSessions`, `missedPayments`, `warnings`, `interactionCount`, `quantity`, `progressUnits`, `cyclesCompleted`, `planningDepth`, every `counters` value | `endOfWeek.ts` compares them with content limits (a course's `durationWeeks`, a goal's `requiredDurationWeeks`); `collectionFields.ts` exposes them to `count` and `exists` conditions (§8.2); `advance.ts` tallies `counters` by one per change |
| Non-negative integer | `calendar.totalTimeUnits`, `committedTimeUnits`, `spentTimeUnits` | `resolvers.ts` computes the time left in the week as their difference |
| Non-negative integer | `JobOpening.positionsAvailable` | `endOfWeek.ts` compares it with the eligible applicants and decrements it per hire |
| Non-negative integer | `ChainState.currentStep`, `ScheduledEvent.chainStep`, `GoalProgressNote.conditionIndex`, `AgentState.rngSeq` | A chain advances by a monotonic maximum in `endOfWeek.ts`; an index into an ordered list; a draw sequence number |
| Non-negative integer | Each of `player.finances.recentPayCents` | `rules.ts` sums them into a borrowing limit (§7.17) |
| Integer | Every other `Cents` and `BasisPoints` field (§2 above) | §2's own rule; `wouldOverflow` in `resolvers.ts` refuses a balance outside the safe integer range |

Every other number is checked as a finite number and no more: meters, attributes, skills and
reputation, `performance`, `attendanceRatio`, `retainedProgress`, `finalPerformance`,
`damage`, `condition`, relationship and memory magnitudes, `creditScore`, `age`,
`currentYear`, `strangenessBase`, `sectorDemand`, and a modifier's `value` and `priority`.

**`resolution` is the one field a supported save may lack.** It was added in W57, after every
other field, and a session persisted before then comes back without it on the raw
`deserialize` path, which has no migration step to add it. `endOfWeek.ts` and `outcome.ts`
read it as `?? null`, so an absent `resolution` is accepted; a present one is checked.

**Not checked:** whether an id in state resolves against the campaign — a `definitionId`, a
`jobId`, an `eventId` naming an event that exists — which `90-decisions.md` §3 keeps open; and
fields typed `unknown` (`Opportunity.terms`, `ScheduledEvent.payload`, a `GoalProgressNote`'s
values, `GameAction.parameters` values, `AgentState.strategy` values, a `ComparisonCondition`'s
`value`). The trust boundary is a save the host did not produce: a state the engine wrote is
never judged (04 §3), so these checks cost nothing on the play path and exist for a corrupted
or hand-edited save, which is now refused with `invalid_state` at `kindState` before play
begins.

The rest of this section restates every field type `SimulationKindState` names above.
`PlayerState` is the one exception, and only because it is large enough to own a section:
§6 restates it in full. This section's own port — `plans/36-simulation-kind-programme.md`
proposed it as W27 and it was cut as **W32** — is sized against upstream §5.1, §5.3–§5.6.
§15's table is the single place that maps every proposed number to the one actually cut.

Two primitives recur across several of these types and are introduced once, here, rather than
per-field: **money is integer cents**, and **rates are integer basis points**, matching
upstream §2.1 and already stated as this kind's own rule in §6 below.

```typescript
type Cents = number;         // integer; 1234 === $12.34
type BasisPoints = number;   // integer; 250 === 2.50%
```

Both are simulation-kind primitives — no other kind has a money concept — reused by every
later section that needs them, including §6 (Player State) and §7 (Content Definition Types).

**A second recurring rule: `Record<string, T>` iteration that affects state must use sorted
keys.** `Record` key order follows insertion order, which after a `serialize`/`deserialize`
round trip follows the order of keys in the JSON text — so an iteration whose *result* depends
on order (weighted selection, decay, a scan that stops at the first match) can diverge between
a fresh game and a loaded one even though the two states are logically identical. Read-only
iteration for display is exempt. This is a real, upstream-inherited requirement (§2.2) that
`04-core.md` does not yet state generically — flagged here because this kind is the first with
`Record`-typed state fields whose iteration order is load-bearing, not because it is settled
that the rule belongs only here. Applies below to `WorldState.eventCooldowns` and
`EconomyState.sectorDemand`/`marketPrices` (§2.5), and to `PlayerState.skills`/`reputation`/
`counters` (§6.2).

### 2.1 Calendar State

```typescript
interface CalendarState {
  currentWeek: number;
  currentYear: number;
  season?: "spring" | "summer" | "autumn" | "winter";

  totalTimeUnits: number;
  committedTimeUnits: number;
  spentTimeUnits: number;
}
```

Invariant, checked after every mutation (upstream §5.1):

```text
0 ≤ committedTimeUnits + spentTimeUnits ≤ totalTimeUnits
availableTimeUnits = totalTimeUnits − committedTimeUnits − spentTimeUnits
```

Upstream fixes `totalTimeUnits`' starting value at a bare constant (`WEEKLY_TIME_UNITS = 14`).
Not restated as a constant here: `totalTimeUnits` already lives in mutable state, not as a
fixed rule, and whether a scenario may start a game with a different weekly budget is a
`ScenarioDefinition` question for §7 once content types are ported — stating 14 as fixed now
would prejudge that.

### 2.2 World State

```typescript
interface WorldState {
  npcs: NPCState[];                          // §7.7
  locations: LocationState[];

  jobMarket: JobMarketState;
  eventCooldowns: Record<string, number>;     // eventId → week last fired. Sorted-iteration rule applies (above)
  firedUniqueEvents: string[];
  chainStates: EventChainState[];

  strangenessBase: number;                   // 0–100; the derived value below adds modifiers
  headlinePool: HeadlinePoolState;

  agents: AgentState[];                      // rivals; empty in open_life mode. §7.10

  flags: Record<string, boolean>;
}

interface HeadlinePoolState {
  remainingIds: string[];        // shuffled, drawn from the front
  shownThisWeek?: string;
  cyclesCompleted: number;
}

interface LocationState {
  definitionId: string;
  discovered: boolean;
  accessible: boolean;
}

interface JobMarketState {
  openings: JobOpening[];
}

interface JobOpening {
  jobId: string;
  contested: boolean;
  positionsAvailable?: number;   // absent = uncontested, unbounded
  postedWeek: number;
  expiresAtWeek?: number;
}

interface EventChainState {
  chainId: string;
  scope: ChainScope;
  currentStep: number;
  startedWeek: number;
  active: boolean;
}

type ChainScope = "game" | "profile";
```

`JobOpening.contested`/`positionsAvailable` implement the scarcity model §7 will need (upstream
§14.1, §14.3): `entry`/`skilled` postings are uncontested with unbounded positions, while
`professional`/`senior` roles and promotion slots carry real, finite counts the player and a
rival compete for.

**`positionsAvailable` is optional here, not `Number.POSITIVE_INFINITY` as upstream states it.**
`canonicalStringify` (`core/persistence/canonical.ts`) rejects any non-finite number outright —
`Infinity` cannot survive a save/load round trip in this engine, whether or not `JSON.stringify`
would silently coerce it to `null` first. Absence-means-unbounded is not invented for this: it
is the same pattern upstream's own `CourseDefinition.seatsAvailable`/`HousingDefinition.
unitsAvailable` (§7.3, §7.4) already use for an identical "uncapped" concept — `JobOpening` is
the one place upstream reached for a literal infinity instead of its own more common convention.

#### Contested-Resource Resolution (W101)

`JobOpening.contested`/`positionsAvailable`, `PromotionPath.contested`, and
`OpportunityDefinition.contested` (§7.9) each name a finite resource two or more actors can
claim in the same week — the player and, once `ScenarioDefinition.rivals` (§7.8) is non-empty,
one or more `AgentState`s (§7.10). Every one of them resolves through the same pure function,
so "who wins a tie" is one rule, not one per resource type:

```typescript
interface ContestClaim {
  actorId: string;      // "player" or an AgentState.id (§6.3)
  score: number;         // resource-specific: e.g. a job application's qualification score
}

/** Deterministic, total-order resolution of `positionsAvailable` slots among `claims`.
 *  Ties break on `actorId` ascending (`String.prototype.localeCompare` with the "en-US-POSIX"
 *  collation this kind already uses for the sorted-iteration rule, §2) — never on claim order,
 *  which is construction-order-dependent and exactly what the sorted-iteration rule forbids. */
function resolveContest(claims: readonly ContestClaim[], positionsAvailable: number):
  { won: readonly string[]; lost: readonly string[] };
```

**No random draw.** A contest is decided by `score` — itself computed by the resolver that
built each `ContestClaim` (a job application's qualification, a business opportunity's bid),
which may draw on `ctx.rng` while computing it — but `resolveContest` itself is pure
comparison, so replaying the same claims always produces the same winners without consuming a
stream. This is what makes W101.7's "one filled position decrements the count, the last
retires the opening" true independent of iteration order: `resolveContest` sorts by
`(score desc, actorId asc)` and takes the first `positionsAvailable` entries, full stop.

**A losing claim on a contested resource is `Revoked` (§2.3's opportunity-lifecycle table) or
its job/promotion equivalent — never a duplicate `Reward`.** The resolver that lost applies no
completion reward; only the resolver(s) in `won` do. This is the same rule §2.3 already states
for `Opportunity` revocation, generalized to every contested resource `resolveContest` now
governs rather than restated per resource type.

#### World Strangeness

Content gates events and headlines on a **derived** strangeness value, not the raw
`strangenessBase` above — so a `Modifier` (§7.1) can push it, and so the raw number never leaks
into a projection. The player is meant to notice the drift, not read the dial.
`strangenessBase` itself rises on a curve with elapsed weeks; the curve's shape is
content-balance material, out of scope here the same way §6.1's derived-value formulae are
content-balance material rather than part of the mechanism itself.

#### Chain Scope, and Where a Profile Chain Lives

Scope is declared per chain, not globally, because event chains are not all the same kind of
thing: a `"game"`-scoped chain cannot survive past this game (an eviction ladder should not
follow a new character into their next life), while a `"profile"`-scoped chain is meant to
outlive any single game.

**Scope is authored, not inferred.** `EventChainState.scope` had no source: the only chain
vocabulary a campaign could write was `EventDefinition.chainId`/`chainStep` (§7.6), which names
a chain without saying what kind of thing it is. `SimulationCampaign.eventChains` (§7.13) is
that source — one `EventChainDefinition` per chain, carrying its `id` and its `ChainScope`, and
nothing else, because the chain's membership and order are already fully determined by the
events that declare `chainId`/`chainStep` and duplicating them here is the envelope-duplication
defect one level down.

**The storage question is closed.** A `"profile"`-scoped `EventChainState` needs somewhere to
live that is *not* `GameState`/`SimulationKindState` — by definition, since it must survive the
game that is ending. `PlayerProfile.kindData` (04 §7.1) is that place: one kind-owned,
core-opaque slice per kind, written through the same mirror the achievement and terminal
upserts already use. This kind's slice:

```typescript
/** `Kind.profileData.version` 1. Sorted by `(campaignId, chainId)` ascending, so one
 *  profile has exactly one canonical serialization. */
interface SimulationProfileData {
  chains: readonly SimulationProfileChainRecord[];
}

interface SimulationProfileChainRecord {
  campaignId: string;    // a chainId is only unique within a campaign — as AchievementRecord's is
  chainId: string;
  furthestStep: number;  // the highest `EventChainState.currentStep` any game reached
}
```

**`furthestStep` is a maximum, and every field here is chosen so the fold is idempotent.**
`fold` reads the `profile_chain_advanced` audit records (§10) out of one action's `changes`,
takes `max(existing, value)` per `(campaignId, chainId)`, and returns the record set. Applying
the same records twice reaches the same value, so the store's canonical-equality check (04
§7.1) sees no change and writes nothing — which is what makes a reloaded, branched or
re-submitted transition create no duplicate entry, event, achievement or reward. A sum would
not have this property, and that constraint is what decides the shape rather than decorating
it.

**Seeding, at `createSession` and nowhere else.** `initialState` receives the migrated slice as
its `profileData` argument (04 §3, §5) and creates one `EventChainState` per declared
`"profile"`-scoped chain: `currentStep` from the matching record's `furthestStep`, or `0` when
the profile has none; `startedWeek: 0`; `active: false`. A seeded chain becomes active when its
next step fires, exactly as an unseeded one does. `"game"`-scoped chains are **not** seeded —
`chainStates` starts empty of them, unchanged, and the `events` system (§3) creates each when it
first fires. An anonymous session, a campaign declaring no `eventChains`, and a `profileData`
argument that is absent all produce the same thing: no seeded chains, and a `SimulationKindState`
byte-identical to what 0.10 produced.

**What a profile chain does *not* do.** It does not read back into resolution, does not reach
`project`, and is not part of terminal identity (§12) — it is an initialization input and an
audit mirror, nothing else. Two sessions under one profile therefore never observe each other
mid-game; each sees whatever the profile held when it was created.

> **Cumulative weeks across games is *not* resolved here, and is not part of this shape.**
> This section previously described a `"profile"`-scoped chain as advancing "on cumulative weeks
> played across every game under one profile". That phrase survives as intent and not as
> contract, because it demands an aggregate this design cannot make both idempotent and bounded:
> a sum is not idempotent under a refold, per-game keying is idempotent but unbounded, and a
> settle-on-game-change counter is bounded but races the two live sessions §7's own `profileId`
> lock domain exists because a profile legitimately has. `furthestStep` is the part that is
> well-defined, and it is the part W102.2 actually asks for. The remainder is recorded in
> `20-contract.md`'s own *Unresolved* section and in `90-decisions.md`'s open register.

### 2.3 Effects, Opportunities, and Scheduled Events

```typescript
interface StatusEffect {
  id: string;
  sourceId: string;
  sourceKind: "item" | "housing" | "trait" | "event" | "job" | "course" | "system";

  modifiers: Modifier[];         // §7.1

  appliedWeek: number;
  expiresAtWeek?: number;        // absent = permanent while source persists
  stacking: "refresh" | "stack";
  descriptionKey: LocKey;
  visible: boolean;
}

interface Opportunity {
  id: string;                    // unique per occurrence
  definitionId: string;
  kind: OpportunityKind;
  targetId: string;

  offeredWeek: number;
  expiresAtWeek: number;

  terms?: Record<string, unknown>;
}

type OpportunityKind =
  | "job_offer" | "promotion" | "course_place"
  | "housing" | "business" | "social";

interface ScheduledEvent {
  id: string;
  eventId: string;
  scheduledWeek: number;
  createdWeek: number;

  chainId?: string;
  chainStep?: number;
  payload?: Record<string, unknown>;
}

interface PendingEventResponse {
  id: string;
  eventId: string;
  rolledWeek: number;          // week N — when it fired
  presentWeek: number;         // week N+1 — when the player answers
  availableChoiceIds: string[];
  takenCents?: Cents;               // S214 — the cash the event took as it fired (§7.6)
  repeat?: number;                 // S214 — the number added to `id`, where the event had already fired that week
}
```

`PendingEventResponse` implements the deferred-event model (upstream §11.5): events roll at the
end of week N; those needing a decision queue here and are presented at the start of week N+1
(the `events` entry in §12.1's start-of-week order), where their time cost competes against a
fresh budget. `end_week`, and any `plan.add` other than `respond_to_event`, refuse while a
`PendingEventResponse` remains unaddressed by the current plan — `event_response_pending`
(§10, W94).

#### Status Effect Lifecycle

**Application.** A `StatusEffect` is inserted into `activeEffects` by whichever resolver grants
it — an item's own effects syncing with `activeEffects` on every resolution (`sourceKind:
"item"`), an event outcome (`sourceKind: "event"`), or any other source named by
`StatusEffect.sourceKind`. Insertion goes through one shared function regardless of source:
`stacking: "refresh"` drops any existing effect with the same `sourceId` before adding the new
one; `stacking: "stack"` adds alongside whatever is already active. `appliedWeek` is stamped from
the current week at insertion.

**Expiry.** The `effects` step of start-of-week (§12.1), run immediately after the week
increments and before any other system, removes every effect whose `expiresAtWeek` is strictly
before the new week — an effect expiring in week 12 still applies throughout week 12 and is
removed only once the new week moves past it, at the start of week 13. An effect with no
`expiresAtWeek` is permanent and is never removed by this step; it persists until its own source
is resynced or replaced (as item effects are, above). Expiry emits `effect.expired` (§11) per
effect and produces no `StateChange` — there is nothing for a client to undo when a timer
elapses.

#### Opportunity Lifecycle

**Generation**, three paths, all producing an `Opportunity` from an `OpportunityDefinition`
(§7.9):

| Path | Trigger |
|---|---|
| Rolled | An end-of-week system draws from the eligible pool, weighted, from the world stream |
| Action | An action's own outcome — negotiating well produces an offer |
| Event or reward | An event outcome, or a `Reward` of type `"opportunity"` (§7) |

`expiresAtWeek` is set from the definition's `durationWeeks`.

**Resolution.** An open opportunity leaves `activeOpportunities` exactly one way:

| Outcome | Cause |
|---|---|
| Accepted | An `accept_opportunity` action |
| Declined | A `decline_opportunity` action |
| Expired | `expiresAtWeek` passed |
| Revoked | A contested position filled by a rival |

**End-of-week ordering, within the `opportunities` system (§12.2):** revoke anything whose
target position was just filled, then expire anything past `expiresAtWeek`, then offer new
opportunities from the eligible pool. Revoking and expiring before offering means a slot freed
this week becomes available to re-offer this week rather than next.

**"Just filled" means observed to be filled, and `world.jobMarket.openings` does not say
that.** That collection is written only by `search_for_work` (§5.2) — it holds the jobs *this
player has surfaced*, and is empty until they look. Absence from it is ignorance, not
evidence, and reading the two as the same thing revokes every unsolicited contested
`job_offer` on the first pass after it is made, whatever its `durationWeeks`, and makes a
contested `promotion` unsurvivable outright, since a promotion target is reached through
`JobDefinition.promotionPaths` (§7.3) and is never posted as an opening at all. Until rivals
exist (§7.10), the only filling this engine can observe is the player's own hire, so that is
what the predicate tests; it widens to rivals without changing shape.

**Why explicit decline exists.** Letting an offer lapse and refusing it to someone's face are
different acts once NPCs remember things (§7.7) — turning down a
manager's offer is a relationship event; forgetting to answer is a different one. Without a
distinct decline path the engine cannot tell them apart.

**Revocation is deliberate, not a bug.** If holding an unexpired offer reserved the slot, a
contested position could never actually be taken by a rival, and the scarcity model (§2.2)
would be decorative. The offer evaporates instead, with a visible message.

#### Scheduled Event Lifecycle

**Creation.** An event outcome's own `scheduledEvents: Array<{ eventId, inWeeks }>` (§7 once
ported) produces a `ScheduledEvent` with `scheduledWeek = currentWeek + inWeeks`, inheriting
`chainId`/`chainStep` from the event that scheduled it.

**Firing**, within the `events` system, in this order: take every `ScheduledEvent` where
`scheduledWeek <= currentWeek` and fire each one **unconditionally** — ignoring weight,
cooldown, uniqueness and its own conditions, since it was already committed to when scheduled —
queue any with choices as a `PendingEventResponse` for next week, then roll random eligible
events by weight as normal. Firing scheduled events before rolling random ones matters for the
same reason revoke-before-offer does above.

Re-checking eligibility at fire time was considered and rejected: it lets a multi-week chain
break silently in the middle (a three-week-out hearing whose triggering condition drifted in
week two just never fires, with nothing recording why), which is a worse failure than an
event firing on a stale premise.

**Cancellation.** An event outcome's `endsChain: true` cancels every pending `ScheduledEvent`
sharing that `chainId`. This is the intended way to stop a sequence — paying off arrears ends
an eviction chain, which cancels the scheduled hearing — and it is explicit and inspectable,
not implicit.

> **Deliberate limitation, carried from upstream.** A `ScheduledEvent` with no `chainId` has no
> cancellation path: it fires regardless of anything that happens between scheduling and
> firing. Content that wants a scheduled event to be cancellable must put it in a chain.

#### Pending Event Response Lifecycle

**Creation** is stated above: firing a `ScheduledEvent` (or a random roll) that carries choices
queues a `PendingEventResponse` for presentation at the start of the following week.

**Identity (S214).** One event can fire more than once in a week, and each firing is its own
response. The first in a week has the id `pending-<eventId>-<week>`. Under `corrections: "apply"`,
one that would repeat an id already waiting has `-1` added, or the next number that is free, in the
order the events fire. So every waiting response has its own id, the same seed and actions give the
same ids, and answering one never touches another. Each keeps its own `takenCents` (§7.6), and each
answer with a check is rolled on its own, by its `repeat`. An id is opaque: a client sends back the one it was given.

- **An older save** may hold several responses under one id. Before anything is shown or done, the
  first keeps it and the others are numbered by the same rule, in the order they fired. An answer
  already in the plan is the first one's. None is dropped.
- **Without `corrections`** repeats share an id and one answer removes them all, as they always did,
  so the campaign's saves and recorded actions play as they were recorded.

**Resolution.** A `respond_to_event` action naming the pending entry's id is its only removal
path: the resolver removes that entry from `pendingEventResponses` as part of the same
`StateChange` set that records the chosen `choiceId` and applies the choice's costs. There is no
expiry — a `PendingEventResponse` has no `expiresAtWeek` field, and `end_week` and every other
`plan.add` refuse outright while one is unaddressed (`event_response_pending`, §10), so it
cannot be outlived by the calendar the way an `Opportunity` or `ScheduledEvent` can.

### 2.4 Goal State

```typescript
interface GoalState {
  definitionId: string;
  status: "active" | "completed" | "failed";

  satisfiedThisWeek: boolean;
  consecutiveWeeksSatisfied: number;
  requiredDurationWeeks?: number;

  firstSatisfiedWeek?: number;
  completedWeek?: number;
  failedWeek?: number;

  progressNotes: GoalProgressNote[];
}

interface GoalProgressNote {
  conditionIndex: number;
  satisfied: boolean;
  currentValue: unknown;
  targetValue: unknown;
}
```

`consecutiveWeeksSatisfied` resets to zero on any unsatisfied week — no partial credit for a
goal that requires a sustained condition, which is what makes a duration requirement
anti-exploit rather than decorative.

`progressNotes` exists for the Transparent Consequences principle — a client can show *which*
clause of a compound goal (§8, `Condition`'s `all`/`any` tree) is currently unmet, not just that
the goal isn't done yet.

A `GoalState` is never removed once created: `status` transitions away from `"active"` on
completion or failure, but the entry stays in the set as a permanent record — matching how
retirement already works for `LoggedAction` and `StateChange`.

### 2.5 Economy State

```typescript
interface EconomyState {
  inflation: BasisPoints;
  unemploymentRate: BasisPoints;
  interestRate: BasisPoints;

  sectorDemand: Record<string, number>;      // exact value — hidden. Sorted-iteration rule applies (above)
  marketPrices: Record<string, Cents>;       // sorted-iteration rule applies (above)

  publishedIndicators: string[];   // which keys the player is allowed to see
  flags: Record<string, boolean>;
}

type DemandBand = "cold" | "steady" | "hot";

function demandBand(value: number): DemandBand;   // <35 cold, 35–65 steady, >65 hot
```

**Sector demand is banded in projection, never the raw value.** The exact number is a direct
input to job-availability rolls, and exposing it would let a player optimise against the
formula directly. But hiding *which* industries are hiring entirely would make every education
decision a blind guess — the opposite of Transparent Consequences. So a projection exposes
`demandBand(value)` and never `value`: a player learns that logistics is hot and retail is
cold, never that logistics is exactly 71.

`publishedIndicators` controls the rest — inflation, unemployment and interest are ordinary
published facts by default; a scenario may withhold them.

The `35`/`65` band thresholds are carried from upstream as provisional, the same status
`TODO.md`'s *Known Open Items* already gives the simulation kind's other unbalanced numbers —
tune once real demand distributions exist to tune against.

---
