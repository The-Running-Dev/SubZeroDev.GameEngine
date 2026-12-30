/**
 * Simulation kind — the projection (10-simulation-kind.md §9).
 *
 * Contract: `10-simulation-kind.md` §9.
 *
 * `SimulationView` repeats nothing the generic `Scene`/`PlayerView` already carries —
 * identity, `gameId` and `status` live there already. `PublicWorldState` is the second
 * type this file declares: `AgentStrategy.selectActions` (`content.ts`, §7.10) resolves
 * against it now instead of an undeclared `unknown`.
 *
 * Never emitted, for either audience: `seed`, `actionLog`, raw `kindState`,
 * `AgentState.strategy`, `RelationshipState.resentment`, `AttributeState.luck`,
 * `ActorState.counters`, or an unrevealed `Opportunity` — asserted by name in `view.test.ts`,
 * not by review. `audience` is accepted (the `Kind.project` signature requires it) but not
 * branched on — this kind draws no `ai`-specific distinction yet, the same choice
 * `kinds/story-graph/view.ts` made.
 */

import type { ProjectionContext } from "../../core/kernel/types.js";
import { evaluateSimulationCondition, resolveField } from "./conditions.js";
import { simulationContent, type SimulationCampaign } from "./campaign.js";
import type { GoalState } from "./state.js";
import type { Modifier, SimulationResolution } from "./state.js";
import { INVESTMENT_ACCOUNT_ID } from "./resolvers.js";
import { planningFor, type SimulationPlanning } from "./planning.js";
import { seat } from "./seat.js";
import type { ProjectionAudience } from "../../core/projection/types.js";
import type { LocKey } from "../../core/localization/types.js";
import type { ActorIdentity, AttributeState, CredentialLevel, EducationState, CareerState, HousingState, InventoryItem, FinancialState, JobTier, NeedState } from "./actor.js";
import type { ActionType, GameAction } from "./plan.js";
import type {
  Cents,
  BasisPoints,
  DemandBand,
  Opportunity,
  StatusEffect,
  PendingEventResponse,
  GoalProgressNote,
  LocationState,
  JobOpening,
} from "./state.js";
import { demandBand, unaddressedPendingResponses } from "./state.js";
import { ACTION_TYPES } from "./plan.js";
import { isRewardEffect, savingsOpen } from "./rules.js";
import type { SimulationKindState } from "./state.js";
import { resolveEffectiveAttributes, resolveEffectiveNeeds, resolveEffectiveReputation, resolveEffectiveSkills } from "./derived.js";

export interface VisibleRelationship {
  npcId: string;
  category: "professional" | "personal" | "transactional" | "adversarial";
  affinity: number;
  trust: number;
  respect: number;
  knownSinceWeek: number;
  lastInteractionWeek?: number;
  interactionCount: number;
}

export interface VisibleStatusEffect {
  id: string;
  sourceKind: StatusEffect["sourceKind"];
  descriptionKey: LocKey;
  expiresAtWeek?: number;
}

export interface VisibleOpportunity {
  id: string;
  kind: Opportunity["kind"];
  targetId: string;
  offeredWeek: number;
  expiresAtWeek: number;
}

export interface VisibleGoal {
  definitionId: string;
  status: "active" | "completed" | "failed";
  satisfiedThisWeek: boolean;
  consecutiveWeeksSatisfied: number;
  requiredDurationWeeks?: number;
  progressNotes: GoalProgressNote[];
}

/** What anyone can know of a rival: its work, its learning and how far along it is. Never
 *  its money, needs, plan or strategy. */
export interface VisibleRival {
  id: string;
  displayNameKey: LocKey;
  status: "playing" | "won" | "out";
  jobId?: string;
  highestTierAchieved: JobTier;
  credentialLevels: CredentialLevel[];
  /** The conditions of its goals that hold now, out of all of them. */
  milestonesMet: number;
  milestonesTotal: number;
  /** Which of them hold, in the order the goal states them: `index` is the position in the
   *  goal's top-level `all`, or 0 where its condition is a single one. Says nothing of the
   *  value behind it. */
  milestones: { goalId: string; index: number; met: boolean }[];
  /** What the difficulty in play declares the rival started with. */
  advantages: { target: string; operation: Modifier["operation"]; value: number }[];
}

