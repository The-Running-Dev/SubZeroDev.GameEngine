/**
 * Simulation kind — rules shared by the action resolvers and the week systems (10 §7.15–§7.16).
 *
 * Each rule takes the state or actor it acts on and returns the next one with the
 * `StateChange`s that explain it, so the same transition reads the same wherever it happens.
 */

import type { RngHandle } from "../../core/determinism/types.js";
import type { StateChange } from "../../core/kernel/reasons.js";
import { JOB_TIER_RANK, type ActorState, type CareerState, type Credential, type Employment, type FinancialState, type InventoryItem, type JobStanding, type NeedKey, type NeedState, type RelationshipState } from "./actor.js";
import type { BorrowingRules, SimulationCampaign, SimulationNeedDeltas } from "./campaign.js";
import type { CheckDefinition, CourseDefinition, EventDefinition, EventOutcome, JobDefinition, Reward } from "./content.js";
import { derivedValueResolver } from "./derived.js";
import { insertStatusEffect } from "./modifiers.js";
import type { Cents, Modifier, SimulationKindState, StatusEffect } from "./state.js";

export interface Ruled {
  state: SimulationKindState;
  changes: StateChange[];
}

const clamp100 = (value: number): number => Math.min(100, Math.max(0, value));

/** Signed deltas to base needs, clamped once, one change per need that moved, in sorted order. */
export function applyNeedDeltas(
  needs: NeedState,
  deltas: SimulationNeedDeltas,
  reason: string,
  pathPrefix = "player",
): { needs: NeedState; changes: StateChange[] } {
  const next = { ...needs };
  const changes: StateChange[] = [];
  for (const key of (Object.keys(deltas) as NeedKey[]).sort()) {
    const before = next[key];
    const after = clamp100(before + deltas[key]!);
    if (after === before) continue;
    next[key] = after;
    changes.push({ path: `${pathPrefix}.needs.${key}`, op: "set", value: after, previous: before, reason, visible: true });
  }
  return { needs: next, changes };
}

/** `highestTierAchieved` is the higher of what it was and the job now held. */
export function reachTier<A extends ActorState>(actor: A, job: JobDefinition, pathPrefix: string, visible: boolean): { actor: A; changes: StateChange[] } {
  const before = actor.career.highestTierAchieved;
  if (JOB_TIER_RANK[job.tier] <= JOB_TIER_RANK[before]) return { actor, changes: [] };
  return {
    actor: { ...actor, career: { ...actor.career, highestTierAchieved: job.tier } },
    changes: [{ path: `${pathPrefix}.career.highestTierAchieved`, op: "set", value: job.tier, previous: before, reason: "career_tier_reached", visible }],
  };
}

/** `standing` is what `leaveStanding` kept, for someone hired back. */
export function newEmployment(job: JobDefinition, week: number, standing?: JobStanding): Employment {
  return {
    jobId: job.id,
    employerId: job.employerId,
    startedWeek: week,
    performance: 50,
    attendanceRatio: 100,
    warnings: 0,
    weeklyPayCents: job.compensation.baseWeeklyPayCents,
    weeksAtCurrentPay: 0,
    ...standing,
  };
}

/** §7.21 — keeps how the held job stood, so that leaving it and coming back clears nothing.
 *  A dismissal has spent the warnings, and leaves only the score. */
export function leaveStanding(career: CareerState, dismissed = false): CareerState {
  const held = career.currentEmployment;
  if (!held) return career;
  const { jobId, performance, attendanceRatio, warnings, warningCauses } = held;
  const standing: JobStanding = dismissed ? { jobId, performance }
    : { jobId, performance, attendanceRatio, warnings, ...(warningCauses ? { warningCauses } : {}) };
  return { ...career, formerStandings: [...(career.formerStandings ?? []).filter((s) => s.jobId !== jobId), standing] };
}

