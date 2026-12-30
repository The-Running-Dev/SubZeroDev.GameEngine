/**
 * Simulation kind — resolver dispatch (10-simulation-kind.md §5.1, §5.3).
 *
 * Contract: `10-simulation-kind.md` §5.1, §5.3.
 *
 * `ResolverTable` is `Record<Exclude<ActionType, "custom">, ActionResolver>` — a missing
 * resolver is a compile error, not a runtime surprise (§5.1). Most entries are still
 * `stubResolver`, since most `ActionType`s need a content type (`CourseDefinition`,
 * `HousingDefinition`, `ItemDefinition`, …) this unit deliberately doesn't wire. `eat`
 * and `rest` are real (W39/W40) — the two actions that give the player any way to counter
 * `needs` drift (`endOfWeek.ts`). W53 adds the other five real resolvers this kind has:
 * `work`, `work_overtime`, `search_for_work`, `apply_for_job`, `negotiate_job_terms` — the
 * employment slice (10 §5.1, §7.2, §7.9).
 *
 * **`apply(state, outcome)` never receives `ctx` (§5.1's own signature) — a deliberate
 * contract constraint, not an oversight.** `calculate` is the only phase with `ctx.campaign`,
 * so it is also the only phase that can look up a `JobDefinition`. Two of the five new
 * resolvers (`search_for_work`, `apply_for_job`) need `apply` to append a brand-new,
 * content-derived record (`JobOpening`, `JobApplication`) that `apply` alone cannot look up.
 * The fix is not a signature change (forbidden — `04-core.md`'s "no signature drift," and
 * `Kind.previewAction`, W48, calls `calculate` alone precisely because it must never mutate)
 * but the addressing convention `10-simulation-kind.md` §7.1 already establishes for a
 * collection member — `player.relationships.<npcId>.affinity` and friends: `calculate`
 * emits one real `StateChange` per scalar field of the new record, addressed by natural key
 * (`world.jobMarket.openings.<jobId>.postedWeek`, `.contested`, `.positionsAvailable`), and
 * `apply` reconstructs the record by reading those same paths back out of `outcome.changes`.
 * Every field either type declares (`JobOpening`, `JobApplication`) is a scalar
 * (`string`/`number`/`boolean`), so this covers both records completely — no path is
 * invented that doesn't correspond to a real, addressable field.
 *
 * **Hiring, performance and promotion are not here.** `apply_for_job` only ever files a
 * `JobApplication`; resolving it into an `Employment` needs `JobDefinition` content the same
 * way, but on a timescale (`resolvesWeek`) a single action's `apply()` cannot see across —
 * that is `endOfWeek.ts`'s `employment` system, which already receives the full `jobs` list
 * as a plain function parameter and has no `apply()`-style constraint to work around.
 *
 * **W54 adds the four education resolvers**: `enroll_course`, `attend_class`, `study` and
 * `withdraw_course` (§7.3, §6.7). `enroll_course` follows the same natural-key addressing
 * convention as `apply_for_job` — `calculate` emits one `StateChange` per scalar field of the
 * new `CourseEnrollment` (`player.education.enrollments.<courseId>.*`), and `apply`
 * reconstructs it from `outcome.changes`. `attend_class` costs no time of its own:
 * `startOfWeek.ts`'s `time_commit` already reserves a course's `weeklyTimeCost` for every
 * active enrollment regardless of whether the player shows up, so the action's only job is to
 * flip a per-course attendance flag (`player.flags.attendedClass:<courseId>`) that
 * `endOfWeek.ts`'s `education` system reads and clears. `study` is the one discretionary
 * education action that spends real time, incrementing `CourseEnrollment.studyUnits` — again
 * addressed and reconstructed the `apply_for_job` way, since `apply` cannot look up which
 * enrollment a study session targets on its own. `withdraw_course` removes the enrollment
 * outright (§10-simulation-kind.md's "or withdraw and lose the fees" — no refund, and nothing
 * elsewhere in this contract gives a withdrawn course a persisted record).
 *
 * **W55 adds the six remaining money/housing resolvers**: `move_housing`, `pay_bills`,
 * `borrow_money`, `repay_debt`, `deposit_savings`, `invest`. `move_housing` follows
 * `enroll_course`'s addressing convention (a `HousingDefinition` lookup only `calculate`
 * can make, reconstructed in `apply` from `outcome.changes`) since replacing
 * `player.housing` wholesale needs content `apply` alone can't see. The other five need no
 * such indirection — every field they touch (`cashCents`, `debtCents`, `savingsCents`,
 * `HousingState.overdueRentCents`/`missedPayments`/`evictionStage`, and `invest`'s own
 * `FinancialAccount`) is already visible to `apply` via `state` plus one carried number, the
 * same shape `eatResolver`/`restResolver` use. `pay_bills` is `endOfWeek.ts`'s
 * `financeReconcile` in reverse — the only way a player cures arrears that system levies.
 *
 * **W56 adds the last seven**: `shop`, `maintain_item`, `repair_item`, `sell_item`, `travel`,
 * `socialize` and `exercise`. Four follow `enroll_course`'s addressing convention against a
 * natural key this contract already fixes (§6, *Addressing collection members*):
 * `player.inventory.<instanceId>.*` and `player.relationships.<npcId>.*`. `travel` and
 * `exercise` need no indirection — a location's `travelTimeUnits` and a fixed need delta are
 * the only inputs, and both recompute in `apply` from `state` plus the carried numbers.
 *
 * **An item's `ItemDefinition.effects` are attached by `endOfWeek.ts`'s `inventory` system,
 * not by `shop`.** `apply(state, outcome)` has no `ctx` (above), and a `StatusEffect`'s
 * `modifiers` is an *array of objects* — the scalar natural-key convention that carries
 * `JobOpening`/`CourseEnrollment`/`HousingState` through `outcome.changes` cannot address it.
 * The `inventory` system is the one place in the week pipeline holding both the item content
 * and the whole inventory, and §3 already gives it the slot; it therefore owns attachment and
 * detachment alike, so an effect appears the first end-of-week after purchase and lapses the
 * first end-of-week after `condition` reaches zero — one rule in both directions rather than
 * attach-immediately/detach-late.
 *
 * **`maintain_item` and `repair_item` are not the same action.** Maintenance is preventive:
 * it resets `weeksSinceMaintenance`, which is what stops `inventory`'s decay, and restores no
 * lost condition. Repair is corrective: it restores `condition` to full and clears `broken`,
 * and leaves the maintenance clock exactly where it was — a player who repairs without
 * maintaining decays again the very next week. Both read `MaintenanceRule`, and §7.5 declares
 * `maintenanceRules` as a *list* with no selection rule, so the **first listed** rule governs,
 * the same "listed order, first match" convention `advanceEmployment` already applies to
 * `promotionPaths`.
 *
 * **W119 makes every fixed action price the campaign's (§7.14).** The fixed time costs, the
 * `eat`/`rest`/`exercise` need deltas, `socialize`'s gains, `apply_for_job`'s resolve delay,
 * `negotiate_job_terms`'s raise, `study`'s units and `work_on_project`'s progress each resolve
 * per key at the point of use — `campaign.X ?? <the literal used before>` — so a campaign that
 * omits them plays exactly as before. The nine actions free by default go through
 * `pricedByCampaign`, which is transparent at zero and adds the time check, audit cost and
 * spent-time change only when a campaign prices one positive.
 */

import { enrolledThisWeek, uncommittedFlag } from "./startOfWeek.js";
import type { KindContext } from "../../core/kernel/types.js";
import type { StateChange, OutcomeMessage } from "../../core/kernel/reasons.js";
import type { ValidationError, ValidationWarning } from "../../core/validation/types.js";
import type { LocKey } from "../../core/localization/types.js";
import type {
  ActorState,
  CourseEnrollment,
  FinancialAccount,
  HousingState,
  InventoryItem,
  JobApplication,
  NeedKey,
  PlayerState,
  ProjectRuntimeState,
  BusinessRecord,
  RelationshipState,
} from "./actor.js";
import type {
  ItemDefinition,
  MaintenanceRule,
  NPCDefinition,
  Requirement,
} from "./content.js";
import { simulationContent, type SimulationCampaign, type SimulationFixedTimeAction, type SimulationNeedDeltas } from "./campaign.js";
import { evaluateSimulationCondition } from "./conditions.js";
import { raiseChance, raiseStanding } from "./performance.js";
import { borrowingStanding, passed, rollCheck } from "./rules.js";
import { INVESTMENT_ACCOUNT_LABEL_KEY } from "./reasons.js";
import type {
  JobOpening,
  Opportunity,
  PendingEventResponse,
  ScheduledEvent,
  SimulationKindState,
} from "./state.js";
import type { BasisPoints, Cents } from "./state.js";
import type { ActionType, GameAction } from "./plan.js";

export interface ActionValidation {
  valid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];

  calculatedTimeCost?: number;
  calculatedMoneyCostCents?: Cents;
}

export interface ActionOutcome {
  actionId: string;
  success: boolean;

  degree: "critical_failure" | "failure" | "partial" | "success" | "critical";

  reason: string;

  changes: StateChange[];
  generatedEvents: string[];
  generatedOpportunities: string[];
  messages: OutcomeMessage[];
}

export interface ActionResolver {
  canExecute(state: SimulationKindState, action: GameAction, ctx: KindContext): ActionValidation;
  calculate(state: SimulationKindState, action: GameAction, ctx: KindContext): ActionOutcome;
  apply(state: SimulationKindState, outcome: ActionOutcome): SimulationKindState;
}

export type ResolverTable = Record<Exclude<ActionType, "custom">, ActionResolver>;

/** Always valid, always a neutral no-op outcome, never mutates state. `reason:
 *  "check_succeeded"` reuses an existing base reason code (`kernel/reasons.ts`) rather
 *  than inventing an unregistered one for a placeholder that has no real gameplay
 *  meaning yet. */
export const stubResolver: ActionResolver = {
  canExecute: (): ActionValidation => ({ valid: true, errors: [], warnings: [] }),
  calculate: (_state, action): ActionOutcome => ({
    actionId: action.id,
    success: true,
    degree: "success",
    reason: "check_succeeded",
    changes: [],
    generatedEvents: [],
    generatedOpportunities: [],
    messages: [],
  }),
  apply: (state): SimulationKindState => state,
};

function clampNeed(value: number): number {
  return Math.min(100, Math.max(0, value));
}

/** §7.14 (W119) — every fixed action price is the campaign's. A key the campaign omits
 *  resolves here, per key and at the point of use, to exactly the literal its resolver used
 *  before W119; the builder never materializes these. `work`, `travel`, `maintain_item`,
 *  `work_on_project` and `respond_to_event` take their time from content and are absent.
 *  `pay_bills` settles a debt already owed rather than negotiating a new transaction, so it
 *  costs nothing while the four other finance actions — paperwork, not labor — cost one. */
const DEFAULT_ACTION_TIME_COSTS: Readonly<Record<SimulationFixedTimeAction, number>> = {
  search_for_work: 2,
  apply_for_job: 1,
  negotiate_job_terms: 1,
  work_overtime: 4,
  study: 2,
  move_housing: 4,
  borrow_money: 1,
  repay_debt: 1,
  deposit_savings: 1,
  withdraw_savings: 1,
  invest: 1,
  shop: 1,
  repair_item: 2,
  sell_item: 1,
  socialize: 2,
  exercise: 2,
  start_project: 1,
  start_business: 1,
  eat: 0,
  rest: 0,
  enroll_course: 0,
  attend_class: 0,
  withdraw_course: 0,
  pay_bills: 0,
  accept_opportunity: 0,
  decline_opportunity: 0,
  operate_business: 0,
};

export function fixedTimeCost(ctx: KindContext, action: SimulationFixedTimeAction): number {
  return simulationCampaign(ctx).actionTimeCosts?.[action] ?? DEFAULT_ACTION_TIME_COSTS[action];
}

const SPENT_TIME_PATH = "calendar.spentTimeUnits";

function withSpentTime(state: SimulationKindState, outcome: ActionOutcome): SimulationKindState {
  const spent = outcome.changes.find((c) => c.path === SPENT_TIME_PATH)?.value;
  if (typeof spent !== "number") return state;
  return { ...state, calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + spent } };
}

/** §7.14 (W119) — the nine actions free by default can be priced. Priced positive, the
 *  action checks available time last, reports the price as `calculatedTimeCost`, leads its
 *  outcome with the matching spent-time change, and `apply` consumes exactly that outcome
 *  value. At zero — explicit or absent — this wrapper is transparent: each resolver keeps the
 *  validation and audit shape it had, which for `eat`/`rest` means no `calculatedTimeCost`
 *  at all. */