export interface PublicLocationState {
  definitionId: string;
  discovered: boolean;
  accessible: boolean;
}

export interface PublicJobOpening {
  jobId: string;
  contested: boolean;
  positionsAvailable?: number;
  expiresAtWeek?: number;
}

/** Sector demand is banded, never the raw value (§2.5) — exposing the exact number would
 *  let a player optimise against the job-availability formula directly. An indicator key
 *  is present only when it is in `EconomyState.publishedIndicators`. */
export interface PublicEconomyView {
  sectorDemand: Record<string, DemandBand>;
  marketPrices: Record<string, Cents>;
  indicators: Partial<Record<"inflation" | "unemploymentRate" | "interestRate", BasisPoints>>;
}

export interface SimulationViewCalendar {
  currentWeek: number;
  currentYear: number;
  season?: "spring" | "summer" | "autumn" | "winter";
  totalTimeUnits: number;
  committedTimeUnits: number;
  /** Derived: `totalTimeUnits - committedTimeUnits - spentTimeUnits` (§2.1) — never stored. */
  availableTimeUnits: number;
}

export interface SimulationView {
  calendar: SimulationViewCalendar;

  identity: ActorIdentity;
  currentLocationId: string;
  finances: FinancialState;
  needs: NeedState;
  attributes: Omit<AttributeState, "luck">;
  education: EducationState;
  career: CareerState;
  housing: HousingState;
  inventory: InventoryItem[];
  relationships: VisibleRelationship[];

  skills: Record<string, number>;
  traits: string[];
  reputation: Record<string, number>;

  activeEffects: VisibleStatusEffect[];
  activeOpportunities: VisibleOpportunity[];
  pendingEventResponses: PendingEventResponse[];

  goals: VisibleGoal[];

  plan: {
    week: number;
    actions: readonly GameAction[];
    availableActionTypes: readonly ActionType[];
  };

  /** §9.1 — what the plan costs, what can be added to it, and what the week's end charges
   *  and pays. */
  planning: SimulationPlanning;

  /** §7.18 — each rival's public progress, under `rivalRules: "full"`. */
  rivals?: VisibleRival[];

  /** §7.18 — how the player's game ended, and who won it where a rival did. Under
   *  `rivalRules: "full"` only, and absent while the game is active. */
  resolution?: { resolution: SimulationResolution["resolution"]; winnerId?: string };

  world: {
    locations: PublicLocationState[];
    jobMarket: { openings: PublicJobOpening[] };
    economy: PublicEconomyView;
  };
}

/** The shape `AgentStrategy.selectActions` (§7.10) decides from — "the same visible
 *  information a client would see," never an actor's own private state. Deliberately
 *  smaller than `SimulationView`: no finances, needs, or plan, since those belong to
 *  whichever actor is deciding, not to the world. Not yet exercised at runtime — no unit
 *  before this one wires a rival agent into `end_week`'s resolution. */
export interface PublicWorldState {
  calendar: SimulationViewCalendar;
  locations: PublicLocationState[];
  jobMarket: { openings: PublicJobOpening[] };
  economy: PublicEconomyView;
}

const PLAN_ACTION_TYPES: readonly ActionType[] = ACTION_TYPES.filter((t) => t !== "custom");

/** W94.1: while a mandatory event response is unaddressed, the only `ActionType` the
 *  projection offers is `respond_to_event` — `advance.ts`'s `plan.add` gate rejects
 *  everything else for real; this is what a client reads to avoid offering it in the first
 *  place. */
const RESPOND_TO_EVENT_ONLY: readonly ActionType[] = ["respond_to_event"];

function visibleRelationships(relationships: SimulationKindState["player"]["relationships"]): VisibleRelationship[] {
  return relationships.map((r) => ({
    npcId: r.npcId,
    category: r.category,
    affinity: r.affinity,
    trust: r.trust,
    respect: r.respect,
    knownSinceWeek: r.knownSinceWeek,
    ...(r.lastInteractionWeek !== undefined ? { lastInteractionWeek: r.lastInteractionWeek } : {}),
    interactionCount: r.interactionCount,
  }));
}

