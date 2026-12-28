---
title: '9. Projection'
sidebar_label: '9. Projection'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 9. Projection

**Forecast.** `planning.forecast` is the week's end and the next week's start run on the preview,
after folding the plan's own changes into the counters, by the same code `end_week` runs, with the
worst roll for every check, no random draw and no rival. Every figure is one that run produced, so
each equals what the week does except for what `uncertain` names: `checks` only where a draw that
could go either way is made, `events`, `opportunities` and `rivals` where the campaign has any.

A condition that throws when read, such as one naming a field that does not exist, is unmet in the
view (`requirement_unmet`), and `forecast` is absent where the week's end cannot read one.

**The rest of the map (S213).** `planning.destinations` has every location but the one the plan ends
at, nearest first, with those no way leads to last. A route is the cheapest in time, then in stops,
under `travel`'s own rules: each place left lists `travel`, and entering a place costs its
`travelTimeUnits`. There is no multi-stop action; a client adds one `travel` per stop. A destination
is refused with `event_response_pending`, `wrong_location` (no way leads there) or
`insufficient_time`, in that order. Its `options` are the actions the place lists, `travel` aside, as
they would stand on arriving. Where the destination is refused, none of them is available. An
option's `offeredAt` is nearest first, and empty where no reachable place lists the action.

**Jobs (S213).** `planning.jobs` has every job of the campaign, posted or not. A requirement carries
its values only where it is one comparison on a figure this view shows. Any other, one on `luck` or a
counter included, says only whether it is met.

**Courses (S213).** `planning.courses` has every active course. Apart from `weeksLeft`, its figures
are as this week leaves them if it ends on this plan. `classThisWeek` is `"none"` in the week of
enrolling and in one whose hours did not fit. `risk` is `"certain"` where attending every
class left would still fail the course on attendance or missed sessions. It is `"at_risk"` where a
course ending on these figures would fail, with study held to the weeks done so far, or where no miss
is left to spare. `risks` names the rules.

**Goal progress.** Under `corrections: "apply"` each active goal's `progressNotes` in the view has
one note per top-level clause of its `conditions` (the children of `all` or `any`, else the whole
condition), with `currentValue` and `targetValue` set for a comparison and `null` otherwise. The
notes are derived, never stored.

`SimulationView` is the `kindView` inside the core's `PlayerView` (04 §9) and carries **only
what the generic surface does not** — the rule `StoryGraphView` follows (03 §9). Identity,
`gameId` and `status` live on `Scene`/`PlayerView` already (04 §6, §9); repeating any of them
here is exactly the drift the envelope-duplication ledger (`CLAUDE.md`) tracks.

Hidden world state, unrevealed opportunities and NPC internals never cross the boundary. As
09 §6 puts it, the projection is what makes "the client cannot leak what the player should
not see" structural rather than a matter of client discipline. Never emitted, for either
`ProjectionAudience`: `seed`, `actionLog`, raw `kindState`, `AgentState.strategy`,
`RelationshipState.resentment`, `AttributeState.luck`, `ActorState.counters`, or an
unrevealed `Opportunity`. `ai` is never wider than `player` — this kind draws no distinction
between the two audiences yet, the same choice `story-graph`'s own `project` made (03 §9).

**`AvailableAction` (04 §6) carries no parameter schema** — the same reason `world-graph`
splits the seam this way (12 §7): `availableActions` returns the four verbs §4 names, each
with `available`/`reasonKey`; the *domain* those verbs' `params` (§4's own table) draw from —
which `ActionType`s are currently offerable, and the plan itself, so a client can compute a
valid `plan.remove` index — is projection, in `SimulationView.plan` below.

