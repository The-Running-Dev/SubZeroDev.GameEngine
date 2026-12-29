/**
 * Simulation kind — the planning projection (10-simulation-kind.md §9.1).
 *
 * The planned actions are resolved, in plan order, through the same `RESOLVER_TABLE`
 * `end_week` uses, onto a copy that is thrown away. A refused entry is reported and skipped.
 * The forecast then runs the week's end on that copy. No rival runs, and every draw is replaced
 * by the worst roll, so the view reveals no outcome the player has not seen yet.
 */

import type { ActorState } from "./actor.js";
import type { ResolutionEmitter } from "../../core/observability/types.js";
import type { RngHandle } from "../../core/determinism/types.js";
import { resolveWeekEnd, type WeekEndDraws } from "./weekEnd.js";
import type { StateChange } from "../../core/kernel/reasons.js";
import type { KindContext, ProjectionContext } from "../../core/kernel/types.js";
import type { LocKey } from "../../core/localization/types.js";
import { simulationContent, type SimulationCampaign } from "./campaign.js";
import type { ComparisonOperator } from "../../core/condition/types.js";
import { evaluateSimulationCondition, resolveField } from "./conditions.js";
import type { CheckDefinition, ConditionalOutcome, EventOutcome, Requirement, RequirementType } from "./content.js";
import { attendanceFlagKey, attendancePercent, type CourseFailureRule, courseWeek, drawable, failedCourseRules } from "./endOfWeek.js";
import type { ActionType, GameAction } from "./plan.js";
import { type ActionValidation, RESOLVER_TABLE, STUDY_UNITS_PER_SESSION, fixedTimeCost, governingMaintenanceRule, repairCostCents, totalMoveCost, workTimeCost } from "./resolvers.js";
import { countedFactors, type DismissalLimit, type FactorStanding, judgeWeek, raiseChance, raiseStanding, type RaiseStanding, type WarningCause } from "./performance.js";
import { SIMULATION_REASON_MESSAGES } from "./reasons.js";
import { resolveAction } from "./resolve.js";
import { borrowingStanding, type BorrowingStanding, chanceMayChange, eventRewardApplies, foldCounters, isUsable, passed, passingRolls, possibleDegrees, recoverable, savingsOpen } from "./rules.js";
import { enrolledThisWeek, uncommittedFlag } from "./startOfWeek.js";
import type { SimulationFixedTimeAction } from "./campaign.js";
import { unaddressedPendingResponses, type Cents, type Modifier, type SimulationKindState } from "./state.js";

export interface PlannedEntry {
  index: number;
  actionType: ActionType;
  targetId?: string;
  ok: boolean;
  reasonCode?: string;
  messageKey?: LocKey;
  timeCost: number;
  moneyCostCents: Cents;
  /** Set where the entry has a check, drawn as it runs or as a week ends (§7.16). The preview
   *  shows a failure. */
  successChance?: number;
  /** As on an option. */
  chanceMayChange?: true;
  /** Set where `ok`. `"conditional"` follows an entry that draws, so the draw may change it. */
  certainty?: "guaranteed" | "conditional";
  /** What it changes however any roll falls. This and the two below hold only what the player may
   *  see, in order, and nothing where refused. */
  changes: StateChange[];
  /** Set where the entry draws as it runs: what each result would add to `changes`. */
  outcomes?: PlannedOutcome[];
  /** What it changes only because the preview takes every earlier draw as failed. */
  conditionalChanges: StateChange[];
  /** The week's time left once it has run, with every draw failed. */
  remainingTimeUnits: number;
  /** Set for an answer to an event: what it brings as the week ends. */
  answer?: AnswerPreview;
}

/** What answering an event brings (§7.6). It is applied as the week ends, after every entry and the
 *  week's bills, so these are effects and not changes: nothing here states a resulting figure. The
 *  price of choosing is `moneyCostCents` and `timeCost`, and is never repeated here. */
export interface AnswerPreview {
  /** The cash the event already took as it fired, where it took any before asking. */
  takenCents?: Cents;
  /** What happens however the answer comes out. */
  sure: AnswerEffect[];
  /** Where the answer can come out more than one way: what each adds to `sure`. Never which. */
  results: AnswerResult[];
}

export interface AnswerResult {
  /** Set where a check decides. Two entries can share one, where something else decides as well. */
  result?: "success" | "failure";
  effects: AnswerEffect[];
}

export interface AnswerEffect {
  /** `"recovery"` gives back part of `takenCents`, exactly. A `"loss"` takes no more than the cash
   *  held as the week ends. */
  kind: "loss" | "recovery" | "gain" | "need";
  /** `player.finances.cashCents`, or the need. */
  target: string;
  operation: Modifier["operation"];
  value: number;
}

/** One way a draw can fall. Neither is a prediction: the view holds no roll. */
export interface PlannedOutcome {
  result: "success" | "failure";
  changes: StateChange[];
}

export interface PlanningOption {
  actionType: ActionType;
  targetId?: string;
  choiceId?: string;
  available: boolean;
  reasonCode?: string;
  messageKey?: LocKey;
  /** Every failed requirement, where the target has requirements. */
  unmet?: LocKey[];
  /** How many of the hundred rolls pass under `checks: "roll"` (§7.16), as the plan leaves
   *  things. Never the roll. */
  successChance?: number;
  /** Set where the check is settled as the week ends and its odds may have moved by then, so even a
   *  `successChance` of 0 or 100 promises nothing. */
  chanceMayChange?: true;
  timeCost: number;
  moneyCostCents: Cents;
  /** Set for an answer to an event: what it brings as the week ends. */
  answer?: AnswerPreview;
  /** Set where this place does not list the action: every place a route leads to that does, nearest
   *  first, whether or not the week still allows the way. */
  offeredAt?: OfferingPlace[];
}

export interface OfferingPlace {
  locationId: string;
  /** Whether the plan can take the way there now. The reason is its destination's own. */
  reachableNow: boolean;
  reasonCode?: string;
  messageKey?: LocKey;
}

/** Somewhere else the player could be, and what they could do there. */
export interface PlanningDestination {
  locationId: string;
  available: boolean;
  reasonCode?: string;
  messageKey?: LocKey;
  /** The `travel` targets to add, in order, ending here. Empty where no way leads here. */
  route: string[];
  /** The whole route's cost. Absent where no way leads here. */
  timeCost?: number;
  moneyCostCents: Cents;
  /** How much more time the route needs than the plan leaves. */
  shortfallTimeUnits?: number;
  /** What this place lists, `travel` aside, as it would stand on arriving. */
  options: PlanningOption[];
}

/** A limited post, home or course seat others hold all of, under `rivalRules: "full"`. */
export interface TakenPlace {
  kind: "job" | "home" | "course";
  targetId: string;
  /** The actors holding it. */
  by: string[];
  reasonCode: "position_filled";
  messageKey: LocKey;
}

