/**
 * Simulation kind — `Kind.validateState` (10 §2; 04 §3, §4).
 *
 * The core checks `kindState` for presence only. This is the kind's half: every record under
 * `SimulationKindState`, not only the top level, through shape tables (`../shape.ts`) typed
 * against `state.ts`, `actor.ts` and `plan.ts`, so a field added to a state type and not here
 * fails the build. `AvailabilityRule.condition` is the core `Condition` tree, checked by its
 * own recursive check below.
 *
 * Strings, numbers and booleans are checked by type, every string-literal union by membership.
 * A number is bounded only by class, where simulation code relies on the class — the classes and
 * the code are listed in 10 §2:
 *
 * - `integer`: money (`Cents`) and rates (`BasisPoints`), 10 §2's own rule.
 * - `count` (non-negative integer): every week stamp and span, count, step and time unit.
 *
 * Not checked: whether an id in state resolves against the campaign, and fields typed
 * `unknown` (`Opportunity.terms`, `ScheduledEvent.payload`, `GoalProgressNote` values,
 * `GameAction.parameters` values, `AgentState.strategy` values, `ComparisonCondition.value`).
 *
 * `resolution` may be **absent**: it was added in W57, and a session persisted before then
 * comes back without the key on the raw `deserialize` path, which has no migration step.
 * `endOfWeek.ts` and `outcome.ts` already read it as `?? null` for exactly that reason.
 */

import type {
  ComparisonCondition, Condition, CountCondition, ExistsCondition,
} from "../../core/condition/types.js";
import type {
  ActorIdentity, ActorState, AttributeState, BusinessRecord, CareerState, CourseEnrollment,
  Credential, EducationState, Employment, EmploymentRecord, FinancialAccount, FinancialState,
  HousingState, InventoryItem, JobApplication, JobStanding, NeedState, ProjectRuntimeState, RelationshipState,
} from "./actor.js";
import { ACTION_TYPES, type GameAction, type WeeklyActionPlan } from "./plan.js";
import type {
  AgentState, AvailabilityRule, CalendarState, EconomyState, EventChainState, GoalProgressNote,
  GoalState, HeadlinePoolState, JobMarketState, JobOpening, LocationState, Modifier, NPCMemory,
  NPCState, Opportunity, PendingEventResponse, ScheduledEvent, SimulationKindState,
  RivalLife, SimulationResolution, StatusEffect, WorldState,
} from "./state.js";
import {
  absentInOlderSaves, array, boolean, count, integer, literal, nullable, number, object,
  optional, record, string, unchecked, type Check,
} from "../shape.js";

/** 10 §2: money is integer cents, rates are integer basis points — either sign. */
const cents = integer;
const basisPoints = integer;
/** A week number or a week span the simulation reads. */
const week = count;

// ---------------------------------------------------------------------------
// The core `Condition` tree (04 §18), reached through `AvailabilityRule.condition`
// ---------------------------------------------------------------------------

const comparisonOperator = literal(
  "equals", "not_equals", "less_than", "less_or_equal", "greater_than", "greater_or_equal",
  "in", "not_in", "contains", "has_tag", "has_flag",
);
const countOperator = literal(
  "equals", "not_equals", "less_than", "less_or_equal", "greater_than", "greater_or_equal",
);

/** Late-bound, so the recursive members can name it before it is assigned. */
const anyCondition: Check<Condition> = (value): value is Condition => condition(value);

const comparisonCondition = object<ComparisonCondition>({
  field: string,
  operator: comparisonOperator,
  value: unchecked,
});
const allCondition = object<{ all: Condition[] }>({ all: array(anyCondition) as Check<Condition[]> });
const someCondition = object<{ any: Condition[] }>({ any: array(anyCondition) as Check<Condition[]> });
const notCondition = object<{ not: Condition }>({ not: anyCondition });
const scopedCondition = object<ExistsCondition["exists"]>({ collection: string, where: anyCondition });
const existsCondition = object<ExistsCondition>({ exists: scopedCondition });
const countCondition = object<CountCondition>({ count: scopedCondition, operator: countOperator, value: number });

const condition: Check<Condition> = (value): value is Condition =>
  comparisonCondition(value) || allCondition(value) || someCondition(value) || notCondition(value)
  || existsCondition(value) || countCondition(value);

// ---------------------------------------------------------------------------
// §2.1 Calendar
// ---------------------------------------------------------------------------