function pricedByCampaign(type: SimulationFixedTimeAction, resolver: ActionResolver): ActionResolver {
  return {
    canExecute: (state, action, ctx): ActionValidation => {
      const validation = resolver.canExecute(state, action, ctx);
      const cost = fixedTimeCost(ctx, type);
      if (!validation.valid || !(cost > 0)) return validation;
      if (availableTimeUnits(state) < cost) return insufficientTimeError();
      return { ...validation, calculatedTimeCost: cost };
    },
    calculate: (state, action, ctx): ActionOutcome => {
      const outcome = resolver.calculate(state, action, ctx);
      const cost = fixedTimeCost(ctx, type);
      if (!(cost > 0)) return outcome;
      return {
        ...outcome,
        changes: [{ path: SPENT_TIME_PATH, op: "increment", value: cost, reason: `action_${type}`, visible: true }, ...outcome.changes],
      };
    },
    apply: (state, outcome): SimulationKindState => withSpentTime(resolver.apply(state, outcome), outcome),
  };
}

/** §7.14 (W119) — signed deltas to base needs, clamped once. Placeholder amounts, the same
 *  caveat as `endOfWeek.ts`'s weekly drift (`TODO.md`'s *Known Open Items*). `rest`'s stress
 *  is a delta, so its relief is negative. */
const DEFAULT_EAT_NEED_DELTAS: SimulationNeedDeltas = { satiety: 25 };
const DEFAULT_REST_NEED_DELTAS: SimulationNeedDeltas = { energy: 20, stress: -5 };
const DEFAULT_EXERCISE_NEED_DELTAS: SimulationNeedDeltas = { energy: -10, happiness: 3, health: 5, satiety: -5, stress: -5 };

/** Per key, never whole-record replacement: a key the campaign supplies wins, any other key
 *  keeps its default. Iterated in sorted key order so the emitted `StateChange` sequence
 *  cannot depend on declaration order (§2's sorted-iteration rule), exactly as `endOfWeek.ts`'s
 *  `needs` drift does — which is also the order every default path already emitted. A changed
 *  need is the only one recorded, and `apply` reads those values back rather than
 *  recomputing them. */
function needChanges(
  state: SimulationKindState,
  supplied: SimulationNeedDeltas | undefined,
  defaults: SimulationNeedDeltas,
  reason: string,
): StateChange[] {
  const keys = new Set([...Object.keys(defaults), ...Object.keys(supplied ?? {})] as NeedKey[]);
  const changes: StateChange[] = [];
  for (const key of [...keys].sort()) {
    const before = state.player.needs[key];
    const after = clampNeed(before + (supplied?.[key] ?? defaults[key] ?? 0));
    if (after === before) continue;
    changes.push({ path: `player.needs.${key}`, op: "set", value: after, previous: before, reason, visible: true });
  }
  return changes;
}

function withNeedChanges(state: SimulationKindState, outcome: ActionOutcome): SimulationKindState {
  const changed = outcome.changes.filter((c) => c.path.startsWith("player.needs."));
  if (changed.length === 0) return state;
  const needs = { ...state.player.needs };
  for (const change of changed) needs[change.path.slice("player.needs.".length) as NeedKey] = change.value as number;
  return { ...state, player: { ...state.player, needs } };
}

/** Real logic — restores `satiety`, clamped to 100. The only resolver the "Stable Life"
 *  vertical slice needs to counter `needs.satiety`'s own weekly drift. */
export const eatResolver: ActionResolver = pricedByCampaign("eat", {
  canExecute: (state, _action, ctx): ActionValidation =>
    gatedElsewhere(state, ctx, "eat") ? wrongLocationError() : { valid: true, errors: [], warnings: [] },
  calculate: (state, action, ctx): ActionOutcome => ({
    actionId: action.id,
    success: true,
    degree: "success",
    reason: "check_succeeded",
    changes: needChanges(state, simulationCampaign(ctx).eatNeedDeltas, DEFAULT_EAT_NEED_DELTAS, "action_eat"),
    generatedEvents: [],
    generatedOpportunities: [],
    messages: [],
  }),
  apply: withNeedChanges,
});

/** Real logic — restores `energy` and relieves `stress`, both clamped. Counters two of the
 *  weekly drift's five rates; same placeholder-numbers caveat as `eatResolver`. */
export const restResolver: ActionResolver = pricedByCampaign("rest", {
  canExecute: (state, _action, ctx): ActionValidation =>
    gatedElsewhere(state, ctx, "rest") ? wrongLocationError() : { valid: true, errors: [], warnings: [] },
  calculate: (state, action, ctx): ActionOutcome => ({
    actionId: action.id,
    success: true,
    degree: "success",
    reason: "check_succeeded",
    changes: needChanges(state, simulationCampaign(ctx).restNeedDeltas, DEFAULT_REST_NEED_DELTAS, "action_rest"),
    generatedEvents: [],
    generatedOpportunities: [],
    messages: [],
  }),
  apply: withNeedChanges,
});

// ---------------------------------------------------------------------------
// W53 — Employment and Income
// ---------------------------------------------------------------------------

/** Weeks between `apply_for_job` and its resolution — deliberately 1, not immediate:
 *  §5.1's `JobApplication.resolvesWeek` exists precisely so hiring happens in
 *  `endOfWeek.ts`'s `employment` system, not inside this resolver's own `apply`. */
const APPLICATION_RESOLVE_WEEKS = 1;
/** Basis points — 5%. Placeholder, the same status every other numeric rule in this kind
 *  not yet balance-tested carries (`TODO.md`'s *Known Open Items*). */
const NEGOTIATE_RAISE_BPS = 500;

function simulationCampaign(ctx: KindContext): SimulationCampaign {
  return simulationContent(ctx.campaign.content);
}

function availableTimeUnits(state: SimulationKindState): number {
  return state.calendar.totalTimeUnits - state.calendar.committedTimeUnits - state.calendar.spentTimeUnits;
}

function locationAllows(state: SimulationKindState, campaign: SimulationCampaign, actionType: ActionType): boolean {
  const location = campaign.locations.find((l) => l.id === state.player.currentLocationId);
  return location !== undefined && location.actionTypes.includes(actionType);
}

function invalid(code: string, messageKey: string): ActionValidation {
  return { valid: false, errors: [{ code, messageKey }], warnings: [] };
}

/** §7.16 — an action the campaign gates is possible only where the location lists it. */
function gatedElsewhere(state: SimulationKindState, ctx: KindContext, type: "eat" | "rest"): boolean {
  const campaign = simulationCampaign(ctx);
  return campaign.locationGatedActions?.includes(type) === true && !locationAllows(state, campaign, type);
}

function wrongLocationError(): ActionValidation {
  return invalid("wrong_location", "simulation.reason.wrong_location");
}

function insufficientTimeError(): ActionValidation {
  return invalid("insufficient_time", "simulation.reason.insufficient_time");
}

function insufficientFundsError(): ActionValidation {
  return invalid("insufficient_funds", "simulation.reason.insufficient_funds");
}

function requirementUnmetError(): ActionValidation {
  return invalid("requirement_unmet", "core.reason.requirement_unmet");
}

function positionFilledError(): ActionValidation {
  return invalid("position_filled", "simulation.reason.position_filled");
}

/** Applies to every resolver below that has no money cost of its own (§10's own callout
 *  in `reasons.ts`: no path here can produce `insufficient_funds` yet). */
const NO_MONEY_COST: Cents = 0;

const SEARCH_FOR_WORK_TIME_PATH = "calendar.spentTimeUnits";

export const searchForWorkResolver: ActionResolver = {
  canExecute: (state, _action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    if (!locationAllows(state, campaign, "search_for_work")) return wrongLocationError();
    const cost = fixedTimeCost(ctx, "search_for_work");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const campaign = simulationCampaign(ctx);
    const existingIds = new Set(state.world.jobMarket.openings.map((o) => o.jobId));
    const newJobs = campaign.jobs.filter((j) => !existingIds.has(j.id));

    const changes: StateChange[] = [
      { path: SEARCH_FOR_WORK_TIME_PATH, op: "increment", value: fixedTimeCost(ctx, "search_for_work"), reason: "action_search_for_work", visible: true },
    ];
    for (const job of newJobs) {
      const base = `world.jobMarket.openings.${job.id}`;
      changes.push({ path: `${base}.postedWeek`, op: "set", value: state.calendar.currentWeek, reason: "action_search_for_work", visible: true });
      changes.push({ path: `${base}.contested`, op: "set", value: job.contested, reason: "action_search_for_work", visible: false });
      if (job.positionsAvailable !== undefined) {
        changes.push({ path: `${base}.positionsAvailable`, op: "set", value: job.positionsAvailable, reason: "action_search_for_work", visible: false });
      }
    }

    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const spentDelta = outcome.changes.find((c) => c.path === SEARCH_FOR_WORK_TIME_PATH)?.value;
    const postedWeekChanges = outcome.changes.filter((c) => c.path.startsWith("world.jobMarket.openings.") && c.path.endsWith(".postedWeek"));

    const newOpenings: JobOpening[] = postedWeekChanges.map((c) => {
      const jobId = c.path.split(".")[3]!;
      const contested = outcome.changes.find((cc) => cc.path === `world.jobMarket.openings.${jobId}.contested`)?.value;
      const positionsAvailable = outcome.changes.find((cc) => cc.path === `world.jobMarket.openings.${jobId}.positionsAvailable`)?.value;
      return {
        jobId,
        contested: contested === true,
        ...(typeof positionsAvailable === "number" ? { positionsAvailable } : {}),
        postedWeek: c.value as number,
      };
    });

    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      world: { ...state.world, jobMarket: { openings: [...state.world.jobMarket.openings, ...newOpenings] } },
    };
  },
};

const APPLY_FOR_JOB_TIME_PATH = "calendar.spentTimeUnits";

/** `apply_for_job` is the one resolver a rival's shipped `AgentStrategy` actually invokes
 *  (`agentStrategies.ts`) — actor-addressed by `action.actorId` rather than hardcoded to
 *  `"player"`, which is what makes W101.5 ("the player and rivals use the same `ActorState`
 *  mechanics and the same action resolvers") hold for this resolver structurally, not just
 *  for the player's own plan. `"player"` resolves to `state.player`; anything else looks up
 *  `state.world.agents` by `id`. Every other resolver in this file still hardcodes
 *  `"player."` — generalizing them is out of this slice's `Touches` (`design/30-slices.md`
 *  W101) since only this one is exercised by a rival today. */
function actorOf(state: SimulationKindState, actorId: string): ActorState {
  if (actorId === "player") return state.player;
  const agent = state.world.agents.find((a) => a.id === actorId);
  if (!agent) throw new Error(`simulation resolvers: unknown actorId "${actorId}"`);
  return agent.actor;
}

function withActor(state: SimulationKindState, actorId: string, actor: ActorState): SimulationKindState {
  if (actorId === "player") return { ...state, player: actor as PlayerState };
  return {
    ...state,
    world: {
      ...state.world,
      agents: state.world.agents.map((a) => (a.id === actorId ? { ...a, actor } : a)),
    },
  };
}

/** The natural-key addressing prefix for `actorId`'s own state (§7.1's convention, extended
 *  to a rival) — `"player"` or `world.agents.<agentId>.actor`. */
function actorAddressPrefix(actorId: string): string {
  return actorId === "player" ? "player" : `world.agents.${actorId}.actor`;
}

/** §7.18 — how many of the other actors the predicate holds for. Under `rivalRules: "full"`
 *  only; `state.world.agents` is everyone but the actor seated at `state.player`. */
function heldByOthers(state: SimulationKindState, campaign: SimulationCampaign, holds: (actor: ActorState) => boolean): number {
  return campaign.rivalRules === "full" ? state.world.agents.filter((a) => holds(a.actor)).length : 0;
}

export function positionFilled(state: SimulationKindState, campaign: SimulationCampaign, jobId: string): boolean {
  const positions = campaign.jobs.find((j) => j.id === jobId)?.positionsAvailable;
  return positions !== undefined && heldByOthers(state, campaign, (a) => a.career.currentEmployment?.jobId === jobId) >= positions;
}