export interface JobStanding {
  jobId: string;
  /** Whether the job is among the current openings and has a place free. */
  open: boolean;
  /** Pay and hours a new hire starts on. */
  weeklyPayCents: Cents;
  weeklyTimeUnits: number;
  requirements: RequirementStanding[];
}

export interface RequirementStanding {
  type: RequirementType;
  messageKey: LocKey;
  met: boolean;
  /** These three are set only where the requirement compares one figure the view shows. */
  operator?: ComparisonOperator;
  currentValue?: number | string | boolean;
  targetValue?: number | string | boolean;
}

/** An active course as this week will leave it if it ends on this plan. */
export interface CourseStanding {
  courseId: string;
  /** Course weeks still to complete, counting this one. */
  weeksLeft: number;
  durationWeeks: number;
  /** `"none"` in a week that holds no class: the week of enrolling, or one its hours did not fit. */
  classThisWeek: "planned" | "unplanned" | "none";
  attendancePercent: number;
  minimumAttendancePercent: number;
  missedSessions: number;
  maximumMissedSessions: number;
  /** How many more classes can be missed after this week. */
  missesLeft: number;
  studyUnits: number;
  /** What the whole course asks for. */
  requiredStudyUnits: number;
  studyUnitsPerWeek: number;
  /** What keeping pace asks for by the end of this week, and the `study` actions still short of it. */
  studyUnitsDue: number;
  studySessionsNeeded: number;
  /** What this week's end does to the course: a last week completes or fails it. */
  weekOutcome: "continues" | "completes" | "fails";
  /** `"certain"` where attending every class left would still fail it. */
  risk: "none" | "at_risk" | "certain";
  /** The rules behind `risk`. */
  risks: CourseFailureRule[];
}

export interface WeekForecast {
  wageCents: Cents;
  housingChargeCents: Cents;
  /** The part of the housing charge the cash on hand will not cover. */
  shortfallCents: Cents;
  /** Interest the week's end adds to the debt (§7.16). */
  interestCents: Cents;
  /** One per consumable group; no `definitionId` means the player owns none of that group. */
  consumption: { group: string; definitionId?: string }[];
  severanceCents: Cents;
  runningCostCents: Cents;
  lateFeeCents: Cents;
  /** Where the money stands when the next week starts, if nothing uncertain happens. */
  cashCents: Cents;
  debtCents: Cents;
  overdueRentCents: Cents;
  nextCommittedTimeUnits: number;
  /** The job and courses whose hours will not fit next week (§7.15): `"job"`, `"course:<courseId>"`. */
  nextUncommitted: string[];
  /** Each owned item whose condition the week changes, as it will then stand. */
  wear: ForecastWear[];
  dismissed: boolean;
  /** What the figures above cannot anticipate. */
  uncertain: ForecastUncertainty[];
  /** §7.19. Set where the week's bills will find too little cash. Only where savings can be drawn on. */
  cashWarning?: CashWarning;
}

/** Bills never draw on savings, so this is what to withdraw before the week ends. */
export interface CashWarning {
  /** What the housing charge and running costs ask for beyond the cash there will be. */
  shortCents: Cents;
  savingsCents: Cents;
  /** Whether savings hold that much. */
  savingsCover: boolean;
}

/** §7.21 — the held job as this week will judge it if it ends on this plan. */
export interface PerformanceStanding {
  jobId: string;
  performance: number;
  /** Where the week leaves it, and the score its factors draw it towards. */
  nextPerformance: number;
  target: number;
  minimumAcceptable: number;
  factors: FactorStanding[];
  warnings: number;
  /** What the warnings already given were for. */
  warningCauses: string[];
  nextWarnings: number;
  /** What the week would warn for. */
  causes: WarningCause[];
  /** Still below the minimum, but better: the week adds no warning. */
  recovering: boolean;
  /** Whether the week ends in dismissal. */
  dismissed: boolean;
  /** Each reason the job can dismiss for, and how near it is once the week is over. */
  limits: DismissalLimit[];
  /** Promoted into the post, with no good week in it yet: a week worked warns but never dismisses. */
  settling: boolean;
}

export interface ForecastWear {
  instanceId: string;
  condition: number;
  /** Zero condition: still owned, but with no effects, running cost, transport or help on a check. */
  unusable: boolean;
  /** The item's own stored `broken`. Wear never sets it: random breakage is not implemented (§7.5). */
  broken: boolean;
}

export type ForecastUncertainty = "events" | "opportunities" | "checks" | "rivals";

export interface SimulationPlanning {
  entries: PlannedEntry[];
  plannedTimeUnits: number;
  remainingTimeUnits: number;
  /** Where the player stands once the plan has run. */
  locationId: string;
  cashCents: Cents;
  options: PlanningOption[];
  /** Every other location, nearest first, with those no way leads to last. */
  destinations: PlanningDestination[];
  /** Every job the campaign has, open or not. */
  jobs: JobStanding[];
  courses: CourseStanding[];
  /** Said before the player plans for one of them. Absent where nothing is taken. */
  taken?: TakenPlace[];
  /** What may still be borrowed once the plan has run (§7.17). Absent where nothing limits it. */
  borrowing?: BorrowingStanding;
  /** What is in savings once the plan has run (§7.19). Absent where nothing takes it out again. */
  savingsCents?: Cents;
  /** What a raise would come to once the plan has run (§7.20). Absent without `raises` or a job. */
  raise?: RaiseStanding;
  /** Absent without `performanceRules` or a job with factors (§7.21). */
  performance?: PerformanceStanding;
  /** Absent only where content holds a condition the week's end cannot read. */
  forecast?: WeekForecast;
}

/** The action types whose resolver requires the location to list them. */
const ANYWHERE: ReadonlySet<ActionType> = new Set<ActionType>([
  "eat", "rest", "accept_opportunity", "decline_opportunity", "respond_to_event", "operate_business", "custom",
]);

/** Actions that move an amount the player chooses. The option asks about the smallest one. */
const AMOUNT_ACTIONS: ReadonlySet<ActionType> = new Set<ActionType>(["borrow_money", "repay_debt", "deposit_savings", "withdraw_savings", "invest"]);

/** Actions with no target, offered once each. */
const UNTARGETED: readonly ActionType[] = [
  "work", "work_overtime", "search_for_work", "negotiate_job_terms", "eat", "rest", "exercise",
  "pay_bills", "borrow_money", "repay_debt", "deposit_savings", "withdraw_savings", "invest",
];

/** The worst roll there is, so only what cannot fail succeeds: the view must show no outcome
 *  that has not happened. */
const WORST_ROLL = 100;
/** Its opposite, used only to say what a success would bring. */
const BEST_ROLL = 1;