function visibleEffects(effects: readonly StatusEffect[], ctx: ProjectionContext): VisibleStatusEffect[] {
  return effects
    .filter((e) => e.visible)
    .map((e) => ({
      id: e.id,
      sourceKind: e.sourceKind,
      // A reward's lasting effect is described by the engine; every other one by the campaign.
      descriptionKey: isRewardEffect(e) ? ctx.engineRef(e.descriptionKey) : e.descriptionKey,
      ...(e.expiresAtWeek !== undefined ? { expiresAtWeek: e.expiresAtWeek } : {}),
    }));
}

function visibleOpportunities(opportunities: readonly Opportunity[]): VisibleOpportunity[] {
  return opportunities.map((o) => ({
    id: o.id,
    kind: o.kind,
    targetId: o.targetId,
    offeredWeek: o.offeredWeek,
    expiresAtWeek: o.expiresAtWeek,
  }));
}

/** §2.4 — one note per top-level clause of an active goal. Derived for the view and never
 *  stored, so no save or replay changes. */
function progressNotes(goal: GoalState, state: SimulationKindState, content: SimulationCampaign): GoalProgressNote[] {
  const condition = content.corrections === "apply" && goal.status === "active"
    ? content.goals.find((def) => def.id === goal.definitionId)?.conditions
    : undefined;
  if (condition === undefined) return goal.progressNotes;
  const clauses = "all" in condition ? condition.all : "any" in condition ? condition.any : [condition];
  return clauses.map((clause, conditionIndex) => ({
    conditionIndex,
    satisfied: evaluateSimulationCondition(clause, state),
    currentValue: "field" in clause ? resolveField(state, clause.field, true) ?? null : null,
    targetValue: "field" in clause ? clause.value ?? null : null,
  }));
}

function visibleGoals(state: SimulationKindState, content: SimulationCampaign): VisibleGoal[] {
  return state.goals.map((g) => ({
    definitionId: g.definitionId,
    status: g.status,
    satisfiedThisWeek: g.satisfiedThisWeek,
    consecutiveWeeksSatisfied: g.consecutiveWeeksSatisfied,
    ...(g.requiredDurationWeeks !== undefined ? { requiredDurationWeeks: g.requiredDurationWeeks } : {}),
    progressNotes: progressNotes(g, state, content),
  }));
}

function ownResolution({ resolution, winnerId }: SimulationResolution): NonNullable<SimulationView["resolution"]> {
  return { resolution, ...(winnerId !== undefined ? { winnerId } : {}) };
}

function visibleRivals(state: SimulationKindState, content: SimulationCampaign): VisibleRival[] {
  const advantages = (content.difficulties.find((d) => d.id === content.difficultyId)?.rivalStartingAdvantages ?? [])
    .map(({ target, operation, value }) => ({ target, operation, value }));
  return state.world.agents.map((agent) => {
    const seated = agent.life ? seat(state, agent, agent.life) : { ...state, player: agent.actor, goals: agent.goals, activeEffects: [] };
    const milestones = agent.goals.flatMap((held) => {
      const condition = content.goals.find((g) => g.id === held.definitionId)?.conditions;
      if (!condition) return [];
      return ("all" in condition ? condition.all : [condition])
        .map((c, index) => ({ goalId: held.definitionId, index, met: evaluateSimulationCondition(c, seated) }));
    });
    const resolution = agent.life?.resolution?.resolution;
    const employment = agent.actor.career.currentEmployment;
    return {
      id: agent.id,
      displayNameKey: agent.displayNameKey,
      status: resolution === "goals_met" ? "won" : resolution === "failed" ? "out" : "playing",
      ...(employment ? { jobId: employment.jobId } : {}),
      highestTierAchieved: agent.actor.career.highestTierAchieved,
      credentialLevels: agent.actor.education.credentials.map((c) => c.level),
      milestonesMet: milestones.filter((m) => m.met).length,
      milestonesTotal: milestones.length,
      milestones,
      advantages,
    };
  });
}

function publicLocations(locations: readonly LocationState[]): PublicLocationState[] {
  return locations.map((l) => ({ definitionId: l.definitionId, discovered: l.discovered, accessible: l.accessible }));
}

function publicJobOpenings(openings: readonly JobOpening[]): PublicJobOpening[] {
  return openings.map((o) => ({
    jobId: o.jobId,
    contested: o.contested,
    ...(o.positionsAvailable !== undefined ? { positionsAvailable: o.positionsAvailable } : {}),
    ...(o.expiresAtWeek !== undefined ? { expiresAtWeek: o.expiresAtWeek } : {}),
  }));
}