export const applyForJobResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    const jobId = action.targetId;
    const job = jobId === undefined ? undefined : campaign.jobs.find((j) => j.id === jobId);
    if (!job) return invalid("unknown_action", "core.reason.unknown_action");
    const actor = actorOf(state, action.actorId);
    const location = campaign.locations.find((l) => l.id === actor.currentLocationId);
    if (!location || !location.actionTypes.includes("apply_for_job")) return wrongLocationError();
    const opening = state.world.jobMarket.openings.find((o) => o.jobId === job.id);
    if (!opening) return requirementUnmetError();
    if (positionFilled(state, campaign, job.id)) return positionFilledError();
    if (actor.career.pendingApplications.some((a) => a.jobId === job.id)) return requirementUnmetError();
    if (campaign.employmentRules?.allowJobChange === true && actor.career.currentEmployment?.jobId === job.id) return requirementUnmetError();
    for (const requirement of job.requirements) {
      if (!evaluateSimulationCondition(requirement.condition, state)) {
        return invalid(requirement.failureCode, requirement.messageKey);
      }
    }
    const cost = fixedTimeCost(ctx, "apply_for_job");
    if (action.actorId === "player" && availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const campaign = simulationCampaign(ctx);
    const job = campaign.jobs.find((j) => j.id === action.targetId)!;
    const base = `${actorAddressPrefix(action.actorId)}.career.pendingApplications.${job.id}`;

    const changes: StateChange[] = [
      ...(action.actorId === "player"
        ? [{ path: APPLY_FOR_JOB_TIME_PATH, op: "increment" as const, value: fixedTimeCost(ctx, "apply_for_job"), reason: "action_apply_for_job", visible: true }]
        : []),
      { path: `${base}.resolvesWeek`, op: "set", value: state.calendar.currentWeek + (campaign.applicationResolveWeeks ?? APPLICATION_RESOLVE_WEEKS), reason: "action_apply_for_job", visible: true },
      { path: `${base}.contested`, op: "set", value: job.contested, reason: "action_apply_for_job", visible: false },
    ];

    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const marker = ".career.pendingApplications.";
    const resolvesChange = outcome.changes.find((c) => c.path.includes(marker) && c.path.endsWith(".resolvesWeek"));
    if (!resolvesChange) return state;

    const markerIndex = resolvesChange.path.indexOf(marker);
    const prefix = resolvesChange.path.slice(0, markerIndex);
    const jobId = resolvesChange.path.slice(markerIndex + marker.length, -".resolvesWeek".length);
    const actorId = prefix === "player" ? "player" : prefix.slice("world.agents.".length, -".actor".length);

    const base = `${prefix}${marker}${jobId}`;
    const contested = outcome.changes.find((c) => c.path === `${base}.contested`)?.value;
    const spentDelta = outcome.changes.find((c) => c.path === APPLY_FOR_JOB_TIME_PATH)?.value;

    const application: JobApplication = {
      jobId,
      submittedWeek: state.calendar.currentWeek,
      resolvesWeek: resolvesChange.value as number,
      contested: contested === true,
      outcome: "pending",
    };

    const actor = actorOf(state, actorId);
    const nextState = withActor(state, actorId, {
      ...actor,
      career: { ...actor.career, pendingApplications: [...actor.career.pendingApplications, application] },
    });

    return {
      ...nextState,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
    };
  },
};

/** Shared by `work`/`work_overtime`/`negotiate_job_terms` — all three require an active
 *  job (`requirement_unmet` otherwise; §10 names no more specific code for "not employed"). */
function requireEmployment(state: SimulationKindState): ActionValidation | undefined {
  return state.player.career.currentEmployment === undefined ? requirementUnmetError() : undefined;
}

/** Under `commitsTime` the week's hours are already committed, and `work` only records that
 *  the player turned up. */
export function workTimeCost(state: SimulationKindState, campaign: SimulationCampaign): number {
  if (campaign.employmentRules?.commitsTime === true) return 0;
  return campaign.jobs.find((j) => j.id === state.player.career.currentEmployment?.jobId)?.schedule.weeklyTimeCost ?? 0;
}

const notCommitted = (): ActionValidation => invalid("time_not_committed", "simulation.reason.time_not_committed");

export const workResolver: ActionResolver = {
  canExecute: (state, _action, ctx): ActionValidation => {
    const employmentError = requireEmployment(state);
    if (employmentError) return employmentError;
    const campaign = simulationCampaign(ctx);
    if (!locationAllows(state, campaign, "work")) return wrongLocationError();
    if (state.player.flags[uncommittedFlag("job")] === true) return notCommitted();
    const commits = campaign.employmentRules?.commitsTime === true;
    if (commits && state.player.flags["workedThisWeek"] === true) return invalid("already_worked", "simulation.reason.already_worked");
    const cost = workTimeCost(state, campaign);
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const campaign = simulationCampaign(ctx);
    const cost = workTimeCost(state, campaign);
    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: cost, reason: "action_work", visible: true },
      { path: "player.flags.workedThisWeek", op: "set", value: true, previous: state.player.flags["workedThisWeek"] ?? false, reason: "action_work", visible: true },
    ];
    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      player: { ...state.player, flags: { ...state.player.flags, workedThisWeek: true } },
    };
  },
};

export const workOvertimeResolver: ActionResolver = {
  canExecute: (state, _action, ctx): ActionValidation => {
    const employmentError = requireEmployment(state);
    if (employmentError) return employmentError;
    const campaign = simulationCampaign(ctx);
    if (!locationAllows(state, campaign, "work_overtime")) return wrongLocationError();
    if (state.player.flags[uncommittedFlag("job")] === true) return notCommitted();
    const cost = fixedTimeCost(ctx, "work_overtime");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "work_overtime"), reason: "action_work_overtime", visible: true },
      { path: "player.flags.workedOvertimeThisWeek", op: "set", value: true, previous: state.player.flags["workedOvertimeThisWeek"] ?? false, reason: "action_work_overtime", visible: true },
    ];
    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      player: { ...state.player, flags: { ...state.player.flags, workedOvertimeThisWeek: true } },
    };
  },
};

const RAISE_REQUESTED = "player.career.raiseRequestedWeek";

/** The one resolver in this kind that draws randomness (§13; a substream test proves it
 *  doesn't shift any other resolver's draws). The chance of a successful negotiation is the
 *  player's `charisma` attribute read as a percent — a placeholder formula, the same status
 *  every other unbalanced numeric rule in this kind already carries. `apply` never needs
 *  `ctx`: unlike `search_for_work`/`apply_for_job`, the raise is a percentage of the
 *  *existing* `Employment.weeklyPayCents`, already in `state`, so it recomputes without any
 *  content lookup. */
export const negotiateJobTermsResolver: ActionResolver = {
  canExecute: (state, _action, ctx): ActionValidation => {
    const employmentError = requireEmployment(state);
    if (employmentError) return employmentError;
    const campaign = simulationCampaign(ctx);
    if (!locationAllows(state, campaign, "negotiate_job_terms")) return wrongLocationError();
    const raise = raiseStanding(state.player.career, state.calendar.currentWeek, campaign);
    if (raise && raise.nextRequestWeek > state.calendar.currentWeek) return invalid("raise_too_soon", "simulation.reason.raise_too_soon");
    if (raise && raise.weeklyPayCents >= raise.ceilingWeeklyPayCents) return invalid("raise_ceiling_reached", "simulation.reason.raise_ceiling_reached");
    if (raise?.raiseCents === 0) return invalid("raise_too_small", "simulation.reason.raise_too_small");
    const cost = fixedTimeCost(ctx, "negotiate_job_terms");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const campaign = simulationCampaign(ctx);
    const { raises } = campaign;
    const week = state.calendar.currentWeek;
    // §7.20 — one request a week at most, so the week names the roll and replanning cannot change it.
    const succeeded = raises
      ? ctx.derive({ kind: "system", system: "simulation.raise", seq: week }).nextPercent() <= raiseChance(state, raises)
      : ctx.derive({ kind: "system", system: `simulation.negotiate.${action.id}`, seq: 0 }).nextPercent() < state.player.attributes.charisma;

    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "negotiate_job_terms"), reason: "action_negotiate_job_terms", visible: true },
      ...(raises ? [{
        path: RAISE_REQUESTED, op: "set" as const, value: week,
        ...(state.player.career.raiseRequestedWeek !== undefined ? { previous: state.player.career.raiseRequestedWeek } : {}),
        reason: "raise_requested", visible: true,
      }] : []),
    ];
    if (succeeded) {
      const employment = state.player.career.currentEmployment!;
      const bps = campaign.negotiateRaiseBasisPoints ?? NEGOTIATE_RAISE_BPS;
      const raise = raiseStanding(state.player.career, week, campaign)?.raiseCents ?? Math.round(employment.weeklyPayCents * bps / 10_000);
      changes.push({
        path: "player.career.currentEmployment.weeklyPayCents", op: "increment", value: raise,
        previous: employment.weeklyPayCents, reason: "action_negotiate_job_terms", visible: true,
      });
    }

    return {
      actionId: action.id,
      success: succeeded,
      degree: succeeded ? "success" : "failure",
      reason: succeeded ? "check_succeeded" : "check_failed",
      changes, generatedEvents: [], generatedOpportunities: [],
      messages: raises && !succeeded ? [{ key: "simulation.reason.raise_refused", visible: true }] : [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const raise = outcome.changes.find((c) => c.path === "player.career.currentEmployment.weeklyPayCents")?.value;
    const asked = outcome.changes.find((c) => c.path === RAISE_REQUESTED)?.value;
    const employment = state.player.career.currentEmployment;
    const raised = employment && typeof raise === "number"
      ? { ...employment, weeklyPayCents: employment.weeklyPayCents + raise }
      : undefined;
    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      player: { ...state.player, career: { ...state.player.career, ...(raised ? { currentEmployment: raised } : {}), ...(typeof asked === "number" ? { raiseRequestedWeek: asked } : {}) } },
    };
  },
};

// ---------------------------------------------------------------------------
// W54 — Education and Skills
// ---------------------------------------------------------------------------

export const STUDY_UNITS_PER_SESSION = 1;

function attendanceFlagKey(courseId: string): string {
  return `attendedClass:${courseId}`;
}

/** Shared by `attend_class`/`study`/`withdraw_course` — all three need an existing *active*
 *  enrollment in the targeted course; §10 names no more specific code for "not enrolled." */
function activeEnrollment(state: SimulationKindState, courseId: string | undefined): CourseEnrollment | undefined {
  if (courseId === undefined) return undefined;
  return state.player.education.enrollments.find((e) => e.courseId === courseId && e.status === "active");
}

export const enrollCourseResolver: ActionResolver = pricedByCampaign("enroll_course", {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    const courseId = action.targetId;
    const course = courseId === undefined ? undefined : campaign.courses.find((c) => c.id === courseId);
    if (!course) return invalid("unknown_action", "core.reason.unknown_action");
    if (!locationAllows(state, campaign, "enroll_course")) return wrongLocationError();
    if (activeEnrollment(state, course.id)) return requirementUnmetError();
    if (course.seatsAvailable !== undefined && heldByOthers(state, campaign, (a) =>
      a.education.enrollments.some((e) => e.courseId === course.id && e.status === "active")) >= course.seatsAvailable) return positionFilledError();
    for (const requirement of course.requirements) {
      if (!evaluateSimulationCondition(requirement.condition, state)) {
        return invalid(requirement.failureCode, requirement.messageKey);
      }
    }
    if (state.player.finances.cashCents < course.tuitionCents) return insufficientFundsError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: 0, calculatedMoneyCostCents: course.tuitionCents };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const campaign = simulationCampaign(ctx);
    const course = campaign.courses.find((c) => c.id === action.targetId)!;
    const base = `player.education.enrollments.${course.id}`;
    const cashBefore = state.player.finances.cashCents;
    const priorFailed = state.player.education.enrollments.find((e) => e.courseId === course.id && e.status === "failed");
    const retainedProgress = priorFailed?.retainedProgress ?? 0;

    const changes: StateChange[] = [
      { path: "player.finances.cashCents", op: "decrement", value: course.tuitionCents, previous: cashBefore, reason: "action_enroll_course", visible: true },
      { path: `${base}.startedWeek`, op: "set", value: state.calendar.currentWeek, reason: "action_enroll_course", visible: true },
      { path: `${base}.weeksCompleted`, op: "set", value: 0, reason: "action_enroll_course", visible: false },
      { path: `${base}.attendedUnits`, op: "set", value: 0, reason: "action_enroll_course", visible: false },
      { path: `${base}.studyUnits`, op: "set", value: 0, reason: "action_enroll_course", visible: false },
      { path: `${base}.missedSessions`, op: "set", value: 0, reason: "action_enroll_course", visible: false },
      { path: `${base}.tuitionPaidCents`, op: "set", value: course.tuitionCents, reason: "action_enroll_course", visible: true },
      { path: `${base}.tuitionOutstandingCents`, op: "set", value: 0, reason: "action_enroll_course", visible: false },
      { path: `${base}.retainedProgress`, op: "set", value: retainedProgress, reason: "action_enroll_course", visible: false },
      { path: `${base}.status`, op: "set", value: "active", reason: "action_enroll_course", visible: true },
    ];

    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const startedWeekChange = outcome.changes.find((c) => c.path.startsWith("player.education.enrollments.") && c.path.endsWith(".startedWeek"));
    if (!startedWeekChange) return state;
    const courseId = startedWeekChange.path.split(".")[3]!;
    const field = (name: string): unknown => outcome.changes.find((c) => c.path === `player.education.enrollments.${courseId}.${name}`)?.value;
    const tuitionPaid = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;

    const enrollment: CourseEnrollment = {
      courseId,
      startedWeek: startedWeekChange.value as number,
      weeksCompleted: field("weeksCompleted") as number,
      attendedUnits: field("attendedUnits") as number,
      studyUnits: field("studyUnits") as number,
      missedSessions: field("missedSessions") as number,
      tuitionPaidCents: field("tuitionPaidCents") as Cents,
      tuitionOutstandingCents: field("tuitionOutstandingCents") as Cents,
      retainedProgress: field("retainedProgress") as number,
      status: "active",
    };

    return {
      ...state,
      player: {
        ...state.player,
        finances: { ...state.player.finances, cashCents: state.player.finances.cashCents - (typeof tuitionPaid === "number" ? tuitionPaid : 0) },
        education: { ...state.player.education, enrollments: [...state.player.education.enrollments, enrollment] },
      },
    };
  },
});