function withRoll(ctx: KindContext, roll: number): KindContext {
  return { ...ctx, derive: (streamId) => ({ ...ctx.derive(streamId), nextPercent: () => roll }) };
}

const withoutChance = (ctx: KindContext): KindContext => withRoll(ctx, WORST_ROLL);

/** Content can hold a condition that throws when read, such as a mistyped field. Playing never
 *  reads it until an action does, so looking at a plan must not fail on it either. */
function readable<T>(read: () => T, otherwise: T): T {
  try {
    return read();
  } catch {
    return otherwise;
  }
}

const UNREADABLE: ActionValidation = {
  valid: false, errors: [{ code: "requirement_unmet", messageKey: "simulation.reason.requirement_unmet" }], warnings: [],
};

interface Price { timeCost: number; moneyCostCents: Cents }

/** What an action would cost, for an entry or option its resolver refused. */
function listPrice(action: GameAction, state: SimulationKindState, content: SimulationCampaign, ctx: KindContext): Price {
  const id = action.targetId;
  const fixed = (type: SimulationFixedTimeAction, moneyCostCents = 0): Price => ({ timeCost: fixedTimeCost(ctx, type), moneyCostCents });
  const owned = state.player.inventory.find((i) => i.instanceId === id);
  const definition = content.items.find((i) => i.id === owned?.definitionId);
  switch (action.type) {
    case "work": {
      return { timeCost: workTimeCost(state, content), moneyCostCents: 0 };
    }
    case "travel":
      return { timeCost: content.locations.find((l) => l.id === id)?.travelTimeUnits ?? 0, moneyCostCents: 0 };
    case "maintain_item": {
      const rule = governingMaintenanceRule(definition);
      return { timeCost: rule?.timeCost ?? 0, moneyCostCents: rule?.costCents ?? 0 };
    }
    case "repair_item":
      return fixed("repair_item", owned ? repairCostCents(owned) : 0);
    case "shop":
      return fixed("shop", content.items.find((i) => i.id === id)?.purchasePriceCents ?? 0);
    case "enroll_course":
      return fixed("enroll_course", content.courses.find((c) => c.id === id)?.tuitionCents ?? 0);
    case "move_housing": {
      const home = content.housing.find((h) => h.id === id);
      return fixed("move_housing", home ? totalMoveCost(home) : 0);
    }
    case "pay_bills":
      return fixed("pay_bills", state.player.housing.overdueRentCents);
    case "work_on_project": {
      const project = state.player.projects.find((p) => p.instanceId === id);
      return { timeCost: content.projects.find((p) => p.id === project?.definitionId)?.weeklyTimeCost ?? 0, moneyCostCents: 0 };
    }
    case "start_project":
      return fixed("start_project", content.projects.find((p) => p.id === id)?.startCostCents ?? 0);
    case "start_business":
      return fixed("start_business", content.businesses.find((b) => b.id === id)?.startupCostCents ?? 0);
    case "respond_to_event": {
      const pending = state.pendingEventResponses.find((p) => p.id === id);
      const choice = content.events.find((e) => e.id === pending?.eventId)?.choices?.find((c) => c.id === action.parameters["choiceId"]);
      return { timeCost: choice?.timeCost ?? 0, moneyCostCents: choice?.moneyCostCents ?? 0 };
    }
    case "custom":
      return { timeCost: 0, moneyCostCents: 0 };
    default:
      return fixed(action.type);
  }
}

/** An engine-owned message key travels as `engineRef` says; a campaign's own passes through. */
function refKey(engineRef: (key: LocKey) => LocKey, code: string, messageKey: LocKey): LocKey {
  return messageKey === `simulation.reason.${code}` || messageKey === `core.reason.${code}` ? engineRef(messageKey) : messageKey;
}

/** The same for a key that does not say whose it is. */
const ownKey = (ctx: ProjectionContext, key: LocKey): LocKey => (SIMULATION_REASON_MESSAGES.has(key) ? ctx.engineRef(key) : key);

function targetRequirements(action: GameAction, state: SimulationKindState, content: SimulationCampaign): readonly Requirement[] {
  const id = action.targetId;
  switch (action.type) {
    case "apply_for_job": return content.jobs.find((j) => j.id === id)?.requirements ?? [];
    case "enroll_course": return content.courses.find((c) => c.id === id)?.requirements ?? [];
    case "move_housing": return content.housing.find((h) => h.id === id)?.requirements ?? [];
    case "shop": return content.items.find((i) => i.id === id)?.requirements ?? [];
    case "start_project": return content.projects.find((p) => p.id === id)?.requirements ?? [];
    case "start_business": return content.businesses.find((b) => b.id === id)?.requirements ?? [];
    case "respond_to_event": {
      const pending = state.pendingEventResponses.find((p) => p.id === id);
      const choice = content.events.find((e) => e.id === pending?.eventId)?.choices?.find((c) => c.id === action.parameters["choiceId"]);
      return choice?.requirements ?? [];
    }
    default: return [];
  }
}

/** The check an action faces under `checks: "roll"` (§7.16). */
function checkOf(action: GameAction, state: SimulationKindState, content: SimulationCampaign): CheckDefinition | undefined {
  if (content.checks !== "roll") return undefined;
  switch (action.type) {
    case "apply_for_job": return content.jobs.find((j) => j.id === action.targetId)?.hiringCheck;
    case "maintain_item": {
      const owned = state.player.inventory.find((i) => i.instanceId === action.targetId);
      return governingMaintenanceRule(content.items.find((i) => i.id === owned?.definitionId))?.skillCheck;
    }
    case "respond_to_event": {
      const pending = state.pendingEventResponses.find((p) => p.id === action.targetId);
      return content.events.find((e) => e.id === pending?.eventId)?.choices?.find((c) => c.id === action.parameters["choiceId"])?.check;
    }
    default: return undefined;
  }
}

/** Settled as the week ends, after the rest of the plan and whatever the week's end does first. */
const SETTLED_LATER: ReadonlySet<ActionType> = new Set<ActionType>(["apply_for_job", "respond_to_event"]);

/** The odds an option would face as things stand (§7.16), never its roll. */
function chanceOf(action: GameAction, state: SimulationKindState, content: SimulationCampaign): Pick<PlanningOption, "successChance" | "chanceMayChange"> {
  // `negotiate_job_terms` draws whether or not checks are on: without `raises` it succeeds on a roll
  // below charisma.
  if (action.type === "negotiate_job_terms" && content.raises) return { successChance: raiseChance(state, content.raises) };
  if (action.type === "negotiate_job_terms") return { successChance: Math.max(0, Math.min(100, Math.ceil(state.player.attributes.charisma) - 1)) };
  const check = checkOf(action, state, content);
  if (!check) return {};
  return {
    successChance: passingRolls(state, check),
    ...(SETTLED_LATER.has(action.type) && chanceMayChange(check) ? { chanceMayChange: true } : {}),
  };
}