const calendar = object<CalendarState>({
  currentWeek: week,
  currentYear: number,
  season: optional(literal("spring", "summer", "autumn", "winter")),
  totalTimeUnits: count,
  committedTimeUnits: count,
  spentTimeUnits: count,
});

// ---------------------------------------------------------------------------
// §6 Actor
// ---------------------------------------------------------------------------

const identity = object<ActorIdentity>({ actorId: string, name: string, age: number, backgroundId: string });

const financialAccount = object<FinancialAccount>({
  id: string,
  kind: literal("checking", "savings", "credit_card", "loan", "investment"),
  label: string,
  balanceCents: cents,
  interestRate: basisPoints,
  minimumPaymentCents: optional(cents),
  paymentDueWeek: optional(week),
  openedWeek: week,
  closedWeek: optional(week),
});

const finances = object<FinancialState>({
  cashCents: cents,
  savingsCents: cents,
  debtCents: cents,
  weeklyIncomeCents: cents,
  weeklyExpensesCents: cents,
  overdueBalanceCents: cents,
  creditScore: optional(number),
  accounts: array(financialAccount) as Check<FinancialAccount[]>,
  recentPayCents: optional(array(count) as Check<number[]>),
});

const needs = object<NeedState>({
  health: number, energy: number, happiness: number, stress: number, satiety: number,
});

const attributes = object<AttributeState>({
  intelligence: number, discipline: number, charisma: number, creativity: number,
  resilience: number, wisdom: number, luck: number,
});

const enrollment = object<CourseEnrollment>({
  courseId: string,
  startedWeek: week,
  weeksCompleted: count,
  attendedUnits: count,
  studyUnits: count,
  missedSessions: count,
  tuitionPaidCents: cents,
  tuitionOutstandingCents: cents,
  retainedProgress: number,
  status: literal("active", "completed", "failed", "withdrawn"),
});

const credential = object<Credential>({
  id: string,
  courseId: string,
  awardedWeek: week,
  level: literal("none", "school", "certificate", "diploma", "degree", "postgraduate"),
  labelKey: string,
});

const education = object<EducationState>({
  enrollments: array(enrollment) as Check<CourseEnrollment[]>,
  credentials: array(credential) as Check<Credential[]>,
  completedCourseIds: array(string) as Check<string[]>,
  failedCourseIds: array(string) as Check<string[]>,
});

const jobTier = literal("entry", "skilled", "professional", "senior");

const employment = object<Employment>({
  jobId: string,
  employerId: string,
  startedWeek: week,
  performance: number,
  attendanceRatio: number,
  warnings: count,
  probationUntilWeek: optional(week),
  weeklyPayCents: cents,
  weeksAtCurrentPay: count,
  warningCauses: optional(array(string) as Check<string[]>),
  settling: optional(boolean),
});

const employmentRecord = object<EmploymentRecord>({
  jobId: string,
  employerId: string,
  tier: jobTier,
  startedWeek: week,
  endedWeek: week,
  endReason: string,
  finalPerformance: number,
});

const jobApplication = object<JobApplication>({
  jobId: string,
  submittedWeek: week,
  resolvesWeek: week,
  contested: boolean,
  outcome: optional(literal("pending", "offered", "rejected", "position_filled")),
});

const jobStanding = object<JobStanding>({
  jobId: string,
  performance: number,
  attendanceRatio: optional(number),
  warnings: optional(count),
  warningCauses: optional(array(string) as Check<string[]>),
});

const career = object<CareerState>({
  currentEmployment: optional(employment),
  history: array(employmentRecord) as Check<EmploymentRecord[]>,
  totalWeeksEmployed: count,
  pendingApplications: array(jobApplication) as Check<JobApplication[]>,
  highestTierAchieved: jobTier,
  raiseRequestedWeek: optional(week),
  formerStandings: optional(array(jobStanding) as Check<JobStanding[]>),
});

const housing = object<HousingState>({
  definitionId: string,
  movedInWeek: week,
  ownership: literal("renting", "owned", "mortgaged", "staying_with_someone"),
  damage: number,
  weeklyCostCents: cents,
  utilitiesCents: cents,
  transportCents: cents,
  depositPaidCents: cents,
  rentDueWeek: week,
  overdueRentCents: cents,
  missedPayments: count,
  evictionStage: literal("none", "warning", "penalty", "formal_notice", "hearing_scheduled", "evicted"),
  landlordNpcId: optional(string),
});

