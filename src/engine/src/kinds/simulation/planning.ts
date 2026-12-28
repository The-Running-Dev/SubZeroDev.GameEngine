/**
 * Simulation kind — the planning projection (10-simulation-kind.md §9.1).
 *
 * The planned actions are resolved, in plan order, through the same `RESOLVER_TABLE`
 * `end_week` uses, onto a copy that is thrown away. A refused entry is reported and skipped.
 * The forecast then runs the week's end on that copy. No rival runs, and every draw is replaced
 * by the worst roll, so the view reveals no outcome the player has not seen yet.
 */

import type { ResolutionEmitter } from "../../core/observability/types.js";
import type { RngHandle } from "../../core/determinism/types.js";
import { resolveWeekEnd, type WeekEndDraws } from "./weekEnd.js";
import type { StateChange } from "../../core/kernel/reasons.js";
import type { KindContext, ProjectionContext } from "../../core/kernel/types.js";
import type { LocKey } from "../../core/localization/types.js";
import { simulationContent, type SimulationCampaign } from "./campaign.js";
import { evaluateSimulationCondition } from "./conditions.js";
import type { CheckDefinition, Requirement } from "./content.js";
import type { ActionType, GameAction } from "./plan.js";
import { type ActionValidation, RESOLVER_TABLE, fixedTimeCost, governingMaintenanceRule, repairCostCents, totalMoveCost, workTimeCost } from "./resolvers.js";
import { resolveAction } from "./resolve.js";
import { checkChance, isUsable } from "./rules.js";
import { uncommittedFlag } from "./startOfWeek.js";
import type { SimulationFixedTimeAction } from "./campaign.js";
import { unaddressedPendingResponses, type Cents, type SimulationKindState } from "./state.js";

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
  /** Set where `ok`. `"conditional"` follows an entry that draws, so the draw may change it. */
  certainty?: "guaranteed" | "conditional";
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
  /** The percentage chance of a checked option under `checks: "roll"` (§7.16). Never the roll. */
  successChance?: number;
  timeCost: number;
  moneyCostCents: Cents;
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
  /** Absent only where content holds a condition the week's end cannot read. */
  forecast?: WeekForecast;
}

/** The action types whose resolver requires the location to list them. */
const ANYWHERE: ReadonlySet<ActionType> = new Set<ActionType>([
  "eat", "rest", "accept_opportunity", "decline_opportunity", "respond_to_event", "operate_business", "custom",
]);

/** Actions that move an amount the player chooses. The option asks about the smallest one. */
const AMOUNT_ACTIONS: ReadonlySet<ActionType> = new Set<ActionType>(["borrow_money", "repay_debt", "deposit_savings", "invest"]);

/** Actions with no target, offered once each. */
const UNTARGETED: readonly ActionType[] = [
  "work", "work_overtime", "search_for_work", "negotiate_job_terms", "eat", "rest", "exercise",
  "pay_bills", "borrow_money", "repay_debt", "deposit_savings", "invest",
];

/** The worst roll there is, so only what cannot fail succeeds: the view must show no outcome
 *  that has not happened. */
const WORST_ROLL = 100;

function withoutChance(ctx: KindContext): KindContext {
  return { ...ctx, derive: (streamId) => ({ ...ctx.derive(streamId), nextPercent: () => WORST_ROLL }) };
}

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

/** The odds of the check an option would face (§7.16), never its roll. */
function chanceOf(action: GameAction, state: SimulationKindState, content: SimulationCampaign): { successChance?: number } {
  // `negotiate_job_terms` draws whether or not checks are on: it succeeds on a roll below charisma.
  if (action.type === "negotiate_job_terms") return { successChance: Math.max(0, Math.min(100, state.player.attributes.charisma - 1)) };
  if (content.checks !== "roll") return {};
  let check: CheckDefinition | undefined;
  if (action.type === "apply_for_job") check = content.jobs.find((j) => j.id === action.targetId)?.hiringCheck;
  if (action.type === "maintain_item") {
    const owned = state.player.inventory.find((i) => i.instanceId === action.targetId);
    check = governingMaintenanceRule(content.items.find((i) => i.id === owned?.definitionId))?.skillCheck;
  }
  if (action.type === "respond_to_event") {
    const pending = state.pendingEventResponses.find((p) => p.id === action.targetId);
    check = content.events.find((e) => e.id === pending?.eventId)?.choices?.find((c) => c.id === action.parameters["choiceId"])?.check;
  }
  return check ? { successChance: checkChance(state, check) } : {};
}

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
  ].filter((c) => listed.has(c.type) || (ANYWHERE.has(c.type) && !content.locationGatedActions?.includes(c.type as "eat" | "rest")));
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

/** The plan run onto a copy: what each entry would do, and where it would leave the actor.
 *  Both the view and `plan.add` under `planValidation: "strict"` read this. */
