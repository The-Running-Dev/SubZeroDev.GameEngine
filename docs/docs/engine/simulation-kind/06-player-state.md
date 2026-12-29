---
title: '6. Player State'
sidebar_label: '6. Player State'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 6. Player State

Nine areas: identity, finances, needs, attributes, education, career, housing, inventory,
relationships (upstream §8.1–§8.9), plus the base/derived-value layer they read through
(upstream §7). Both are ported below — the field-level port
`plans/36-simulation-kind-programme.md` proposed as W28 and cut as **W33**, sized against
upstream §7 and §8.1–§8.9.

- **Money is integer cents; rates are integer basis points** — `Cents`/`BasisPoints` (§2),
  used throughout finances, career and housing below.
- **Derived values are computed, never stored** (§6.1) — for the reason in §2: a stored
  derived value can disagree with what it's derived from, and the disagreement is
  unresolvable.

### 6.1 Base and Derived Values

**State stores base values. Modifiers never write to state.** A derived value is computed on
read by applying every active modifier over the base — the fix for a defect upstream's earlier
revisions had: a modifier that *sets* a need to a fixed value for three weeks has nothing to
restore when it expires, if the base was overwritten rather than layered over.

```typescript
type DerivedPath =
  | `player.needs.${NeedKey}`                     // §6.5
  | `player.attributes.${keyof AttributeState}`    // §6.6
  | `player.skills.${string}`
  | `player.reputation.${string}`                  // §6.2 — W105.1
  | "player.housing.quality"                       // §6.9
  | "player.career.effectivePerformance"           // §6.8
  | "calendar.energyRecoveryRate"
  | "world.strangeness";                           // §2.2

interface DerivedValueResolver {
  resolve(path: DerivedPath, base: number, effects: readonly StatusEffect[]): number;
  isReadOnly(path: string): boolean;
}
```