```typescript
interface SimulationPlanning {          // `SimulationView.planning`: what the plan does, computed by the resolvers
  entries: { index: number; actionType: ActionType; targetId?: string; ok: boolean;
             reasonCode?: string; messageKey?: LocKey; timeCost: number; moneyCostCents: Cents; successChance?: number;
             certainty?: "guaranteed" | "conditional";   // set where `ok`
             changes: StateChange[];       // S213: its visible changes, none where refused
             remainingTimeUnits: number }[];
  plannedTimeUnits: number;
  remainingTimeUnits: number;
  locationId: string;                   // where the player stands once the plan has run
  cashCents: Cents;
  options: { actionType: ActionType; targetId?: string; choiceId?: string; available: boolean;
             reasonCode?: string; messageKey?: LocKey; unmet?: LocKey[];
             successChance?: number;    // under `checks: "roll"`; the roll itself is never projected
             timeCost: number; moneyCostCents: Cents;
             offeredAt?: string[] }[];  // where this place does not list it: the reachable places that do
  destinations: PlanningDestination[];  // S213, as are the next two
  jobs: JobStanding[];
  courses: CourseStanding[];
  forecast?: { wageCents: Cents; housingChargeCents: Cents; shortfallCents: Cents; interestCents: Cents;
              consumption: { group: string; definitionId?: string }[];
              severanceCents: Cents; runningCostCents: Cents; lateFeeCents: Cents;
              cashCents: Cents; debtCents: Cents; overdueRentCents: Cents;   // at the next week's start
              nextCommittedTimeUnits: number; dismissed: boolean;
              nextUncommitted: string[];   // what will not fit next week: "job", "course:<courseId>"
              wear: { instanceId: string; condition: number;   // items whose condition the week changes
                      unusable: boolean;   // zero condition (§6.10)
                      broken: boolean }[];   // the stored flag, which wear never sets
              uncertain: ("events" | "opportunities" | "checks" | "rivals")[] };
}

interface PlanningDestination {
  locationId: string;
  available: boolean;
  reasonCode?: string; messageKey?: LocKey;
  route: string[];                 // the `travel` targets to add, in order; empty where no way leads here
  timeCost?: number;               // the whole route; absent where no way leads here
  moneyCostCents: Cents;
  shortfallTimeUnits?: number;
  options: SimulationPlanning["options"];
}

interface JobStanding {
  jobId: string;
  open: boolean;                   // among the current openings
  weeklyPayCents: Cents; weeklyTimeUnits: number;   // what a new hire starts on
  requirements: { type: RequirementType; messageKey: LocKey; met: boolean;
                  operator?: ComparisonOperator;
                  currentValue?: number | string | boolean; targetValue?: number | string | boolean }[];
}

interface CourseStanding {
  courseId: string;
  weeksLeft: number;               // course weeks still to complete, counting this one
  durationWeeks: number;
  classThisWeek: "planned" | "unplanned" | "none";
  attendancePercent: number; minimumAttendancePercent: number;
  missedSessions: number; maximumMissedSessions: number;
  studyUnits: number; requiredStudyUnits: number;   // for the whole course
  studyUnitsPerWeek: number;
  studyUnitsDue: number;           // to keep pace by the end of this week
  studySessionsNeeded: number;     // `study` actions still short of that
  risk: "none" | "at_risk" | "certain";
  risks: ("attendance" | "missed_sessions" | "study" | "stress")[];
}

interface SimulationView {
  planning: SimulationPlanning;    // S212
  calendar: {
    currentWeek: number;
    currentYear: number;
    season?: "spring" | "summer" | "autumn" | "winter";
    totalTimeUnits: number;
    committedTimeUnits: number;
    availableTimeUnits: number;    // derived: total − committed − spent (§2.1) — never stored
  };

  identity: ActorIdentity;          // §6.3 — luck-free; ActorIdentity itself carries no hidden field
  currentLocationId: string;
  finances: FinancialState;         // §6.4 — no field of this type is hidden
  needs: NeedState;                 // §6.5
  attributes: Omit<AttributeState, "luck">;   // §6.6 — luck is hidden
  education: EducationState;        // §6.7
  career: CareerState;              // §6.8
  housing: HousingState;            // §6.9
  inventory: InventoryItem[];       // §6.10
  relationships: VisibleRelationship[];   // §6.11, resentment stripped

  skills: Record<string, number>;
  traits: string[];
  reputation: Record<string, number>;
  // `flags`/`counters` withheld — `counters` is explicitly hidden (§6.2); `flags` is an
  // internal scripting bag with no declared player-facing meaning, the same default this
  // kind gives `world.flags`/`economy.flags` below. Revisit if a real campaign needs one
  // read back.

  activeEffects: VisibleStatusEffect[];        // §2.3 — only `visible: true` effects, modifiers stripped
  activeOpportunities: VisibleOpportunity[];   // §2.3 — offered-and-unexpired only; `terms` stripped
  pendingEventResponses: PendingEventResponse[]; // §2.3 — no field of this type is hidden

  goals: VisibleGoal[];             // §2.4 — every field but nothing beyond it; no hidden field exists

  plan: {
    week: number;
    actions: readonly GameAction[];             // §4.2 — the parameter domain for `plan.remove`'s index
    availableActionTypes: readonly ActionType[]; // §4.2 minus "custom" — the domain for `plan.add`'s actionType
  };

  world: {
    locations: PublicLocationState[];      // §2.2 — `LocationState` as-is; nothing hidden
    jobMarket: { openings: PublicJobOpening[] };  // §2.2's `JobOpening`, `postedWeek` stripped (internal bookkeeping)
    economy: PublicEconomyView;            // §2.5
  };
}

interface VisibleRelationship {
  npcId: string;
  category: "professional" | "personal" | "transactional" | "adversarial";
  affinity: number;
  trust: number;
  respect: number;                // resentment excluded (§6.11 — hidden)
  knownSinceWeek: number;
  lastInteractionWeek?: number;
  interactionCount: number;
}

interface VisibleStatusEffect {
  id: string;
  sourceKind: "item" | "housing" | "trait" | "event" | "job" | "course" | "system";
  descriptionKey: LocKey;
  expiresAtWeek?: number;          // modifiers, sourceId, stacking withheld — mechanism, not narration
}

interface VisibleOpportunity {
  id: string;
  kind: OpportunityKind;
  targetId: string;
  offeredWeek: number;
  expiresAtWeek: number;           // `terms` withheld — undocumented, resolver-internal payload (§2.3)
}

interface VisibleGoal {
  definitionId: string;
  status: "active" | "completed" | "failed";
  satisfiedThisWeek: boolean;
  consecutiveWeeksSatisfied: number;
  requiredDurationWeeks?: number;
  progressNotes: GoalProgressNote[];   // §2.4 — the Transparent Consequences field, unfiltered
}

interface PublicLocationState {
  definitionId: string;
  discovered: boolean;
  accessible: boolean;
}

interface PublicJobOpening {
  jobId: string;
  contested: boolean;
  positionsAvailable?: number;
  expiresAtWeek?: number;
}

/** Sector demand is **banded, never the raw value** (§2.5 — exposing the exact number would
 *  let a player optimise against the job-availability formula directly). Inflation,
 *  unemployment and interest are each present only when their key is in
 *  `EconomyState.publishedIndicators` — withheld by default is wrong; §2.5 states the
 *  opposite default ("ordinary published facts by default; a scenario may withhold them"),
 *  so a scenario declaring no `publishedIndicators` gets none, not all three. */
interface PublicEconomyView {
  sectorDemand: Record<string, DemandBand>;
  marketPrices: Record<string, Cents>;
  indicators: Partial<Record<"inflation" | "unemploymentRate" | "interestRate", BasisPoints>>;
}
```

**§7.10's forward reference resolves here.** `AgentStrategy.selectActions(view: PublicWorldState,
agent: AgentState)` takes the shape below — the same information any client's `SimulationView`
carries about the *world*, never an actor's own private state (an agent decides "from the same
visible information a client would see," §7.10):

```typescript
interface PublicWorldState {
  calendar: SimulationView["calendar"];
  locations: PublicLocationState[];
  jobMarket: { openings: PublicJobOpening[] };
  economy: PublicEconomyView;
}
```

Deliberately smaller than `SimulationView` — it carries no actor's finances, needs, or plan
(a rival's own state is `AgentState.actor`, read directly by whatever calls
`selectActions`, not re-derived from this type). **Not yet exercised at runtime**: no unit
before this one wires a rival agent into `end_week`'s resolution (§7.10's own callout —
"how a campaign actually selects a strategy is a real, open gap"), so `PublicWorldState` is
declared to close the undeclared-name gap `AgentStrategy` left, not because a caller
constructs one yet.

---