function publicEconomy(economy: SimulationKindState["economy"]): PublicEconomyView {
  const sectorDemand: Record<string, DemandBand> = {};
  for (const key of Object.keys(economy.sectorDemand).sort()) {
    sectorDemand[key] = demandBand(economy.sectorDemand[key]!);
  }

  const marketPrices: Record<string, Cents> = {};
  for (const key of Object.keys(economy.marketPrices).sort()) {
    marketPrices[key] = economy.marketPrices[key]!;
  }

  const indicators: PublicEconomyView["indicators"] = {};
  for (const key of economy.publishedIndicators) {
    if (key === "inflation") indicators.inflation = economy.inflation;
    else if (key === "unemploymentRate") indicators.unemploymentRate = economy.unemploymentRate;
    else if (key === "interestRate") indicators.interestRate = economy.interestRate;
  }

  return { sectorDemand, marketPrices, indicators };
}

function calendarView(calendar: SimulationKindState["calendar"]): SimulationViewCalendar {
  return {
    currentWeek: calendar.currentWeek,
    currentYear: calendar.currentYear,
    ...(calendar.season !== undefined ? { season: calendar.season } : {}),
    totalTimeUnits: calendar.totalTimeUnits,
    committedTimeUnits: calendar.committedTimeUnits,
    availableTimeUnits: calendar.totalTimeUnits - calendar.committedTimeUnits - calendar.spentTimeUnits,
  };
}

export function project(
  state: SimulationKindState,
  audience: ProjectionAudience,
  ctx: ProjectionContext,
): SimulationView {
  void audience;
  const content = simulationContent(ctx.campaign.content);

  return {
    calendar: calendarView(state.calendar),

    identity: state.player.identity,
    currentLocationId: state.player.currentLocationId,
    // The investment account's label is the kind's own key, not content's (C29).
    finances: {
      ...state.player.finances,
      accounts: state.player.finances.accounts.map((account) =>
        account.id === INVESTMENT_ACCOUNT_ID ? { ...account, label: ctx.engineRef(account.label) } : account),
    },
    needs: resolveEffectiveNeeds(state),
    attributes: resolveEffectiveAttributes(state),
    education: state.player.education,
    career: state.player.career,
    housing: state.player.housing,
    inventory: state.player.inventory,
    relationships: visibleRelationships(state.player.relationships),

    skills: resolveEffectiveSkills(state),
    traits: state.player.traits,
    reputation: resolveEffectiveReputation(state),

    activeEffects: visibleEffects(state.activeEffects, ctx),
    activeOpportunities: visibleOpportunities(state.activeOpportunities),
    pendingEventResponses: state.pendingEventResponses,

    goals: visibleGoals(state, simulationContent(ctx.campaign.content)),

    plan: {
      week: state.plan?.week ?? state.calendar.currentWeek,
      actions: state.plan?.actions ?? [],
      availableActionTypes: unaddressedPendingResponses(state).length > 0 ? RESPOND_TO_EVENT_ONLY
        : savingsOpen(content) ? PLAN_ACTION_TYPES : PLAN_ACTION_TYPES.filter((t) => t !== "withdraw_savings"),
    },

    planning: planningFor(state, "player", ctx),

    ...(content.rivalRules === "full" ? { rivals: visibleRivals(state, content) } : {}),
    ...(content.rivalRules === "full" && state.resolution ? { resolution: ownResolution(state.resolution) } : {}),

    world: {
      locations: publicLocations(state.world.locations),
      jobMarket: { openings: publicJobOpenings(state.world.jobMarket.openings) },
      economy: publicEconomy(state.economy),
    },
  };
}

/** Unused today (§7.10 — no unit before this one wires a rival into resolution); kept so
 *  `SimulationCampaign`'s own future scenario-agent wiring has a real builder to call
 *  rather than reconstructing this shape by hand at every future call site. */
export function projectPublicWorldState(state: SimulationKindState): PublicWorldState {
  return {
    calendar: calendarView(state.calendar),
    locations: publicLocations(state.world.locations),
    jobMarket: { openings: publicJobOpenings(state.world.jobMarket.openings) },
    economy: publicEconomy(state.economy),
  };
}