const inventoryItem = object<InventoryItem>({
  instanceId: string,
  definitionId: string,
  quantity: count,
  acquiredWeek: week,
  purchasePriceCents: cents,
  condition: number,
  weeksSinceMaintenance: count,
  broken: boolean,
});

const relationship = object<RelationshipState>({
  npcId: string,
  category: literal("professional", "personal", "transactional", "adversarial"),
  affinity: number,
  trust: number,
  respect: number,
  resentment: number,
  knownSinceWeek: week,
  lastInteractionWeek: optional(week),
  interactionCount: count,
});

const project = object<ProjectRuntimeState>({
  instanceId: string,
  definitionId: string,
  startedWeek: week,
  progressUnits: count,
  status: literal("in_progress", "completed"),
  completedWeek: optional(week),
});

const business = object<BusinessRecord>({
  instanceId: string,
  definitionId: string,
  startedWeek: week,
  cashOnHandCents: cents,
  weeksOperated: count,
  status: literal("operating", "closed"),
  closedWeek: optional(week),
  closedReason: optional(string),
});

const actor = object<ActorState>({
  identity,
  currentLocationId: string,
  finances,
  needs,
  attributes,
  education,
  career,
  housing,
  inventory: array(inventoryItem) as Check<InventoryItem[]>,
  relationships: array(relationship) as Check<RelationshipState[]>,
  projects: array(project) as Check<ProjectRuntimeState[]>,
  businesses: array(business) as Check<BusinessRecord[]>,
  skills: record(number),
  traits: array(string) as Check<string[]>,
  reputation: record(number),
  flags: record(boolean),
  counters: record(count),
});

// ---------------------------------------------------------------------------
// §2.4 Goals
// ---------------------------------------------------------------------------

const progressNote = object<GoalProgressNote>({
  conditionIndex: count,
  satisfied: boolean,
  currentValue: unchecked,
  targetValue: unchecked,
});

const goal = object<GoalState>({
  definitionId: string,
  status: literal("active", "completed", "failed"),
  satisfiedThisWeek: boolean,
  consecutiveWeeksSatisfied: count,
  requiredDurationWeeks: optional(week),
  firstSatisfiedWeek: optional(week),
  completedWeek: optional(week),
  failedWeek: optional(week),
  progressNotes: array(progressNote) as Check<GoalProgressNote[]>,
});

// ---------------------------------------------------------------------------
// §2.2 World, with NPC and agent runtime state
// ---------------------------------------------------------------------------

const headlinePool = object<HeadlinePoolState>({
  remainingIds: array(string) as Check<string[]>,
  shownThisWeek: optional(string),
  cyclesCompleted: count,
});

const location = object<LocationState>({ definitionId: string, discovered: boolean, accessible: boolean });

const jobOpening = object<JobOpening>({
  jobId: string,
  contested: boolean,
  positionsAvailable: optional(count),
  postedWeek: week,
  expiresAtWeek: optional(week),
});

const jobMarket = object<JobMarketState>({ openings: array(jobOpening) as Check<JobOpening[]> });

const chainState = object<EventChainState>({
  chainId: string,
  scope: literal("game", "profile"),
  currentStep: count,
  startedWeek: week,
  active: boolean,
});

const availabilityRule = object<AvailabilityRule>({
  locationId: optional(string),
  fromWeek: optional(week),
  toWeek: optional(week),
  condition: optional(condition),
});

const npcMemory = object<NPCMemory>({
  id: string,
  aboutActorId: string,
  eventId: optional(string),
  week,
  category: string,
  magnitude: number,
  descriptionKey: string,
  expiresAtWeek: optional(week),
});

const npc = object<NPCState>({
  id: string,
  definitionId: string,
  memories: array(npcMemory) as Check<NPCMemory[]>,
  currentRole: string,
  availability: array(availabilityRule) as Check<AvailabilityRule[]>,
  flags: record(boolean),
});

const rivalLife = object<RivalLife>({
  committedTimeUnits: count,
  spentTimeUnits: count,
  activeEffects: array(unchecked) as Check<StatusEffect[]>,
  activeOpportunities: array(unchecked) as Check<Opportunity[]>,
  scheduledEvents: array(unchecked) as Check<ScheduledEvent[]>,
  pendingEventResponses: array(unchecked) as Check<PendingEventResponse[]>,
  openings: array(jobOpening) as Check<JobOpening[]>,
  eventCooldowns: record(week),
  firedUniqueEvents: array(string) as Check<string[]>,
  chainStates: array(chainState) as Check<EventChainState[]>,
  strangenessBase: number,
  resolution: unchecked as Check<SimulationResolution | null>,
});

