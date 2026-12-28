/**
 * Simulation kind — the two rivals that plan a whole week (10-simulation-kind.md §7.17).
 *
 * Both read only what `RivalTurn` carries: the options their own client would offer, their
 * own actor, and the campaign's public definitions. Neither draws randomness, so a rival is
 * reproducible from the game's seed through the checks and events it meets. Nothing here
 * names a campaign's ids: what to chase is read from the goals' conditions, and what a thing
 * does from its definition.
 */

import type { Condition } from "../../core/condition/types.js";
import { JOB_TIER_RANK, type CredentialLevel, type JobTier } from "./actor.js";
import type { AgentStrategy, JobDefinition, RivalTurn } from "./content.js";
import type { ActionType, GameAction } from "./plan.js";
import type { PlanningOption } from "./planning.js";

/** What separates one personality from another. */
export interface Temperament {
  /** Cash held back beyond a purchase or a tuition before it is made. */
  reserveCents: number;
  /** Study waits until the goals' tier is reached. */
  workFirst: boolean;
  /** Gives up full-time pay for a part-time post while a course runs. */
  partTimeToStudy: boolean;
  /** Sleeps below this energy. */
  restBelow: number;
  /** Looks after a need this far above the goals' floor for it. */
  margin: number;
  /** Exercise sessions in a week that needs them. */
  exercise: number;
}

/** Saves, studies early and keeps itself well. */
const STEADY: Temperament = { reserveCents: 60_000, workFirst: true, partTimeToStudy: true, restBelow: 45, margin: 15, exercise: 2 };
/** Holds the full-time job through the course and runs closer to the edge. */
const CLIMBER: Temperament = { reserveCents: 20_000, workFirst: false, partTimeToStudy: false, restBelow: 30, margin: 5, exercise: 1 };

/** What the goals ask for, as far as their conditions say it. */
interface Targets {
  cashCents: number;
  tier: JobTier;
  credentials: readonly string[];
  floors: Record<string, number>;
}

function leaves(condition: Condition): Condition[] {
  if ("all" in condition) return condition.all.flatMap(leaves);
  if ("any" in condition) return condition.any.flatMap(leaves);
  return [condition];
}

function targetsOf(turn: RivalTurn): Targets {
  const targets: Targets = { cashCents: 0, tier: "entry", credentials: [], floors: {} };
  const tiers: JobTier[] = [];
  for (const leaf of turn.goals.flatMap((g) => leaves(g.conditions))) {
    if ("exists" in leaf) {
      const { collection, where } = leaf.exists;
      if (collection === "player.education.credentials" && "field" in where && where.field === "level") {
        targets.credentials = Array.isArray(where.value) ? where.value as string[] : [String(where.value)];
      }
      continue;
    }
    if (!("field" in leaf)) continue;
    const { field, operator, value } = leaf;
    if (field === "player.career.highestTierAchieved" && typeof value === "string") tiers.push(value as JobTier);
    if (typeof value !== "number" || !operator.startsWith("greater")) continue;
    if (field === "player.finances.cashCents") targets.cashCents = Math.max(targets.cashCents, value);
    if (field.startsWith("player.needs.")) targets.floors[field.slice("player.needs.".length)] = value;
  }
  // "Any of skilled or better" asks for the least of them.
  if (tiers.length > 0) targets.tier = tiers.sort((a, b) => JOB_TIER_RANK[a] - JOB_TIER_RANK[b])[0]!;
  return targets;
}

/** The ids a condition tree demands equality with, for `field`. */
function named(condition: Condition, field: string): string[] {
  if ("exists" in condition) return named(condition.exists.where, field);
  return leaves(condition).flatMap((leaf) => ("field" in leaf && leaf.field === field && typeof leaf.value === "string" ? [leaf.value] : []));
}