export const attendClassResolver: ActionResolver = pricedByCampaign("attend_class", {
  canExecute: (state, action, ctx): ActionValidation => {
    if (!activeEnrollment(state, action.targetId)) return requirementUnmetError();
    const campaign = simulationCampaign(ctx);
    if (!locationAllows(state, campaign, "attend_class")) return wrongLocationError();
    if (enrolledThisWeek(state, activeEnrollment(state, action.targetId)!, campaign)
      || state.player.flags[uncommittedFlag(`course:${action.targetId}`)] === true) return notCommitted();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: 0, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action): ActionOutcome => {
    const courseId = action.targetId!;
    const flagKey = attendanceFlagKey(courseId);
    const changes: StateChange[] = [
      { path: `player.flags.${flagKey}`, op: "set", value: true, previous: state.player.flags[flagKey] ?? false, reason: "action_attend_class", visible: true },
    ];
    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const change = outcome.changes.find((c) => c.path.startsWith("player.flags.attendedClass:"));
    if (!change) return state;
    const flagKey = change.path.slice("player.flags.".length);
    return { ...state, player: { ...state.player, flags: { ...state.player.flags, [flagKey]: true } } };
  },
});

export const studyResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    if (!activeEnrollment(state, action.targetId)) return requirementUnmetError();
    const campaign = simulationCampaign(ctx);
    if (!locationAllows(state, campaign, "study")) return wrongLocationError();
    if (enrolledThisWeek(state, activeEnrollment(state, action.targetId)!, campaign)
      || state.player.flags[uncommittedFlag(`course:${action.targetId}`)] === true) return notCommitted();
    const cost = fixedTimeCost(ctx, "study");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const courseId = action.targetId!;
    const enrollment = activeEnrollment(state, courseId)!;
    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "study"), reason: "action_study", visible: true },
      {
        path: `player.education.enrollments.${courseId}.studyUnits`, op: "increment", value: simulationCampaign(ctx).studyUnitsPerSession ?? STUDY_UNITS_PER_SESSION,
        previous: enrollment.studyUnits, reason: "action_study", visible: true,
      },
    ];
    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const studyChange = outcome.changes.find((c) => c.path.startsWith("player.education.enrollments.") && c.path.endsWith(".studyUnits"));
    if (!studyChange) {
      return { ...state, calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) } };
    }
    const courseId = studyChange.path.split(".")[3]!;
    const enrollments = state.player.education.enrollments.map((e) =>
      e.courseId === courseId && e.status === "active" ? { ...e, studyUnits: e.studyUnits + (studyChange.value as number) } : e);
    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      player: { ...state.player, education: { ...state.player.education, enrollments } },
    };
  },
};

export const withdrawCourseResolver: ActionResolver = pricedByCampaign("withdraw_course", {
  canExecute: (state, action, ctx): ActionValidation => {
    if (!activeEnrollment(state, action.targetId)) return requirementUnmetError();
    const campaign = simulationCampaign(ctx);
    if (!locationAllows(state, campaign, "withdraw_course")) return wrongLocationError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: 0, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action): ActionOutcome => {
    const courseId = action.targetId!;
    const changes: StateChange[] = [
      { path: `player.education.enrollments.${courseId}.status`, op: "set", value: "withdrawn", previous: "active", reason: "action_withdraw_course", visible: true },
    ];
    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const change = outcome.changes.find((c) => c.path.startsWith("player.education.enrollments.") && c.path.endsWith(".status"));
    if (!change) return state;
    const courseId = change.path.split(".")[3]!;
    const enrollments = state.player.education.enrollments.filter((e) => !(e.courseId === courseId && e.status === "active"));
    const flagKey = `attendedClass:${courseId}`;
    const flags = flagKey in state.player.flags ? { ...state.player.flags, [flagKey]: false } : state.player.flags;
    return { ...state, player: { ...state.player, flags, education: { ...state.player.education, enrollments } } };
  },
});

// ---------------------------------------------------------------------------
// W55 — Housing, Debt, and Reconciliation
// ---------------------------------------------------------------------------

export function totalMoveCost(def: { upfrontCostCents: Cents; depositCents?: Cents }): Cents {
  return def.upfrontCostCents + (def.depositCents ?? 0);
}

/** Shared by `borrow_money`/`repay_debt`/`deposit_savings`/`invest` — none has a content
 *  type to size itself against (unlike `enroll_course`'s `tuitionCents` or `move_housing`'s
 *  `HousingDefinition`), so the amount is the one genuinely free-form number this kind's
 *  action model carries: a positive integer `Cents` the player chose, not an engine-derived
 *  cost (§4's own rule is about costs, not about data an action operates on — the same
 *  distinction that already lets `plan.remove`'s `index` be free-form). `isSafeInteger`,
 *  not `isInteger` — `isInteger` accepts magnitudes like `Number.MAX_VALUE` that overflow
 *  `canonicalStringify` (W55.4) the moment they're added to an existing balance. */
function amountCentsParam(action: GameAction): Cents | undefined {
  const raw = action.parameters["amountCents"];
  return typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0 ? raw : undefined;
}

/** Guards every resolver above that adds a player-chosen `amountCents` onto an existing
 *  balance: `amountCentsParam` alone only bounds the input, not the sum. A resulting balance
 *  that would fall outside the safe integer range is rejected the same way a malformed
 *  amount is — `requirement_unmet`, not a silent overflow into a value `canonicalStringify`
 *  (W55.4) cannot serialize. */
function wouldOverflow(...resultingBalances: readonly number[]): boolean {
  return resultingBalances.some((balance) => !Number.isSafeInteger(balance));
}

/** `move_housing` to a home the player cannot afford (§10-simulation-kind.md's own
 *  `HousingDefinition.upfrontCostCents`/`depositCents`) is rejected `insufficient_funds`
 *  and leaves `player.housing` untouched — `canExecute` never reaches `calculate`. Moving
 *  while `HousingState.overdueRentCents` is nonzero is rejected the same way: `pay_bills`
 *  (below) is this kind's only cure for arrears, and letting a move erase them for free
 *  would make it a second one, silently discarding the eviction ladder's progress along
 *  with the debt. Once arrears are clear (by construction, `missedPayments`/`evictionStage`
 *  are already `0`/`"none"` too — both are always reset alongside `overdueRentCents`),
 *  moving in resets the new home's own arrears ledger to zero: a fresh lease has no history
 *  with the old landlord's eviction ladder (`endOfWeek.ts`'s `financeReconcile`). */
export const moveHousingResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    const housingId = action.targetId;
    const def = housingId === undefined ? undefined : campaign.housing.find((h) => h.id === housingId);
    if (!def) return invalid("unknown_action", "core.reason.unknown_action");
    if (!locationAllows(state, campaign, "move_housing")) return wrongLocationError();
    if (def.id === state.player.housing.definitionId) return requirementUnmetError();
    if (def.unitsAvailable !== undefined && heldByOthers(state, campaign, (a) => a.housing.definitionId === def.id) >= def.unitsAvailable) return positionFilledError();
    if (state.player.housing.overdueRentCents > 0) return requirementUnmetError();
    for (const requirement of def.requirements) {
      if (!evaluateSimulationCondition(requirement.condition, state)) {
        return invalid(requirement.failureCode, requirement.messageKey);
      }
    }
    const cost = totalMoveCost(def);
    if (state.player.finances.cashCents < cost) return insufficientFundsError();
    const timeCost = fixedTimeCost(ctx, "move_housing");
    if (availableTimeUnits(state) < timeCost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: timeCost, calculatedMoneyCostCents: cost };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const campaign = simulationCampaign(ctx);
    const def = campaign.housing.find((h) => h.id === action.targetId)!;
    const cost = totalMoveCost(def);
    const cashBefore = state.player.finances.cashCents;
    const week = state.calendar.currentWeek;

    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "move_housing"), reason: "action_move_housing", visible: true },
      { path: "player.finances.cashCents", op: "decrement", value: cost, previous: cashBefore, reason: "action_move_housing", visible: true },
      { path: "player.housing.definitionId", op: "set", value: def.id, previous: state.player.housing.definitionId, reason: "action_move_housing", visible: true },
      { path: "player.housing.movedInWeek", op: "set", value: week, reason: "action_move_housing", visible: true },
      { path: "player.housing.ownership", op: "set", value: "renting", reason: "action_move_housing", visible: true },
      { path: "player.housing.damage", op: "set", value: 0, reason: "action_move_housing", visible: false },
      { path: "player.housing.weeklyCostCents", op: "set", value: def.weeklyCostCents, reason: "action_move_housing", visible: true },
      { path: "player.housing.utilitiesCents", op: "set", value: def.utilitiesCents ?? 0, reason: "action_move_housing", visible: true },
      { path: "player.housing.transportCents", op: "set", value: def.transportCents ?? 0, reason: "action_move_housing", visible: true },
      { path: "player.housing.depositPaidCents", op: "set", value: def.depositCents ?? 0, reason: "action_move_housing", visible: false },
      { path: "player.housing.rentDueWeek", op: "set", value: week, reason: "action_move_housing", visible: false },
      { path: "player.housing.overdueRentCents", op: "set", value: 0, reason: "action_move_housing", visible: false },
      { path: "player.housing.missedPayments", op: "set", value: 0, reason: "action_move_housing", visible: false },
      { path: "player.housing.evictionStage", op: "set", value: "none", reason: "action_move_housing", visible: false },
    ];

    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const field = (name: string): unknown => outcome.changes.find((c) => c.path === `player.housing.${name}`)?.value;
    const definitionId = field("definitionId");
    if (typeof definitionId !== "string") return state;
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const cost = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;

    const housing: HousingState = {
      definitionId,
      movedInWeek: field("movedInWeek") as number,
      ownership: field("ownership") as HousingState["ownership"],
      damage: field("damage") as number,
      weeklyCostCents: field("weeklyCostCents") as Cents,
      utilitiesCents: field("utilitiesCents") as Cents,
      transportCents: field("transportCents") as Cents,
      depositPaidCents: field("depositPaidCents") as Cents,
      rentDueWeek: field("rentDueWeek") as number,
      overdueRentCents: field("overdueRentCents") as Cents,
      missedPayments: field("missedPayments") as number,
      evictionStage: field("evictionStage") as HousingState["evictionStage"],
    };

    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      player: {
        ...state.player,
        finances: { ...state.player.finances, cashCents: state.player.finances.cashCents - (typeof cost === "number" ? cost : 0) },
        housing,
      },
    };
  },
};

/** Settles `HousingState.overdueRentCents` in full — the only cure for arrears
 *  `endOfWeek.ts`'s `financeReconcile` levies, all-or-nothing the same way `enroll_course`'s
 *  tuition is: no partial payment, since `HousingState` has no field to carry one. Nothing
 *  to pay (`overdueRentCents === 0`) is `requirement_unmet`, not a silent no-op success —
 *  the same "nothing to act on" reading `activeEnrollment`'s callers already give that
 *  code. */
export const payBillsResolver: ActionResolver = pricedByCampaign("pay_bills", {
  canExecute: (state, _action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    if (!locationAllows(state, campaign, "pay_bills")) return wrongLocationError();
    const owed = state.player.housing.overdueRentCents;
    if (owed === 0) return requirementUnmetError();
    if (state.player.finances.cashCents < owed) return insufficientFundsError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: 0, calculatedMoneyCostCents: owed };
  },
  calculate: (state, action): ActionOutcome => {
    const owed = state.player.housing.overdueRentCents;
    const cashBefore = state.player.finances.cashCents;
    const changes: StateChange[] = [
      { path: "player.finances.cashCents", op: "decrement", value: owed, previous: cashBefore, reason: "action_pay_bills", visible: true },
      { path: "player.housing.overdueRentCents", op: "set", value: 0, previous: owed, reason: "action_pay_bills", visible: true },
      { path: "player.housing.missedPayments", op: "set", value: 0, previous: state.player.housing.missedPayments, reason: "action_pay_bills", visible: true },
      { path: "player.housing.evictionStage", op: "set", value: "none", previous: state.player.housing.evictionStage, reason: "action_pay_bills", visible: true },
    ];
    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const paid = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;
    if (typeof paid !== "number") return state;
    return {
      ...state,
      player: {
        ...state.player,
        finances: { ...state.player.finances, cashCents: state.player.finances.cashCents - paid },
        housing: { ...state.player.housing, overdueRentCents: 0, missedPayments: 0, evictionStage: "none" },
      },
    };
  },
});