**`player.reputation.${string}` joins the union as a fourth stored-base row (W105.1;
[issue #108](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife/issues/108), first
half).** It follows exactly the `player.skills.${string}` precedent: `ActorState.reputation`
(§6.2) is already a stored, open-keyed `Record<string, number>` in `0–100` (§6.2's own
range rule already covers it — no new clamping rule is needed), and it is already read by
`PerformanceFactor.source`/`CheckModifier.source: "reputation"` (§7.2, §7.6). The only gap
was the write side: no content type could target it with a `Modifier`, so an item like a work
uniform had no way to make its wearer more employable. Authored as
`player.reputation.employability` (or any campaign-chosen key) — `reputation` has no closed
key set, the same as `skills`. **Travel-time effects (issue #108's other example, "a bicycle
cutting travel time") are deliberately not addressed by this amendment** — see
`90-decisions.md`'s W105.1 entry for why.

`DerivedPath` is a closed union — the same reason `ActionType` is (§4.2): it is what
lets Tier 1 validation (§14) reject a `Modifier` targeting a derived field at load time, rather
than discovering it at runtime. A path can name a value with no literal stored counterpart
(`career.effectivePerformance`, `calendar.energyRecoveryRate`) precisely because it is
derived — computing it does not require anything to have been written down first.

**Application order is fixed:**

```text
1. base value
2. all `add` and `subtract` modifiers, summed
3. all `multiply` modifiers, multiplied
4. `set` overrides, highest priority wins; ties broken by earliest appliedWeek
5. clamp to the field's declared range
```

**Stacking** is governed by `StatusEffect.stacking` (§2.3): a second effect from the same
`sourceId` with `"refresh"` replaces the first and resets its expiry; `"stack"` adds a second,
independent layer. Two different sources always stack.

**Expiry** is removal from `activeEffects` at the *start* of the week following
`expiresAtWeek` (the `effects` entry in §3's start-of-week order) — an effect expiring in week
12 still applies throughout week 12. Because nothing was ever overwritten, expiry has nothing
to undo; the derived value simply recomputes against a shorter effect list.

**`isReadOnly` partitions `DerivedPath`; it does not cover it.** Being derived is not what
makes a path unwritable — having no stored counterpart is:

| Derived paths | Stored base? | A `Modifier` may target it? |
|---|---|---|
| `player.needs.*`, `player.attributes.*`, `player.skills.*`, `player.reputation.*` | Yes | **Yes** — this is what the layering above is *for* |
| `player.housing.quality`, `player.career.effectivePerformance`, `calendar.energyRecoveryRate`, `world.strangeness` | No — formula-only | **No** — Tier 1 `read_only_field` (§14) |

The first row is this section's own motivating example: *a modifier that sets a need to a fixed
value for three weeks*. `player.needs.*` is a `DerivedPath`, so a blanket "derived paths are
read-only" would make that example a validation error and leave the base/derived split with
nothing to layer. The second row has no writable field to name — a `Modifier` targeting
`career.effectivePerformance` is asking to write a formula's output, which is the defect
`read_only_field` exists to catch.

`isReadOnly` returns true for the second row only, and §14's Tier 1 check is written against
that partition rather than against the union.

> **Provisional, not settled.** Resolving a derived value on every access costs against a
> performance budget this contract does not itself set a number for. The assumed mitigation is
> memoizing per week per path, invalidated when `activeEffects` changes — carried from
> upstream as the intended strategy, not yet measured against anything real in this repository.
> If it turns out wrong, the caching strategy changes; the layer model above does not.

### 6.2 The Shared Actor Shape

**The player and every rival share one shape.** A rival obeying different mechanics than the
player would be undetectable drift, not a feature — the only way to guarantee identical rules
structurally is for both to run the same state through the same systems.

```typescript
interface ActorState {
  identity: ActorIdentity;          // §6.3
  currentLocationId: string;
  finances: FinancialState;         // §6.4
  needs: NeedState;                 // §6.5
  attributes: AttributeState;       // §6.6

  education: EducationState;        // §6.7
  career: CareerState;              // §6.8
  housing: HousingState;            // §6.9

  inventory: InventoryItem[];       // §6.10
  relationships: RelationshipState[]; // §6.11

  projects: ProjectRuntimeState[];   // §6.12 (W101)
  businesses: BusinessRecord[];      // §6.12 (W101)

  skills: Record<string, number>;
  traits: string[];
  reputation: Record<string, number>;

  flags: Record<string, boolean>;
  counters: Record<string, number>;  // hidden — never appears in a projection
}

/** The player is an actor. Alias kept for readability at call sites. */
type PlayerState = ActorState;
```

`SimulationKindState.player: PlayerState` (§2) is this same shape; a rival is
`AgentState.actor: ActorState` (§7.10) — identical fields, run through
identical resolvers. Porting "player state" narrowly and adding rival support later was
considered and rejected: it would produce a shape that has to be re-derived the moment a rival
exists, rather than one written correctly once.

**Needs, skills, attributes and reputation values are integers in `0–100`**, matching this
kind's numeric-representation rule (§2.1's `Cents`/`BasisPoints` sit beside this same rule
upstream). Not a type-level constraint — `number` cannot express a bounded integer range in
TypeScript — so it is enforced the same way every other declared range in this kind is: Tier 1
validation once the relevant content type exists to declare the bound against (§14), and typed
reducers that clamp on write, never a raw assignment.

**`skills`, `reputation`, `flags` and `counters` are open-keyed `Record`s, not a violation of
"the loose bag is banned" (`02-architecture.md` N6).** N6's own reasoning names what it
protects against: *this kind's* typed-reducer discipline (§5 — `StateChange` is emitted only by
typed reducers, never an arbitrary mutation), which is the mechanism story-graph's
`VariableSchema` (03 §2) exists to bring to a campaign-authored variable bag that has no such
reducers of its own. Every key entering these `Record`s arrives through a resolver that already
knows the id is real — a reward granting a skill, an achievement condition reading a counter —
and once content types are ported (§7), Tier 1 validation (§14) checks referential integrity the
same way it will for every other content-id reference in this kind. `counters` in particular is
filled two ways: **automatically**, incrementing `counters[change.reason]` for every emitted
`StateChange` (the reason-code vocabulary is already a taxonomy of things that happen, so
statistics like "times evicted" or "checks failed" come free), and **explicitly**, from a
`"counter"`-type `Reward` (§7.1) for statistics that are not state changes in their
own right. Both paths write through typed code, never through a client-supplied key.

**All four are subject to the sorted-iteration rule (§2).** `counters` is the newest and the
easiest to forget, because the automatic path writes to it from inside every reducer rather
than from one obvious call site.

`counters` never appears in a projection, for the same reason `luck` (§6.6) and `resentment`
(§6.11) do not: a player who can see the count knows they are being measured, which defeats
the point of measuring it.

### 6.3 Identity

```typescript
interface ActorIdentity {
  actorId: string;          // "player" or a rival's agent id
  name: string;
  age: number;
  backgroundId: string;     // §7.9 — BackgroundDefinition
}

type PlayerIdentity = ActorIdentity;
```

`actorId` is load-bearing, not decorative: relationships are held per actor (§6.11) and NPCs
remember things about specific actors (§7.7), so every actor must be
individually addressable.

### 6.4 Finances

```typescript
interface FinancialState {
  cashCents: Cents;
  savingsCents: Cents;
  debtCents: Cents;

  weeklyIncomeCents: Cents;
  weeklyExpensesCents: Cents;

  overdueBalanceCents: Cents;
  creditScore?: number;

  accounts: FinancialAccount[];

  recentPayCents?: Cents[];          // S215 — oldest first, kept only under `borrowing` (§7.17)
}

interface FinancialAccount {
  id: string;
  kind: "checking" | "savings" | "credit_card" | "loan" | "investment";
  label: LocKey;

  balanceCents: Cents;            // negative = owed
  interestRate: BasisPoints;      // per annum

  minimumPaymentCents?: Cents;
  paymentDueWeek?: number;

  openedWeek: number;
  closedWeek?: number;
}
```

### 6.5 Needs

```typescript
interface NeedState {
  health: number;
  energy: number;
  happiness: number;
  stress: number;
  satiety: number;
}

type NeedKey = keyof NeedState;

const NEED_POLARITY: Record<NeedKey, "higher_is_better" | "lower_is_better"> = {
  health:    "higher_is_better",
  energy:    "higher_is_better",
  happiness: "higher_is_better",
  satiety:   "higher_is_better",
  stress:    "lower_is_better",
};
```

`NEED_POLARITY` exists so generic code — a "most urgent need" helper, rival need-scoring, goal
evaluation — cannot get direction wrong for `stress`, the one need where higher is worse.
Content-balance material (drift rates, clamp semantics) is out of scope here — already named
provisional in `TODO.md`'s *Known Open Items*.

### 6.6 Attributes

```typescript
interface AttributeState {
  intelligence: number;
  discipline: number;
  charisma: number;
  creativity: number;
  resilience: number;
  wisdom: number;
  luck: number;      // hidden — never appears in a projection
}
```

`wisdom`'s consumer is the generic `Requirement.type: "attribute"` path over
`player.attributes.wisdom`, the same as every other attribute — no wisdom-specific mechanism
(§7.11, *Wisdom's consumer is the existing generic path*).

### 6.7 Education

```typescript
interface EducationState {
  enrollments: CourseEnrollment[];
  credentials: Credential[];
  completedCourseIds: string[];
  failedCourseIds: string[];
}

interface CourseEnrollment {
  courseId: string;               // §7.3 — CourseDefinition
  startedWeek: number;
  weeksCompleted: number;

  attendedUnits: number;
  studyUnits: number;
  missedSessions: number;

  tuitionPaidCents: Cents;
  tuitionOutstandingCents: Cents;

  retainedProgress: number;      // 0–100, carried from a prior failed attempt
  status: "active" | "completed" | "failed" | "withdrawn";
}

interface Credential {
  id: string;
  courseId: string;
  awardedWeek: number;
  level: CredentialLevel;
  labelKey: LocKey;
}

type CredentialLevel =
  | "none"
  | "school"
  | "certificate"
  | "diploma"
  | "degree"
  | "postgraduate";
```

`CredentialLevel` is ordered, which is what makes a scenario requirement like "certificate or
better" directly expressible rather than needing an enumerated list of acceptable values.

### 6.8 Career

```typescript
interface CareerState {
  currentEmployment?: Employment;
  history: EmploymentRecord[];

  totalWeeksEmployed: number;
  pendingApplications: JobApplication[];

  highestTierAchieved: JobTier;
  raiseRequestedWeek?: number;      // S218 — in any job; kept only under `raises` (§7.20)
  formerStandings?: JobStanding[];  // S219 — one per job left; kept only under `performanceRules` (§7.21)
}

interface JobStanding {
  jobId: string;
  performance: number;
  attendanceRatio?: number;         // these three are absent after a dismissal
  warnings?: number;
  warningCauses?: ReasonCode[];
}

interface Employment {
  jobId: string;                 // §7.2 — JobDefinition
  employerId: string;
  startedWeek: number;

  performance: number;           // 0–100
  attendanceRatio: number;       // 0–100, rolling
  warnings: number;
  probationUntilWeek?: number;

  weeklyPayCents: Cents;
  weeksAtCurrentPay: number;
  warningCauses?: ReasonCode[];     // S219 — what `warnings` stands for, under `performanceRules` (§7.21)
  settling?: boolean;               // S219 — promoted, and no good week in the post yet (§7.21)
}

interface EmploymentRecord {
  jobId: string;
  employerId: string;
  tier: JobTier;
  startedWeek: number;
  endedWeek: number;
  endReason: ReasonCode;
  finalPerformance: number;
}

interface JobApplication {
  jobId: string;
  submittedWeek: number;
  resolvesWeek: number;
  contested: boolean;
  outcome?: "pending" | "offered" | "rejected" | "position_filled";
}

type JobTier = "entry" | "skilled" | "professional" | "senior";

const JOB_TIER_RANK: Record<JobTier, number> = {
  entry: 0, skilled: 1, professional: 2, senior: 3,
};
```

`JobTier` is ranked for the same reason `CredentialLevel` is ordered (§6.7): a career goal or
job requirement reading "skilled or better" needs an ordering, not just a tag. `career.
effectivePerformance` (§6.1's `DerivedPath`) is computed from `Employment.performance` plus
whatever `PerformanceFactor`s (§7.2) apply — never stored itself.

**`attendanceRatio`'s update rule, when a campaign opts in, is §7.11's
`AttendanceTrackingConfig`.** Absent that field, it stays exactly what `resolveApplications`
sets at hire and nothing since has maintained — the documented gap this section used to leave
open unconditionally.

### 6.9 Housing

```typescript
interface HousingState {
  definitionId: string;           // §7.4 — HousingDefinition
  movedInWeek: number;

  ownership: "renting" | "owned" | "mortgaged" | "staying_with_someone";

  damage: number;                // 0–100, mutable
  weeklyCostCents: Cents;
  utilitiesCents: Cents;         // §7.4 — W105.3, stamped from HousingDefinition at move-in; 0 if absent there
  transportCents: Cents;         // §7.4 — W105.3, stamped from HousingDefinition at move-in; 0 if absent there
  depositPaidCents: Cents;

  rentDueWeek: number;
  overdueRentCents: Cents;
  missedPayments: number;
  evictionStage: EvictionStage;

  landlordNpcId?: string;        // §7.7 — NPCState
}

type EvictionStage =
  | "none"
  | "warning"
  | "penalty"
  | "formal_notice"
  | "hearing_scheduled"
  | "evicted";
```

`quality` (§6.1's `player.housing.quality`) is derived and read-only, never stored: writing to
it fails Tier 1 validation the same way any other `DerivedPath` write does. Its formula —
`clamp(round((comfort + safety) / 2) − round(damage × 0.6), 0, 100)`, against
`HousingDefinition`'s `comfort`/`safety` fields (§7.4) — is carried from upstream as provisional
content-balance material, the same status `TODO.md`'s *Known Open Items* already gives it.

### 6.10 Inventory

```typescript
interface InventoryItem {
  instanceId: string;
  definitionId: string;          // §7.5 — ItemDefinition

  quantity: number;
  acquiredWeek: number;
  purchasePriceCents: Cents;

  condition: number;             // 0–100
  weeksSinceMaintenance: number;
  broken: boolean;
}
```

**Unusable and broken are two facts.** An item is *unusable* at `condition` 0: it stays owned, and
contributes no `effects`, no running cost, no waived transport and no `item` modifier on a check
until `repair_item` restores it. Nothing else is read to decide that. `broken` is stored and only
`repair_item` writes it, to `false`; wear reaching 0 does not set it, and a `broken` item above
zero condition still works.

**Random breakage is deferred.** `MaintenanceRule.breakageChanceAtZeroCondition` (§7.5) is accepted
and does nothing, whatever its value: no roll is made and no item becomes `broken`.

### 6.11 Relationships

**A relationship is held by the actor, not by the NPC.** Each actor carries their own record of
how a given NPC regards them — the player and a rival can hold different, independent
relationships with the same NPC, which is what a competitive life sim needs (an NPC "social
climber" rival strategy, upstream design, is unimplementable any other way).

```typescript
interface RelationshipState {
  npcId: string;                  // §7.7 — NPCState
  category: "professional" | "personal" | "transactional" | "adversarial";

  affinity: number;
  trust: number;
  respect: number;
  resentment: number;      // hidden — never appears in a projection

  knownSinceWeek: number;
  lastInteractionWeek?: number;
  interactionCount: number;
}
```

The affective dimensions (`affinity`/`trust`/`respect`/`resentment`) live here, on the actor —
`NPCState` (§7.7) holds only what genuinely belongs to the NPC itself: its role,
availability and memories, none of which differ per observer.

**Weekly drift, when a campaign declares any, is §7.11's `RelationshipDriftRule[]`.** Absent
that field, the `relationships` end-of-week system (§3) stays the no-op it has always been;
`socialize` (§5) remains the only resolver that moves a `RelationshipState` on its own.

### 6.12 Projects and Businesses — Runtime State (W101)

Durable, per-actor progress against a `ProjectDefinition`/`BusinessDefinition` (§7.12) — the
same "content declares the shape, state declares the instance" split every other content/
runtime pair in this kind already follows (`JobDefinition`/`Employment`, §6.8;
`CourseDefinition`/`EducationState.enrollments`, §6.7).

```typescript
interface ProjectRuntimeState {
  instanceId: string;                // natural key for Modifier/Condition addressing (§7.1)
  definitionId: string;               // §7.12 — ProjectDefinition

  startedWeek: number;
  progressUnits: number;              // 0 .. ProjectDefinition.requiredUnits
  status: "in_progress" | "completed";
  completedWeek?: number;
}

interface BusinessRecord {
  instanceId: string;                 // natural key for Modifier/Condition addressing (§7.1)
  definitionId: string;               // §7.12 — BusinessDefinition

  startedWeek: number;
  cashOnHandCents: Cents;
  weeksOperated: number;
  status: "operating" | "closed";
  closedWeek?: number;
  closedReason?: ReasonCode;
}
```

**A project completes once and only once.** `status` transitions `"in_progress"` →
`"completed"` the week `progressUnits` reaches `ProjectDefinition.requiredUnits` (§7.12) —
irreversible, the same one-way transition `EducationState.enrollments[].status` (§6.7) already
uses for course completion. `work_on_project` (§4.2) on an already-`"completed"` instance is
rejected the same way `plan.add` already rejects an action against a resource that no longer
exists — `requirement_unmet` (base set) — rather than silently re-crediting progress, which is
what "completes once" (W101.2) rules out.

**A business closes once and only once**, the same shape: `status` transitions
`"operating"` → `"closed"` and never back. Closure is either player-initiated
(`operate_business` with a `parameters.close: true`, §4.2's own parameter domain) or
contract-forced — `BusinessDefinition.minimumCashCents` (§7.12) breached at the point weekly
expenses post, which is `closedReason: "business_insolvent"` (§10).

---
