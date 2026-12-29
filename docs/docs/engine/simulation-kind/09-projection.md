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

**What an entry changes (S213).** The preview takes every draw as failed (§7.16), so an entry's
changes are sorted by what they rest on, and only the first list may be told as fact:

| Field | Holds |
|---|---|
| `changes` | What happens however any roll falls. A check with a 0% or 100% chance is not a draw, so its result is here |
| `outcomes` | Only where the entry itself draws as it runs: what each result would add to `changes`. Where earlier entries draw too, given that they fail |
| `conditionalChanges` | What happens only if every earlier draw fails, as the preview assumes |

Each list has visible changes only and is empty where the entry is refused. The engine finds them by
running the plan once for every way its draws can fall; past 32 ways, nothing later is put in
`changes`. No real roll is made or shown. `successChance` with no `outcomes` on an application or an
event's answer means it is decided as the week ends. `remainingTimeUnits`, `cashCents`,
`locationId`, `options` and `destinations` all follow the preview. What a draw did is known only from
the week's own result.

**A check settled as the week ends (S214).** An application or an answer is checked then, so later
entries, earlier answers and the week itself can still move what it reads. Its `successChance` is the
odds as the plan leaves things, and `chanceMayChange` is set wherever those can move, so even 0 or
100 promises nothing. Every `successChance` is how many of the hundred rolls pass, so it is whole and
from 0 to 100 whatever the chance: one held to 99.5 passes on 99. A bound or a margin need not be
whole, and a preview lists exactly the degrees those rolls can bring at a chance the check can come to. Only a check that reads no skill, attribute or weighted modifier, or whose
`minimumChance` and `maximumChance` meet, is fixed. What a check reads is taken to be able to stand
anywhere. A check made as the plan runs (`maintain_item`, `negotiate_job_terms`) never has the field.

**What answering an event brings (S214).** An answer's outcome is applied as the week ends, after
every entry and bill, so the option and the planned entry carry effects and never resulting figures:

```typescript
interface AnswerPreview {
  takenCents?: Cents;                  // what the event already took as it fired
  sure: AnswerEffect[];                // however the answer comes out
  results: { result?: "success" | "failure"; effects: AnswerEffect[] }[];
}
interface AnswerEffect {
  kind: "loss" | "recovery" | "gain" | "need";
  target: string;                      // `player.finances.cashCents`, or the need
  operation: "add" | "subtract" | "multiply" | "set"; value: number;
}
```

`results` is empty where the answer can come out only one way. Otherwise it has each way, with what it
adds to `sure`: every degree the check could settle on, and every outcome that conditions or weights
leave open. It never says which. A degree is left out only where no odds the check can be held to and
no roll give it, its critical margins included; the odds as they stand rule out nothing that may change. A `recovery` is already held to its limit (§7.6) and is exact. A `loss` takes no
more than the cash held as the week ends. The price of choosing is `moneyCostCents`, and is not
repeated. Cash and needs are covered; an answer's other rewards and follow-ups are not announced.

**The rest of the map (S213).** `planning.destinations` has every location but the one the plan ends
at, nearest first, with those no way leads to last. A route is the cheapest in time, then in stops,
then the first the map lists, under `travel`'s own rules: each place left lists `travel`, and
entering a place costs its `travelTimeUnits`. There is no multi-stop action; a client adds one
`travel` per stop. An available destination's `options` are the actions the place lists, `travel`
aside, exactly as the view shows them once that route is planned: the engine adds the route's
entries to the plan and runs it again, so a condition that reads the plan, the place or the time
answers the same. A destination is refused with `event_response_pending`, with `wrong_location`
where no way leads there, or with the reason `travel` gives on the way. Its `options` then show the
prices of standing there, and none is available.

**Where an action is offered (S213).** An option's `offeredAt` lists every location that offers the
action and that a route leads to, nearest first. It says where the action is, not that the week
still allows the way: that is `reachableNow`, which with its reason is the destination's own
`available`. A place no route leads to is left out, so an empty list means there is no such place.