export function planResult(
  source: SimulationKindState,
  actorId: string,
  ctx: KindContext,
  engineRef: (key: LocKey) => LocKey = (key) => key,
): { state: SimulationKindState; entries: PlannedEntry[]; acceptedOffers: Record<string, string>; changes: StateChange[]; drew: boolean } {
  const state = seated(source, actorId);
  const content = simulationContent(ctx.campaign.content);
  const planCtx = withoutChance(ctx);
  let working = state;
  let afterDraw = false;
  const changes: StateChange[] = [];
  const acceptedOffers: Record<string, string> = {};

  const entries: PlannedEntry[] = (state.plan?.actions ?? []).map((action, index) => {
    const base = { index, actionType: action.type, ...(action.targetId !== undefined ? { targetId: action.targetId } : {}) };
    if (action.type === "custom") {
      const code = "action_not_available";
      return { ...base, ok: false, reasonCode: code, messageKey: engineRef(`core.reason.${code}`), timeCost: 0, moneyCostCents: 0 };
    }
    const type = action.type;
    const validation = readable(() => RESOLVER_TABLE[type].canExecute(working, action, planCtx), UNREADABLE);
    const price = listPrice(action, working, content, planCtx);
    const drawn = chanceOf(action, working, content);
    // An application or an answer is drawn as a week ends, after every entry, so none rests on it.
    const drawsNow = (type === "maintain_item" || type === "negotiate_job_terms") && isDraw(drawn.successChance);
    if (!validation.valid) {
      const error = validation.errors[0]!;
      return { ...base, ok: false, reasonCode: error.code, messageKey: refKey(engineRef, error.code, error.messageKey), ...price, ...drawn };
    }
    const resolved = resolveAction(working, action, planCtx);
    working = resolved.state;
    changes.push(...resolved.changes);
    if (resolved.acceptedJobId !== undefined) acceptedOffers[action.actorId] = resolved.acceptedJobId;
    // §7.16 — what follows a draw rests on how it came out.
    const certainty = afterDraw ? "conditional" as const : "guaranteed" as const;
    afterDraw ||= drawsNow;
    return {
      ...base,
      ...drawn,
      certainty,
      ok: true,
      timeCost: validation.calculatedTimeCost ?? price.timeCost,
      moneyCostCents: validation.calculatedMoneyCostCents ?? price.moneyCostCents,
    };
  });

  return { state: working, entries, acceptedOffers, changes, drew: afterDraw };
}

export function planningFor(source: SimulationKindState, actorId: string, ctx: ProjectionContext): SimulationPlanning {
  const state = seated(source, actorId);
  const content = simulationContent(ctx.campaign.content);
  const planCtx = withoutChance(ctx);
  const { state: working, entries, acceptedOffers, changes, drew } = planResult(source, actorId, ctx, ctx.engineRef);

  const answersDue = unaddressedPendingResponses(state).length > 0;
  const options: PlanningOption[] = candidates(working, content).map((candidate) => {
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
    };
    // `plan.add`'s own gate (W94.1): nothing but an answer can be added while one is due.
    if (answersDue && candidate.type !== "respond_to_event") {
      const code = "event_response_pending";
      return { ...base, available: false, reasonCode: code, messageKey: ctx.engineRef(`simulation.reason.${code}`), ...price };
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

  const week = { weekStartEmployment: state.player.career.currentEmployment ?? null, acceptedOffers };
  const ahead = readable(() => forecast(working, changes, content, week, drew), undefined);
  return {
    entries,
    plannedTimeUnits: working.calendar.spentTimeUnits - state.calendar.spentTimeUnits,
    remainingTimeUnits: working.calendar.totalTimeUnits - working.calendar.committedTimeUnits - working.calendar.spentTimeUnits,
    locationId: working.player.currentLocationId,
    cashCents: working.player.finances.cashCents,
    options,
    ...(ahead !== undefined ? { forecast: ahead } : {}),
  };
}

const SILENT: ResolutionEmitter = { emit: () => {} };

/** Whether a chance leaves anything to chance. */
const isDraw = (chance: number | undefined): boolean => chance !== undefined && chance > 0 && chance < 100;

/** The week's end as far as it follows from the plan: the week itself, run on the preview with
 *  every check failing and no random event, opportunity or rival. Every figure is one the week
 *  produced; none is worked out again here. */
function forecast(
  state: SimulationKindState,
  planned: readonly StateChange[],
  content: SimulationCampaign,
  week: Pick<WeekEndDraws, "weekStartEmployment" | "acceptedOffers">,
  drewInPlan: boolean,
): WeekForecast {
  let drew = drewInPlan;
  const checkRng = (): RngHandle => ({ nextPercent: () => { drew = true; return WORST_ROLL; } }) as unknown as RngHandle;
  const { state: next, changes, figures } = resolveWeekEnd(state, planned, content, SILENT, { ...week, checkRng });
  const total = (...reasons: string[]): Cents => changes
    .filter((c) => reasons.includes(c.reason) && c.path.startsWith("player."))
    .reduce((sum, c) => sum + (c.value as number), 0);
  const { finances, housing } = next.player;
  return {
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
    wear: next.player.inventory.flatMap((item) => {
      const now = state.player.inventory.find((i) => i.instanceId === item.instanceId);
      return now === undefined || now.condition === item.condition ? []
        : [{ instanceId: item.instanceId, condition: item.condition, unusable: !isUsable(item), broken: item.broken }];
    }),
    dismissed: changes.some((c) => c.reason === "job_terminated"),
    uncertain: [
      ...(content.events.length > 0 ? ["events" as const] : []),
      ...(content.opportunities.length > 0 ? ["opportunities" as const] : []),
      ...(drew ? ["checks" as const] : []),
      ...(state.world.agents.length > 0 ? ["rivals" as const] : []),
    ],
  };
}