/** Closes the held job into `career.history`. The caller decides what replaces it. */
export function endEmployment<A extends ActorState>(actor: A, jobs: readonly JobDefinition[], week: number, endReason: string): A {
  const held = actor.career.currentEmployment;
  if (!held) return actor;
  const career = { ...actor.career };
  delete career.currentEmployment;
  return {
    ...actor,
    career: {
      ...career,
      history: [...career.history, {
        jobId: held.jobId,
        employerId: held.employerId,
        tier: jobs.find((j) => j.id === held.jobId)?.tier ?? "entry",
        startedWeek: held.startedWeek,
        endedWeek: week,
        endReason,
        finalPerformance: held.performance,
      }],
    },
  };
}

/** What a kept standing brings back that a stranger to the job would not start with. */
function standingChanges(standing: Partial<JobStanding>, pathPrefix: string, visible: boolean): StateChange[] {
  const { performance = 50, attendanceRatio = 100, warnings = 0 } = standing;
  const at = `${pathPrefix}.career.currentEmployment`;
  return [
    ...(performance !== 50 ? [{ path: `${at}.performance`, op: "set" as const, value: performance, reason: "job_standing_kept", visible }] : []),
    ...(attendanceRatio !== 100 ? [{ path: `${at}.attendanceRatio`, op: "set" as const, value: attendanceRatio, reason: "job_standing_kept", visible }] : []),
    ...(warnings > 0 ? [{ path: `${at}.warnings`, op: "set" as const, value: warnings, reason: "job_standing_kept", visible }] : []),
  ];
}

/** Takes `job`, closing whatever was held. */
export function takeJob<A extends ActorState>(
  actor: A,
  job: JobDefinition,
  jobs: readonly JobDefinition[],
  week: number,
  pathPrefix: string,
  visible: boolean,
  recordTier: boolean,
  keepStanding = false,
): { actor: A; changes: StateChange[] } {
  const previous = actor.career.currentEmployment?.jobId;
  const left: A = keepStanding ? { ...actor, career: leaveStanding(actor.career) } : actor;
  const closed = endEmployment(left, jobs, week, "job_ended");
  const standing = closed.career.formerStandings?.find((s) => s.jobId === job.id);
  const hired: A = { ...closed, career: { ...closed.career, currentEmployment: newEmployment(job, week, standing) } };
  const tier = recordTier ? reachTier(hired, job, pathPrefix, visible) : { actor: hired, changes: [] };
  return {
    actor: tier.actor,
    changes: [
      ...(previous !== undefined
        ? [{ path: `${pathPrefix}.career.history.${previous}`, op: "set" as const, value: "job_ended", reason: "job_ended", visible }]
        : []),
      {
        path: `${pathPrefix}.career.currentEmployment.jobId`, op: "set", value: job.id,
        ...(previous !== undefined ? { previous } : {}), reason: "job_started", visible,
      },
      ...(standing ? standingChanges(standing, pathPrefix, visible) : []),
      ...tier.changes,
    ],
  };
}

export type CheckDegree = "critical_failure" | "failure" | "success" | "critical";
const DEGREES: readonly CheckDegree[] = ["success", "critical", "failure", "critical_failure"];

/** §6.10 — an item at zero condition is owned but does nothing: no effects, no running cost, no
 *  transport, no help on a check. `broken` is a separate stored fact and does not decide this. */
export const isUsable = (item: Pick<InventoryItem, "condition">): boolean => item.condition > 0;

/** The odds a check can be held to. A lower bound above the upper gives way to it. */
function chanceBounds(check: CheckDefinition): [number, number] {
  const most = check.maximumChance ?? 95;
  return [Math.min(check.minimumChance ?? 5, most), most];
}