const agent = object<AgentState>({
  id: string,
  strategyId: string,
  displayNameKey: string,
  actor,
  goals: array(goal) as Check<GoalState[]>,
  planningDepth: count,
  strategy: record(unchecked),
  rngSeq: count,
  life: optional(rivalLife),
});

const world = object<WorldState>({
  npcs: array(npc) as Check<NPCState[]>,
  locations: array(location) as Check<LocationState[]>,
  jobMarket,
  eventCooldowns: record(week),
  firedUniqueEvents: array(string) as Check<string[]>,
  chainStates: array(chainState) as Check<EventChainState[]>,
  strangenessBase: number,
  headlinePool,
  agents: array(agent) as Check<AgentState[]>,
  flags: record(boolean),
});

// ---------------------------------------------------------------------------
// §2.5 Economy
// ---------------------------------------------------------------------------

const economy = object<EconomyState>({
  inflation: basisPoints,
  unemploymentRate: basisPoints,
  interestRate: basisPoints,
  sectorDemand: record(number),
  marketPrices: record(cents),
  publishedIndicators: array(string) as Check<string[]>,
  flags: record(boolean),
});

// ---------------------------------------------------------------------------
// §2.3 Effects, opportunities, scheduled events, pending responses
// ---------------------------------------------------------------------------

const modifier = object<Modifier>({
  target: string,
  operation: literal("add", "subtract", "multiply", "set"),
  value: number,
  durationWeeks: optional(week),
  sourceId: string,
  priority: optional(number),
});

const statusEffect = object<StatusEffect>({
  id: string,
  sourceId: string,
  sourceKind: literal("item", "housing", "trait", "event", "job", "course", "system"),
  modifiers: array(modifier) as Check<Modifier[]>,
  appliedWeek: week,
  expiresAtWeek: optional(week),
  stacking: literal("refresh", "stack"),
  descriptionKey: string,
  visible: boolean,
});

const opportunity = object<Opportunity>({
  id: string,
  definitionId: string,
  kind: literal("job_offer", "promotion", "course_place", "housing", "business", "social"),
  targetId: string,
  offeredWeek: week,
  expiresAtWeek: week,
  terms: optional(record(unchecked)),
});

const scheduledEvent = object<ScheduledEvent>({
  id: string,
  eventId: string,
  scheduledWeek: week,
  createdWeek: week,
  chainId: optional(string),
  chainStep: optional(count),
  payload: optional(record(unchecked)),
});

const pendingResponse = object<PendingEventResponse>({
  id: string,
  eventId: string,
  rolledWeek: week,
  presentWeek: week,
  availableChoiceIds: array(string) as Check<string[]>,
  takenCents: optional(cents),
  repeat: optional(count),
});

// ---------------------------------------------------------------------------
// §12 Resolution, §4.1 Plan
// ---------------------------------------------------------------------------

const resolution = object<SimulationResolution>({
  resolution: literal("goals_met", "failed", "week_limit_reached", "rival_won"),
  winnerId: optional(string),
  goalsMet: array(string),
  goalsFailed: array(string),
  resolvedAtWeek: week,
});

const gameAction = object<GameAction>({
  id: string,
  type: literal(...ACTION_TYPES),
  actorId: string,
  targetId: optional(string),
  parameters: record(unchecked),
});

const plan = object<WeeklyActionPlan>({ week, actions: array(gameAction) });

// ---------------------------------------------------------------------------
// §2 SimulationKindState
// ---------------------------------------------------------------------------

const simulationKindState = object<SimulationKindState>({
  calendar,
  player: actor,
  economy,
  world,
  activeEffects: array(statusEffect) as Check<StatusEffect[]>,
  activeOpportunities: array(opportunity) as Check<Opportunity[]>,
  scheduledEvents: array(scheduledEvent) as Check<ScheduledEvent[]>,
  pendingEventResponses: array(pendingResponse) as Check<PendingEventResponse[]>,
  goals: array(goal) as Check<GoalState[]>,
  resolution: absentInOlderSaves(nullable(resolution)),
  plan: nullable(plan),
});

export function validateSimulationState(kindState: unknown): boolean {
  return simulationKindState(kindState);
}