export const borrowMoneyResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    if (!locationAllows(state, campaign, "borrow_money")) return wrongLocationError();
    const amount = amountCentsParam(action);
    if (amount === undefined) return requirementUnmetError();
    if (wouldOverflow(state.player.finances.cashCents + amount, state.player.finances.debtCents + amount)) return requirementUnmetError();
    const standing = borrowingStanding(state.player.finances, campaign.borrowing);
    if (standing !== undefined && amount > standing.availableCents) return invalid("credit_limit_reached", "simulation.reason.credit_limit_reached");
    const cost = fixedTimeCost(ctx, "borrow_money");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const amount = amountCentsParam(action)!;
    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "borrow_money"), reason: "action_borrow_money", visible: true },
      { path: "player.finances.cashCents", op: "increment", value: amount, previous: state.player.finances.cashCents, reason: "action_borrow_money", visible: true },
      { path: "player.finances.debtCents", op: "increment", value: amount, previous: state.player.finances.debtCents, reason: "action_borrow_money", visible: true },
    ];
    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const amount = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;
    const next = {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
    };
    if (typeof amount !== "number") return next;
    return {
      ...next,
      player: { ...next.player, finances: { ...next.player.finances, cashCents: next.player.finances.cashCents + amount, debtCents: next.player.finances.debtCents + amount } },
    };
  },
};

export const repayDebtResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    if (!locationAllows(state, campaign, "repay_debt")) return wrongLocationError();
    const amount = amountCentsParam(action);
    if (amount === undefined) return requirementUnmetError();
    if (amount > state.player.finances.debtCents) return requirementUnmetError();
    if (state.player.finances.cashCents < amount) return insufficientFundsError();
    const cost = fixedTimeCost(ctx, "repay_debt");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: amount };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const amount = amountCentsParam(action)!;
    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "repay_debt"), reason: "action_repay_debt", visible: true },
      { path: "player.finances.cashCents", op: "decrement", value: amount, previous: state.player.finances.cashCents, reason: "action_repay_debt", visible: true },
      { path: "player.finances.debtCents", op: "decrement", value: amount, previous: state.player.finances.debtCents, reason: "action_repay_debt", visible: true },
    ];
    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const amount = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;
    const next = {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
    };
    if (typeof amount !== "number") return next;
    return {
      ...next,
      player: { ...next.player, finances: { ...next.player.finances, cashCents: next.player.finances.cashCents - amount, debtCents: next.player.finances.debtCents - amount } },
    };
  },
};

export const depositSavingsResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    if (!locationAllows(state, campaign, "deposit_savings")) return wrongLocationError();
    const amount = amountCentsParam(action);
    if (amount === undefined) return requirementUnmetError();
    if (wouldOverflow(state.player.finances.savingsCents + amount)) return requirementUnmetError();
    if (state.player.finances.cashCents < amount) return insufficientFundsError();
    const cost = fixedTimeCost(ctx, "deposit_savings");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: amount };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const amount = amountCentsParam(action)!;
    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "deposit_savings"), reason: "action_deposit_savings", visible: true },
      { path: "player.finances.cashCents", op: "decrement", value: amount, previous: state.player.finances.cashCents, reason: "action_deposit_savings", visible: true },
      { path: "player.finances.savingsCents", op: "increment", value: amount, previous: state.player.finances.savingsCents, reason: "action_deposit_savings", visible: true },
    ];
    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const amount = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;
    const next = {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
    };
    if (typeof amount !== "number") return next;
    return {
      ...next,
      player: { ...next.player, finances: { ...next.player.finances, cashCents: next.player.finances.cashCents - amount, savingsCents: next.player.finances.savingsCents + amount } },
    };
  },
};

/** §7.19 — the way back out. Nothing but this and `deposit_savings` moves savings. */
export const withdrawSavingsResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    if (!locationAllows(state, campaign, "withdraw_savings")) return wrongLocationError();
    const amount = amountCentsParam(action);
    if (amount === undefined) return requirementUnmetError();
    if (wouldOverflow(state.player.finances.cashCents + amount)) return requirementUnmetError();
    if (state.player.finances.savingsCents < amount) return invalid("insufficient_savings", "simulation.reason.insufficient_savings");
    const cost = fixedTimeCost(ctx, "withdraw_savings");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const amount = amountCentsParam(action)!;
    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "withdraw_savings"), reason: "action_withdraw_savings", visible: true },
      { path: "player.finances.cashCents", op: "increment", value: amount, previous: state.player.finances.cashCents, reason: "action_withdraw_savings", visible: true },
      { path: "player.finances.savingsCents", op: "decrement", value: amount, previous: state.player.finances.savingsCents, reason: "action_withdraw_savings", visible: true },
    ];
    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const amount = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;
    const next = {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
    };
    if (typeof amount !== "number") return next;
    return {
      ...next,
      player: { ...next.player, finances: { ...next.player.finances, cashCents: next.player.finances.cashCents + amount, savingsCents: next.player.finances.savingsCents - amount } },
    };
  },
};

export const INVESTMENT_ACCOUNT_ID = "investment-primary";
/** Placeholder — no market-rate content type exists yet for a real return (`TODO.md`'s
 *  *Known Open Items*). */
const INVESTMENT_INTEREST_RATE: BasisPoints = 0;

/** The one money-movement resolver that needs a `FinancialAccount` rather than a scalar
 *  `FinancialState` field — `savingsCents`/`debtCents` are named fields `deposit_savings`/
 *  `repay_debt` (above) write directly; nothing analogous exists for an investment, so this
 *  is what `accounts` (§6.4) exists for. `apply` never needs `ctx`: every field the account
 *  carries is either a fixed constant or already derivable from `state`/`outcome.changes`,
 *  so unlike `move_housing` there is no content lookup to route around. */
export const investResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    if (!locationAllows(state, campaign, "invest")) return wrongLocationError();
    const amount = amountCentsParam(action);
    if (amount === undefined) return requirementUnmetError();
    const existingBalance = state.player.finances.accounts.find((a) => a.id === INVESTMENT_ACCOUNT_ID)?.balanceCents ?? 0;
    if (wouldOverflow(existingBalance + amount)) return requirementUnmetError();
    if (state.player.finances.cashCents < amount) return insufficientFundsError();
    const cost = fixedTimeCost(ctx, "invest");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: amount };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const amount = amountCentsParam(action)!;
    const existing = state.player.finances.accounts.find((a) => a.id === INVESTMENT_ACCOUNT_ID);
    const balanceBefore = existing?.balanceCents ?? 0;
    const openedWeek = existing?.openedWeek ?? state.calendar.currentWeek;
    const accountPath = (field: string): string => `player.finances.accounts.${INVESTMENT_ACCOUNT_ID}.${field}`;
    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "invest"), reason: "action_invest", visible: true },
      { path: "player.finances.cashCents", op: "decrement", value: amount, previous: state.player.finances.cashCents, reason: "action_invest", visible: true },
      { path: accountPath("kind"), op: "set", value: "investment", reason: "action_invest", visible: false },
      { path: accountPath("label"), op: "set", value: INVESTMENT_ACCOUNT_LABEL_KEY, reason: "action_invest", visible: false },
      { path: accountPath("interestRate"), op: "set", value: INVESTMENT_INTEREST_RATE, reason: "action_invest", visible: false },
      { path: accountPath("openedWeek"), op: "set", value: openedWeek, reason: "action_invest", visible: false },
      { path: accountPath("balanceCents"), op: "set", value: balanceBefore + amount, previous: balanceBefore, reason: "action_invest", visible: true },
    ];
    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const accountField = (field: string): unknown =>
      outcome.changes.find((c) => c.path === `player.finances.accounts.${INVESTMENT_ACCOUNT_ID}.${field}`)?.value;
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const amount = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;
    const next = {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
    };
    if (typeof amount !== "number") return next;

    const account: FinancialAccount = {
      id: INVESTMENT_ACCOUNT_ID,
      kind: accountField("kind") as FinancialAccount["kind"],
      label: accountField("label") as LocKey,
      balanceCents: accountField("balanceCents") as Cents,
      interestRate: accountField("interestRate") as BasisPoints,
      openedWeek: accountField("openedWeek") as number,
    };
    const accounts = next.player.finances.accounts.some((a) => a.id === INVESTMENT_ACCOUNT_ID)
      ? next.player.finances.accounts.map((a) => (a.id === INVESTMENT_ACCOUNT_ID ? account : a))
      : [...next.player.finances.accounts, account];

    return {
      ...next,
      player: { ...next.player, finances: { ...next.player.finances, cashCents: next.player.finances.cashCents - amount, accounts } },
    };
  },
};

// ---------------------------------------------------------------------------
// W56 — Possessions, Places, and People
// ---------------------------------------------------------------------------

/** A bought item arrives undamaged and unmaintained; `shop` buys exactly one unit per
 *  action, since nothing in §4's action model carries a quantity for it to buy more. */
const NEW_ITEM_CONDITION = 100;
const NEW_ITEM_QUANTITY = 1;

/** Deterministic and unique without an `IdSource`: `GameAction.id` is already
 *  `action-<ctx.seq>` (`advance.ts`), so one purchase yields one instance id. Prefixed
 *  rather than reused verbatim so an inventory key is never mistaken for an action id, and
 *  never all-digits — §6's natural-key rule forbids a numeric path segment. */
export function inventoryInstanceId(action: GameAction): string {
  return `inv-${action.id}`;
}

function findItemDefinition(campaign: SimulationCampaign, definitionId: string | undefined): ItemDefinition | undefined {
  return definitionId === undefined ? undefined : campaign.items.find((i) => i.id === definitionId);
}

function findInventoryItem(state: SimulationKindState, instanceId: string | undefined): InventoryItem | undefined {
  return instanceId === undefined ? undefined : state.player.inventory.find((i) => i.instanceId === instanceId);
}

/** §7.5 declares `maintenanceRules` as a list and names no selection rule — first listed
 *  governs, the same convention `advanceEmployment` applies to `promotionPaths`. Exported
 *  because `endOfWeek.ts`'s `inventory` decay must select the *same* rule this file's
 *  `maintain_item` services: a decay that summed every elapsed rule would charge condition
 *  for rules whose cost and interval no action can ever satisfy, and let one service clear
 *  all of them. One selection rule, one owner. */
export function governingMaintenanceRule(def: ItemDefinition | undefined): MaintenanceRule | undefined {
  return def?.maintenanceRules?.[0];
}

function instanceIdFromPath(path: string): string {
  return path.split(".")[2]!;
}

export const shopResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    const def = findItemDefinition(campaign, action.targetId);
    if (!def) return invalid("unknown_action", "core.reason.unknown_action");
    if (!locationAllows(state, campaign, "shop")) return wrongLocationError();
    for (const requirement of def.requirements) {
      if (!evaluateSimulationCondition(requirement.condition, state)) {
        return invalid(requirement.failureCode, requirement.messageKey);
      }
    }
    if (state.player.finances.cashCents < def.purchasePriceCents) return insufficientFundsError();
    const cost = fixedTimeCost(ctx, "shop");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: def.purchasePriceCents };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const campaign = simulationCampaign(ctx);
    const def = findItemDefinition(campaign, action.targetId)!;
    const base = `player.inventory.${inventoryInstanceId(action)}`;

    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "shop"), reason: "action_shop", visible: true },
      { path: "player.finances.cashCents", op: "decrement", value: def.purchasePriceCents, previous: state.player.finances.cashCents, reason: "action_shop", visible: true },
      { path: `${base}.definitionId`, op: "set", value: def.id, reason: "action_shop", visible: true },
      { path: `${base}.quantity`, op: "set", value: NEW_ITEM_QUANTITY, reason: "action_shop", visible: true },
      { path: `${base}.acquiredWeek`, op: "set", value: state.calendar.currentWeek, reason: "action_shop", visible: false },
      { path: `${base}.purchasePriceCents`, op: "set", value: def.purchasePriceCents, reason: "action_shop", visible: false },
      { path: `${base}.condition`, op: "set", value: NEW_ITEM_CONDITION, reason: "action_shop", visible: true },
      { path: `${base}.weeksSinceMaintenance`, op: "set", value: 0, reason: "action_shop", visible: false },
      { path: `${base}.broken`, op: "set", value: false, reason: "action_shop", visible: false },
    ];

    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const definitionChange = outcome.changes.find((c) => c.path.startsWith("player.inventory.") && c.path.endsWith(".definitionId"));
    if (!definitionChange) return state;
    const instanceId = instanceIdFromPath(definitionChange.path);
    const field = (name: string): unknown => outcome.changes.find((c) => c.path === `player.inventory.${instanceId}.${name}`)?.value;
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const price = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;

    const item: InventoryItem = {
      instanceId,
      definitionId: definitionChange.value as string,
      quantity: field("quantity") as number,
      acquiredWeek: field("acquiredWeek") as number,
      purchasePriceCents: field("purchasePriceCents") as Cents,
      condition: field("condition") as number,
      weeksSinceMaintenance: field("weeksSinceMaintenance") as number,
      broken: field("broken") === true,
    };

    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      player: {
        ...state.player,
        finances: { ...state.player.finances, cashCents: state.player.finances.cashCents - (typeof price === "number" ? price : 0) },
        inventory: [...state.player.inventory, item],
      },
    };
  },
};