/** What an event outcome does to cash and needs, as the week's end will apply it. */
function answerEffects(outcome: EventOutcome, content: SimulationCampaign, takenCents: Cents | undefined): AnswerEffect[] {
  const rewards = takenCents === undefined ? outcome.rewards ?? [] : recoverable(outcome.rewards ?? [], takenCents);
  const cash = rewards.flatMap((reward): AnswerEffect[] => {
    if (reward.type !== "money" || typeof reward.value !== "number" || reward.value === 0 || !eventRewardApplies("money", content)) return [];
    const kind = reward.value < 0 ? "loss" : takenCents === undefined ? "gain" : "recovery";
    return [{ kind, target: "player.finances.cashCents", operation: reward.value < 0 ? "subtract" : "add", value: Math.abs(reward.value) }];
  });
  const needs = outcome.effects.filter((m) => m.target.startsWith("player.needs."))
    .map(({ target, operation, value }): AnswerEffect => ({ kind: "need", target, operation, value }));
  return [...cash, ...needs];
}

/** The outcomes `selectOutcome` could settle on, `undefined` being none. A condition is read only as
 *  the week ends, so it may hold or not. */
function possibleOutcomes(outcomes: readonly ConditionalOutcome[]): (EventOutcome | undefined)[] {
  const weighted = outcomes.filter((o) => drawable(o.weight));
  if (weighted.some((o) => !o.condition)) return weighted.map((o) => o.outcome);
  // With none drawn by weight, the first whose condition holds is taken.
  const rest = outcomes.filter((o) => !weighted.includes(o));
  const last = rest.findIndex((o) => !o.condition);
  const taken = last >= 0 ? rest.slice(0, last + 1) : rest;
  return [...weighted, ...taken].map((o): EventOutcome | undefined => o.outcome).concat(last >= 0 ? [] : [undefined]);
}

/** Reads the answer's outcomes and picks none: which one applies can rest on the roll, the weights
 *  or on how the week leaves things, and each that could is listed. The odds now rule nothing out:
 *  the check is settled as the week ends, on whatever the plan and earlier answers have made of it. */
function answerPreview(action: GameAction, state: SimulationKindState, content: SimulationCampaign): { answer?: AnswerPreview } {
  if (action.type !== "respond_to_event") return {};
  const pending = state.pendingEventResponses.find((p) => p.id === action.targetId);
  const event = content.events.find((e) => e.id === pending?.eventId);
  const choice = event?.choices?.find((c) => c.id === action.parameters["choiceId"]);
  if (!pending || !event || !choice) return {};

  const { takenCents } = pending;
  const check = checkOf(action, state, content);
  const degrees = check ? possibleDegrees(state, check) : [undefined];
  const results = degrees.flatMap((degree) => {
    const label: Pick<AnswerResult, "result"> = degree === undefined ? {} : { result: passed(degree) ? "success" : "failure" };
    const outcomes = possibleOutcomes(choice.outcomes.filter((o) => degree === undefined || !o.onDegree || o.onDegree.includes(degree)));
    return outcomes.map((o) => ({ ...label, effects: o ? answerEffects(o, content, takenCents) : [] }));
  }).filter((r, i, all) => all.findIndex((o) => JSON.stringify(o) === JSON.stringify(r)) === i);

  const sure = inAll(results.map((r) => r.effects));
  return {
    answer: {
      ...(takenCents !== undefined ? { takenCents } : {}),
      sure,
      results: results.length > 1 ? results.map((r) => ({ ...r, effects: without(r.effects, sure) })) : [],
    },
  };
}

/** Whether an action is possible only where the location lists it. */
const needsPlace = (type: ActionType, content: SimulationCampaign): boolean =>
  !ANYWHERE.has(type) || content.locationGatedActions?.includes(type as "eat" | "rest") === true;

interface Candidate { type: ActionType; targetId?: string; choiceId?: string }

/** Every action the player could ask to add, before asking any resolver about it. */
function candidates(state: SimulationKindState, content: SimulationCampaign): Candidate[] {
  const listed = new Set(content.locations.flatMap((l) => l.actionTypes));
  const here = content.locations.find((l) => l.id === state.player.currentLocationId);
  const enrolled = state.player.education.enrollments.filter((e) => e.status === "active").map((e) => e.courseId);
  const owned = state.player.inventory.map((i) => i.instanceId);
  const offers = state.activeOpportunities.map((o) => o.id);
  const targeted = (type: ActionType, ids: readonly string[]): Candidate[] => ids.map((targetId) => ({ type, targetId }));

  return [
    ...UNTARGETED.map((type): Candidate => ({ type })),
    ...targeted("travel", here?.connections ?? []),
    ...targeted("shop", content.items.map((i) => i.id)),
    ...targeted("apply_for_job", state.world.jobMarket.openings.map((o) => o.jobId)),
    ...targeted("enroll_course", content.courses.map((c) => c.id)),
    ...targeted("attend_class", enrolled),
    ...targeted("study", enrolled),
    ...targeted("withdraw_course", enrolled),
    ...targeted("move_housing", content.housing.map((h) => h.id)),
    ...targeted("sell_item", owned),
    ...targeted("maintain_item", owned),
    ...targeted("repair_item", owned),
    ...targeted("socialize", content.npcs.map((n) => n.id)),
    ...targeted("accept_opportunity", offers),
    ...targeted("decline_opportunity", offers),
    ...targeted("start_project", content.projects.map((p) => p.id)),
    ...targeted("work_on_project", state.player.projects.map((p) => p.instanceId)),
    ...targeted("start_business", content.businesses.map((b) => b.id)),
    ...targeted("operate_business", state.player.businesses.map((b) => b.instanceId)),
    ...state.pendingEventResponses.flatMap((p) =>
      p.availableChoiceIds.map((choiceId): Candidate => ({ type: "respond_to_event", targetId: p.id, choiceId }))),
  ].filter((c) => listed.has(c.type) || !needsPlace(c.type, content));
}

function asAction(candidate: Candidate): GameAction {
  return {
    id: "planning-option",
    type: candidate.type,
    actorId: "player",
    ...(candidate.targetId !== undefined ? { targetId: candidate.targetId } : {}),
    parameters: {
      ...(candidate.choiceId !== undefined ? { choiceId: candidate.choiceId } : {}),
      ...(AMOUNT_ACTIONS.has(candidate.type) ? { amountCents: 1 } : {}),
    },
  };
}

/** The resolvers act on `state.player`, so another actor's plan is computed on a copy that
 *  seats them there. A rival strategy consumes the same function the view does. */
function seated(state: SimulationKindState, actorId: string): SimulationKindState {
  if (actorId === "player") return state;
  const agent = state.world.agents.find((a) => a.id === actorId);
  if (!agent) throw new Error(`simulation planning: unknown actorId "${actorId}"`);
  return { ...state, player: { ...state.player, ...agent.actor }, plan: null };
}

