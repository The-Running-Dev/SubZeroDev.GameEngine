---
title: '7. Content Definition Types'
sidebar_label: '7. Content Definition Types'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 7. Content Definition Types

Jobs, courses, housing, items, events, NPCs, goals, scenarios, agents (upstream §14.1–§14.9),
plus `Modifier` and `Reward` (upstream §13.3–§13.4) — simulation mechanics hanging off
`Condition`, not condition operators, so they belong here rather than in §8. Ported below —
the field-level port `plans/36-simulation-kind-programme.md` proposed as W29 and cut as
**W34**, sized against upstream §13.3–§13.4 and §14.1–§14.9.

These are **campaign data**, loaded through the content registry (04 §10.1) exactly as
story-graph campaigns are. A simulation campaign is `kindId: "simulation"` plus data
conforming to this kind's schema — the same core/kind/campaign split (architecture §1), with
no new loading mechanism.

**Two subsections (§7.7, §7.10) are the exception, by design, not drift.** `NPCState` is
runtime state (already forward-referenced from `WorldState`, §2.2), not campaign data — placed
beside its content-side counterpart (`NPCDefinition`) because the two are read together
constantly, the same reason `JobOpening` (§2.2, runtime) and `JobDefinition` (§7.2, content) are
described near each other in prose even though they live in different top-level sections. §7.10
has a *third* category alongside them: `AgentStrategy` is engine-owned code (a function member
cannot be campaign JSON at all) and never appears in content — though how a campaign actually
selects one is itself an open gap, not yet settled by any field this contract declares; §7.10
records it rather than assuming an answer. Every other subsection here is campaign data
throughout.

**This is about the campaign wrapper's own identity, not every individual definition's `id`.**
A campaign-level `id`/`version`/`titleKey` — the simulation-kind analogue of
`StoryGraphCampaign` — lives on the core `Campaign` envelope and would be the envelope-
duplication defect (04 §10.1) to restate here. Each *individual* content definition below
still needs its own `id`, the same way `03-story-graph-kind.md`'s own `Choice`,
`AchievementDefinition` and every node do: a campaign declares many jobs, many events, many
goals, and each needs to be addressable on its own terms. `JobDefinition.id` names one job
among many a campaign declares; it is not the campaign's own identity.

Every type below references `Requirement`/`RequirementType` (§8.1) and `GameAction`'s own
schema (§4.2) by name.

### 7.1 Modifiers and Rewards

```typescript
interface Modifier {
  target: string;                 // must resolve to a writable *stored* field — never one of §6.1's four formula-only paths (§14: read_only_field)
  operation: "add" | "subtract" | "multiply" | "set";
  value: number;
  durationWeeks?: number;
  sourceId: string;
  priority?: number;              // `set` conflict resolution; default 0
}
```

Application order, stacking and expiry are §6.1's — this is the content shape that produces the
`StatusEffect.modifiers` (§2.3) `resolve` reads.

**The writable target set, stated exactly (W105.1).** Two different mechanisms make a
`target` legal, and both are closed sets:

| Mechanism | Legal targets | How the value is produced |
|---|---|---|
| Read-time layering (§6.1) | `player.needs.*`, `player.attributes.*`, `player.skills.*`, `player.reputation.*` | `derivedValueResolver.resolve` recombines `activeEffects` against the stored base on every read — nothing is ever written back to state |
| A specific system's own recompute | `calendar.committedTimeUnits` | Not a `DerivedPath` — a genuinely stored field with no per-read layering. `time_commit` (§3) is the one place this contract describes recomputing it, by applying this same order/stacking/rounding rule once, at the start of the week |

