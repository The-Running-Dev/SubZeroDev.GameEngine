/**
 * Simulation kind — the two rivals that plan a whole week (10-simulation-kind.md §7.18).
 *
 * Both read only what `RivalTurn` carries: the options their own client would offer, their
 * own actor, and the campaign's public definitions. Neither draws randomness, so a rival is
 * reproducible from the game's seed through the checks and events it meets. Nothing here
 * names a campaign's ids: what to chase is read from the goals' conditions, and what a thing
 * does from its definition.
 */

import type { Condition } from "../../core/condition/types.js";
import { JOB_TIER_RANK, type CredentialLevel, type JobTier } from "./actor.js";
import { CASH_AND_SAVINGS } from "./conditions.js";
import type { AgentStrategy, JobDefinition, RivalTurn } from "./content.js";
import type { ActionType, GameAction } from "./plan.js";
import type { PlanningOption } from "./planning.js";

/** What separates one personality from another. */
export interface Temperament {
  /** Cash held back beyond a purchase or a tuition before it is made. */
  reserveCents: number;
  /** Sleeps below this energy. */
  restBelow: number;
  /** Looks after a need this far above the goals' floor for it. */
  margin: number;
  /** Never applies for a post above the tier the goals ask for. */
  settles: boolean;
  /** Exercise sessions in a week that needs them. */
  exercise: number;
  /** What it takes to move to a better home. */
  home: { wage: number; slack: number; cashCents: number };
}

/** Saves before it studies, stops climbing once it has what the goals ask, and keeps well. */
const STEADY: Temperament = { reserveCents: 100_000, restBelow: 45, margin: 15, settles: true, exercise: 3, home: { wage: 1.2, slack: 40, cashCents: 100_000 } };
/** Studies on thinner savings, keeps reaching for the next post and runs closer to the edge. */
const CLIMBER: Temperament = { reserveCents: 70_000, restBelow: 30, margin: 10, settles: false, exercise: 3, home: { wage: 1.2, slack: 40, cashCents: 40_000 } };

/** What the goals ask for, as far as their conditions say it. */
interface Targets {
  cashCents: number;
  /** A goal counts only the cash in hand, so savings would hold it back. */
  inHand: boolean;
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
  const targets: Targets = { cashCents: 0, inHand: false, tier: "entry", credentials: [], floors: {} };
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
    if (field === "player.finances.cashCents" || field === CASH_AND_SAVINGS) targets.cashCents = Math.max(targets.cashCents, value);
    if (field === "player.finances.cashCents") targets.inHand = true;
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
  // What counts towards a money goal, which is more than the cash in hand once money can be put by.
  const towardGoal = actor.finances.cashCents + actor.finances.savingsCents;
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
  /** What the held post pays now, raises included. */
  const paid = actor.career.currentEmployment?.weeklyPayCents ?? 0;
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

  /** Whether a post is the shorter-hours one on its path. */
  const partTimeHours = (j: JobDefinition) => content.jobs.some((other) =>
    other.careerPathId === j.careerPathId && other.tier === j.tier && other.schedule.weeklyTimeCost > j.schedule.weeklyTimeCost);

  const rank = (j: JobDefinition) => JOB_TIER_RANK[j.tier];
  /** Whether the skills a post asks for are there. What it asks to be worn can be bought. */
  const skilledFor = (j: JobDefinition) => j.requirements.flatMap((r) => leaves(r.condition)).every((leaf) =>
    !("field" in leaf) || !leaf.field.startsWith("player.skills.") || typeof leaf.value !== "number"
    || (actor.skills[leaf.field.slice("player.skills.".length)] ?? 0) >= leaf.value);

  /** A course fits beside a post that takes no more than half the longest week. */
  const longest = Math.max(0, ...content.jobs.map((j) => j.schedule.weeklyTimeCost));
  const roomFor = (j: JobDefinition) => j.schedule.weeklyTimeCost * 2 <= longest;

  /** A course and the longest week's work do not fit together. Study starts once the goals' tier is reached and a tuition is saved. */
  const course = credentialed ? undefined : content.courses
    .filter((c) => targets.credentials.includes(c.awardsCredential ?? ""))
    .sort((a, b) => a.durationWeeks - b.durationWeeks || a.tuitionCents - b.tuitionCents || a.id.localeCompare(b.id, "en-US-POSIX"))[0];
  const studying = enrolled !== undefined
    || (course !== undefined && tiered && cash >= course.tuitionCents + temper.reserveCents)
    // Once the hours are given up, stay with the plan while the tuition is still there.
    || (course !== undefined && tiered && job !== undefined && roomFor(job) && cash >= course.tuitionCents);
  /** What must be kept back for the study still to come. */
  const saving = course ? course.tuitionCents + temper.reserveCents : 0;