const timeLeft = ({ calendar }: SimulationKindState): number =>
  calendar.totalTimeUnits - calendar.committedTimeUnits - calendar.spentTimeUnits;

type EntryEffects = Pick<PlannedEntry, "changes" | "outcomes" | "conditionalChanges">;

export interface PlanResult {
  state: SimulationKindState;
  entries: Omit<PlannedEntry, keyof EntryEffects>[];
  acceptedOffers: Record<string, string>;
  changes: StateChange[];
  /** The same changes, entry by entry. */
  changesOf: StateChange[][];
  drew: boolean;
}

/** An application or an answer is drawn as a week ends, after every entry, so none rests on it. */
const drawsNow = (type: ActionType, chance: number | undefined): boolean =>
  (type === "maintain_item" || type === "negotiate_job_terms") && isDraw(chance);

/** The plan run onto a copy: what each entry would do, and where it would leave the actor.
 *  Both the view and `plan.add` under `planValidation: "strict"` read this. */
export function planResult(
  source: SimulationKindState,
  actorId: string,
  ctx: KindContext,
  engineRef: (key: LocKey) => LocKey = (key) => key,
): PlanResult {
  const state = seated(source, actorId);
  const content = simulationContent(ctx.campaign.content);
  const planCtx = withoutChance(ctx);
  let working = state;
  let afterDraw = false;
  const changesOf: StateChange[][] = [];
  const acceptedOffers: Record<string, string> = {};

  const entries: PlanResult["entries"] = (state.plan?.actions ?? []).map((action, index) => {
    changesOf[index] = [];
    const base = { index, actionType: action.type, ...(action.targetId !== undefined ? { targetId: action.targetId } : {}) };
    if (action.type === "custom") {
      const code = "action_not_available";
      return { ...base, ok: false, reasonCode: code, messageKey: engineRef(`core.reason.${code}`), timeCost: 0, moneyCostCents: 0, remainingTimeUnits: timeLeft(working) };
    }
    const type = action.type;
    const validation = readable(() => RESOLVER_TABLE[type].canExecute(working, action, planCtx), UNREADABLE);
    const price = listPrice(action, working, content, planCtx);
    const drawn = { ...chanceOf(action, working, content), ...answerPreview(action, working, content) };
    if (!validation.valid) {
      const error = validation.errors[0]!;
      return { ...base, ok: false, reasonCode: error.code, messageKey: refKey(engineRef, error.code, error.messageKey), ...price, ...drawn, remainingTimeUnits: timeLeft(working) };
    }
    const resolved = resolveAction(working, action, planCtx);
    working = resolved.state;
    changesOf[index] = resolved.changes;
    if (resolved.acceptedJobId !== undefined) acceptedOffers[action.actorId] = resolved.acceptedJobId;
    // §7.16 — what follows a draw rests on how it came out.
    const certainty = afterDraw ? "conditional" as const : "guaranteed" as const;
    afterDraw ||= drawsNow(type, drawn.successChance);
    return {
      ...base,
      ...drawn,
      certainty,
      ok: true,
      timeCost: validation.calculatedTimeCost ?? price.timeCost,
      moneyCostCents: validation.calculatedMoneyCostCents ?? price.moneyCostCents,
      remainingTimeUnits: timeLeft(working),
    };
  });

  return { state: working, entries, acceptedOffers, changes: changesOf.flat(), changesOf, drew: afterDraw };
}

/** Beyond this many ways for the rolls to have fallen, nothing later is called guaranteed. */
const MOST_BRANCHES = 32;

/** The changes every list holds, in the first one's order. A change held twice is matched twice. */
function inAll<T>(lists: readonly (readonly T[])[]): T[] {
  const rest = lists.slice(1).map((list) => list.map((c) => JSON.stringify(c)));
  return (lists[0] ?? []).filter((change) => {
    const at = rest.map((list) => list.indexOf(JSON.stringify(change)));
    if (at.includes(-1)) return false;
    rest.forEach((list, i) => list.splice(at[i]!, 1));
    return true;
  });
}