export const maintainItemResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    const item = findInventoryItem(state, action.targetId);
    if (!item) return requirementUnmetError();
    if (!locationAllows(state, campaign, "maintain_item")) return wrongLocationError();
    const rule = governingMaintenanceRule(findItemDefinition(campaign, item.definitionId));
    if (!rule) return requirementUnmetError();
    if (state.player.finances.cashCents < rule.costCents) return insufficientFundsError();
    if (availableTimeUnits(state) < rule.timeCost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: rule.timeCost, calculatedMoneyCostCents: rule.costCents };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const campaign = simulationCampaign(ctx);
    const item = findInventoryItem(state, action.targetId)!;
    const rule = governingMaintenanceRule(findItemDefinition(campaign, item.definitionId))!;
    // §7.16 — a failed skill check spends the time and money and restores nothing.
    const failed = campaign.checks === "roll" && rule.skillCheck !== undefined && !passed(rollCheck(
      state, rule.skillCheck, ctx.derive({ kind: "system", system: `simulation.check.${action.actorId}.maintain.${action.id}`, seq: ctx.seq }),
    ));

    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: rule.timeCost, reason: "action_maintain_item", visible: true },
      { path: "player.finances.cashCents", op: "decrement", value: rule.costCents, previous: state.player.finances.cashCents, reason: "action_maintain_item", visible: true },
      failed ? {
        path: `checks.maintain.${item.instanceId}`, op: "set", value: "failure", reason: "check_failed", visible: true,
      } : {
        path: `player.inventory.${item.instanceId}.weeksSinceMaintenance`, op: "set", value: 0,
        previous: item.weeksSinceMaintenance, reason: "action_maintain_item", visible: true,
      },
    ];

    return {
      actionId: action.id, success: !failed, degree: failed ? "failure" : "success", reason: failed ? "check_failed" : "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const change = outcome.changes.find((c) => c.path.startsWith("player.inventory.") && c.path.endsWith(".weeksSinceMaintenance"));
    const instanceId = change ? instanceIdFromPath(change.path) : undefined;
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const cost = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;

    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      player: {
        ...state.player,
        finances: { ...state.player.finances, cashCents: state.player.finances.cashCents - (typeof cost === "number" ? cost : 0) },
        inventory: state.player.inventory.map((i) => (i.instanceId === instanceId ? { ...i, weeksSinceMaintenance: 0 } : i)),
      },
    };
  },
};

/** No §7.5 field prices a repair, so it is priced off what was actually lost: the share of
 *  the instance's own `purchasePriceCents` matching its missing condition. A placeholder
 *  formula, the same status every other unbalanced numeric rule in this file carries — but
 *  one derived entirely from stored state, so `apply` recomputes it without a lookup. */
export function repairCostCents(item: InventoryItem): Cents {
  return Math.round((item.purchasePriceCents * (NEW_ITEM_CONDITION - item.condition)) / 100);
}

export const repairItemResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    const item = findInventoryItem(state, action.targetId);
    if (!item) return requirementUnmetError();
    if (!locationAllows(state, campaign, "repair_item")) return wrongLocationError();
    if (item.condition >= NEW_ITEM_CONDITION && !item.broken) return requirementUnmetError();
    const cost = repairCostCents(item);
    if (state.player.finances.cashCents < cost) return insufficientFundsError();
    const timeCost = fixedTimeCost(ctx, "repair_item");
    if (availableTimeUnits(state) < timeCost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: timeCost, calculatedMoneyCostCents: cost };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const item = findInventoryItem(state, action.targetId)!;
    const base = `player.inventory.${item.instanceId}`;

    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "repair_item"), reason: "action_repair_item", visible: true },
      { path: "player.finances.cashCents", op: "decrement", value: repairCostCents(item), previous: state.player.finances.cashCents, reason: "action_repair_item", visible: true },
      { path: `${base}.condition`, op: "set", value: NEW_ITEM_CONDITION, previous: item.condition, reason: "action_repair_item", visible: true },
      { path: `${base}.broken`, op: "set", value: false, previous: item.broken, reason: "action_repair_item", visible: true },
    ];

    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const change = outcome.changes.find((c) => c.path.startsWith("player.inventory.") && c.path.endsWith(".condition"));
    if (!change) return state;
    const instanceId = instanceIdFromPath(change.path);
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const cost = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;

    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      player: {
        ...state.player,
        finances: { ...state.player.finances, cashCents: state.player.finances.cashCents - (typeof cost === "number" ? cost : 0) },
        inventory: state.player.inventory.map((i) =>
          (i.instanceId === instanceId ? { ...i, condition: change.value as number, broken: false } : i)),
      },
    };
  },
};

/** Resale is `baseResaleValueCents` scaled by the instance's own condition — a worn item is
 *  worth proportionally less — and then by `quantity`, because `sell_item` disposes of the
 *  whole instance. `InventoryItem.quantity` is genuinely `> 1` for a stacked starting
 *  possession (`ScenarioDefinition.startingInventory` carries a quantity per entry), so
 *  paying for one unit while removing all of them would silently discard the rest. Rounded
 *  per unit before multiplying, so the total stays integer `Cents` (§2) regardless of stack
 *  size. Placeholder balance, same caveat as `repairCostCents`. */
function resaleValueCents(def: ItemDefinition, item: InventoryItem): Cents {
  return Math.round((def.baseResaleValueCents * item.condition) / 100) * item.quantity;
}

/** Removing the instance is signalled by setting its `quantity` to zero rather than by a
 *  bespoke "removed" path: `quantity` is a real, addressable field of the record §6.10
 *  declares, and `apply` needs only the natural key it carries. The instance leaves
 *  `player.inventory` entirely — unlike a failed `CourseEnrollment`, nothing in §6.10 gives a
 *  sold possession a history record to stay in. `endOfWeek.ts`'s `inventory` system drops the
 *  matching `StatusEffect` on its next pass, the same way it drops one for a worn-out item. */
export const sellItemResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    const item = findInventoryItem(state, action.targetId);
    if (!item) return requirementUnmetError();
    if (!locationAllows(state, campaign, "sell_item")) return wrongLocationError();
    const def = findItemDefinition(campaign, item.definitionId);
    if (!def) return requirementUnmetError();
    const cost = fixedTimeCost(ctx, "sell_item");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const campaign = simulationCampaign(ctx);
    const item = findInventoryItem(state, action.targetId)!;
    const def = findItemDefinition(campaign, item.definitionId)!;

    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "sell_item"), reason: "action_sell_item", visible: true },
      { path: "player.finances.cashCents", op: "increment", value: resaleValueCents(def, item), previous: state.player.finances.cashCents, reason: "action_sell_item", visible: true },
      { path: `player.inventory.${item.instanceId}.quantity`, op: "set", value: 0, previous: item.quantity, reason: "action_sell_item", visible: true },
    ];

    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const change = outcome.changes.find((c) => c.path.startsWith("player.inventory.") && c.path.endsWith(".quantity"));
    if (!change) return state;
    const instanceId = instanceIdFromPath(change.path);
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const proceeds = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;

    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      player: {
        ...state.player,
        finances: { ...state.player.finances, cashCents: state.player.finances.cashCents + (typeof proceeds === "number" ? proceeds : 0) },
        inventory: state.player.inventory.filter((i) => i.instanceId !== instanceId),
      },
    };
  },
};

/** §7.9's adjacency graph, literally: one hop, into a location the current one lists in
 *  `connections`, at that target's own `travelTimeUnits`. A target that exists but is not
 *  adjacent is `wrong_location`, the half of §10's own definition no earlier unit could
 *  reach — the other half (an action type absent from `actionTypes`) is `locationAllows`,
 *  which every resolver in this file already runs, `travel` included. */
export const travelResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    const target = action.targetId === undefined ? undefined : campaign.locations.find((l) => l.id === action.targetId);
    if (!target) return invalid("unknown_action", "core.reason.unknown_action");
    if (!locationAllows(state, campaign, "travel")) return wrongLocationError();
    const current = campaign.locations.find((l) => l.id === state.player.currentLocationId);
    if (!current?.connections.includes(target.id)) return wrongLocationError();
    if (campaign.locationUnlocks === "enforced" && target.unlockedBy !== undefined
      && !evaluateSimulationCondition(target.unlockedBy, state)) return requirementUnmetError();
    if (availableTimeUnits(state) < target.travelTimeUnits) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: target.travelTimeUnits, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const campaign = simulationCampaign(ctx);
    const target = campaign.locations.find((l) => l.id === action.targetId)!;

    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: target.travelTimeUnits, reason: "action_travel", visible: true },
      { path: "player.currentLocationId", op: "set", value: target.id, previous: state.player.currentLocationId, reason: "action_travel", visible: true },
    ];

    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const move = outcome.changes.find((c) => c.path === "player.currentLocationId");
    if (typeof move?.value !== "string") return state;
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      player: { ...state.player, currentLocationId: move.value },
    };
  },
};

const SOCIALIZE_AFFINITY_GAIN = 5;
const SOCIALIZE_TRUST_GAIN = 2;

/** §7.7's `NPCDefinition` declares `initialRelationship` (the affective dimensions) but no
 *  `RelationshipState.category`, and no other §7 type supplies one. Every relationship this
 *  action opens is `"personal"` — a fixed engine default of exactly the kind `initial.ts`
 *  already records for `NeedState`'s starting values, not a guess dressed as content. */
const DEFAULT_RELATIONSHIP_CATEGORY: RelationshipState["category"] = "personal";

/** §7.7's `AvailabilityRule` is a list of *permissions*: an NPC is here when some rule
 *  admits this location, this week, and its own condition. An empty list constrains nothing,
 *  so such an NPC is available everywhere — the reading that makes `availability: []` mean
 *  "no restrictions" rather than "exists nowhere", which would make the field mandatory in
 *  all but name. */
function npcAvailableHere(npc: NPCDefinition, state: SimulationKindState): boolean {
  if (npc.availability.length === 0) return true;
  return npc.availability.some((rule) =>
    (rule.locationId === undefined || rule.locationId === state.player.currentLocationId)
    && (rule.fromWeek === undefined || state.calendar.currentWeek >= rule.fromWeek)
    && (rule.toWeek === undefined || state.calendar.currentWeek <= rule.toWeek)
    && (rule.condition === undefined || evaluateSimulationCondition(rule.condition, state)));
}

/** An NPC who isn't here is `requirement_unmet`, **not** `wrong_location`: §10 defines that
 *  code as exactly two things — an action type absent from `actionTypes`, or a `travel`
 *  target absent from `connections` — and an absent NPC is neither. `requirement_unmet` is
 *  the same "nothing to act on" reading `activeEnrollment`'s callers already give it.
 *
 *  **The affective dimensions are moved unclamped.** §6.2's `0–100` rule is stated over needs,
 *  skills, attributes and reputation; §6.11 declares `affinity`/`trust`/`respect`/`resentment`
 *  with no range at all, and an `"adversarial"` relationship is exactly the case a negative
 *  affinity exists to express. Clamping here would silently rewrite a campaign's authored
 *  `NPCDefinition.initialRelationship` on first contact — narrowing upstream never made, the
 *  same call `content.ts`'s `Reward` declines. That leaves repeated `socialize` unbounded
 *  upward, which is a balance question (a campaign pulls it back with a weekly
 *  `relationshipDrift` rule, which `endOfWeek.ts`'s `relationships` applies) rather than a
 *  range this contract states and this resolver ignores. */
export const socializeResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    const npc = action.targetId === undefined ? undefined : campaign.npcs.find((n) => n.id === action.targetId);
    if (!npc) return invalid("unknown_action", "core.reason.unknown_action");
    if (!locationAllows(state, campaign, "socialize")) return wrongLocationError();
    if (!npcAvailableHere(npc, state)) return requirementUnmetError();
    const cost = fixedTimeCost(ctx, "socialize");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const campaign = simulationCampaign(ctx);
    const npc = campaign.npcs.find((n) => n.id === action.targetId)!;
    const week = state.calendar.currentWeek;
    const existing = state.player.relationships.find((r) => r.npcId === npc.id);
    const before: RelationshipState = existing ?? {
      npcId: npc.id,
      category: DEFAULT_RELATIONSHIP_CATEGORY,
      ...npc.initialRelationship,
      knownSinceWeek: week,
      interactionCount: 0,
    };
    const base = `player.relationships.${npc.id}`;

    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "socialize"), reason: "action_socialize", visible: true },
      { path: `${base}.category`, op: "set", value: before.category, reason: "action_socialize", visible: false },
      { path: `${base}.affinity`, op: "set", value: before.affinity + (campaign.socializeAffinityGain ?? SOCIALIZE_AFFINITY_GAIN), previous: before.affinity, reason: "action_socialize", visible: true },
      { path: `${base}.trust`, op: "set", value: before.trust + (campaign.socializeTrustGain ?? SOCIALIZE_TRUST_GAIN), previous: before.trust, reason: "action_socialize", visible: true },
      { path: `${base}.respect`, op: "set", value: before.respect, reason: "action_socialize", visible: true },
      // Hidden dimension (§6.11) — carried so `apply` can rebuild the record, never shown.
      { path: `${base}.resentment`, op: "set", value: before.resentment, reason: "action_socialize", visible: false },
      { path: `${base}.knownSinceWeek`, op: "set", value: before.knownSinceWeek, reason: "action_socialize", visible: false },
      { path: `${base}.lastInteractionWeek`, op: "set", value: week, reason: "action_socialize", visible: true },
      { path: `${base}.interactionCount`, op: "set", value: before.interactionCount + 1, previous: before.interactionCount, reason: "action_socialize", visible: false },
    ];

    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const affinityChange = outcome.changes.find((c) => c.path.startsWith("player.relationships.") && c.path.endsWith(".affinity"));
    if (!affinityChange) return state;
    const npcId = instanceIdFromPath(affinityChange.path);
    const field = (name: string): unknown => outcome.changes.find((c) => c.path === `player.relationships.${npcId}.${name}`)?.value;
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;

    const relationship: RelationshipState = {
      npcId,
      category: field("category") as RelationshipState["category"],
      affinity: affinityChange.value as number,
      trust: field("trust") as number,
      respect: field("respect") as number,
      resentment: field("resentment") as number,
      knownSinceWeek: field("knownSinceWeek") as number,
      lastInteractionWeek: field("lastInteractionWeek") as number,
      interactionCount: field("interactionCount") as number,
    };
    const relationships = state.player.relationships.some((r) => r.npcId === npcId)
      ? state.player.relationships.map((r) => (r.npcId === npcId ? relationship : r))
      : [...state.player.relationships, relationship];

    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      player: { ...state.player, relationships },
    };
  },
};