/** What an actor has of something a check or a job reads, with every active effect. An item is 1 or 0. */
export function actorValue(state: SimulationKindState, source: string, key: string): number {
  const effective = (path: `player.${string}`, base: number): number => derivedValueResolver.resolve(path as never, base, state.activeEffects);
  const player = state.player;
  switch (source) {
    case "skill": return effective(`player.skills.${key}`, player.skills[key] ?? 0);
    case "attribute": return effective(`player.attributes.${key}`, (player.attributes as unknown as Record<string, number>)[key] ?? 0);
    case "need": return effective(`player.needs.${key}`, (player.needs as unknown as Record<string, number>)[key] ?? 0);
    case "reputation": return effective(`player.reputation.${key}`, player.reputation[key] ?? 0);
    case "relationship": return player.relationships.find((r) => r.npcId === key)?.affinity ?? 0;
    case "item": return player.inventory.some((i) => i.definitionId === key && isUsable(i)) ? 1 : 0;
    default: return 0;
  }
}

/** 50 + the named skill or attribute − difficulty + the weighted modifiers, held to the
 *  definition's own bounds (default 5–95). */
export function checkChance(state: SimulationKindState, check: CheckDefinition): number {
  const valueOf = (source: string, key: string): number => actorValue(state, source, key);
  const value = check.skill !== undefined ? valueOf("skill", check.skill)
    : check.attribute !== undefined ? valueOf("attribute", check.attribute) : 0;
  const weighted = (check.modifiers ?? []).reduce((sum, m) => sum + m.weight * valueOf(m.source, m.key), 0);
  const chance = Math.round(50 + value - check.difficulty + weighted);
  const [least, most] = chanceBounds(check);
  return Math.min(most, Math.max(least, chance));
}

/** §7.16 — whether anything in the game could move a check's odds. What it reads is not asked how far
 *  it can go: a skill, a need or an item may stand anywhere by the time the check is settled. */
export function chanceMayChange(check: CheckDefinition): boolean {
  const [least, most] = chanceBounds(check);
  const reads = check.skill !== undefined || check.attribute !== undefined || (check.modifiers ?? []).some((m) => m.weight !== 0);
  return reads && least < most;
}

/** What a roll from 1 to 100 comes to against a chance. Neither the chance nor a margin need be whole. */
function gradeRoll(check: CheckDefinition, chance: number, roll: number): CheckDegree {
  if (roll <= chance) {
    return check.criticalSuccessMargin !== undefined && chance - roll >= check.criticalSuccessMargin ? "critical" : "success";
  }
  return check.criticalFailureMargin !== undefined && roll - chance >= check.criticalFailureMargin ? "critical_failure" : "failure";
}

const heldTo = (least: number, most: number, value: number): number => Math.min(most, Math.max(least, value));

/** §7.16 — how many of the hundred rolls pass at the odds as they stand. */
export function passingRolls(state: SimulationKindState, check: CheckDefinition): number {
  return heldTo(0, 100, Math.floor(checkChance(state, check)));
}

const WHOLE_CHANCES: readonly number[] = Array.from({ length: 101 }, (_, chance) => chance);

/** §7.16 — every degree a check could still come to, wherever its odds may move. A chance is rounded
 *  and then held to the bounds, so it is a whole number between them or a bound itself. */
export function possibleDegrees(state: SimulationKindState, check: CheckDefinition): CheckDegree[] {
  const now = checkChance(state, check);
  const [least, most] = chanceMayChange(check) ? chanceBounds(check) : [now, now];
  // Past 0 and 100, a whole chance brings nothing that a bound or 0 or 100 does not.
  const chances = [least, ...WHOLE_CHANCES.filter((chance) => chance > least && chance < most), most];
  const open = new Set(chances.flatMap((chance) => {
    // On either side of the chance, the nearest roll and the furthest bring every degree that side has.
    const nearest = Math.floor(chance);
    return [1, nearest, nearest + 1, 100].map((roll) => gradeRoll(check, chance, heldTo(1, 100, roll)));
  }));
  return DEGREES.filter((degree) => open.has(degree));
}

export function rollCheck(state: SimulationKindState, check: CheckDefinition, rng: RngHandle): CheckDegree {
  const chance = checkChance(state, check);
  // A result only one way open draws nothing, unless a margin still grades it.
  if (chance >= 100 && check.criticalSuccessMargin === undefined) return "success";
  if (chance <= 0 && check.criticalFailureMargin === undefined) return "failure";
  return gradeRoll(check, chance, rng.nextPercent());
}

