/**
 * Simulation kind — how a week at work is judged, and what a raise may come to (10 §7.20, §7.21).
 *
 * The week's end and the planning view both read these, so what a player is shown is what is done.
 */
import { authoredRef } from "../../core/kernel/aliases.js";
import type { LocKey } from "../../core/localization/types.js";
import type { ReasonCode } from "../../core/kernel/reasons.js";
import type { CareerState, Employment } from "./actor.js";
import type { AttendanceTrackingConfig, RaiseRules, SimulationCampaign } from "./campaign.js";
import { evaluateSimulationCondition } from "./conditions.js";
import type { JobDefinition, PerformanceFactor } from "./content.js";
import { actorValue } from "./rules.js";
import type { Cents, SimulationKindState } from "./state.js";

const PERFORMANCE_WORK_BONUS = 8;
/** Fraction of the gap to `weeklyDriftToward`, or to what the factors come to, closed in a week. */
const PERFORMANCE_DRIFT_RATE = 0.2;
/** Warnings before `minimumAcceptable` dismisses, where the job names none. */
const PERFORMANCE_WARNINGS = 2;
export const PERFORMANCE_TOO_LOW = "performance_too_low";

const clamp100 = (value: number): number => Math.min(100, Math.max(0, value));

export interface FactorStanding extends PerformanceFactor {
  /** 0–100, as the week leaves it. Under a negative `weight` a lower one is better. */
  value: number;
}

/** Why a job warned. Like a dismissal and its limit, `judgeWeek` marks one authored where the
 *  words are the campaign's (20-contract §7), since its key may be one the engine also has. */
export interface WarningCause {
  code: ReasonCode;
  messageKey: LocKey;
}

/** §7.21 — every reason counts the same warnings, so any of them can bring this one nearer. */
export interface DismissalLimit {
  code: ReasonCode;
  /** The line a dismissal for it would give. */
  messageKey: LocKey;
  /** Warnings that can still be given first. At 0 the next one for this reason dismisses. */
  warningsLeft: number;
}

export interface WeekJudgement {
  /** The job as the week leaves it, warnings included. */
  employment: Employment;
  /** §7.21 — what the factors come to, the score performance moves towards. */
  target?: number;
  factors: FactorStanding[];
  /** What this week was warned for. */
  causes: WarningCause[];
  /** Below the job's minimum but better than last week, which adds no warning. */
  recovering: boolean;
  /** Each reason the job can dismiss for, and how near it is once this week is over. */
  limits: DismissalLimit[];
  dismissal?: { code: ReasonCode; messageKey: LocKey; severanceWeeks: number };
}

/** The factors a campaign counts for a job. A job without any keeps the older movement. */
export const countedFactors = (job: JobDefinition, campaign: SimulationCampaign | undefined): readonly PerformanceFactor[] =>
  campaign?.performanceRules === "factors" ? job.performance.factors : [];

function factorValue(state: SimulationKindState, factor: PerformanceFactor, attendance: number): number {
  if (factor.source === "attendance") return attendance;
  const value = actorValue(state, factor.source, factor.key);
  return clamp100(factor.source === "item" ? value * 100 : value);
}

/** The factors' weighted mean. One with a negative weight counts by how far it is from 100. */
function factorScore(factors: readonly FactorStanding[]): number {
  const weight = factors.reduce((sum, f) => sum + Math.abs(f.weight), 0);
  const score = factors.reduce((sum, f) => sum + Math.abs(f.weight) * (f.weight < 0 ? 100 - f.value : f.value), 0);
  return Math.round(score / weight);
}

/** `rate` of the way to `target`, and always at least a point, so that no gap is left for good. */
function towards(performance: number, target: number, rate: number): number {
  const next = Math.round(performance + rate * (target - performance));
  return clamp100(next === performance && rate > 0 ? next + Math.sign(target - performance) : next);
}