/** Costs energy and satiety, buys health, happiness and calm — the same per-key, clamp-once
 *  `needChanges` shape `eat`/`rest` use (`DEFAULT_EXERCISE_NEED_DELTAS`), and the same
 *  placeholder-numbers caveat. */
export const exerciseResolver: ActionResolver = {
  canExecute: (state, _action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    if (!locationAllows(state, campaign, "exercise")) return wrongLocationError();
    const cost = fixedTimeCost(ctx, "exercise");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "exercise"), reason: "action_exercise", visible: true },
      ...needChanges(state, simulationCampaign(ctx).exerciseNeedDeltas, DEFAULT_EXERCISE_NEED_DELTAS, "action_exercise"),
    ];

    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => withSpentTime(withNeedChanges(state, outcome), outcome),
};

// ---------------------------------------------------------------------------
// W57 — events and opportunities: the last three non-stub resolvers this kind gets
// ---------------------------------------------------------------------------

/** Every `Requirement` (§8.1) on a definition, evaluated against current state. Returns the
 *  first failure so its own `failureCode`/`messageKey` reach the player rather than a
 *  generic one — the shape §8.1 declares `Requirement` for. */
function firstUnmetRequirement(
  requirements: readonly Requirement[] | undefined,
  state: SimulationKindState,
): Requirement | undefined {
  return (requirements ?? []).find((r) => !evaluateSimulationCondition(r.condition, state));
}

function findOpportunity(state: SimulationKindState, id: string | undefined): Opportunity | undefined {
  return id === undefined ? undefined : state.activeOpportunities.find((o) => o.id === id);
}

/**
 * Shared by `accept_opportunity` and `decline_opportunity`: both take a standing
 * `Opportunity` off `activeOpportunities`, and §2.3 lists exactly those two among the four
 * ways one leaves. They are kept distinct actions — and produce distinct audit codes —
 * because §2.3 is explicit that letting an offer lapse and refusing it to someone's face are
 * different acts once NPCs remember things (§7.7); without a separate decline path the
 * engine could not tell them apart later.
 */
function resolveOpportunityExit(
  state: SimulationKindState,
  action: GameAction,
  reason: "action_accept_opportunity" | "action_decline_opportunity",
): ActionOutcome {
  const opportunity = findOpportunity(state, action.targetId)!;
  return {
    actionId: action.id,
    success: true,
    degree: "success",
    reason: "check_succeeded",
    changes: [{
      path: `activeOpportunities.${opportunity.id}`,
      op: "set",
      value: opportunity.definitionId,
      reason,
      visible: true,
    }],
    generatedEvents: [],
    generatedOpportunities: [],
    messages: [],
  };
}

function removeNamedOpportunity(state: SimulationKindState, outcome: ActionOutcome): SimulationKindState {
  const change = outcome.changes.find((c) => c.path.startsWith("activeOpportunities."));
  if (!change) return state;
  const id = change.path.slice("activeOpportunities.".length);
  return { ...state, activeOpportunities: state.activeOpportunities.filter((o) => o.id !== id) };
}

/**
 * Real logic (W57) — takes a standing offer. `canExecute` checks the offer is actually
 * standing (an expired or revoked one is already gone from `activeOpportunities`, so this is
 * the same check either way) and that every `OpportunityDefinition.requirements` entry —
 * "what accepting demands", §7.9 — is satisfied.
 *
 * **`acceptRewards` are not applied, for the same reason `endOfWeek.ts`'s event outcomes do
 * not apply theirs**: §7.1 declares `Reward.target`/`value` as `unknown` for every
 * `RewardType` and defers a real dispatcher explicitly. Accepting therefore consumes the
 * offer and records it; what an accepted `job_offer` *does* is the dispatcher's job, not this
 * resolver's, and writing per-type semantics here would hide that decision inside an action.
 */
export const acceptOpportunityResolver: ActionResolver = pricedByCampaign("accept_opportunity", {
  canExecute: (state, action, ctx): ActionValidation => {
    const opportunity = findOpportunity(state, action.targetId);
    if (!opportunity) return invalid("unknown_action", "core.reason.unknown_action");
    const def = simulationCampaign(ctx).opportunities.find((d) => d.id === opportunity.definitionId);
    if ((opportunity.kind === "job_offer" || opportunity.kind === "promotion")
      && positionFilled(state, simulationCampaign(ctx), opportunity.targetId)) return positionFilledError();
    const unmet = firstUnmetRequirement(def?.requirements, state);
    if (unmet) return invalid(unmet.failureCode, unmet.messageKey);
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: 0, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action): ActionOutcome => resolveOpportunityExit(state, action, "action_accept_opportunity"),
  apply: removeNamedOpportunity,
});

/** Real logic (W57) — refuses a standing offer outright. No requirements gate a refusal:
 *  `OpportunityDefinition.requirements` is what *accepting* demands (§7.9), and a player who
 *  cannot meet them must still be able to say no. */
export const declineOpportunityResolver: ActionResolver = pricedByCampaign("decline_opportunity", {
  canExecute: (state, action): ActionValidation => {
    if (!findOpportunity(state, action.targetId)) return invalid("unknown_action", "core.reason.unknown_action");
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: 0, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action): ActionOutcome => resolveOpportunityExit(state, action, "action_decline_opportunity"),
  apply: removeNamedOpportunity,
});

const RESPONSE_SCHEDULED_PREFIX = "scheduledEvents.";

function findPendingResponse(state: SimulationKindState, id: string | undefined): PendingEventResponse | undefined {
  return id === undefined ? undefined : state.pendingEventResponses.find((p) => p.id === id);
}

/**
 * Real logic (W57) — answers an event deferred from last week (§2.3's deferred model).
 * `targetId` names the `PendingEventResponse`; `parameters.choiceId` names one of its
 * `availableChoiceIds`. `canExecute` rejects a response that is not pending, a choice that
 * is not on offer, and a choice the player cannot afford in either time or money —
 * `EventChoice.timeCost`/`moneyCostCents` (§7.6) are the reason the deferral exists at all,
 * since §2.3 says a deferred response's time cost must compete against a *fresh* budget.
 *
 * **The chosen outcome is applied by the `events` end-of-week system, not here, and that is
 * the same constraint `shop` already works around.** `apply(state, outcome)` receives no
 * `ctx` (§5.1), so it cannot look up the `EventDefinition` its choice belongs to, and an
 * `EventOutcome` carries `effects: Modifier[]` — an array of objects the scalar natural-key
 * convention cannot address. So this resolver removes the pending response and books the
 * answer as a `ScheduledEvent` due **this** week, carrying the `choiceId` in the `payload`
 * §2.3 already declares for exactly this kind of hand-off. `events` fires due scheduled
 * events unconditionally, ahead of any random roll, and applies the named choice's outcome —
 * no new state shape, no second application path, and the answer lands inside the same
 * `end_week` the player spent it in.
 */
export const respondToEventResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const pending = findPendingResponse(state, action.targetId);
    if (!pending) return invalid("unknown_action", "core.reason.unknown_action");

    const choiceId = action.parameters["choiceId"];
    if (typeof choiceId !== "string" || !pending.availableChoiceIds.includes(choiceId)) {
      return invalid("action_not_available", "core.reason.action_not_available");
    }

    const def = simulationCampaign(ctx).events.find((e) => e.id === pending.eventId);
    const choice = def?.choices?.find((c) => c.id === choiceId);
    if (!choice) return invalid("unknown_action", "core.reason.unknown_action");

    const unmet = firstUnmetRequirement(choice.requirements, state);
    if (unmet) return invalid(unmet.failureCode, unmet.messageKey);

    const timeCost = choice.timeCost ?? 0;
    if (availableTimeUnits(state) < timeCost) return insufficientTimeError();
    const moneyCost = choice.moneyCostCents ?? NO_MONEY_COST;
    // `moneyCost > 0` first: a free choice (the common case — most `EventChoice`s carry no
    // `moneyCostCents` at all) must resolve regardless of the player's balance, including
    // when it has already gone negative (the eviction ladder's own territory, §6.4) — a bare
    // `cashCents < moneyCost` compares a negative balance against zero and is always true.
    if (moneyCost > 0 && state.player.finances.cashCents < moneyCost) return insufficientFundsError();

    return { valid: true, errors: [], warnings: [], calculatedTimeCost: timeCost, calculatedMoneyCostCents: moneyCost };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const pending = findPendingResponse(state, action.targetId)!;
    const choiceId = action.parameters["choiceId"] as string;
    const def = simulationCampaign(ctx).events.find((e) => e.id === pending.eventId)!;
    const choice = def.choices!.find((c) => c.id === choiceId)!;
    const week = state.calendar.currentWeek;
    const scheduledId = `answer-${pending.id}`;
    const base = `${RESPONSE_SCHEDULED_PREFIX}${scheduledId}`;

    const changes: StateChange[] = [
      { path: `pendingEventResponses.${pending.id}`, op: "set", value: pending.eventId, reason: "action_respond_to_event", visible: true },
      { path: `${base}.eventId`, op: "set", value: pending.eventId, reason: "action_respond_to_event", visible: false },
      { path: `${base}.scheduledWeek`, op: "set", value: week, reason: "action_respond_to_event", visible: false },
      { path: `${base}.createdWeek`, op: "set", value: week, reason: "action_respond_to_event", visible: false },
      { path: `${base}.payload.choiceId`, op: "set", value: choiceId, reason: "action_respond_to_event", visible: true },
    ];
    for (const kept of ["takenCents", "repeat"] as const) {
      const value = pending[kept];
      if (value !== undefined) changes.push({ path: `${base}.payload.${kept}`, op: "set", value, reason: "action_respond_to_event", visible: false });
    }
    if (choice.timeCost !== undefined && choice.timeCost > 0) {
      changes.push({ path: "calendar.spentTimeUnits", op: "increment", value: choice.timeCost, reason: "action_respond_to_event", visible: true });
    }
    if (choice.moneyCostCents !== undefined && choice.moneyCostCents > 0) {
      changes.push({ path: "player.finances.cashCents", op: "decrement", value: choice.moneyCostCents, previous: state.player.finances.cashCents, reason: "action_respond_to_event", visible: true });
    }

    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const removal = outcome.changes.find((c) => c.path.startsWith("pendingEventResponses."));
    if (!removal) return state;
    const pendingId = removal.path.slice("pendingEventResponses.".length);

    const field = (name: string): unknown =>
      outcome.changes.find((c) => c.path === `${RESPONSE_SCHEDULED_PREFIX}answer-${pendingId}.${name}`)?.value;

    const takenCents = field("payload.takenCents");
    const repeat = field("payload.repeat");
    const scheduled: ScheduledEvent = {
      id: `answer-${pendingId}`,
      eventId: field("eventId") as string,
      scheduledWeek: field("scheduledWeek") as number,
      createdWeek: field("createdWeek") as number,
      payload: { choiceId: field("payload.choiceId") as string, ...(takenCents !== undefined ? { takenCents } : {}), ...(repeat !== undefined ? { repeat } : {}) },
    };

    const spent = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const paid = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;

    return {
      ...state,
      calendar: typeof spent === "number"
        ? { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + spent }
        : state.calendar,
      player: typeof paid === "number"
        ? { ...state.player, finances: { ...state.player.finances, cashCents: state.player.finances.cashCents - paid } }
        : state.player,
      pendingEventResponses: state.pendingEventResponses.filter((p) => p.id !== pendingId),
      scheduledEvents: [...state.scheduledEvents, scheduled],
    };
  },
};

// ---------------------------------------------------------------------------
// W101 — Projects and Businesses
// ---------------------------------------------------------------------------