  /** The post worth applying for: a higher tier, a way into work, or the other number of
   *  hours. */
  function seek(): GameAction | undefined {
    if (actor.career.pendingApplications.length > 0 || done("apply_for_job") > 0) return undefined;
    // With the money made and unhappy, the hours are better spent getting well.
    const shortOfTime = studying || (credentialed && tiered && towardGoal >= targets.cashCents && needs.happiness < (targets.floors["happiness"] ?? 0));
    const wanted = content.jobs.filter((candidate) => {
      // Out of work, take what takes anyone. The step up can come once the rent is covered.
      if (!job) return candidate.tier === "entry";
      if (shortOfTime) {
        return candidate.careerPathId === job.careerPathId && candidate.schedule.weeklyTimeCost < job.schedule.weeklyTimeCost;
      }
      if (rank(candidate) > rank(job)) return skilledFor(candidate) && !(temper.settles && rank(candidate) > JOB_TIER_RANK[targets.tier]);
      return candidate.careerPathId === job.careerPathId && rank(candidate) === rank(job) && weekly(candidate) > paid;
    }).filter((candidate) => shortOfTime || !partTimeHours(candidate))
      .sort((a, b) =>
        rank(b) - rank(a)
        || weekly(b) - weekly(a)
        || skillSum(b.careerPathId) - skillSum(a.careerPathId)
        || a.id.localeCompare(b.id, "en-US-POSIX"));
    if (wanted.length === 0) return undefined;

    for (const candidate of wanted) {
      const apply = option("apply_for_job", candidate.id);
      if (apply) return act(apply);
    }
    // Look only while none of them is posted: a posting stays posted.
    const posted = new Set(options.filter((o) => o.actionType === "apply_for_job").map((o) => o.targetId));
    if (!wanted.some((candidate) => posted.has(candidate.id)) && done("search_for_work") === 0) {
      return go("search_for_work", undefined, 1);
    }

    // Nothing on offer is open: buy what the best of them asks to be worn or owned.
    for (const candidate of wanted) {
      for (const requirement of candidate.requirements) {
        for (const item of named(requirement.condition, "definitionId")) {
          const price = content.items.find((i) => i.id === item)?.purchasePriceCents;
          if (price !== undefined && owned(item) === 0 && cash >= price + 5_000) return go("shop", item);
        }
      }
    }
    // Elsewhere, a posting reads as out of place rather than out of reach.
    const elsewhere = wanted.some((candidate) =>
      options.some((o) => o.actionType === "apply_for_job" && o.targetId === candidate.id && o.reasonCode === "wrong_location"));
    return elsewhere ? travel("apply_for_job", 1) : undefined;
  }

  function learn(): GameAction | undefined {
    if (enrolled) {
      for (const type of ["study", "attend_class"] as const) {
        if (done(type, enrolled.courseId) > 0) continue;
        const next = go(type, enrolled.courseId, 0);
        if (next) return next;
      }
      return undefined;
    }
    if (!course || !studying || done("enroll_course") > 0 || (job && !roomFor(job))) return undefined;
    return cash >= course.tuitionCents ? go("enroll_course", course.id, 2) : undefined;
  }