export const passed = (degree: CheckDegree): boolean => degree === "success" || degree === "critical";

/** §7.19 — whether some place lets savings out again. Where none does, nothing new is shown. */
export const savingsOpen = (content: SimulationCampaign): boolean => content.locations.some((l) => l.actionTypes.includes("withdraw_savings"));

/** Cash moves by `delta`; a loss stops at zero and never deepens a debt already there. */
export function adjustCash(cash: number, delta: number): number {
  return delta >= 0 ? cash + delta : Math.max(Math.min(cash, 0), cash + delta);
}

/** §7.17 — what a lender allows, or `undefined` where the campaign sets no limit. */
export interface BorrowingStanding {
  limitCents: Cents;
  /** What may still be borrowed: never below zero, however far the debt has passed the limit, and
   *  never more than `cashCents` can take. */
  availableCents: Cents;
  /** The wages the limit rests on, oldest first. */
  recentPayCents: Cents[];
}

/** The largest amount a balance can hold. */
const MOST_CENTS: Cents = Number.MAX_SAFE_INTEGER;

/** Exact: wages times a share can pass the safe range where the limit itself does not. */
export function borrowingStanding(finances: FinancialState, rules: BorrowingRules | undefined): BorrowingStanding | undefined {
  if (rules === undefined) return undefined;
  const recentPayCents = (finances.recentPayCents ?? []).slice(-rules.payWeeks);
  const pay = recentPayCents.reduce((sum, week) => sum + BigInt(week), 0n);
  const exact = BigInt(rules.baseCents ?? 0) + (pay * BigInt(rules.percentOfPay)) / 100n;
  const limitCents = exact > BigInt(MOST_CENTS) ? MOST_CENTS : Number(exact);
  // A loan is paid out in cash, so it is bounded by what cash can still hold as well.
  const room = Math.min(limitCents - finances.debtCents, MOST_CENTS - finances.cashCents, MOST_CENTS);
  return { limitCents, availableCents: Math.max(0, room), recentPayCents };
}

/** §7.17 — a week's wages join the record a lender reads, a week without any as 0. Overtime
 *  or a raise can carry them outside what a balance holds; the record keeps to amounts a save accepts. */
export function recordPay(state: SimulationKindState, paidCents: Cents, rules: BorrowingRules | undefined): SimulationKindState {
  if (rules === undefined) return state;
  const { finances } = state.player;
  const paid = Math.min(Math.max(paidCents, 0), MOST_CENTS);
  const recentPayCents = [...(finances.recentPayCents ?? []), paid].slice(-rules.payWeeks);
  return { ...state, player: { ...state.player, finances: { ...finances, recentPayCents } } };
}

/** Affinity with `npcId` moves by `delta`, opening the relationship if there is none. */
export function addAffinity(state: SimulationKindState, campaign: SimulationCampaign, npcId: string, delta: number, reason: string): Ruled {
  const npc = campaign.npcs.find((n) => n.id === npcId);
  if (!npc || delta === 0) return { state, changes: [] };
  const existing = state.player.relationships.find((r) => r.npcId === npcId);
  const before: RelationshipState = existing ?? {
    npcId, category: "personal", ...npc.initialRelationship, knownSinceWeek: state.calendar.currentWeek, interactionCount: 0,
  };
  const after = { ...before, affinity: before.affinity + delta };
  const relationships = existing
    ? state.player.relationships.map((r) => (r.npcId === npcId ? after : r))
    : [...state.player.relationships, after];
  return {
    state: { ...state, player: { ...state.player, relationships } },
    changes: [{ path: `player.relationships.${npcId}.affinity`, op: "set", value: after.affinity, previous: before.affinity, reason, visible: true }],
  };
}

/** The one way a reward or a completed course awards a credential under `rewards: "all"`
 *  (§7.16): a course's level is awarded once a week, whichever source comes first, and every
 *  award has its own id. `undefined` where this week already awarded it. */