Nothing else is writable: the four formula-only `DerivedPath` members (§6.1's table above) are
`read_only_field`, and any `target` naming a field outside both rows — a plain stored value
with no recompute system of its own, such as `player.finances.cashCents` — is equally
`read_only_field`, because nothing exists to apply the modifier's `operation` to it. This
table is the Tier 1 check (§14) stated as data rather than as a rule to re-derive from the two
paragraphs it was previously scattered across.

**`multiply`'s arithmetic, stated precisely.** `value` is basis-points-shaped: `value/100` is
the percentage change, so `value: 250` means "+2.50%" (a factor of `1.0250`), matching this
kind's `BasisPoints` convention (§2) exactly even though the field itself is typed `number`
here, not `BasisPoints` — `operation` is the discriminant a reader (and a validator) needs, the
same way `StateChange.value`'s meaning already depends on `StateChange.op` elsewhere in this
platform. Several `multiply` modifiers targeting the same path compose by multiplying their
exact factors together — never by rounding after each one — and **round-half-away-from-zero
applies exactly once, after the full chain is combined**, matching this kind's numeric
convention (§2) of stating a rounding rule at the point of use. Rounding after each step instead
of once at the end would let modifier *order* change the result of an operation §6.1 already
declares order-independent ("all `multiply` modifiers, multiplied" — a product, not a fold with
an intermediate rounding step), which would be a second, silent source of divergence beyond
whatever `add`/`subtract`/`set` already contribute.

> **A claim in `plans/36-simulation-kind-programme.md`'s own Finding 2 needed correcting while
> writing this section.** That finding — reasonably, given it's exactly the kind of hazard this
> kind's determinism story cares about — flagged `multiply` against integer-cents money as
> having "no rounding rule specified" upstream. Checked directly against the primary source
> while drafting this port: upstream *does* specify one, in the sentence immediately following
> `Modifier`'s own declaration. The finding missed it; the correction is recorded in `plans/32`
> and `plans/36` themselves, not just here, since a wrong claim about a primary source is worth
> fixing where it was made, not only where it was next read.

**Addressing collection members.** Several state collections are arrays rather than `Record`s
(§2, §6), and content needs to target one member — the landlord's affinity, one item's
condition. Array-typed state is addressed **by its natural key, never by index**:

| Collection | Key | Example target |
|---|---|---|
| `player.relationships` | `npcId` | `player.relationships.npc-landlord.affinity` |
| `player.inventory` | `instanceId` | `player.inventory.item-0041.condition` |
| `player.education.enrollments` | `courseId` | `player.education.enrollments.crs-bookkeeping.studyUnits` |
| `world.npcs` | `id` | `world.npcs.npc-landlord.currentRole` |

Index addressing is forbidden: array order is not part of the state contract (§2's canonical
iteration rule already establishes why insertion order cannot be load-bearing), so
`relationships.0.affinity` would target a different NPC after any reordering and silently
corrupt a save. Tier 1 validation (§14) rejects a numeric path segment — which is why an id
used as one of these natural keys may not be all-digits: `04-core.md` §17's identifier
character set (`[a-z0-9_-]`) permits one, but an id of `"123"` would then be indistinguishable
from the rejected index `123`. Content declaring `npcId`/`instanceId`/`courseId`/`id` for an
entity ever addressed this way needs at least one non-digit character; Tier 1 validation checks
this specifically for ids used as a natural key, not as a blanket rule over every id in the
kind.

```typescript
interface Reward {
  type: RewardType;
  target?: string;
  value?: unknown;
  parameters?: Record<string, unknown>;
}

type RewardType =
  | "credential" | "skill" | "attribute" | "money" | "item"
  | "reputation" | "relationship" | "unlock_location"
  | "unlock_course" | "opportunity" | "flag" | "modifier"
  | "counter";        // increments ActorState.counters (§6.2)
```

`RewardType` is the entire outcome vocabulary of this kind, in one closed union — every way a
job, course, event or achievement can change an actor's state funnels through it.

**`Reward`'s own payload is provisional, ported as upstream declares it, not resolved here.**
`target`/`value` are optional and untyped (`unknown`) across every `RewardType` — upstream never
narrows what a `"money"` reward's `value` is versus what a `"modifier"` reward's is, and this
port does not invent that narrowing on upstream's behalf. A discriminated union keyed by `type`
(`{ type: "money"; cents: Cents }`, `{ type: "item"; definitionId: string; quantity: number }`,
and so on) is the more precise shape and was considered — declined here because designing
thirteen concrete payload shapes with no resolver implementation to validate them against risks
inventing a contract this port has no way to check, the same reasoning `Modifier`'s multiply
semantics (above) were resolved by *checking the primary source* rather than guessing. **Revisit
when** `Reward` gains a real dispatcher — naturally the final contract unit (§15), alongside
`GameAction`'s own resolution.

### 7.2 Jobs

```typescript
interface JobDefinition {
  id: string;
  titleKey: LocKey;
  descriptionKey: LocKey;

  employerId: string;          // EmployerDefinition, §7.9
  careerPathId: string;
  tier: JobTier;                // §6.8

  schedule: JobSchedule;
  compensation: JobCompensation;

  requirements: Requirement[];  // §8.1
  performance: JobPerformanceRules;

  promotionPaths: PromotionPath[];
  terminationRules: TerminationRule[];

  contested: boolean;
  positionsAvailable?: number;    // required when contested. Never Infinity — absent = uncontested (§2.2)

  tags: string[];
}

interface JobSchedule {
  weeklyTimeCost: number;
  flexibility: number;
  requiredDays?: string[];
  shiftTypes?: string[];
  remoteEligible?: boolean;
}

interface JobCompensation {
  baseWeeklyPayCents: Cents;
  performanceBonusCents?: Cents;
  commissionRate?: BasisPoints;
  overtimeRate?: BasisPoints;
  benefits?: string[];
}

interface JobPerformanceRules {
  factors: PerformanceFactor[];
  weeklyDriftToward: number;      // performance regresses toward this baseline
  minimumAcceptable: number;
}

interface PerformanceFactor {
  source: "skill" | "attribute" | "need" | "relationship" | "item" | "housing";
  key: string;
  weight: number;                 // may be negative, e.g. stress
}

interface PromotionPath {
  toJobId: string;
  minimumWeeksInRole: number;
  minimumPerformance: number;
  requirements: Requirement[];    // §8.1
  contested: boolean;
  baseChance: number;
}

interface TerminationRule {
  code: ReasonCode;
  condition: Condition;
  warningsBeforeTermination: number;
  severanceWeeks?: number;
  messageKey: LocKey;
}
```

`JobOpening.positionsAvailable` (§2.2) already established the "optional, absent = unbounded"
rule this type's own `positionsAvailable?: number` follows — stated once there, applied
consistently here rather than re-derived.

### 7.3 Courses

```typescript
interface CourseDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;
  providerId: string;

  tuitionCents: Cents;
  durationWeeks: number;
  weeklyTimeCost: number;
  difficulty: number;

  seatsAvailable?: number;        // absent = uncapped
  requirements: Requirement[];    // §8.1
  rewards: Reward[];              // §7.1
  awardsCredential?: CredentialLevel;  // §6.7

  failureRules: CourseFailureRules;
  tags: string[];
}

interface CourseFailureRules {
  minimumAttendanceRatio: number;
  minimumStudyUnitsPerWeek: number;
  maximumMissedSessions: number;
  tuitionGraceWeeks: number;
  maximumStress?: number;
  progressRetainedOnFailure: number;   // 0–100
}
```

### 7.4 Housing

```typescript
interface HousingDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;

  upfrontCostCents: Cents;
  weeklyCostCents: Cents;          // rent
  utilitiesCents?: Cents;          // W105.3 — absent = 0, folded into the same weekly charge as rent
  transportCents?: Cents;          // W105.3 — absent = 0, folded into the same weekly charge as rent
  depositCents?: Cents;

  capacity: number;
  comfort: number;
  safety: number;
  prestige: number;
  storage: number;

  commuteModifier: number;
  energyRecoveryModifier: number;
  happinessModifier: number;
  healthModifier: number;

  maintenanceRisk: number;
  unitsAvailable?: number;        // absent = uncapped

  requirements: Requirement[];    // §8.1
  tags: string[];
}
```

`comfort`/`safety`/`damage` feed `player.housing.quality` (§6.1, §6.9) — the derived, read-only
value this kind computes rather than stores.

**`utilitiesCents`/`transportCents` (W105.3; [issue #109](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife/issues/109)).**
Charged separately from rent means itemized as distinct cost lines a player can see, not a
separate consequence track: the `housing` end-of-week system (§3) charges
`weeklyCostCents + utilitiesCents + effectiveTransportCents` as one combined levy against
`cashCents`, unconditionally, in the same pass and by the same rule §3's own W53/W55 decision
already gives rent alone (`90-decisions.md`, 2026-08-08 entry) — `cashCents` may go negative,
proving the same "wages before costs" ordering claim. `missedCents` is computed from that
combined total, so a shortfall against any of the three components alike advances the same
`HousingState.overdueRentCents`/`missedPayments`/`evictionStage` ladder via `finance_reconcile`
(§3) — one arrears mechanism, not three. Both fields are optional; absent means 0, so existing
content that declares neither is unaffected. `HousingState` (§6.9) gains matching
`utilitiesCents`/`transportCents` fields, stamped from the definition at move-in exactly as
`weeklyCostCents` already is — a `kindVersion` bump and `Kind.migrateState` default both to `0`
for a save with no such fields (§10.2).

**`transportCents` is waived when the player owns a vehicle; `utilitiesCents` is not.** The
companion game design (`games/03-game-design.md` §16.4, mirrored from GameOfLife) states this
asymmetry directly for its own baseline scenario: "Transport ... waived if the player owns a
vehicle," with no equivalent stated for utilities. `effectiveTransportCents` (above) is
`0` for a week in which `player.inventory` (§6.10) contains at least one `InventoryItem` with
`condition > 0` whose `ItemDefinition.tags` (§7.5) includes the reserved literal `"vehicle"`,
and `HousingState.transportCents` otherwise. **`"vehicle"` is this kind's first
engine-recognized tag value** — every other `tags: string[]` field in this kind (§7.2, §7.5,
§7.6, §7.9) is free-text content-author metadata nothing in `src/engine` branches on; this is
the first tag the `housing` system itself reads, the same kind of reserved-namespace
precedent `core.reason.*` (04 §12) already sets for reason codes. `housing` (§3) is threaded
`items: readonly ItemDefinition[]` to evaluate this, the same parameter shape `jobs`/`goalDefs`
already use for their own end-of-week systems.

**What "a player can see" means for the waiver.** The distinct cost lines are
`HousingState`'s stamped `weeklyCostCents`/`utilitiesCents`/`transportCents`, which §9 projects
as stored. The vehicle waiver is applied when `housing` charges the levy, and nothing projects
it: a player who owns a vehicle still sees the stamped, non-zero `transportCents`, and the
week's actual `cashCents` change is smaller by that amount. A client that wants to show the
effective bill applies the same `"vehicle"`-tag test to `player.inventory` itself. No view
field carries `effectiveTransportCents` (`90-decisions.md`, 2026-09-15).

### 7.5 Items

```typescript
interface ItemDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;
  category: string;

  purchasePriceCents: Cents;
  baseResaleValueCents: Cents;
  weeklyCostCents?: Cents;

  effects: Modifier[];             // §7.1
  stacking: "refresh" | "stack";

  durability?: number;
  maintenanceRules?: MaintenanceRule[];

  requirements: Requirement[];     // §8.1
  tags: string[];
}

interface MaintenanceRule {
  intervalWeeks: number;
  costCents: Cents;
  timeCost: number;
  skillCheck?: CheckDefinition;     // §7.6
  conditionLossIfSkipped: number;
  breakageChanceAtZeroCondition: number;
}
```

**`weeklyCostCents`, charged (W105.2; [issue #108](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife/issues/108),
second half).** Declared but unread before this amendment. Charged **per owned instance, not
per definition** — a definition is a template, `InventoryItem` (§6.10) the thing actually
owned, and a player may hold zero, one, or several instances of the same `ItemDefinition`.
The `inventory` end-of-week system (§3) — the same pass that already decays `condition` and
resyncs `activeEffects` from every owned instance — additionally sums `weeklyCostCents` (absent
= 0) across every `InventoryItem` whose `condition > 0` (mirroring the existing rule that a
broken item's `effects` stop contributing, §3) and charges the total against `cashCents`,
**unconditionally**, running after `finance_income` and before `housing` — the same position
and the same "wages before costs" ordering claim §3's own W53/W55 entry already states for
rent, extended to a second cost that can also make `cashCents` go negative.

**No arrears or repossession mechanism is created.** Unlike rent, an unpaid item running cost
has no `finance_reconcile`-style follow-up: no `missedCents` is threaded out of `inventory`,
no `InventoryItem` field tracks it, and nothing repossesses or disables an item for
non-payment. This is a deliberate scope cut, not an oversight — a vehicle should cost money to
run, not gate on a second collections system this issue never asked for. Recorded as a
known-and-retained gap in `90-decisions.md`'s W105.2 entry: revisit if a scenario needs an
item's running cost to have teeth beyond draining `cashCents`.

### 7.6 Events

```typescript
interface EventDefinition {
  id: string;
  category: string;
  titleKey: LocKey;
  descriptionKey: LocKey;

  weight: number;
  conditions: Condition;           // §8

  cooldownWeeks?: number;
  unique?: boolean;

  choices?: EventChoice[];
  automaticOutcome?: EventOutcome;

  chainId?: string;
  chainStep?: number;

  tags: string[];
}

interface EventChoice {
  id: string;
  labelKey: LocKey;

  timeCost?: number;
  moneyCostCents?: Cents;

  requirements?: Requirement[];    // §8.1
  check?: CheckDefinition;

  outcomes: ConditionalOutcome[];
}

interface ConditionalOutcome {
  condition?: Condition;           // §8
  onDegree?: ActionOutcome["degree"][];  // §5.3
  weight?: number;
  outcome: EventOutcome;
}

interface EventOutcome {
  effects: Modifier[];             // §7.1
  rewards?: Reward[];              // §7.1
  messages: OutcomeMessage[];      // 04 §12

  generatedEvents?: string[];
  scheduledEvents?: Array<{ eventId: string; inWeeks: number }>;    // §2.3
  generatedOpportunities?: string[];                                // §2.3

  advancesChain?: boolean;
  endsChain?: boolean;             // §2.3
}

interface CheckDefinition {
  skill?: string;
  attribute?: keyof AttributeState;   // §6.6
  difficulty: number;

  modifiers?: CheckModifier[];
  criticalSuccessMargin?: number;
  criticalFailureMargin?: number;

  minimumChance?: number;         // default 5
  maximumChance?: number;         // default 95
}

interface CheckModifier {
  source: "skill" | "attribute" | "need" | "reputation" | "relationship" | "item";
  key: string;
  weight: number;
}
```

An event whose selected choice's outcome is non-empty (has choices at all) defers to the
following week via `PendingEventResponse` (§2.3); an event with only `automaticOutcome` resolves
immediately within end-of-week processing (§3's end-of-week order). `ConditionalOutcome.onDegree`
references `ActionOutcome`'s own `degree` field (§5.3).

### 7.7 NPCs — Definition and Runtime State

**Two of the three types below are not campaign data.** `NPCDefinition` is; `NPCState` and
`NPCMemory` are runtime state (`WorldState.npcs`, §2.2) that a `Kind.advance` reducer creates
and mutates as a game plays — the same content/state split every other section of this contract
draws (`JobDefinition` vs. `JobOpening`, §2.2 vs. §7.2, is the same pair). Placed together here
rather than split across §2 and §7 because the two are read together constantly (an NPC's
current role and memories are meaningless without its definition's `defaultRole`/tags to compare
against), and `WorldState.npcs: NPCState[]` (§2.2) already forward-referenced this exact section
before either type existed in this repository.

```typescript
interface NPCDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;

  defaultRole: string;
  initialRelationship: NPCRelationship;
  availability: AvailabilityRule[];
  startingMemories?: NPCMemory[];    // W105.4 — seeds NPCState.memories; absent = []

  tags: string[];
}

interface NPCState {
  id: string;
  definitionId: string;

  memories: NPCMemory[];

  currentRole: string;
  availability: AvailabilityRule[];

  flags: Record<string, boolean>;
}

/** The affective dimensions, structurally — held by actors (§6.11), not by NPCs. An NPC's own
 *  `initialRelationship` (above) is the seed an actor's own RelationshipState starts from, not
 *  a relationship the NPC itself carries. */
interface NPCRelationship {
  affinity: number;
  trust: number;
  respect: number;
  resentment: number;    // hidden — never appears in a projection
}

interface NPCMemory {
  id: string;
  aboutActorId: string;      // whom this memory concerns — §6.3's actorId
  eventId?: string;
  week: number;

  category: string;
  magnitude: number;

  descriptionKey: LocKey;
  expiresAtWeek?: number;
}

interface AvailabilityRule {
  locationId?: string;        // §7.9
  fromWeek?: number;
  toWeek?: number;
  condition?: Condition;      // §8
}
```

**`startingMemories` (W105.4; [issue #110](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife/issues/110)).**
Before this amendment `NPCMemory` existed only as runtime state populated by play — a
scenario had no way to author an NPC who already remembers something at game start (a
landlord who already distrusts the player, a rival's old grudge). `startingMemories` is an
array of full `NPCMemory` values, author-supplied `id` included (the same convention every
other content id in this kind already uses — `JobDefinition.id`, `ItemDefinition.id`, and so
on — never minted by an `IdSource`). Whichever reducer first creates a `NPCState` for a given
`NPCDefinition` (§2.2's `WorldState.npcs`) seeds `memories` from this field — copied once, at
creation, the same "content declares the shape, state declares the instance" split every
content/state pair in this kind already follows (§6.7, §6.8, §6.12). Absent or empty produces
`memories: []`, today's behaviour, so no existing campaign is affected. `aboutActorId` (already
declared on `NPCMemory`, above) is ordinary authored data here, not a new field — a starting
memory almost always names `"player"` (§6.3), though nothing prevents authoring one about a
`RivalConfig.agentId` (§7.10) a scenario also declares.

**Seeded at game creation (W114).** `initialState` creates one `NPCState` per `NPCDefinition`
the campaign declares, in content order: `id` and `definitionId` are the definition's `id`
(§7.1's natural key), `memories` is seeded from `startingMemories` as above, `currentRole` is
`defaultRole`, `availability` is a copy of the authored rules, and `flags` starts empty.
`initialRelationship` is not copied onto the NPC; it seeds an actor's `RelationshipState`
(§6.11).

`WorldState.npcs: NPCState[]` (§2.2) forward-referenced this shape; it lands here. `NPCState`
holds only what genuinely belongs to the NPC — role, availability, memories — never the
affective dimensions, which `RelationshipState` (§6.11) already established live per-actor: the
same NPC can respect the player and resent a rival simultaneously.

### 7.8 Goals, Scenarios, and Difficulty

```typescript
interface GoalDefinition {
  id: string;
  labelKey: LocKey;
  descriptionKey: LocKey;
  category: string;

  conditions: Condition;              // §8
  requiredDurationWeeks?: number;
  failureConditions?: Condition;      // §8

  rewards?: Reward[];                 // §7.1
}

interface ScenarioDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;

  startingBackgroundIds: string[];    // §7.9
  startingCashCents: Cents;
  startingHousingId: string;          // §7.4
  startingLocationId: string;         // §7.9
  startingInventory: Array<{ definitionId: string; quantity: number }>;

  goalIds: string[];
  weekLimit?: number;
  mode: GameMode;

  goalFailurePrecedence: GoalFailurePrecedence;   // default "goals_win"

  rivals?: readonly RivalConfig[];    // §7.10 (W101). Absent or empty = today's behaviour.
}

type GameMode = "classic" | "open_life" | "challenge";
type GoalFailurePrecedence = "goals_win" | "failure_wins";

/** §7.10's own open gap, closed: the natural home it named, "decided against a concrete
 *  need" (W101). One entry per rival this scenario starts with. */
interface RivalConfig {
  agentId: string;               // AgentState.id (§7.10) — must be unique within this scenario
  strategyId: string;             // AgentStrategy.id (§7.10) — Tier 1: unknown_rival_strategy
  displayNameKey: LocKey;

  startingBackgroundId: string;   // §7.9 — same BackgroundDefinition mechanism the player uses
  initialConditions?: Modifier[]; // §7.1 — applied once, at initialState, on top of the background
}

interface DifficultyDefinition {
  id: string;
  labelKey: LocKey;

  economyModifiers: Modifier[];        // §7.1
  needDriftModifiers: Modifier[];      // §7.1
  checkDifficultyOffset: number;

  rivalInformationAccess: "standard" | "enhanced";
  rivalStartingAdvantages: Modifier[];  // §7.1
}
```

`GoalFailurePrecedence` and its default are already load-bearing in §12 (Terminal Identity),
which now also states `week_limit_reached`'s precedence against the two — restating the type
here does not repeat that reasoning; §12 carries it. Every rival advantage is declared on
`DifficultyDefinition` and nowhere else, which is what makes an "any advantage must be explicit"
audit possible at all: a rival that is simply better at something the definition doesn't name
would be undetectable drift, the same class of risk §6.2 raised for actor-state parity.

**`RivalConfig` and `DifficultyDefinition.rivalStartingAdvantages` are two different axes, not
a duplication.** `rivalStartingAdvantages` is difficulty-wide — every rival in a scenario
played at that difficulty gets the same bonus, the mechanism an "any advantage must be
explicit" audit already covers. `RivalConfig.initialConditions` is per-rival and
scenario-authored — "this particular rival starts with a head start," the same relationship
`ScenarioDefinition.startingCashCents` has to the player. A rival's actual starting `ActorState`
is its `startingBackgroundId`'s `BackgroundDefinition` (§7.9), with `initialConditions` applied
on top the same way any other `Modifier[]` applies, then `rivalStartingAdvantages` on top of
that — difficulty is the outermost layer because it is the one axis a player, not a campaign
author, chooses.

**Zero rivals is the only value every 0.10 scenario has**, so `rivals` absent or `[]` must
build `WorldState.agents: []` exactly as `initialState` already does today (W101.4) — this
field adds a new source `initialState` reads, not a new default it can silently change.

### 7.9 Supporting Definitions

```typescript
interface OpportunityDefinition {
  id: string;
  kind: OpportunityKind;           // §2.3
  targetId: string;                // jobId, courseId, housingId, npcId — by kind

  nameKey: LocKey;
  descriptionKey: LocKey;

  durationWeeks: number;           // how long the offer stands once made
  weight: number;                  // pool selection — hidden, never projected
  conditions?: Condition;          // §8 — eligibility to be offered at all
  requirements?: Requirement[];    // §8.1 — what accepting demands

  terms?: Record<string, unknown>;
  acceptRewards?: Reward[];        // §7.1
  contested: boolean;              // may be revoked when the position is filled (§2.3)

  tags: string[];
}

interface AchievementDefinition {
  id: string;
  nameKey: LocKey;                // player-facing flavour, not a mechanical description
  descriptionKey: LocKey;

  condition: Condition;           // §8 — typically over counters, §6.2
  hidden: boolean;                // true = not listed until unlocked

  scope: "profile";                // v1: always profile-scoped
}

interface HeadlineDefinition {
  id: string;
  textKey: LocKey;

  minStrangeness?: number;         // §2.2
  maxStrangeness?: number;
  conditions?: Condition;          // §8

  tags: string[];
}

interface EmployerDefinition {
  id: string;
  nameKey: LocKey;
  sector: string;
  reputation: number;              // hidden
  jobIds: string[];                // §7.2
  npcIds: string[];                // §7.7
}

interface LocationDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;

  connections: string[];           // adjacent location ids — the map graph
  travelTimeUnits: number;         // cost to enter this location from an adjacent one
  actionTypes: ActionType[];       // §4.2 — what can be done here

  unlockedBy?: Condition;          // §8
}

interface BackgroundDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;
  startingAttributes: AttributeState;    // §6.6
  startingSkills: Record<string, number>;
  startingCredentials: CredentialLevel[]; // §6.7
  startingTraits: string[];
  startingCashModifierCents: Cents;
}

interface TraitDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;
  effects: Modifier[];              // §7.1
  conflictsWith: string[];
}

interface SkillDefinition {
  id: string;
  nameKey: LocKey;
  category: string;
  decayPerWeek: number;
}
```

**`travel`'s map is an explicit adjacency graph, not pathfinding.** `travel` moves to an
*adjacent* location only — its `targetId` is a location id, its derived time cost is that
location's `travelTimeUnits`, and it is valid only when the target appears in the current
location's `connections`. A multi-hop journey costs multiple actions and multiple time units by
design: geography is a real budget line, not a solved-away convenience. An action whose type is
not in the current location's `actionTypes` fails with `wrong_location` (§10).

### 7.10 Agents — Engine-Owned Strategy, Definition, and Runtime State

**A third category, not the same pairing as §7.7.** `AgentStrategy.selectActions` is a
function — it cannot be represented in campaign JSON/YAML at all, so despite upstream listing
it alongside the other content-definition types (§14.9), it is not campaign data and was never
going to become some. It is **engine-owned code**, the same category `Kind` itself is
(`06-extensibility.md` §7, "Kinds Stay Engine-Owned"): a fixed, in-repository registry of named
behaviors (`"aggressive"`, `"cautious"`, …), keyed by `id`.

**How a campaign actually selects a strategy was a real, open gap — closed by §7.8's
`ScenarioDefinition.rivals: RivalConfig[]` (W101), the exact field this section already named
as the natural home.** `AgentState.strategyId` stays *runtime* state, built at `initialState`
from `RivalConfig.strategyId` — a campaign author still never writes it directly, but now has
a real field to declare it through. `initialState` builds one `AgentState` per `RivalConfig`,
in `rivals` array order (deterministic — this is content, read once, not an iteration this
kind's own sorted-iteration rule governs), failing campaign validation rather than construction
when `strategyId` names no registered `AgentStrategy` (`unknown_rival_strategy`, §14).

```typescript
/** Engine-owned, never campaign content — the rival-behavior analogue of `KindRegistry`. */
interface AgentStrategy {
  id: string;
  selectActions(view: PublicWorldState, agent: AgentState): GameAction[];  // §4.2
}

interface AgentState {
  id: string;
  strategyId: string;
  displayNameKey: LocKey;

  actor: ActorState;              // §6.2 — identical shape to the player
  goals: GoalState[];             // §2.4

  planningDepth: number;
  strategy: Record<string, unknown>;   // hidden — never projected

  rngSeq: number;                  // §8's own `{ kind: "agent" }` StreamId draw counter (W101)
}
```

`WorldState.agents: AgentState[]` (§2.2) forward-referenced this shape; it lands here, closing
the last forward reference `plans/36`'s "actor state comes over whole" finding (§6.2) named. The
rival runs `ActorState` unmodified — the same code path the player's own actions resolve
through — so `strategy`/`planningDepth` are the *only* fields this type adds beyond an ordinary
actor, and both are hidden from every projection. `AgentStrategy.selectActions`'s own
`PublicWorldState` parameter is a projection type (§9, once fully specified) — an agent decides
from the same visible information a client would see, never from the hidden state a
`DerivedValueResolver` (§6.1) or a resolver itself can read.

**Rival resolution runs inside `end_week`, after the player's own plan resolves, in
`WorldState.agents` order.** For each `AgentState`, `selectActions(publicView, agent)` draws —
if it draws at all — from `deriveStream({ kind: "agent", agentId: agent.id, seq: agent.rngSeq })`
(§8), incrementing `rngSeq` once per draw; the resulting `GameAction[]` resolves through the
same `ResolverTable` (§5.1) the player's plan already used, actor-addressed by `agent.id`
rather than `"player"`. This is what makes W101.5 true structurally — a rival is not a second
code path that happens to produce similar results, it is the *same* `apply`/`calculate`
functions given a different `actorId` — and what makes W101.6 true: a rival's stream key names
only its own `agentId`, so nothing about registry construction order or another agent's action
count can perturb it. `WorldState.agents` order is itself the campaign's own `rivals` array
order (above), fixed at `initialState` and never re-sorted at runtime, so "in agent order" is
as reproducible as the campaign content is.

### 7.11 The Campaign Envelope and Weekly Tuning

**`SimulationCampaign` is the campaign-root envelope** — `story-graph`'s `StoryGraphCampaign`
analogue — carrying every content collection §7.2–§7.10 declare plus the flat, per-campaign
fields (`scenarioId`, `goalFailurePrecedence`, `startingEffects`, …) this document had not yet
named. Declared in `src/engine/src/kinds/simulation/campaign.ts`; identity fields
(`id`/`version`/`titleKey`) stay on the core `Campaign` envelope, not here, the same
envelope-duplication rule `StoryGraphCampaign` already follows.

**This is the closed, validated home W100 needed** for the weekly tuning values §3's
end-of-week ordering names but never wires: the empty-plan policy, relationship drift, and
attendance tracking. All three are optional flat fields on `SimulationCampaign`, matching
`goalFailurePrecedence`'s own precedent rather than nesting under `ScenarioDefinition`
(§7.8) — a single campaign here plays exactly one scenario (`scenarioId`), so the two would
name the same value, and the flat placement is this file's own established convention. Every
field below is **absent by default**, and absence means exactly the behaviour every campaign
shipped before this section had — no 0.10 campaign, replay, or save fixture changes when
these fields are omitted.

```typescript
interface SimulationCampaign {
  // … §7.2–§7.10's collections, and campaign.ts's existing flat fields, unchanged …

  /** Whether `end_week` may resolve an empty plan. Absent, or `"permit"`, is every campaign's
   *  behaviour before this field existed: `end_week` always resolves, even with nothing
   *  planned. `"forbid"` rejects `end_week` with `plan_empty` (§10) whenever
   *  `plan.actions.length === 0`, leaving state and the plan unchanged. */
  emptyPlanPolicy?: "permit" | "forbid";

  /** Weekly relationship drift the `relationships` end-of-week system (§3, §6.11) applies.
   *  Absent leaves that system the no-op it has always been. */
  relationshipDrift?: readonly RelationshipDriftRule[];

  /** Rolling employment-attendance tracking (§6.8). Absent leaves `Employment.
   *  attendanceRatio` exactly as `resolveApplications` sets it at hire — unmaintained,
   *  the documented gap this field closes only when a campaign opts in. */
  attendanceTracking?: AttendanceTrackingConfig;
}

interface RelationshipDriftRule {
  /** Which `RelationshipState.category` (§6.11) values this rule applies to. Absent or
   *  empty applies to every category. */
  categories?: readonly RelationshipState["category"][];

  /** Per-week integer delta added to each named dimension before clamping to 0–100 (§6.2's
   *  declared integer range). Every field is optional; an omitted dimension does not drift. */
  affinityDelta?: number;
  trustDelta?: number;
  respectDelta?: number;
  resentmentDelta?: number;
}

interface AttendanceTrackingConfig {
  /** Weeks averaged into the rolling `attendanceRatio`. Must be a positive integer — Tier 1
   *  (§14) rejects zero or negative. */
  windowWeeks: number;
}
```

**`relationshipDrift` runs once per week, in array order, over every actor's relationships —
the player's and each `WorldState.agents[].actor`'s (§7.10) alike**, the same "one shape, one
code path" rule §6.2 states for every other actor-state system. For each `RelationshipState`
whose `category` a rule names (or every relationship, when `categories` is absent), the rule's
deltas apply and clamp to 0–100 before the next rule runs; a dimension left at the clamped
value it already held emits nothing, mirroring `needs`' own `if (after === before) continue`
(`endOfWeek.ts`). A changed dimension emits one `StateChange` per field, `reason:
"relationship_drift"` (§10), `visible: true` for `affinity`/`trust`/`respect` — `resentment`'s
change is emitted the same way `socialize` already emits it (`resolvers.ts`): `visible: false`
per §6.11's hidden-from-projection rule, never omitted from the audit trail entirely.
Applying to every actor rather than only the
player is forward compatible with rivals (§7.10) without changing shape once one exists;
today `WorldState.agents` is empty in every shipped scenario, so the rival half of this rule
is exercised by nothing yet, the same honest gap §7.10 already states for
`AgentStrategy.selectActions`.

**`attendanceTracking`, when present, updates `Employment.attendanceRatio` (§6.8) once per
week inside the `employment` system (§3) — the same system that already reads and resets
`player.flags.workedThisWeek`, so this cannot run twice for one `end_week`; the pipeline's own
fixed, tested end-of-week order (§3) guarantees `employment` fires exactly once.** The rule's
two inputs are the ones already on state: "planned" is having `currentEmployment` at all — an
employed actor is expected to work that week — and "worked" is `player.flags.workedThisWeek`,
already set by the `work`/`work_overtime` resolvers (§5) and already reset to `false` at the
end of `employment`'s own pass. The rolling update, evaluated before that reset:

```text
weeklyRatio    = workedThisWeek ? 100 : 0
attendanceRatio = clamp(
  round(((attendanceRatio × (windowWeeks − 1)) + weeklyRatio) / windowWeeks),
  0, 100
)
```

`round` is the same `Math.round` `education`'s own attendance ratio already uses (§6.8's
decision log, `endOfWeek.ts`'s course-side computation) — this is that same rounding rule
extended to the employment side it never reached, not a new one invented for it. A changed
`attendanceRatio` emits one visible `StateChange`, `reason: "attendance_updated"` (§10),
mirroring `need_drift`'s own emit-only-on-change rule; an unemployed actor, or one whose
ratio does not move after rounding, emits nothing. A future firing/probation/performance rule
that reads `attendanceRatio` is what "affects the existing attendance requirements" (W100.4)
refers to, and remains that rule's own unit to add, not this section's.

**Wisdom's consumer is the existing generic path, not a new mechanism.** `SimulationView.
attributes` (§9) already omits only `luck` — `wisdom` has always had a visible projection, the
"no consumer" gap was never about visibility. `Requirement.type: "attribute"` (§8.1) already
gates on any `AttributeState` key through a `Condition` (04 §18) over `player.attributes.
wisdom` (§6.1's own `DerivedPath`), exactly as it does for `intelligence`/`discipline`/every
other attribute. Content declaring an `EventChoice`/`OpportunityDefinition`/`JobDefinition`
`Requirement` against `player.attributes.wisdom` is wisdom's consumer — no new `Condition`
operator, `DerivedPath`, or content type is added for it, matching §8's stated bar against
adding either without a concrete need. Authoring that fixture content is a slice's work
(W100.5), not a contract addition.

### 7.12 Projects and Businesses (W101)

Two new content-definition types, the same "definition declares the shape, `Requirement[]`/
`Reward[]` reuse the existing vocabulary" pattern §7.2–§7.5 already establish — neither adds a
`RequirementType`, `RewardType`, or `Condition` operator of its own.

```typescript
interface ProjectDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;

  requirements: Requirement[];       // §8.1 — gates start_project
  requiredUnits: number;              // total progressUnits (§6.12) to complete
  weeklyTimeCost: number;              // work_on_project's own time cost (§4.2, §5.2)
  startCostCents: Cents;

  rewards: Reward[];                  // §7.1 — granted once, on completion
  tags: string[];
}

interface BusinessDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;

  requirements: Requirement[];        // §8.1 — gates start_business
  startupCostCents: Cents;

  weeklyRevenueCents: Cents;           // before modifiers (§7.1)
  weeklyExpensesCents: Cents;          // before modifiers (§7.1)
  minimumCashCents: Cents;             // breached ⇒ closedReason: "business_insolvent" (§6.12)

  tags: string[];
}
```

**`start_project`/`start_business` (§4.2) each create exactly one `ProjectRuntimeState`/
`BusinessRecord` (§6.12) instance on the acting actor, `instanceId` freshly minted the same
way `InventoryItem.instanceId` (§6.10) already is.** `work_on_project`/`operate_business`
(§4.2) both take `targetId: instanceId` — never `definitionId` — because an actor may hold
several instances of the same definition (two courses of the same `CourseDefinition` cannot
coexist per §6.7's own rule, but nothing here forbids running two identical businesses, and a
contract that assumed one instance per definition would silently break the moment a campaign
tried it).

**`weeklyTimeCost`/`startCostCents`/`startupCostCents` are the *only* costs these definitions
name — `weeklyRevenueCents`/`weeklyExpensesCents` are not client-supplied and not per-action:
they post once per week, inside the `business` end-of-week system (§3), for every
`"operating"` `BusinessRecord`.** This is the same "engine-derived cost, never a client
figure" rule §4.2 already states for time/money cost — extended here to a recurring figure
rather than a one-time action cost, because a business's whole point is the weekly cadence.

```text
revenue  = round(weeklyRevenueCents × combined `multiply` factor) + Σ `add`/`subtract` (§7.1)
expenses = round(weeklyExpensesCents × combined `multiply` factor) + Σ `add`/`subtract` (§7.1)
cashOnHandCents += revenue − expenses
```

Rounding and modifier composition follow §7.1's own `multiply` rule exactly — combine every
`multiply` factor targeting this business's revenue/expense path into one product, round once,
never per modifier. A `BusinessRecord` whose `cashOnHandCents` drops below its definition's
`minimumCashCents` after this post closes immediately (§6.12), the same week — there is no
grace period distinct from `HousingState`'s own `evictionStage` ladder (§6.9), because nothing
in this unit's `Done when` (W101.3) asks for one, and inventing a second insolvency escalation
mechanism when housing already has one is exactly the kind of unrequested design §7's own
`Reward` section (§7.1) already declines to do speculatively.

### 7.13 Event Chains (W102)

The content half of §2.2's `EventChainState`. One entry per chain a campaign declares, and the
only place `ChainScope` is authored.

```typescript
interface EventChainDefinition {
  id: string;              // what an EventDefinition's `chainId` (§7.6) names
  scope: ChainScope;       // §2.2 — "game" or "profile"
  labelKey?: LocKey;       // for a client listing chains in progress; nothing requires it
}
```

Added to the campaign envelope (§7.11) as one more optional collection:

```typescript
interface SimulationCampaign {
  // … §7.2–§7.12's collections and flat fields, unchanged …

  /** Absent means `[]`, which is every campaign shipped before this field: no chain is
   *  declared, so none is `"profile"`-scoped and none is seeded (§2.2). */
  eventChains?: readonly EventChainDefinition[];
}
```

**Authoring boundary (#472).** `SimulationCampaignSource` carries the optional
`eventChains` collection too. Its entries follow the core's source/runtime mirror rule
(04 §10.1): player-facing text is authored as `AuthoredText`, not as a raw `LocKey`.
The implemented `EventChainDefinitionSource` and `SimulationCampaignSource` declarations
live in `src/engine/src/kinds/simulation/source.ts`. The former mirrors
`EventChainDefinition` with `label?: AuthoredText` in place of `labelKey`; the latter carries
`eventChains?: readonly EventChainDefinitionSource[]`.

`EventChainDefinitionSource` is a public type export from `/authoring`, alongside
`EventDefinitionSource`; it is not added to the package root. `buildSimulationCampaign`
preserves each entry's `id` and `scope`, converts a present `label` through its existing
`take()` collector into `labelKey`, and includes that text in `authoredText` for registry
assembly. An omitted label produces no `labelKey` and registers no text. The core's existing
duplicate-key/text rules apply unchanged.

An omitted `eventChains` means no declared chains, exactly as on the runtime campaign.
The builder must omit the output key when the source omits it: existing source campaigns
produce byte-identical content and authored text. An explicitly supplied empty array remains
an empty array; declarations are mapped in source order. Event membership, chain progression,
validation, persistence and replay semantics are unchanged. Authors must not need to append
chain declarations after building a source campaign to satisfy Tier 1.

**It carries no step list, and that is the envelope-duplication rule applied one level down.**
A chain's membership and order are already fully determined by the events that declare
`chainId`/`chainStep` (§7.6). Restating them here would create a second source that can
disagree with the first, and the disagreement would be silent — the ledger in `CLAUDE.md`
records five instances of exactly this, and none of them was noticed by a gate.

**Tier 1 (§14) checks three things**, all of them the `dangling_reference`/`duplicate_id`
vocabulary already in §10:

- Two `EventChainDefinition`s sharing an `id` — `duplicate_id`.
- An `EventDefinition.chainId` naming no declared chain — `dangling_reference`. This is the
  check that makes `scope` reliably present for every chain that can actually fire, which is
  what §2.2's seeding rule depends on.
- A `"profile"`-scoped chain declared by a kind whose build has no `Kind.profileData` support —
  impossible by construction, since the member is declared alongside this section, and named
  here only so a reader does not go looking for a check that would have to exist if it were not.

A declared chain no `EventDefinition` ever references is `unreachable_content` at Tier 2, the
same as any other unreferenced definition.

---

### 7.14 Remaining Campaign Physics (#524)

The remaining engine-owned simulation numbers are optional **flat fields on
`SimulationCampaign`**, alongside §7.11's three independent weekly rules. Related dimensions
are records inside a field; there is no `weeklyRules`/`tuning` wrapper and no duplicate on
`ScenarioDefinition`. A missing field, or a missing key within a supplied record, resolves to
the exact current value below. Resolution is per key, never replacement of an entire default
record. Zero is a supplied value, not absence. Defaults are resolved at the point of use; the
builder does not materialize them into campaign content, and a saved state gains no field.

```typescript
type SimulationFixedTimeAction =
  | "search_for_work" | "apply_for_job" | "negotiate_job_terms" | "work_overtime"
  | "study" | "move_housing" | "borrow_money" | "repay_debt"
  | "deposit_savings" | "invest" | "shop" | "repair_item" | "sell_item"
  | "socialize" | "exercise" | "start_project" | "start_business"
  | "eat" | "rest" | "enroll_course" | "attend_class" | "withdraw_course"
  | "pay_bills" | "accept_opportunity" | "decline_opportunity"
  | "operate_business";
type SimulationNeedDeltas = Partial<Record<NeedKey, number>>;
interface SimulationCampaign {
  weeklyTimeUnits?: number;
  needDriftPerWeek?: SimulationNeedDeltas;
  lateFeeBasisPoints?: number;
  evictionStages?: readonly EvictionStage[];
  performanceDriftRate?: number;
  performanceWorkBonus?: number;
  strangenessPerEvent?: number;
  actionTimeCosts?: Partial<Record<SimulationFixedTimeAction, number>>;
  eatNeedDeltas?: SimulationNeedDeltas;
  restNeedDeltas?: SimulationNeedDeltas;
  exerciseNeedDeltas?: SimulationNeedDeltas;
  socializeAffinityGain?: number;
  socializeTrustGain?: number;
  applicationResolveWeeks?: number;
  negotiateRaiseBasisPoints?: number;
  studyUnitsPerSession?: number;
  projectProgressPerSession?: number;
}
```

`NeedKey` is the existing five-member need key union. All need deltas are **signed** integer
changes to base needs, clamped to 0–100 at the same point as today. `restNeedDeltas.stress`
is negative; the public value is a delta rather than the internal positive “relief” magnitude.
The nine zero-default keys can be priced by a campaign. When positive they check available
time and emit a matching spent-time change, and `apply` consumes exactly that outcome value.
When zero, they preserve each resolver's present validation and audit shape: notably `eat`
and `rest` currently omit `calculatedTimeCost` as well as the spent-time change, whereas the
other zero actions report `calculatedTimeCost: 0`. This applies to explicit zero as well as
absence. `work`,
`travel`, `maintain_item`, `work_on_project`, and `respond_to_event` already get time from
`JobDefinition.schedule.weeklyTimeCost`, `LocationDefinition.travelTimeUnits`, the governing
maintenance rule, `ProjectDefinition.weeklyTimeCost`, and `EventChoice.timeCost` respectively;
those content-owned costs are unchanged. The fixed-cost map keys correspond to the current
literal or shared-constant resolver paths, not every `ActionType`.

| Campaign field | Defaults from `initial.ts`, `endOfWeek.ts`, `resolvers.ts` |
|---|---|
| `weeklyTimeUnits` | 14 (`initialState`'s week-one `totalTimeUnits`) |
| `needDriftPerWeek` | health −1, energy −3, happiness −2, satiety −4, stress +2 |
| `lateFeeBasisPoints` | 1000 (10%; `Math.round(missedCents × bps / 10_000)`) |
| `evictionStages` | `none`, `warning`, `penalty`, `formal_notice`, `hearing_scheduled`, `evicted` |
| `performanceDriftRate`, `performanceWorkBonus` | 0.2 of the gap to the job's `weeklyDriftToward` when no work, rounded once; +8 when worked |
| `strangenessPerEvent` | +5, clamped to 0–100 per fired event |
| `actionTimeCosts` | `search_for_work: 2`; `apply_for_job: 1`; `negotiate_job_terms: 1`; `work_overtime: 4`; `study: 2`; `move_housing: 4`; `borrow_money: 1`; `repay_debt: 1`; `deposit_savings: 1`; `invest: 1`; `shop: 1`; `repair_item: 2`; `sell_item: 1`; `socialize: 2`; `exercise: 2`; `start_project: 1`; `start_business: 1`; `eat: 0`; `rest: 0`; `enroll_course: 0`; `attend_class: 0`; `withdraw_course: 0`; `pay_bills: 0`; `accept_opportunity: 0`; `decline_opportunity: 0`; `operate_business: 0` |
| `eatNeedDeltas` | satiety +25 |
| `restNeedDeltas` | energy +20, stress −5 |
| `exerciseNeedDeltas` | energy −10, happiness +3, health +5, satiety −5, stress −5 |
| `socializeAffinityGain`, `socializeTrustGain` | +5, +2 (preserve the resolver's current arithmetic and audit behavior) |
| `applicationResolveWeeks`, `negotiateRaiseBasisPoints` | 1 week; 500 bps (5%, with current rounding) |
| `studyUnitsPerSession`, `projectProgressPerSession` | 1 each |

The other numeric resolver constants are identities, invariants or content/state values, not
balance levers: `NO_MONEY_COST = 0`, `NEW_ITEM_CONDITION = 100`, `NEW_ITEM_QUANTITY = 1`,
`INVESTMENT_INTEREST_RATE = 0`. In particular, repair
sets condition to the existing maximum 100 and prices the missing condition against the
stored purchase price; this formula is unchanged. `FINANCE_ACTION_TIME_COST = 1` is represented
by four explicit map keys, and the other shared constants similarly resolve per action.
`OPERATE_BUSINESS_TIME_COST = 0` is the `operate_business` map default.

`evictionStages` is an ordered subsequence of the six fixed `EvictionStage` members in the
order shown, containing `none` first and `evicted` last, with no duplicates. On a missed week,
advance exactly one listed stage beyond the current stage; if the current state is an omitted
stage (for example a loaded save from another tuning), advance to the first listed stage
*later in the canonical six-stage order*. `evicted` stays terminal. This permits shortening
the ladder without changing the persisted union or making existing saves unreadable. No missed
balance means no fee or advancement, and `pay_bills` retains its reset to `none`. The default
six stages reproduce the current index-plus-one ladder exactly.

All numeric fields must be finite. Time units, need deltas, bonuses, strangeness steps, basis
points, gains, study units, project units and resolve weeks must be integers. `weeklyTimeUnits`
is positive; action costs and basis points are nonnegative; `applicationResolveWeeks`,
`studyUnitsPerSession` and `projectProgressPerSession` are positive. Need deltas and social
and performance changes may be negative. `performanceDriftRate` is finite in [0, 1]. Tier 1
rejects invalid values and an invalid stage sequence with a path identifying the field/key;
it rejects unknown action or need keys in untyped input rather than ignoring them. `validate.ts`
owns this check before play; no resolver silently normalizes invalid campaign input.

Each failure belongs to exactly one of three rule families, and each family has its own §10 code:

| Code | Raised when | `path` |
|---|---|---|
| `invalid_tuning_value` | A supplied scalar or record value is not a finite number, breaks its integer rule, or falls outside its range above; or a record-typed field (`needDriftPerWeek`, `actionTimeCosts`, the three `*NeedDeltas`) is not a plain object | the field, or `<field>.<key>` for a record entry |
| `unknown_tuning_key` | A record-typed field carries a key outside its closed union: `NeedKey` for the four need-delta records, `SimulationFixedTimeAction` for `actionTimeCosts` | `<field>.<key>` |
| `invalid_eviction_stages` | `evictionStages` is not an array, names a member outside the six-member `EvictionStage` union, repeats a member, breaks canonical order, or does not start at `none` and end at `evicted` | `evictionStages` |

One error is reported per offending scalar field or record key, so a campaign with three bad
keys yields three errors. An invalid ladder yields one error, whatever the number of defects
in it. An unknown key's value is not also checked: the key is the failure. The `path` is the
field name as declared on `SimulationCampaign`, dotted with the record key where there is one.
It never carries an array index, so it obeys §7.1's natural-key rule.

The code says what kind of failure it is, and the path says where. Neither carries the other's
information. A client may switch on the code alone to separate a mistyped key from an
out-of-range number. **`invalid_attendance_window` (§7.11) is not one of these and is not
folded into them.** It shipped in W100, and a reason code is additive and never renamed (04 §12).
A future §7.11 or §7.14 tuning field's value or key failure uses the first two codes above. It
does not add a field-specific code.

`SimulationCampaignSource` declares the same optional fields with indexed runtime types;
`buildSimulationCampaign` copies **only fields actually supplied**, preserving an omitted
field as absent and preserving explicit zero and partial records. No `AuthoredText`, string
registration, or post-build mutation is involved. The package-root `SimulationCampaign` and
`/authoring` source/export surface follow the existing §7.11 boundary. No existing campaign,
replay input, outcome or golden is rewritten for omission; calculate/apply paths must use the
same resolved value, and default paths preserve their current `StateChange` order and shape.

The first follow-on slice can wire `needDriftPerWeek` alone: two otherwise identical synthetic
campaigns with the same seed, initial state and `end_week` action log set only `satiety` drift
to −4 versus −5. Choose an initial satiety away from clamps; assert one-point divergence in
the final base need and `need_drift` audit, repeat and replay across a save/load cut. Compare
an omitted-field campaign against today's committed replay/golden oracle byte for byte. Later
wiring covers the remaining fields and validates a partial record, explicit zero, shortened
ladder from an omitted saved stage, and fixed time costs in both validation and outcome.

---

### 7.15 Week Rules: Employment, Needs, Possessions and Rent (S212)

Optional fields that close gaps between what content declares and what a week does. **An absent
field is the behaviour before S212.** No saved state gains a field, so `kindVersion` does not
move. Every mutation a rule adds is a `StateChange` with a §10 reason.

```typescript
interface SimulationCampaign {
  employmentRules?: EmploymentRules;
  needThresholds?: readonly NeedThreshold[];
  eventEffects?: "once";                      // absent: event effects stay standing effects
  rentShortfall?: "overdraw" | "arrears";     // absent: "overdraw"
}
interface EmploymentRules {
  commitsTime?: boolean;              // the job's hours are committed each week; `work` costs none and happens once
  payRequiresAttendance?: boolean;    // a week without `work` pays no wage
  allowJobChange?: boolean;           // an employed actor may apply for, and be hired into, another job
  enforceTermination?: boolean;       // `terminationRules` warn at most once a week, then end the job with severance
}
interface NeedThreshold {             // exactly one of the two bounds
  need: NeedKey;
  atOrBelow?: number;
  atOrAbove?: number;
  needDeltas?: SimulationNeedDeltas;
  committedTimeUnits?: number;
}
interface ItemDefinition {
  consumable?: { group: string; needDeltas: SimulationNeedDeltas };
}
```

- **`consumable`**: at each week's end the oldest owned unit of every `group` is used up and its
  `needDeltas` apply once to base needs.
- **`eventEffects: "once"`**: an event's need effects, and its money, relationship and skill
  rewards, apply a single time.
- **`rentShortfall: "arrears"`**: the housing charge never takes cash below zero. The unpaid part,
  plus the late fee, becomes overdue.

Three corrections apply to every campaign. A hire or promotion raises `highestTierAchieved`, and a
promotion emits a change and a message. `finances.overdueBalanceCents` equals overdue rent plus
outstanding tuition; a save made before this shows its stored figure until a week ends. A skill or
reputation never gained, and any figure of a job not held, reads as `0` (`jobId` as `""`) in a
condition.

### 7.16 Week Rules: Checks, Rewards, Planning and Money (S212)

```typescript
interface SimulationCampaign {
  checks?: "roll";
  rewards?: "all";
  planValidation?: "strict";
  housingEffects?: "weekly";
  debtInterestBasisPointsPerWeek?: number;    // a non-negative integer
  traitEffects?: "apply";
  locationGatedActions?: readonly ("eat" | "rest")[];
}
interface JobDefinition { hiringCheck?: CheckDefinition }
```

- **`checks: "roll"`** evaluates `EventChoice.check` (its degree selects `onDegree` outcomes),
  `MaintenanceRule.skillCheck` (failure spends the time and money and restores nothing),
  `JobDefinition.hiringCheck` as an application resolves, and `PromotionPath.baseChance` as a
  percentage. Chance is `clamp(50 + value − difficulty + Σ(weight × modifier value),
  minimumChance ?? 5, maximumChance ?? 95)`, `value` being the named skill or attribute. Each
  draw comes from a stream keyed by actor and subject, so one actor never shifts another's.
- **`rewards: "all"`** applies every `Reward` type wherever one is declared, honours an outcome's
  `generatedEvents` and `generatedOpportunities`, and makes accepting a `job_offer` or `promotion`
  change the job. A `flag` reward's value is boolean. `unlock_location` and `unlock_course` set
  `player.flags["unlocked:<id>"]`; nothing yet reads `unlockedBy`.
- **`planValidation: "strict"`**: `plan.add` refuses, with the resolver's own code, what the state
  after the plan so far would refuse. `plan.remove` always works; an entry it invalidates shows
  `ok: false` and `end_week` still refuses it.
- **`housingEffects: "weekly"`** applies the home's energy, happiness and health modifiers to base
  needs each week.
- **`debtInterestBasisPointsPerWeek`** adds weekly interest to `debtCents`.
- **`traitEffects: "apply"`** makes the player's trait effects standing effects from the start.
  Rivals' traits are not applied.
- **`locationGatedActions`**: a listed type is refused with `wrong_location` unless the current
  location's `actionTypes` has it.

---

### 7.17 Rivals That Live the Week (S213)

`SimulationCampaign.rivalRules?: "full"`. Absent is the earlier behaviour (§7.10, §7.11), with no
change to state or view.

Under `"full"`:

- **Own week.** `AgentState.life?: RivalLife` holds the rival's time used, effects, offers,
  events, openings, cooldowns, chains, strangeness and resolution. A rival starts from the
  scenario's cash, inventory, traits and goals, plus the difficulty's `rivalStartingAdvantages`.
- **Same rules.** A rival's actions pass the player's `canExecute` and resolve through the
  player's resolvers and week systems. It reads only what its own client would be offered
  (`RivalTurn`) and draws from streams named for it, so it moves none of the player's draws.
- **Turn.** At `end_week` each rival is asked for one action at a time, at most
  `RivalConfig.planningDepth` (a positive integer, absent is 14). `AgentStrategy.selectActions`
  takes the turn as an optional third argument.
- **Scarcity.** A job, course seat or home a rival holds is refused to the player with
  `position_filled`. Where one week's hires or contested promotions exceed a job's positions,
  the larger success margin keeps the post, ties go to a roll seeded per job, and each loser's
  week is run again without it. The player resolves first for seats and homes.
- **Contested promotions** are evaluated. Without `rivalRules` a contested path is skipped.
- **Winning.** In a classic scenario a rival that meets its goals ends the game with
  `rival_won` and `winnerId`, unless the player met or failed theirs that week.
- **Projection.** `SimulationView.rivals` carries `id`, `displayNameKey`, `status`, `jobId`,
  `highestTierAchieved`, `credentialLevels`, `milestonesMet` and `milestonesTotal`, and nothing
  else of the rival.

`difficultyId?: string` selects the difficulty that applies (`dangling_reference` when it does
not resolve). `locationUnlocks?: "enforced"` makes `travel` enforce `unlockedBy`.

The `steady` and `climber` strategies name no campaign id. They read targets from goal
conditions and what a thing does from its definition. `rivalInformationAccess` is not consumed.
No `kindVersion` moves: `life` is optional and a game without rivals keeps its shape.