function chooser(temper: Temperament, turn: RivalTurn): () => GameAction | undefined {
  const { actor, content, options } = turn;
  const targets = targetsOf(turn);
  const cash = actor.finances.cashCents;
  const needs = actor.needs;
  const done = (type: ActionType, targetId?: string): number =>
    turn.taken.filter((a) => a.type === type && (targetId === undefined || a.targetId === targetId)).length;

  const option = (type: ActionType, targetId?: string): PlanningOption | undefined =>
    options.find((o) => o.actionType === type && o.targetId === targetId && o.available);
  const act = (chosen: PlanningOption): GameAction => ({
    id: "",
    type: chosen.actionType,
    actorId: actor.identity.actorId,
    ...(chosen.targetId !== undefined ? { targetId: chosen.targetId } : {}),
    parameters: chosen.choiceId !== undefined ? { choiceId: chosen.choiceId } : {},
  });

  /** The first hop towards the nearest place that lists `type`, when the journey and `spare`
   *  units after it fit in the week. `undefined` when already there or out of reach. */
  const travel = (type: ActionType, spare = 0): GameAction | undefined => {
    const at = (id: string) => content.locations.find((l) => l.id === id);
    if (at(actor.currentLocationId)?.actionTypes.includes(type)) return undefined;
    const queue: { id: string; path: string[]; cost: number }[] = [{ id: actor.currentLocationId, path: [], cost: 0 }];
    const seen = new Set([actor.currentLocationId]);
    for (let next = queue.shift(); next; next = queue.shift()) {
      if (at(next.id)?.actionTypes.includes(type)) {
        const hop = next.cost + spare <= turn.remainingTimeUnits ? option("travel", next.path[0]) : undefined;
        return hop && act(hop);
      }
      for (const id of at(next.id)?.connections ?? []) {
        if (seen.has(id)) continue;
        seen.add(id);
        queue.push({ id, path: [...next.path, id], cost: next.cost + (at(id)?.travelTimeUnits ?? 0) });
      }
    }
    return undefined;
  };

  /** Does `type` here, or starts towards where it can be done. */
  const go = (type: ActionType, targetId?: string, spare = 1): GameAction | undefined => {
    const here = option(type, targetId);
    return here ? act(here) : travel(type, spare);
  };

  const job = content.jobs.find((j) => j.id === actor.career.currentEmployment?.jobId);
  const enrolled = actor.education.enrollments.find((e) => e.status === "active");
  const credentialed = targets.credentials.length === 0
    || actor.education.credentials.some((c) => targets.credentials.includes(c.level as CredentialLevel));
  const tiered = JOB_TIER_RANK[actor.career.highestTierAchieved] >= JOB_TIER_RANK[targets.tier];
  const owned = (definitionId: string): number =>
    actor.inventory.filter((i) => i.definitionId === definitionId).reduce((sum, i) => sum + i.quantity, 0);
  const weekly = (j: JobDefinition) => j.compensation.baseWeeklyPayCents;
  const skillSum = (path: string): number => content.jobs.filter((j) => j.careerPathId === path)
    .reduce((sum, j) => sum + (j.hiringCheck?.skill ? actor.skills[j.hiringCheck.skill] ?? 0 : 0), 0);

  function answer(): GameAction | undefined {
    for (const pending of turn.pendingEventResponses) {
      if (done("respond_to_event", pending.id) > 0) continue;
      const cheapest = options
        .filter((o) => o.actionType === "respond_to_event" && o.targetId === pending.id && o.available)
        .map((o, index) => ({ o, index }))
        // A campaign lists its free way out last; take it over anything that costs.
        .sort((a, b) => a.o.moneyCostCents - b.o.moneyCostCents || a.o.timeCost - b.o.timeCost || b.index - a.index)[0];
      if (cheapest) return act(cheapest.o);
    }
    return undefined;
  }

  function payRent(): GameAction | undefined {
    const owed = actor.housing.overdueRentCents;
    return owed > 0 && cash >= owed && done("pay_bills") === 0 ? go("pay_bills", undefined, 0) : undefined;
  }

  function sleep(below: number): GameAction | undefined {
    return needs.energy < below && done("rest") < 2 ? go("rest", undefined, 0) : undefined;
  }

  /** The post worth applying for: a higher tier, a way into work, or the other number of
   *  hours at the same tier. */
  function seek(): GameAction | undefined {
    if (actor.career.pendingApplications.length > 0 || done("apply_for_job") > 0) return undefined;
    const studying = temper.partTimeToStudy && !credentialed && (enrolled !== undefined || (tiered && cash >= temper.reserveCents));
    const shortOfTime = studying || (credentialed && tiered && cash >= targets.cashCents && needs.happiness < (targets.floors["happiness"] ?? 0));
    const rank = (j: JobDefinition) => JOB_TIER_RANK[j.tier];
    const wanted = content.jobs.filter((candidate) => {
      if (!job) return true;
      if (rank(candidate) > rank(job)) return true;
      if (candidate.careerPathId !== job.careerPathId || rank(candidate) !== rank(job)) return false;
      return shortOfTime
        ? candidate.schedule.weeklyTimeCost < job.schedule.weeklyTimeCost
        : weekly(candidate) > weekly(job);
    }).sort((a, b) =>
      rank(b) - rank(a)
      || (shortOfTime && !job ? 0 : shortOfTime ? a.schedule.weeklyTimeCost - b.schedule.weeklyTimeCost : weekly(b) - weekly(a))
      || skillSum(b.careerPathId) - skillSum(a.careerPathId)
      || a.id.localeCompare(b.id, "en-US-POSIX"));
    if (wanted.length === 0) return undefined;

    for (const candidate of wanted) {
      const apply = option("apply_for_job", candidate.id);
      if (apply) return act(apply);
    }
    if (done("search_for_work") === 0) return go("search_for_work", undefined, 1);

    // Nothing on offer is open: buy what the best of them asks to be worn or owned.
    for (const candidate of wanted) {
      for (const requirement of candidate.requirements) {
        for (const item of named(requirement.condition, "definitionId")) {
          const price = content.items.find((i) => i.id === item)?.purchasePriceCents;
          if (price !== undefined && owned(item) === 0 && cash >= price + 5_000) return go("shop", item);
        }
      }
    }
    return travel("apply_for_job", 1);
  }

  function learn(): GameAction | undefined {
    if (enrolled) {
      for (const type of ["attend_class", "study"] as const) {
        if (done(type, enrolled.courseId) > 0) continue;
        const next = go(type, enrolled.courseId, 0);
        if (next) return next;
      }
      return undefined;
    }
    if (credentialed || (temper.workFirst && !tiered) || done("enroll_course") > 0) return undefined;
    const course = content.courses
      .filter((c) => targets.credentials.includes(c.awardsCredential ?? "") && cash >= c.tuitionCents + temper.reserveCents)
      .sort((a, b) => a.durationWeeks - b.durationWeeks || a.tuitionCents - b.tuitionCents || a.id.localeCompare(b.id, "en-US-POSIX"))[0];
    return course && go("enroll_course", course.id, 2);
  }

  function work(): GameAction | undefined {
    return job && done("work") === 0 ? go("work", undefined, 0) : undefined;
  }

  /** A week of each consumable in the cupboard, a month once money is easy. */
  function provision(): GameAction | undefined {
    const groups = [...new Set(content.items.flatMap((i) => (i.consumable ? [i.consumable.group] : [])))].sort();
    for (const group of groups) {
      const items = content.items.filter((i) => i.consumable?.group === group);
      const held = items.reduce((sum, i) => sum + owned(i.id), 0);
      const flush = cash >= 40_000 + temper.reserveCents;
      if (held >= (flush ? 4 : 1)) continue;
      // Poorer food is cheaper; take the dearer only with money to spare.
      const byPrice = [...items].sort((a, b) => a.purchasePriceCents - b.purchasePriceCents || a.id.localeCompare(b.id, "en-US-POSIX"));
      for (const item of cash >= 20_000 ? byPrice.reverse() : byPrice) {
        if (cash < item.purchasePriceCents) continue;
        const next = go("shop", item.id, 0);
        if (next) return next;
      }
    }
    return undefined;
  }

  function wellbeing(): GameAction | undefined {
    const short = (need: "happiness" | "health") => needs[need] < (targets.floors[need] ?? 40) + temper.margin;
    if (!short("happiness") && !short("health")) return undefined;
    if (short("happiness") && cash >= 40_000 + temper.reserveCents && done("shop") === 0) {
      const comfort = content.items
        .filter((i) => owned(i.id) === 0 && i.effects.some((e) => e.target === "player.needs.happiness" && e.value > 0))
        .sort((a, b) => a.purchasePriceCents - b.purchasePriceCents || a.id.localeCompare(b.id, "en-US-POSIX"))[0];
      const next = comfort && go("shop", comfort.id, 0);
      if (next) return next;
    }
    return needs.energy > 20 && done("exercise") < temper.exercise ? go("exercise", undefined, 0) : undefined;
  }

  return () => answer() ?? payRent() ?? sleep(temper.restBelow) ?? seek() ?? learn() ?? work()
    ?? provision() ?? wellbeing() ?? sleep(70);
}

function strategy(id: string, temper: Temperament): AgentStrategy {
  return {
    id,
    selectActions(_view, _agent, turn): GameAction[] {
      const next = turn && chooser(temper, turn)();
      return next ? [next] : [];
    },
  };
}

export const steadyStrategy = strategy("steady", STEADY);
export const climberStrategy = strategy("climber", CLIMBER);