export function awardCredential(
  held: readonly Credential[],
  course: CourseDefinition,
  level: Credential["level"],
  week: number,
): Credential | undefined {
  if (held.some((c) => c.courseId === course.id && c.awardedWeek === week && c.level === level)) return undefined;
  const base = `${course.id}-credential-${week}`;
  let id = base;
  for (let n = 1; held.some((c) => c.id === id); n += 1) id = `${base}-${n}`;
  return { id, courseId: course.id, awardedWeek: week, level, labelKey: course.nameKey };
}

export interface RewardSource {
  /** Names the thing granting the rewards; keys anything a reward creates. */
  sourceId: string;
  reason: string;
}

/** Grants one reward (§7.16). A reward whose target does not resolve grants nothing; Tier 1
 *  rejects such content before play. */
export function grantReward(state: SimulationKindState, campaign: SimulationCampaign, reward: Reward, source: RewardSource): Ruled {
  const none: Ruled = { state, changes: [] };
  const { sourceId } = source;
  // `corrections` says a reward that takes something away is a loss.
  const reasonFor = (loses: boolean): string => (loses && campaign.corrections === "apply" ? "reward_deducted" : source.reason);
  const reason = source.reason;
  const week = state.calendar.currentWeek;
  const player = state.player;
  const target = reward.target ?? "";
  const amount = typeof reward.value === "number" ? reward.value : undefined;
  const set = (next: SimulationKindState, path: string, value: unknown, previous?: unknown): Ruled => ({
    state: next,
    changes: [{ path, op: "set", value, ...(previous !== undefined ? { previous } : {}), reason: reasonFor(typeof value === "number" && typeof previous === "number" && value < previous), visible: true } as StateChange],
  });
  const withPlayer = (patch: Partial<SimulationKindState["player"]>): SimulationKindState => ({ ...state, player: { ...player, ...patch } });
  const flag = (key: string, value: boolean): Ruled =>
    set(withPlayer({ flags: { ...player.flags, [key]: value } }), `player.flags.${key}`, value, player.flags[key]);

  switch (reward.type) {
    case "money": {
      if (amount === undefined) return none;
      const before = player.finances.cashCents;
      const after = adjustCash(before, amount);
      return after === before ? none : set(withPlayer({ finances: { ...player.finances, cashCents: after } }), "player.finances.cashCents", after, before);
    }
    case "skill": {
      if (amount === undefined || target === "") return none;
      const before = player.skills[target] ?? 0;
      // Raises to the reward's value and never lowers, as course completion always has.
      const after = clamp100(Math.max(before, amount));
      return after === before ? none : set(withPlayer({ skills: { ...player.skills, [target]: after } }), `player.skills.${target}`, after, before);
    }
    case "attribute": {
      const attributes = player.attributes as unknown as Record<string, number>;
      if (amount === undefined || attributes[target] === undefined) return none;
      const before = attributes[target]!;
      const after = clamp100(before + amount);
      return after === before ? none
        : set(withPlayer({ attributes: { ...player.attributes, [target]: after } }), `player.attributes.${target}`, after, before);
    }
    case "reputation": {
      if (amount === undefined || target === "") return none;
      const before = player.reputation[target] ?? 0;
      const after = clamp100(before + amount);
      return after === before ? none : set(withPlayer({ reputation: { ...player.reputation, [target]: after } }), `player.reputation.${target}`, after, before);
    }
    case "relationship":
      return amount === undefined ? none : addAffinity(state, campaign, target, amount, reasonFor(amount < 0));
    case "item": {
      const def = campaign.items.find((i) => i.id === target);
      if (!def) return none;
      let n = 0;
      let instanceId = `reward-${sourceId}-${week}-${n}`;
      while (player.inventory.some((i) => i.instanceId === instanceId)) instanceId = `reward-${sourceId}-${week}-${++n}`;
      const item = {
        instanceId, definitionId: def.id, quantity: amount ?? 1, acquiredWeek: week,
        purchasePriceCents: def.purchasePriceCents, condition: 100, weeksSinceMaintenance: 0, broken: false,
      };
      return set(withPlayer({ inventory: [...player.inventory, item] }), `player.inventory.${instanceId}.definitionId`, def.id);
    }
    case "credential": {
      const course = campaign.courses.find((c) => c.id === target);
      const level = typeof reward.value === "string" ? reward.value : course?.awardsCredential;
      if (!course || level === undefined || level === "none") return none;
      const credential = awardCredential(player.education.credentials, course, level as Credential["level"], week);
      if (!credential) return none;
      return set(
        withPlayer({ education: { ...player.education, credentials: [...player.education.credentials, credential] } }),
        "player.education.credentials", credential.id,
      );
    }
    case "unlock_location": {
      if (!campaign.locations.some((l) => l.id === target)) return none;
      const open = { definitionId: target, discovered: true, accessible: true };
      const locations = state.world.locations.some((l) => l.definitionId === target)
        ? state.world.locations.map((l) => (l.definitionId === target ? open : l))
        : [...state.world.locations, open];
      const unlocked = flag(`unlocked:${target}`, true);
      return { state: { ...unlocked.state, world: { ...state.world, locations } }, changes: unlocked.changes };
    }
    case "unlock_course":
      return campaign.courses.some((c) => c.id === target) ? flag(`unlocked:${target}`, true) : none;
    case "opportunity":
      return offerOpportunity(state, campaign, target, reason);
    case "flag": {
      const value = reward.value ?? true;
      if (target === "" || typeof value !== "boolean") return none;
      return flag(target, value);
    }
    case "counter": {
      if (target === "") return none;
      const before = player.counters[target] ?? 0;
      const after = before + (amount ?? 1);
      return set(withPlayer({ counters: { ...player.counters, [target]: after } }), `player.counters.${target}`, after, before);
    }
    case "modifier": {
      const modifier = reward.value as Modifier | undefined;
      if (typeof modifier?.target !== "string") return none;
      // A source that rewards twice in a week gets two effects, numbered in the order applied.
      let id = `reward:${sourceId}:${week}`;
      for (let n = 1; state.activeEffects.some((e) => e.id === id); n += 1) id = `reward:${sourceId}:${week}:${n}`;
      const activeEffects = insertStatusEffect(state.activeEffects, {
        id, sourceId, sourceKind: "system", modifiers: [modifier], appliedWeek: week, stacking: "stack",
        ...(modifier.durationWeeks !== undefined ? { expiresAtWeek: week + modifier.durationWeeks } : {}),
        descriptionKey: `simulation.reason.${reason}`, visible: true,
      });
      return set({ ...state, activeEffects }, `activeEffects.${id}`, modifier.target);
    }
  }
}