**Jobs (S213).** `planning.jobs` has every job of the campaign, posted or not. A requirement carries
its values only where it is one comparison on a figure this view shows. Any other, one on `luck` or a
counter included, says only whether it is met.

**Courses (S213).** `planning.courses` has every active course. Apart from `weeksLeft`, its figures
are as this week leaves them if it ends on this plan. `classThisWeek` is `"none"` in the week of
enrolling and in one whose hours did not fit. The rules and the stress are those the week's end
judges a finishing course by.

| `weekOutcome` | `risk` | Means |
|---|---|---|
| `continues` | `none` | On pace, with a miss to spare |
| `continues` | `at_risk` | A rule would fail the course on these figures, study held to the weeks done so far; or `missesLeft` is 0 and classes remain, so the next miss fails it (`missed_sessions`) |
| `completes` | `none` | It passes this week, however few misses are left |
| `fails` | `at_risk` | It fails this week on this plan, and attending every class left would not by itself fail it |
| any but `completes` | `certain` | Attending every class left would still fail it, on attendance or missed sessions |

`risks` names the rules. A study shortfall too large to make up is not worked out: it stays
`at_risk`.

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
             chanceMayChange?: true;    // S214, as on an option
             certainty?: "guaranteed" | "conditional";   // set where `ok`
             changes: StateChange[];       // S213: what happens however any roll falls
             outcomes?: { result: "success" | "failure"; changes: StateChange[] }[];   // where the entry draws
             conditionalChanges: StateChange[];   // what rests on earlier draws failing
             remainingTimeUnits: number }[];
  plannedTimeUnits: number;
  remainingTimeUnits: number;
  locationId: string;                   // where the player stands once the plan has run
  cashCents: Cents;
  options: { actionType: ActionType; targetId?: string; choiceId?: string; available: boolean;
             reasonCode?: string; messageKey?: LocKey; unmet?: LocKey[];
             successChance?: number;    // under `checks: "roll"`; the roll itself is never projected
             chanceMayChange?: true;    // S214, where settled as the week ends on odds that can move
             timeCost: number; moneyCostCents: Cents;
             answer?: AnswerPreview;    // S214, an answer to an event; a planned entry has it too
             offeredAt?: { locationId: string; reachableNow: boolean;   // where this place does not list it
                           reasonCode?: string; messageKey?: LocKey }[] }[];
  destinations: PlanningDestination[];  // S213, as are the next two
  jobs: JobStanding[];
  courses: CourseStanding[];
  borrowing?: { limitCents: Cents; availableCents: Cents; recentPayCents: Cents[] };
                                        // S215, once the plan has run; only under `borrowing` (§7.17)
  savingsCents?: Cents;                 // S217, once the plan has run (§7.19)
  raise?: RaiseStanding;                // S218, under `raises` and in a job (§7.20)
  performance?: PerformanceStanding;    // S219, under `performanceRules` and in a job with factors (§7.21)
  forecast?: { wageCents: Cents; housingChargeCents: Cents; shortfallCents: Cents; interestCents: Cents;
              consumption: { group: string; definitionId?: string }[];
              severanceCents: Cents; runningCostCents: Cents; lateFeeCents: Cents;
              cashCents: Cents; debtCents: Cents; overdueRentCents: Cents;   // at the next week's start
              nextCommittedTimeUnits: number; dismissed: boolean;
              nextUncommitted: string[];   // what will not fit next week: "job", "course:<courseId>"
              wear: { instanceId: string; condition: number;   // items whose condition the week changes
                      unusable: boolean;   // zero condition (§6.10)
                      broken: boolean }[];   // the stored flag, which wear never sets
              uncertain: ("events" | "opportunities" | "checks" | "rivals")[];
              cashWarning?: { shortCents: Cents; savingsCents: Cents; savingsCover: boolean } };   // S217 (§7.19)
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
  missesLeft: number;
  studyUnits: number; requiredStudyUnits: number;   // for the whole course
  studyUnitsPerWeek: number;
  studyUnitsDue: number;           // to keep pace by the end of this week
  studySessionsNeeded: number;     // `study` actions still short of that
  weekOutcome: "continues" | "completes" | "fails";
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