/** A week in the held job: attendance, performance, then warnings. Nothing is applied. */
export function judgeWeek(
  state: SimulationKindState,
  held: Employment,
  job: JobDefinition,
  campaign: SimulationCampaign | undefined,
  attendanceConfig: AttendanceTrackingConfig | undefined,
  driftRate: number = PERFORMANCE_DRIFT_RATE,
  workBonus: number = PERFORMANCE_WORK_BONUS,
  withheld = false,
): WeekJudgement {
  const worked = state.player.flags["workedThisWeek"] === true;
  const weekly = worked ? 100 : 0;
  const attendanceRatio = attendanceConfig === undefined ? held.attendanceRatio
    : clamp100(Math.round((held.attendanceRatio * (attendanceConfig.windowWeeks - 1) + weekly) / attendanceConfig.windowWeeks));

  const factors = countedFactors(job, campaign)
    .map((f): FactorStanding => ({ ...f, value: factorValue(state, f, attendanceConfig === undefined ? weekly : attendanceRatio) }));
  const target = factors.length > 0 ? factorScore(factors) : undefined;
  const moved = target !== undefined ? towards(held.performance, target, driftRate)
    : worked ? clamp100(held.performance + workBonus)
      : clamp100(Math.round(held.performance + driftRate * (job.performance.weeklyDriftToward - held.performance)));
  // §7.18 — a held week raises no score and builds no time in the job.
  const performance = withheld ? Math.min(held.performance, moved) : moved;

  const employment: Employment = { ...held, performance, attendanceRatio, ...(withheld ? { startedWeek: held.startedWeek + 1 } : {}) };
  const judged: WeekJudgement = { employment, ...(target !== undefined ? { target } : {}), factors, causes: [], recovering: false, limits: [] };
  if (campaign?.employmentRules?.enforceTermination !== true) return judged;

  // §7.15 — judged after the attendance update, one warning a week at most.
  const current = { ...state, player: { ...state.player, career: { ...state.player.career, currentEmployment: employment } } };
  const low = target !== undefined && performance < job.performance.minimumAcceptable;
  const recovering = low && performance > held.performance;
  const reasons = [
    ...job.terminationRules.map((rule) => ({
      broken: evaluateSimulationCondition(rule.condition, current), authored: true, ownWarning: rule.warningMessageKey !== undefined,
      code: rule.code, messageKey: rule.messageKey, severanceWeeks: rule.severanceWeeks ?? 0, limit: rule.warningsBeforeTermination,
      warningKey: rule.warningMessageKey ?? "simulation.reason.termination_warning",
    })),
    ...(target !== undefined ? [{
      broken: low && !recovering, authored: false, ownWarning: false,
      code: PERFORMANCE_TOO_LOW, messageKey: `simulation.reason.${PERFORMANCE_TOO_LOW}`, severanceWeeks: 0,
      limit: job.performance.warningsBeforeTermination ?? PERFORMANCE_WARNINGS, warningKey: "simulation.reason.performance_warning",
    }] : []),
  ];
  const mark = <T extends object>(value: T, authored: boolean): T => (authored ? authoredRef(value) : value);
  const limits = reasons.filter((reason) => reason.broken);

  // §7.21 — a week that improves on a low score adds no warning, and clears none. Nor does a held one (§7.18).
  const kept = recovering || withheld;
  const warnings = limits.length > 0 ? held.warnings + 1 : kept ? held.warnings : 0;
  const { warningCauses, ...rest } = employment;
  const codes = limits.length > 0 ? limits.map((l) => l.code) : kept ? warningCauses : undefined;
  // §7.21 — the first week in a post warns before it dismisses, even where the job allows no
  // warnings: a promotion cannot be declined. Warnings brought back into the post still count.
  const spared = campaign.performanceRules === "factors" && held.warnings === 0 && state.calendar.currentWeek <= held.startedWeek + 1;
  const fired = spared ? undefined : limits.find((l) => warnings > l.limit);
  return {
    ...judged,
    employment: { ...rest, warnings, ...(campaign.performanceRules === "factors" && warnings > 0 && codes ? { warningCauses: codes } : {}) },
    causes: limits.map(({ code, warningKey, ownWarning }) => mark({ code, messageKey: warningKey }, ownWarning)),
    recovering,
    limits: reasons.map(({ code, messageKey, limit, authored }) => mark({ code, messageKey, warningsLeft: Math.max(0, limit - warnings) }, authored)),
    ...(fired ? { dismissal: mark({ code: fired.code, messageKey: fired.messageKey, severanceWeeks: fired.severanceWeeks }, fired.authored) } : {}),
  };
}

/** §7.20 — what asking for a raise would come to in the job held. */
export interface RaiseStanding {
  weeklyPayCents: Cents;
  /** What the job pays a new hire, and the most a raise can bring it to. */
  baseWeeklyPayCents: Cents;
  ceilingWeeklyPayCents: Cents;
  /** What a success adds. 0 once the pay is at the ceiling. */
  raiseCents: Cents;
  /** The first week a request is heard. */
  nextRequestWeek: number;
}

const DEFAULT_RAISE_BPS = 500;

const exactShare = (amount: Cents, basisPoints: number): bigint => (BigInt(amount) * BigInt(basisPoints)) / 10_000n;

/** Whether a balance can hold the most a raise could bring this wage to. */
export const ceilingFits = (basePayCents: Cents, ceilingBasisPoints: number): boolean =>
  BigInt(basePayCents) + exactShare(basePayCents, ceilingBasisPoints) <= BigInt(Number.MAX_SAFE_INTEGER);

/** `amount` × `basisPoints`, exact, down, and no more than a balance can hold. */
function share(amount: Cents, basisPoints: number): Cents {
  const exact = exactShare(amount, basisPoints);
  return Number(exact > BigInt(Number.MAX_SAFE_INTEGER) ? BigInt(Number.MAX_SAFE_INTEGER) : exact);
}

export function raiseStanding(career: CareerState, week: number, campaign: SimulationCampaign): RaiseStanding | undefined {
  const rules = campaign.raises;
  const held = career.currentEmployment;
  const job = campaign.jobs.find((j) => j.id === held?.jobId);
  if (!rules || !held || !job) return undefined;
  const baseWeeklyPayCents = job.compensation.baseWeeklyPayCents;
  const ceilingWeeklyPayCents = share(baseWeeklyPayCents, 10_000 + rules.ceilingBasisPoints);
  const raiseCents = Math.max(0, Math.min(ceilingWeeklyPayCents - held.weeklyPayCents, share(held.weeklyPayCents, campaign.negotiateRaiseBasisPoints ?? DEFAULT_RAISE_BPS)));
  const { raiseRequestedWeek } = career;
  return {
    weeklyPayCents: held.weeklyPayCents,
    baseWeeklyPayCents,
    ceilingWeeklyPayCents,
    raiseCents,
    nextRequestWeek: raiseRequestedWeek === undefined ? week : Math.max(week, raiseRequestedWeek + rules.waitWeeks),
  };
}

/** How many of the hundred rolls win a raise: the weighted charisma and performance, 5 to 95. */
export function raiseChance(state: SimulationKindState, rules: RaiseRules): number {
  const charisma = actorValue(state, "attribute", "charisma");
  const performance = state.player.career.currentEmployment?.performance ?? 0;
  return Math.min(95, Math.max(5, Math.round((charisma * rules.charismaPercent + performance * rules.performancePercent) / 100)));
}