/** One `work_on_project` session advances `progressUnits` by this fixed amount — no
 *  partial-progress formula is stated beyond "consumes the exact planned time" (§6.12,
 *  W101.2); the same single-session-advance treatment `attend_class`/`study` already give
 *  their own per-session progress, not a new formula invented for this action. */
const WORK_ON_PROJECT_PROGRESS_PER_SESSION = 1;

export function projectInstanceId(action: GameAction): string {
  return `project-${action.id}`;
}

export function businessInstanceId(action: GameAction): string {
  return `business-${action.id}`;
}

export const startProjectResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    const def = campaign.projects.find((p) => p.id === action.targetId);
    if (!def) return invalid("unknown_action", "core.reason.unknown_action");
    if (!locationAllows(state, campaign, "start_project")) return wrongLocationError();
    for (const requirement of def.requirements) {
      if (!evaluateSimulationCondition(requirement.condition, state)) {
        return invalid(requirement.failureCode, requirement.messageKey);
      }
    }
    if (state.player.finances.cashCents < def.startCostCents) return insufficientFundsError();
    const cost = fixedTimeCost(ctx, "start_project");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: def.startCostCents };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const campaign = simulationCampaign(ctx);
    const def = campaign.projects.find((p) => p.id === action.targetId)!;
    const base = `player.projects.${projectInstanceId(action)}`;

    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "start_project"), reason: "action_start_project", visible: true },
      { path: "player.finances.cashCents", op: "decrement", value: def.startCostCents, previous: state.player.finances.cashCents, reason: "action_start_project", visible: true },
      { path: `${base}.definitionId`, op: "set", value: def.id, reason: "action_start_project", visible: true },
      { path: `${base}.startedWeek`, op: "set", value: state.calendar.currentWeek, reason: "action_start_project", visible: false },
      { path: `${base}.progressUnits`, op: "set", value: 0, reason: "action_start_project", visible: true },
      { path: `${base}.status`, op: "set", value: "in_progress", reason: "action_start_project", visible: true },
    ];

    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const definitionChange = outcome.changes.find((c) => c.path.startsWith("player.projects.") && c.path.endsWith(".definitionId"));
    if (!definitionChange) return state;
    const instanceId = instanceIdFromPath(definitionChange.path);
    const field = (name: string): unknown => outcome.changes.find((c) => c.path === `player.projects.${instanceId}.${name}`)?.value;
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const paid = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;

    const project: ProjectRuntimeState = {
      instanceId,
      definitionId: definitionChange.value as string,
      startedWeek: field("startedWeek") as number,
      progressUnits: field("progressUnits") as number,
      status: field("status") as "in_progress",
    };

    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      player: {
        ...state.player,
        finances: { ...state.player.finances, cashCents: state.player.finances.cashCents - (typeof paid === "number" ? paid : 0) },
        projects: [...state.player.projects, project],
      },
    };
  },
};

export const workOnProjectResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    const instanceId = action.targetId;
    const project = instanceId === undefined ? undefined : state.player.projects.find((p) => p.instanceId === instanceId);
    if (!project) return invalid("unknown_action", "core.reason.unknown_action");
    // "Completes once" (§6.12, W101.2) — never silently re-crediting progress.
    if (project.status === "completed") return requirementUnmetError();
    const def = campaign.projects.find((p) => p.id === project.definitionId);
    if (!def) return requirementUnmetError();
    if (!locationAllows(state, campaign, "work_on_project")) return wrongLocationError();
    if (availableTimeUnits(state) < def.weeklyTimeCost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: def.weeklyTimeCost, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const campaign = simulationCampaign(ctx);
    const instanceId = action.targetId!;
    const project = state.player.projects.find((p) => p.instanceId === instanceId)!;
    const def = campaign.projects.find((p) => p.id === project.definitionId)!;
    const base = `player.projects.${instanceId}`;

    const progressUnits = Math.min(def.requiredUnits, project.progressUnits + (campaign.projectProgressPerSession ?? WORK_ON_PROJECT_PROGRESS_PER_SESSION));
    const completes = progressUnits >= def.requiredUnits;

    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: def.weeklyTimeCost, reason: "action_work_on_project", visible: true },
      { path: `${base}.progressUnits`, op: "set", value: progressUnits, previous: project.progressUnits, reason: "action_work_on_project", visible: true },
    ];

    if (completes) {
      changes.push({ path: `${base}.status`, op: "set", value: "completed", previous: "in_progress", reason: "project_completed", visible: true });
      changes.push({ path: `${base}.completedWeek`, op: "set", value: state.calendar.currentWeek, reason: "project_completed", visible: false });
      // Same narrow "skill" `Reward` dispatch `education`'s own course completion already
      // uses (`endOfWeek.ts`) — raises to at least the reward's value, never lowering an
      // already-higher skill. `Reward`'s other types stay undispatched here for the same
      // reason they are there (`content.ts`'s own "provisional, not resolved here" callout).
      for (const reward of def.rewards) {
        if (reward.type !== "skill" || reward.target === undefined || typeof reward.value !== "number") continue;
        const skillId = reward.target;
        const current = state.player.skills[skillId] ?? 0;
        const awarded = Math.min(100, Math.max(0, Math.max(current, reward.value)));
        if (awarded === current) continue;
        changes.push({ path: `player.skills.${skillId}`, op: "set", value: awarded, previous: current, reason: "project_completed", visible: true });
      }
    }

    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const progressChange = outcome.changes.find((c) => c.path.startsWith("player.projects.") && c.path.endsWith(".progressUnits"));
    if (!progressChange) return state;
    const instanceId = instanceIdFromPath(progressChange.path);
    const statusChange = outcome.changes.find((c) => c.path === `player.projects.${instanceId}.status`);
    const completedWeekChange = outcome.changes.find((c) => c.path === `player.projects.${instanceId}.completedWeek`);
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;

    let skills = state.player.skills;
    for (const change of outcome.changes) {
      if (change.path.startsWith("player.skills.")) {
        const skillId = change.path.slice("player.skills.".length);
        skills = { ...skills, [skillId]: change.value as number };
      }
    }

    const projects = state.player.projects.map((p) => (p.instanceId === instanceId
      ? {
        ...p,
        progressUnits: progressChange.value as number,
        ...(statusChange ? { status: statusChange.value as ProjectRuntimeState["status"] } : {}),
        ...(completedWeekChange ? { completedWeek: completedWeekChange.value as number } : {}),
      }
      : p));

    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      player: { ...state.player, projects, skills },
    };
  },
};

export const startBusinessResolver: ActionResolver = {
  canExecute: (state, action, ctx): ActionValidation => {
    const campaign = simulationCampaign(ctx);
    const def = campaign.businesses.find((b) => b.id === action.targetId);
    if (!def) return invalid("unknown_action", "core.reason.unknown_action");
    if (!locationAllows(state, campaign, "start_business")) return wrongLocationError();
    for (const requirement of def.requirements) {
      if (!evaluateSimulationCondition(requirement.condition, state)) {
        return invalid(requirement.failureCode, requirement.messageKey);
      }
    }
    if (state.player.finances.cashCents < def.startupCostCents) return insufficientFundsError();
    const cost = fixedTimeCost(ctx, "start_business");
    if (availableTimeUnits(state) < cost) return insufficientTimeError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: cost, calculatedMoneyCostCents: def.startupCostCents };
  },
  calculate: (state, action, ctx): ActionOutcome => {
    const campaign = simulationCampaign(ctx);
    const def = campaign.businesses.find((b) => b.id === action.targetId)!;
    const base = `player.businesses.${businessInstanceId(action)}`;

    const changes: StateChange[] = [
      { path: "calendar.spentTimeUnits", op: "increment", value: fixedTimeCost(ctx, "start_business"), reason: "action_start_business", visible: true },
      { path: "player.finances.cashCents", op: "decrement", value: def.startupCostCents, previous: state.player.finances.cashCents, reason: "action_start_business", visible: true },
      { path: `${base}.definitionId`, op: "set", value: def.id, reason: "action_start_business", visible: true },
      { path: `${base}.startedWeek`, op: "set", value: state.calendar.currentWeek, reason: "action_start_business", visible: false },
      { path: `${base}.cashOnHandCents`, op: "set", value: 0, reason: "action_start_business", visible: true },
      { path: `${base}.weeksOperated`, op: "set", value: 0, reason: "action_start_business", visible: false },
      { path: `${base}.status`, op: "set", value: "operating", reason: "action_start_business", visible: true },
    ];

    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const definitionChange = outcome.changes.find((c) => c.path.startsWith("player.businesses.") && c.path.endsWith(".definitionId"));
    if (!definitionChange) return state;
    const instanceId = instanceIdFromPath(definitionChange.path);
    const field = (name: string): unknown => outcome.changes.find((c) => c.path === `player.businesses.${instanceId}.${name}`)?.value;
    const spentDelta = outcome.changes.find((c) => c.path === "calendar.spentTimeUnits")?.value;
    const paid = outcome.changes.find((c) => c.path === "player.finances.cashCents")?.value;

    const business: BusinessRecord = {
      instanceId,
      definitionId: definitionChange.value as string,
      startedWeek: field("startedWeek") as number,
      cashOnHandCents: field("cashOnHandCents") as number,
      weeksOperated: field("weeksOperated") as number,
      status: field("status") as "operating",
    };

    return {
      ...state,
      calendar: { ...state.calendar, spentTimeUnits: state.calendar.spentTimeUnits + (typeof spentDelta === "number" ? spentDelta : 0) },
      player: {
        ...state.player,
        finances: { ...state.player.finances, cashCents: state.player.finances.cashCents - (typeof paid === "number" ? paid : 0) },
        businesses: [...state.player.businesses, business],
      },
    };
  },
};

/** Only the player-initiated close is here — weekly revenue/expenses post from
 *  `endOfWeek.ts`'s own `business` system, never from this action (`90-decisions.md`'s
 *  W101 gate 3: cashflow posts once, in the ordered weekly pipeline, not per action). */
export const operateBusinessResolver: ActionResolver = pricedByCampaign("operate_business", {
  canExecute: (state, action): ActionValidation => {
    const instanceId = action.targetId;
    const business = instanceId === undefined ? undefined : state.player.businesses.find((b) => b.instanceId === instanceId);
    if (!business) return invalid("unknown_action", "core.reason.unknown_action");
    if (business.status === "closed") return requirementUnmetError();
    return { valid: true, errors: [], warnings: [], calculatedTimeCost: 0, calculatedMoneyCostCents: NO_MONEY_COST };
  },
  calculate: (_state, action): ActionOutcome => {
    const instanceId = action.targetId!;
    const closing = action.parameters["close"] === true;
    const changes: StateChange[] = closing
      ? [{ path: `player.businesses.${instanceId}.status`, op: "set", value: "closed", previous: "operating", reason: "business_closed", visible: true }]
      : [];
    return {
      actionId: action.id, success: true, degree: "success", reason: "check_succeeded",
      changes, generatedEvents: [], generatedOpportunities: [], messages: [],
    };
  },
  apply: (state, outcome): SimulationKindState => {
    const closeChange = outcome.changes.find((c) => c.path.startsWith("player.businesses.") && c.path.endsWith(".status"));
    if (!closeChange) return state;
    const instanceId = instanceIdFromPath(closeChange.path);
    return {
      ...state,
      player: {
        ...state.player,
        businesses: state.player.businesses.map((b) => (b.instanceId === instanceId ? { ...b, status: "closed" } : b)),
      },
    };
  },
});

/**
 * A real object literal, not `Object.fromEntries` over an array — a `Record<K, V>`
 * literal is what actually gives `ResolverTable`'s own exhaustiveness claim teeth.
 * Building this from an array and casting the result would silently accept a missing
 * key, exactly the "runtime surprise" §5.1 says this table exists to prevent at compile
 * time instead.
 */
export const RESOLVER_TABLE: ResolverTable = {
  work: workResolver,
  work_overtime: workOvertimeResolver,
  search_for_work: searchForWorkResolver,
  apply_for_job: applyForJobResolver,
  negotiate_job_terms: negotiateJobTermsResolver,
  attend_class: attendClassResolver,
  study: studyResolver,
  enroll_course: enrollCourseResolver,
  withdraw_course: withdrawCourseResolver,
  shop: shopResolver,
  eat: eatResolver,
  rest: restResolver,
  exercise: exerciseResolver,
  socialize: socializeResolver,
  travel: travelResolver,
  maintain_item: maintainItemResolver,
  repair_item: repairItemResolver,
  sell_item: sellItemResolver,
  pay_bills: payBillsResolver,
  borrow_money: borrowMoneyResolver,
  repay_debt: repayDebtResolver,
  deposit_savings: depositSavingsResolver,
  withdraw_savings: withdrawSavingsResolver,
  invest: investResolver,
  move_housing: moveHousingResolver,
  start_project: startProjectResolver,
  work_on_project: workOnProjectResolver,
  start_business: startBusinessResolver,
  operate_business: operateBusinessResolver,
  accept_opportunity: acceptOpportunityResolver,
  decline_opportunity: declineOpportunityResolver,
  respond_to_event: respondToEventResolver,
};