function without<T>(list: readonly T[], taken: readonly T[]): T[] {
  const left = taken.map((c) => JSON.stringify(c));
  return list.filter((change) => {
    const at = left.indexOf(JSON.stringify(change));
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
}

/** Sorts what each entry changes by what it rests on. The plan is run once for every way its draws
 *  can fall, by the resolvers and with no real roll: what all of them share is guaranteed. */
function entryEffects(source: SimulationKindState, actorId: string, ctx: KindContext, plan: PlanResult): EntryEffects[] {
  const shown = (changes: readonly StateChange[]) => changes.filter((c) => c.visible);
  if (!plan.drew) return plan.changesOf.map((changes) => ({ changes: shown(changes), conditionalChanges: [] }));

  const start = seated(source, actorId);
  const content = simulationContent(ctx.campaign.content);
  const run = (state: SimulationKindState, action: GameAction): { state: SimulationKindState; changes: StateChange[] }[] => {
    const { type } = action;
    if (type === "custom") return [{ state, changes: [] }];
    const failing = withRoll(ctx, WORST_ROLL);
    if (!readable(() => RESOLVER_TABLE[type].canExecute(state, action, failing), UNREADABLE).valid) return [{ state, changes: [] }];
    const rolls = drawsNow(type, chanceOf(action, state, content).successChance) ? [WORST_ROLL, BEST_ROLL] : [WORST_ROLL];
    return rolls.map((roll) => resolveAction(state, action, withRoll(ctx, roll)));
  };

  let failed = start;
  let others: SimulationKindState[] = [];
  let tooMany = false;
  return (start.plan?.actions ?? []).map((action, index): EntryEffects => {
    const here = run(failed, action);
    const elsewhere = others.flatMap((state) => run(state, action));
    failed = here[0]!.state;
    const distinct = new Map([...here, ...elsewhere].map(({ state }) => [JSON.stringify(state), state]));
    distinct.delete(JSON.stringify(failed));
    others = [...distinct.values()];

    const either = inAll(here.map((r) => r.changes));
    const always = tooMany ? [] : inAll([either, ...elsewhere.map((r) => r.changes)]);
    if (others.length >= MOST_BRANCHES) {
      tooMany = true;
      others = [];
    }
    if (!plan.entries[index]!.ok) return { changes: [], conditionalChanges: [] };
    const [failure, success] = here;
    return {
      changes: shown(always),
      ...(success ? {
        outcomes: [
          { result: "success" as const, changes: shown(without(success.changes, either)) },
          { result: "failure" as const, changes: shown(without(failure!.changes, either)) },
        ],
      } : {}),
      conditionalChanges: shown(without(either, always)),
    };
  });
}

/** What could be added next, asked of the resolvers at the state given. */
function optionsAt(
  working: SimulationKindState,
  content: SimulationCampaign,
  ctx: ProjectionContext,
  answersDue: boolean,
  wanted: (candidate: Candidate) => boolean = () => true,
): PlanningOption[] {
  const planCtx = withoutChance(ctx);
  return candidates(working, content).filter(wanted).map((candidate) => {
    const action = asAction(candidate);
    const price = listPrice(action, working, content, planCtx);
    const unmet = targetRequirements(action, working, content)
      .filter((r) => !readable(() => evaluateSimulationCondition(r.condition, working), false))
      .map((r) => r.messageKey);
    const base = {
      actionType: candidate.type,
      ...(candidate.targetId !== undefined ? { targetId: candidate.targetId } : {}),
      ...(candidate.choiceId !== undefined ? { choiceId: candidate.choiceId } : {}),
      ...(unmet.length > 0 ? { unmet } : {}),
      ...chanceOf(action, working, content),
      ...answerPreview(action, working, content),
    };
    // `plan.add`'s own gate (W94.1): nothing but an answer can be added while one is due.
    if (answersDue && candidate.type !== "respond_to_event") {
      return { ...base, available: false, ...refusal(ctx, "event_response_pending"), ...price };
    }
    const type = candidate.type as Exclude<ActionType, "custom">;
    const validation = readable(() => RESOLVER_TABLE[type].canExecute(working, action, planCtx), UNREADABLE);
    if (!validation.valid) {
      const error = validation.errors[0]!;
      return { ...base, available: false, reasonCode: error.code, messageKey: refKey(ctx.engineRef, error.code, error.messageKey), ...price };
    }
    return {
      ...base,
      available: true,
      timeCost: validation.calculatedTimeCost ?? price.timeCost,
      moneyCostCents: AMOUNT_ACTIONS.has(candidate.type) ? 0 : validation.calculatedMoneyCostCents ?? price.moneyCostCents,
    };
  });
}

const refusal = (ctx: ProjectionContext, code: string) =>
  ({ reasonCode: code, messageKey: ctx.engineRef(`simulation.reason.${code}`) });

interface Route { path: string[]; timeCost: number }

/** The cheapest way from a place to every other, by the rules `travel` itself applies: each place
 *  left must list it, and entering a place costs that place's time. A tie takes fewer stops, then
 *  the way found first. */
function routesFrom(start: string, content: SimulationCampaign): Map<string, Route> {
  const settled = new Map<string, Route>();
  const open = new Map<string, Route>([[start, { path: [], timeCost: 0 }]]);
  while (open.size > 0) {
    const [id, route] = [...open].reduce((best, next) => (shorter(next[1], best[1]) ? next : best));
    open.delete(id);
    settled.set(id, route);
    const place = content.locations.find((l) => l.id === id);
    if (!place?.actionTypes.includes("travel")) continue;
    for (const nextId of place.connections) {
      const next = content.locations.find((l) => l.id === nextId);
      if (!next || settled.has(nextId)) continue;
      const candidate = { path: [...route.path, nextId], timeCost: route.timeCost + next.travelTimeUnits };
      const known = open.get(nextId);
      if (!known || shorter(candidate, known)) open.set(nextId, candidate);
    }
  }
  settled.delete(start);
  return settled;
}

const shorter = (a: Route, b: Route): boolean =>
  a.timeCost < b.timeCost || (a.timeCost === b.timeCost && a.path.length < b.path.length);

type Refusal = ReturnType<typeof refusal>;

/** Each route is planned, not imagined: its `travel` entries join the plan with the ids `plan.add`
 *  would give them and the whole plan is run again, so what reads the plan reads the real one. */
function destinationsFrom(
  source: SimulationKindState,
  actorId: string,
  planned: SimulationKindState,
  content: SimulationCampaign,
  ctx: ProjectionContext,
  answersDue: boolean,
  routes: ReadonlyMap<string, Route>,
): PlanningDestination[] {
  const start = planned.player.currentLocationId;
  const own = seated(source, actorId);
  const plan = own.plan ?? { week: own.calendar.currentWeek, actions: [] };
  const remainingTimeUnits = timeLeft(planned);
  // The stop before is always settled first, and its plan is the one the last leg is added to.
  const reached = new Map<string, { state: SimulationKindState; refused?: Refusal }>([[start, { state: planned }]]);

  const arrive = (locationId: string, { path, timeCost }: Route): { state: SimulationKindState; refused?: Refusal } => {
    const legs = path.map((targetId, i): GameAction => ({ id: `action-${ctx.seq + i}`, type: "travel", actorId, targetId, parameters: {} }));
    const before = reached.get(path.at(-2) ?? start)!;
    const error = before.refused ? undefined : RESOLVER_TABLE.travel.canExecute(before.state, legs.at(-1)!, ctx).errors[0];
    const refused = answersDue ? refusal(ctx, "event_response_pending")
      : error ? { reasonCode: error.code, messageKey: refKey(ctx.engineRef, error.code, error.messageKey) }
        : before.refused;
    const { state } = planResult({ ...own, plan: { ...plan, actions: [...plan.actions, ...legs] } }, "player", ctx);
    return refused
      // As it would stand there, for the prices: the plan cannot get there.
      ? { refused, state: standing(state, locationId, planned.calendar.spentTimeUnits + timeCost) }
      : { state };
  };

  const describe = (locationId: string, { state, refused }: { state: SimulationKindState; refused?: Refusal }, route?: Route): PlanningDestination => {
    const place = content.locations.find((l) => l.id === locationId)!;
    const short = (route?.timeCost ?? 0) - remainingTimeUnits;
    return {
      locationId,
      available: refused === undefined,
      ...refused,
      route: route?.path ?? [],
      ...(route ? { timeCost: route.timeCost } : {}),
      moneyCostCents: 0,
      ...(short > 0 ? { shortfallTimeUnits: short } : {}),
      // Nothing can be done in a place that cannot be got to, whatever its own resolver says.
      options: optionsAt(state, content, ctx, answersDue, (c) => c.type !== "travel" && place.actionTypes.includes(c.type))
        .map((option) => (refused && option.available ? { ...option, available: false, ...refused } : option)),
    };
  };

  const stranded = content.locations.filter((l) => l.id !== start && !routes.has(l.id));
  return [
    ...[...routes].map(([locationId, route]) => {
      const arrival = arrive(locationId, route);
      reached.set(locationId, arrival);
      return describe(locationId, arrival, route);
    }),
    ...stranded.map(({ id }) => describe(id, {
      state: standing(planned, id, planned.calendar.spentTimeUnits),
      refused: refusal(ctx, answersDue ? "event_response_pending" : "wrong_location"),
    })),
  ];
}

const standing = (state: SimulationKindState, currentLocationId: string, spentTimeUnits: number): SimulationKindState =>
  ({ ...state, calendar: { ...state.calendar, spentTimeUnits }, player: { ...state.player, currentLocationId } });

/** The fields a requirement may show: the view's own, less the ones it withholds. */
const SHOWN = ["player.needs.", "player.skills.", "player.reputation.", "player.attributes.", "player.finances.",
  "player.career.", "player.education.", "player.housing.", "calendar.current"];
const isShown = (field: string): boolean => field !== "player.attributes.luck" && SHOWN.some((prefix) => field.startsWith(prefix));
const isFigure = (value: unknown): value is number | string | boolean => ["number", "string", "boolean"].includes(typeof value);

function requirementStanding(requirement: Requirement, state: SimulationKindState): RequirementStanding {
  const { type, messageKey, condition } = requirement;
  const standing = { type, messageKey, met: readable(() => evaluateSimulationCondition(condition, state), false) };
  if (!("field" in condition) || !isShown(condition.field)) return standing;
  const currentValue = readable(() => resolveField(state, condition.field, true), undefined);
  return isFigure(currentValue) && isFigure(condition.value)
    ? { ...standing, operator: condition.operator, currentValue, targetValue: condition.value }
    : standing;
}

/** `ahead` is the week's end run on the plan. Without one, the last week is judged on the plan alone. */
function courseStandings(state: SimulationKindState, content: SimulationCampaign, ahead: WeekAhead | undefined): CourseStanding[] {
  const stress = ahead?.courseStress ?? state.player.needs.stress;
  return state.player.education.enrollments.filter((e) => e.status === "active").flatMap((enrollment) => {
    const course = content.courses.find((c) => c.id === enrollment.courseId);
    if (!course) return [];
    const { minimumAttendanceRatio, maximumMissedSessions, minimumStudyUnitsPerWeek } = course.failureRules;
    const after = courseWeek(state, enrollment, content);
    const weeksLeft = Math.max(0, course.durationWeeks - enrollment.weeksCompleted);

    const studyUnitsDue = minimumStudyUnitsPerWeek * after.weeksCompleted;

    // Every class left attended. A week whose hours did not fit is missed whatever the player does.
    const unfitted = !enrolledThisWeek(state, enrollment, content)
      && state.player.flags[uncommittedFlag(`course:${enrollment.courseId}`)] === true;
    const best = {
      weeksCompleted: enrollment.weeksCompleted + weeksLeft,
      attendedUnits: enrollment.attendedUnits + weeksLeft,
      missedSessions: enrollment.missedSessions + (unfitted ? 1 : 0),
      studyUnits: enrollment.studyUnits,
    };
    const lost = failedCourseRules(course, best, 0, 0);
    // The rules a finished course is judged by, held to the weeks done so far.
    const slipping = failedCourseRules(course, after, studyUnitsDue, stress);
    const last = after.weeksCompleted > enrollment.weeksCompleted && after.weeksCompleted >= course.durationWeeks;
    const missesLeft = Math.max(0, maximumMissedSessions - after.missedSessions);
    // With classes to come and no miss to spare, the next one fails the course.
    const risks = lost.length > 0 ? lost
      : !last && missesLeft === 0 ? [...new Set([...slipping, "missed_sessions" as const])]
        : slipping;
    return [{
      courseId: course.id,
      weeksLeft,
      durationWeeks: course.durationWeeks,
      classThisWeek: after.weeksCompleted === enrollment.weeksCompleted ? "none" as const
        : state.player.flags[attendanceFlagKey(course.id)] === true ? "planned" as const : "unplanned" as const,
      attendancePercent: attendancePercent(after),
      minimumAttendancePercent: minimumAttendanceRatio,
      missedSessions: after.missedSessions,
      maximumMissedSessions,
      missesLeft,
      studyUnits: after.studyUnits,
      requiredStudyUnits: minimumStudyUnitsPerWeek * course.durationWeeks,
      studyUnitsPerWeek: minimumStudyUnitsPerWeek,
      studyUnitsDue,
      studySessionsNeeded: Math.ceil(Math.max(0, studyUnitsDue - after.studyUnits) / (content.studyUnitsPerSession ?? STUDY_UNITS_PER_SESSION)),
      weekOutcome: !last ? "continues" as const : slipping.length > 0 ? "fails" as const : "completes" as const,
      risk: lost.length > 0 ? "certain" as const : risks.length > 0 ? "at_risk" as const : "none" as const,
      risks,
    }];
  });
}

function performanceStanding(state: SimulationKindState, planned: readonly StateChange[], content: SimulationCampaign): PerformanceStanding | undefined {
  const held = state.player.career.currentEmployment;
  const job = content.jobs.find((j) => j.id === held?.jobId);
  if (!held || !job || countedFactors(job, content).length === 0) return undefined;
  const judged = judgeWeek(foldCounters(state, planned), held, job, content, content.attendanceTracking, content.performanceDriftRate, content.performanceWorkBonus);
  return {
    jobId: job.id,
    performance: held.performance,
    nextPerformance: judged.employment.performance,
    target: judged.target!,
    minimumAcceptable: job.performance.minimumAcceptable,
    factors: judged.factors,
    warnings: held.warnings,
    warningCauses: held.warningCauses ?? [],
    nextWarnings: judged.employment.warnings,
    causes: judged.causes,
    recovering: judged.recovering,
    dismissed: judged.dismissal !== undefined,
    limits: judged.limits,
    settling: held.settling === true,
  };
}

function takenPlaces(state: SimulationKindState, content: SimulationCampaign): TakenPlace[] {
  if (content.rivalRules !== "full") return [];
  const { player } = state;
  const places = (kind: TakenPlace["kind"], targetId: string, limit: number | undefined, mine: boolean,
    holds: (actor: ActorState) => boolean): TakenPlace[] => {
    if (limit === undefined || mine) return [];
    const by = state.world.agents.filter((a) => holds(a.actor)).map((a) => a.id);
    return by.length < limit ? []
      : [{ kind, targetId, by, reasonCode: "position_filled", messageKey: "simulation.reason.position_filled" }];
  };
  const inCourse = (actor: ActorState, courseId: string): boolean =>
    actor.education.enrollments.some((e) => e.courseId === courseId && e.status === "active");
  return [
    ...content.jobs.flatMap((job) => places("job", job.id, job.positionsAvailable,
      player.career.currentEmployment?.jobId === job.id, (a) => a.career.currentEmployment?.jobId === job.id)),
    ...content.housing.flatMap((home) => places("home", home.id, home.unitsAvailable,
      player.housing.definitionId === home.id, (a) => a.housing.definitionId === home.id)),
    ...content.courses.flatMap((course) => places("course", course.id, course.seatsAvailable,
      inCourse(player, course.id), (a) => inCourse(a, course.id))),
  ];
}

export function planningFor(source: SimulationKindState, actorId: string, ctx: ProjectionContext): SimulationPlanning {
  const state = seated(source, actorId);
  const content = simulationContent(ctx.campaign.content);
  const plan = planResult(source, actorId, ctx, ctx.engineRef);
  const { state: working, acceptedOffers, changes, drew } = plan;
  const effects = entryEffects(source, actorId, ctx, plan);

  const answersDue = unaddressedPendingResponses(state).length > 0;
  const routes = routesFrom(working.player.currentLocationId, content);
  const listing = (type: ActionType, locationId: string): boolean =>
    content.locations.find((l) => l.id === locationId)?.actionTypes.includes(type) === true;
  const destinations = destinationsFrom(source, actorId, working, content, ctx, answersDue, routes);
  const elsewhere = (type: ActionType): { offeredAt?: OfferingPlace[] } =>
    type === "travel" || !needsPlace(type, content) || listing(type, working.player.currentLocationId)
      ? {}
      : {
        offeredAt: destinations.filter((d) => d.route.length > 0 && listing(type, d.locationId)).map((d) => ({
          locationId: d.locationId,
          reachableNow: d.available,
          ...(d.available ? {} : { reasonCode: d.reasonCode!, messageKey: d.messageKey! }),
        })),
      };

  const taken = takenPlaces(working, content);
  const takenJobs = new Set(taken.filter((t) => t.kind === "job").map((t) => t.targetId));
  const week = { weekStartEmployment: state.player.career.currentEmployment ?? null, acceptedOffers };
  const borrowing = borrowingStanding(working.player.finances, content.borrowing);
  const raise = raiseStanding(working.player.career, working.calendar.currentWeek, content);
  const performance = readable(() => performanceStanding(working, changes, content), undefined);
  const ahead = readable(() => forecast(working, changes, content, week, drew), undefined);
  return {
    entries: plan.entries.map((entry, i) => ({ ...entry, ...effects[i]! })),
    plannedTimeUnits: working.calendar.spentTimeUnits - state.calendar.spentTimeUnits,
    remainingTimeUnits: timeLeft(working),
    locationId: working.player.currentLocationId,
    cashCents: working.player.finances.cashCents,
    options: optionsAt(working, content, ctx, answersDue).map((option) => ({ ...option, ...elsewhere(option.actionType) })),
    destinations,
    jobs: content.jobs.map((job) => ({
      jobId: job.id,
      open: !takenJobs.has(job.id) && working.world.jobMarket.openings.some((o) => o.jobId === job.id),
      weeklyPayCents: job.compensation.baseWeeklyPayCents,
      weeklyTimeUnits: job.schedule.weeklyTimeCost,
      requirements: job.requirements.map((r) => requirementStanding(r, working)),
    })),
    courses: courseStandings(working, content, ahead),
    ...(taken.length > 0 ? { taken } : {}),
    ...(borrowing !== undefined ? { borrowing } : {}),
    ...(savingsOpen(content) ? { savingsCents: working.player.finances.savingsCents } : {}),
    ...(raise !== undefined ? { raise } : {}),
    ...(performance !== undefined ? {
      performance: { ...performance, causes: performance.causes.map((c) => ({ ...c, messageKey: ownKey(ctx, c.messageKey) })) },
    } : {}),
    ...(ahead !== undefined ? { forecast: ahead.forecast } : {}),
  };
}

const SILENT: ResolutionEmitter = { emit: () => {} };

/** Whether a chance leaves anything to chance. */
const isDraw = (chance: number | undefined): boolean => chance !== undefined && chance > 0 && chance < 100;

interface WeekAhead {
  forecast: WeekForecast;
  /** The stress the week's end judges a finishing course by. */
  courseStress: number;
}

/** The week's end as far as it follows from the plan: the week itself, run on the preview with
 *  every check failing and no random event, opportunity or rival. Every figure is one the week
 *  produced; none is worked out again here. */
function forecast(
  state: SimulationKindState,
  planned: readonly StateChange[],
  content: SimulationCampaign,
  week: Pick<WeekEndDraws, "weekStartEmployment" | "acceptedOffers">,
  drewInPlan: boolean,
): WeekAhead {
  let drew = drewInPlan;
  const checkRng = (): RngHandle => ({ nextPercent: () => { drew = true; return WORST_ROLL; } }) as unknown as RngHandle;
  const { state: next, changes, figures } = resolveWeekEnd(state, planned, content, SILENT, { ...week, checkRng });
  const total = (...reasons: string[]): Cents => changes
    .filter((c) => reasons.includes(c.reason) && c.path.startsWith("player."))
    .reduce((sum, c) => sum + (c.value as number), 0);
  // A charge that took more than there was. Under `"arrears"` it takes only that, and the rest is owed.
  const overdrawn = changes.filter((c) => c.reason === "item_cost_charged")
    .reduce((sum, c) => sum + Math.max(0, (c.value as number) - Math.max(0, c.previous as number)), 0);
  const shortCents = figures.shortfallCents + total("running_cost_owed") + overdrawn;
  const { savingsCents } = state.player.finances;
  const { finances, housing } = next.player;
  const forecast: WeekForecast = {
    wageCents: total("wage_payment"),
    housingChargeCents: figures.housingChargeCents,
    shortfallCents: figures.shortfallCents,
    interestCents: total("debt_interest"),
    consumption: figures.consumption.map((c) => ({ group: c.group, ...(c.definition ? { definitionId: c.definition.id } : {}) })),
    severanceCents: total("severance_paid"),
    runningCostCents: total("item_cost_charged", "running_cost_owed"),
    lateFeeCents: figures.lateFeeCents,
    cashCents: finances.cashCents,
    debtCents: finances.debtCents,
    overdueRentCents: housing.overdueRentCents,
    nextCommittedTimeUnits: next.calendar.committedTimeUnits,
    nextUncommitted: Object.keys(next.player.flags).filter((key) => next.player.flags[key] && key.startsWith(uncommittedFlag("")))
      .map((key) => key.slice(uncommittedFlag("").length)).sort(),
    wear: next.player.inventory
      .filter((item) => changes.some((c) => c.reason === "item_condition_decayed" && c.path === `player.inventory.${item.instanceId}.condition`))
      .map((item) => ({ instanceId: item.instanceId, condition: item.condition, unusable: !isUsable(item), broken: item.broken })),
    dismissed: changes.some((c) => c.reason === "job_terminated"),
    uncertain: [
      ...(content.events.length > 0 ? ["events" as const] : []),
      ...(content.opportunities.length > 0 ? ["opportunities" as const] : []),
      ...(drew ? ["checks" as const] : []),
      ...(state.world.agents.length > 0 ? ["rivals" as const] : []),
    ],
    ...(shortCents > 0 && savingsOpen(content) ? { cashWarning: { shortCents, savingsCents, savingsCover: savingsCents >= shortCents } } : {}),
  };
  return { forecast, courseStress: figures.courseStress };
}