/** One `grantReward` made for a `"modifier"`, whose description is the engine's own line. */
export const isRewardEffect = (effect: StatusEffect): boolean =>
  effect.sourceKind === "system" && effect.id.startsWith(`reward:${effect.sourceId}:${effect.appliedWeek}`);

export function grantRewards(
  state: SimulationKindState,
  campaign: SimulationCampaign,
  rewards: readonly Reward[],
  source: RewardSource,
): Ruled {
  return rewards.reduce<Ruled>((acc, reward) => {
    const next = grantReward(acc.state, campaign, reward, source);
    return { state: next.state, changes: [...acc.changes, ...next.changes] };
  }, { state, changes: [] });
}

/** Whether an event acts as it fires and is then answered (§7.6). Without `corrections` the
 *  `automaticOutcome` of an event with choices is never applied, as it never was. */
export function actsThenAsks(event: EventDefinition, campaign: SimulationCampaign | undefined): event is EventDefinition & { automaticOutcome: EventOutcome } {
  return campaign?.corrections === "apply" && event.automaticOutcome !== undefined && (event.choices?.length ?? 0) > 0;
}

/** The rewards of such an event's answer, each payment held to what is still there to give back. */
export function recoverable(rewards: readonly Reward[], takenCents: Cents): Reward[] {
  let left = takenCents;
  return rewards.map((reward) => {
    if (reward.type !== "money" || typeof reward.value !== "number" || reward.value <= 0) return reward;
    const keep = reward.parameters?.["keepCents"];
    const value = Math.min(reward.value, Math.max(0, left - (typeof keep === "number" ? keep : 0)));
    left -= value;
    return { ...reward, value };
  });
}