  /** The reading goes with them, so it is done wherever the week finds them, before the
   *  week's time is spent on anything else. */
  function read(): GameAction | undefined {
    const here = enrolled && done("study", enrolled.courseId) === 0 ? option("study", enrolled.courseId) : undefined;
    return here && act(here);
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
      // Rent comes before food, until hunger starts to tell.
      const rent = actor.housing.weeklyCostCents + actor.housing.utilitiesCents + actor.housing.transportCents;
      const spare = needs.satiety <= 25 ? cash : cash - rent;
      const byPrice = [...items].sort((a, b) => a.purchasePriceCents - b.purchasePriceCents || a.id.localeCompare(b.id, "en-US-POSIX"));
      for (const item of cash >= 20_000 ? byPrice.reverse() : byPrice) {
        if (spare < item.purchasePriceCents) continue;
        const next = go("shop", item.id, 0);
        if (next) return next;
      }
    }
    return undefined;
  }

  function wellbeing(): GameAction | undefined {
    const short = (need: "happiness" | "health") => needs[need] < (targets.floors[need] ?? 40) + temper.margin;
    if (!short("happiness") && !short("health")) return undefined;
    if (short("happiness") && cash >= temper.reserveCents + saving) {
      const comfort = content.items
        .filter((i) => owned(i.id) === 0 && i.effects.some((e) => e.target === "player.needs.happiness" && e.value > 0))
        .sort((a, b) => a.purchasePriceCents - b.purchasePriceCents || a.id.localeCompare(b.id, "en-US-POSIX"))[0];
      const next = comfort && go("shop", comfort.id, 0);
      if (next) return next;
    }
    return needs.energy > 20 && done("exercise") < temper.exercise ? go("exercise", undefined, 0) : undefined;
  }

  /** A home that lifts it each week, once the wage carries the charge with this temperament's
   *  room to spare and the cash for moving leaves what it insists on keeping. */
  function moveUp(beforeWork = false): GameAction | undefined {
    if (!job || enrolled || !credentialed || done("move_housing") > 0) return undefined;
    const { wage, slack, cashCents } = temper.home;
    if (actor.housing.overdueRentCents > 0 || needs.happiness >= (targets.floors["happiness"] ?? 0) + slack) return undefined;
    const lift = (id: string) => content.housing.find((h) => h.id === id)?.happinessModifier ?? 0;
    const upfront = (h: typeof content.housing[number]) => h.upfrontCostCents + (h.depositCents ?? 0);
    const home = content.housing
      .filter((h) => !turn.takenHomes.includes(h.id) && h.happinessModifier >= lift(actor.housing.definitionId) + 10
        && (h.weeklyCostCents + (h.utilitiesCents ?? 0) + (h.transportCents ?? 0)) * wage <= paid
        && cash >= upfront(h)
        && towardGoal - upfront(h) >= cashCents)
      .sort((a, b) => b.happinessModifier - a.happinessModifier || a.weeklyCostCents - b.weeklyCostCents
        || a.id.localeCompare(b.id, "en-US-POSIX"))
      .find((h) => option("move_housing", h.id) || options.some((o) =>
        o.actionType === "move_housing" && o.targetId === h.id && o.reasonCode === "wrong_location"));
    if (!home) return undefined;
    const cost = options.find((o) => o.actionType === "move_housing" && o.targetId === home.id)!.timeCost;
    if (beforeWork) {
      // Signed before the shift, so only from home; a week with no room for both is not the week.
      const here = option("move_housing", home.id);
      const hours = done("work") === 0 ? job!.schedule.weeklyTimeCost : 0;
      return here && turn.remainingTimeUnits >= cost + hours ? act(here) : undefined;
    }
    return go("move_housing", home.id, cost);
  }

  /** Asked at work, whenever the employer will hear it. */
  function askRaise(): GameAction | undefined {
    const here = content.raises && !enrolled && credentialed && done("negotiate_job_terms") === 0 ? option("negotiate_job_terms") : undefined;
    return here && act(here);
  }

  const amount = (type: ActionType, amountCents: number): GameAction | undefined => {
    const next = go(type, undefined, 0);
    return next && next.type === type ? { ...next, parameters: { amountCents } } : next;
  };

  /** Savings come out when the cash in hand is running short. */
  function draw(): GameAction | undefined {
    const held = actor.finances.savingsCents;
    return held > 0 && cash < temper.reserveCents / 2 && done("withdraw_savings") === 0 ? amount("withdraw_savings", held) : undefined;
  }

  /** With nothing left to pay for, what it does not need in hand goes out of a thief's reach. */
  function bankIt(): GameAction | undefined {
    if (targets.inHand || !content.locations.some((l) => l.actionTypes.includes("withdraw_savings")) || !credentialed || done("deposit_savings") > 0) return undefined;
    return cash > temper.reserveCents + 60_000 ? amount("deposit_savings", cash - temper.reserveCents) : undefined;
  }

  // The week's wage comes before anything that spends the week's time, except a change of
  // hours: the office is too far from the job to visit after it, so that week's shift is missed.
  const changingHours = studying && job !== undefined && !roomFor(job);
  // Nor does a step up wait for a free afternoon, once there is something saved to live on.
  const climbing = job !== undefined && !tiered && cash >= temper.reserveCents / 4
    && content.jobs.some((c) => rank(c) > rank(job) && !partTimeHours(c) && skilledFor(c));
  return () => answer() ?? payRent() ?? draw() ?? read() ?? sleep(temper.restBelow) ?? (changingHours || climbing ? seek() : undefined) ?? moveUp(true) ?? work() ?? askRaise()
    ?? (needs.satiety > 0 ? learn() : undefined) ?? moveUp() ?? provision() ?? seek() ?? learn() ?? wellbeing() ?? bankIt() ?? sleep(70)
    // A week ends at home, a step from everywhere the next one starts.
    ?? travel("rest");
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