/** Whether a campaign applies event rewards of this type at all (§7.15, §7.16). */
export function eventRewardApplies(type: Reward["type"], campaign: SimulationCampaign): boolean {
  return campaign.rewards === "all"
    || (campaign.eventEffects === "once" && (type === "money" || type === "relationship" || type === "skill"));
}

/** Puts the named opportunity on offer, unless it already stands. */
export function offerOpportunity(state: SimulationKindState, campaign: SimulationCampaign, definitionId: string, reason: string): Ruled {
  const def = campaign.opportunities.find((o) => o.id === definitionId);
  if (!def || state.activeOpportunities.some((o) => o.definitionId === def.id)) return { state, changes: [] };
  const week = state.calendar.currentWeek;
  const offered = {
    id: `${def.id}-${week}`, definitionId: def.id, kind: def.kind, targetId: def.targetId,
    offeredWeek: week, expiresAtWeek: week + def.durationWeeks,
    ...(def.terms !== undefined ? { terms: def.terms } : {}),
  };
  if (offered.expiresAtWeek <= week) return { state, changes: [] };
  return {
    state: { ...state, activeOpportunities: [...state.activeOpportunities, offered] },
    changes: [{ path: `activeOpportunities.${offered.id}`, op: "set", value: def.id, reason, visible: true }],
  };
}

/** §2 — `finances.overdueBalanceCents` is the total overdue amount. */
export function syncOverdueBalance(state: SimulationKindState): Ruled {
  const total = state.player.housing.overdueRentCents
    + state.player.education.enrollments.reduce((sum, e) => sum + e.tuitionOutstandingCents, 0);
  const before = state.player.finances.overdueBalanceCents;
  if (total === before) return { state, changes: [] };
  return {
    state: { ...state, player: { ...state.player, finances: { ...state.player.finances, overdueBalanceCents: total } } },
    changes: [{ path: "player.finances.overdueBalanceCents", op: "set", value: total, previous: before, reason: "overdue_balance_updated", visible: true }],
  };
}

/**
 * §6.2's **automatic** half of `counters`: one increment of `counters[change.reason]` per
 * emitted `StateChange`. The reason-code vocabulary is already a taxonomy of things that
 * happen, so "times evicted" and "checks failed" come free rather than needing a bespoke
 * counter each. The explicit half — a `"counter"`-type `Reward` (§7.1) — is separate and
 * unwired.
 *
 * Folding produces **no `StateChange` of its own**, deliberately: a counter that audited
 * itself would count its own audit record, and every emitted change would then emit
 * another. The count is bookkeeping *about* the audit trail, not part of it.
 *
 * Rebuilt in sorted key order per §2's sorted-iteration rule. `canonicalStringify` already
 * sorts keys, so this cannot change `serialize()` output — it is here because §2 states the
 * rule over `counters` (§6.2 calls it "the newest and the easiest to forget"), and a reader
 * should not have to know the serializer's behaviour to see the rule being kept.
 */
export function foldCounters(state: SimulationKindState, changes: readonly StateChange[]): SimulationKindState {
  if (changes.length === 0) return state;

  const tallied: Record<string, number> = { ...state.player.counters };
  for (const change of changes) {
    tallied[change.reason] = (tallied[change.reason] ?? 0) + 1;
  }

  const counters: Record<string, number> = {};
  for (const key of Object.keys(tallied).sort()) counters[key] = tallied[key]!;

  return { ...state, player: { ...state.player, counters } };
}
