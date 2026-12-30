/**
 * Simulation kind — a rival's whole week (10-simulation-kind.md §7.18), under
 * `rivalRules: "full"`.
 *
 * A rival is **seated**: a copy of the state puts its actor at `state.player` and its own time,
 * effects, offers, events and goals beside it, and the player's resolvers and week systems run
 * on that copy unchanged. That is what makes the rules the same for both, and why nothing a
 * rival does can reach the player except through a position, seat or home it holds.
 */

import type { StateChange, OutcomeMessage } from "../../core/kernel/reasons.js";
import type { KindContext, ProjectionContext } from "../../core/kernel/types.js";
import type { ResolutionEmitter } from "../../core/observability/types.js";
import { AGENT_STRATEGIES } from "./agentStrategies.js";
import type { SimulationCampaign } from "./campaign.js";
import type { GameAction } from "./plan.js";
import { planningFor, withoutChance, type PlanningOption } from "./planning.js";
import { resolveAction } from "./resolve.js";
import { seat } from "./seat.js";
import { postTakenFlag } from "./endOfWeek.js";
import { positionFilled, RESOLVER_TABLE } from "./resolvers.js";
import type { AgentState, SimulationKindState, SimulationResolution } from "./state.js";
import { projectPublicWorldState } from "./view.js";
import { resolveWeekEnd, type WeekEndDraws } from "./weekEnd.js";

const SILENT: ResolutionEmitter = { emit: () => {} };

/** What each rival's plan left for its week's end to judge (§7.15, §7.16). */
type RivalWeek = Pick<WeekEndDraws, "weekStartEmployment" | "acceptedOffers"> & { changes: readonly StateChange[] };
export type RivalWeeks = ReadonlyMap<string, RivalWeek>;

/** What a seated week left behind, read back into the agent. The shared world is not: a
 *  rival changes nothing there that the player would see. */
function unseat(agent: AgentState, seated: SimulationKindState): AgentState {
  return {
    ...agent,
    actor: seated.player,
    goals: seated.goals,
    life: {
      committedTimeUnits: seated.calendar.committedTimeUnits,
      spentTimeUnits: seated.calendar.spentTimeUnits,
      activeEffects: seated.activeEffects,
      activeOpportunities: seated.activeOpportunities,
      scheduledEvents: seated.scheduledEvents,
      pendingEventResponses: seated.pendingEventResponses,
      openings: seated.world.jobMarket.openings,
      eventCooldowns: seated.world.eventCooldowns,
      firedUniqueEvents: seated.world.firedUniqueEvents,
      chainStates: seated.world.chainStates,
      strangenessBase: seated.world.strangenessBase,
      resolution: seated.resolution,
    },
  };
}

/** A rival's draws come from streams named for it, so none of them moves the player's. */
function rivalContext(ctx: KindContext, agentId: string): KindContext {
  return {
    ...ctx,
    rng: ctx.derive({ kind: "agent", agentId, seq: ctx.seq }),
    derive: (streamId) => ctx.derive(streamId.kind === "system" ? { ...streamId, system: `rival.${agentId}.${streamId.system}` } : streamId),
    emit: SILENT,
  };
}

function withAgent(state: SimulationKindState, agent: AgentState): SimulationKindState {
  return { ...state, world: { ...state.world, agents: state.world.agents.map((a) => (a.id === agent.id ? agent : a)) } };
}

/** The answer a rival is given where its strategy offers none: the cheapest it can give, and
 *  the last listed of equals, which is where a campaign puts its free way out. */
function fallbackAnswer(state: SimulationKindState, options: readonly PlanningOption[]): GameAction | undefined {
  const pending = state.pendingEventResponses[0]!;
  const best = options
    .filter((o) => o.actionType === "respond_to_event" && o.targetId === pending.id && o.available)
    .map((o, index) => ({ o, index }))
    .sort((a, b) => a.o.moneyCostCents - b.o.moneyCostCents || a.o.timeCost - b.o.timeCost || b.index - a.index)[0]?.o;
  return best && {
    id: "", type: "respond_to_event", actorId: "player", targetId: pending.id, parameters: { choiceId: best.choiceId! },
  };
}

/** One rival's week. It plans as the player does: it is asked for an action, and asked again
 *  with what its own client would then show, where nothing left to chance has happened. Only
 *  the finished plan is resolved with its draws, in order, and an entry the draws have made
 *  impossible is skipped (§7.16). */
function playTurn(
  state: SimulationKindState,
  agent: AgentState,
  content: SimulationCampaign,
  ctx: KindContext,
  accepted: Record<string, string>,
  changes: StateChange[],
): AgentState {
  const strategy = AGENT_STRATEGIES[agent.strategyId];
  if (!strategy || !agent.life || agent.life.resolution !== null) return agent;
  const own = rivalContext(ctx, agent.id);
  const projection: ProjectionContext = { ...own, engineRef: (key) => key };
  const start = seat(state, agent, agent.life);
  const preview = withoutChance(own);
  let seated = start;
  const taken: GameAction[] = [];

  // What is waiting for an answer is answered before the week can end, whatever the planning
  // depth, as the player must. One it has no answer for leaves it the rest of the week unplanned.
  while (taken.length < agent.planningDepth || seated.pendingEventResponses.length > 0) {
    const shown = planningFor(seated, "player", projection);
    let chosen = strategy.selectActions(projectPublicWorldState(seated), unseat(agent, seated), {
      options: shown.options,
      takenHomes: (shown.taken ?? []).filter((t) => t.kind === "home").map((t) => t.targetId),
      taken,
      actor: seated.player,
      currentWeek: seated.calendar.currentWeek,
      remainingTimeUnits: seated.calendar.totalTimeUnits - seated.calendar.committedTimeUnits - seated.calendar.spentTimeUnits,
      goals: content.goals.filter((g) => seated.goals.some((held) => held.definitionId === g.id)),
      content: { jobs: content.jobs, courses: content.courses, items: content.items, locations: content.locations, events: content.events, housing: content.housing, ...(content.raises ? { raises: content.raises } : {}) },
      pendingEventResponses: seated.pendingEventResponses,
    })[0];
    if (seated.pendingEventResponses.length > 0
      && !(chosen?.type === "respond_to_event" && RESOLVER_TABLE.respond_to_event.canExecute(seated, { ...chosen, actorId: "player" }, preview).valid)) {
      chosen = fallbackAnswer(seated, shown.options);
    }
    if (!chosen || chosen.type === "custom") break;
    // Seated, the rival is the player to every rule.
    const action: GameAction = { ...chosen, id: `rival-${agent.id}-${seated.calendar.currentWeek}-${taken.length}`, actorId: "player" };
    if (!RESOLVER_TABLE[chosen.type].canExecute(seated, action, preview).valid) break;
    seated = resolveAction(seated, action, preview).state;
    taken.push(action);
  }

  let working = start;
  for (const action of taken) {
    if (action.type === "custom" || !RESOLVER_TABLE[action.type].canExecute(working, action, own).valid) continue;
    const resolved = resolveAction(working, action, own);
    working = resolved.state;
    changes.push(...resolved.changes);
    if (resolved.acceptedJobId !== undefined) accepted["player"] = resolved.acceptedJobId;
  }

  return unseat(agent, working);
}

export function playRivalTurns(
  state: SimulationKindState,
  content: SimulationCampaign,
  ctx: KindContext,
): { state: SimulationKindState; weeks: RivalWeeks } {
  const weeks = new Map<string, RivalWeek>();
  const next = state.world.agents.reduce((current, agent) => {
    const accepted: Record<string, string> = {};
    const changes: StateChange[] = [];
    weeks.set(agent.id, { weekStartEmployment: agent.actor.career.currentEmployment ?? null, acceptedOffers: accepted, changes });
    return withAgent(current, playTurn(current, agent, content, ctx, accepted, changes));
  }, state);
  return { state: next, weeks };
}

interface ActorWeek {
  state: SimulationKindState;
  changes: StateChange[];
  messages: OutcomeMessage[];
  margins: Map<string, number>;
  events: Parameters<ResolutionEmitter["emit"]>[];
}

function runWeek(
  source: SimulationKindState,
  resolvedChanges: readonly StateChange[],
  content: SimulationCampaign,
  draws: WeekEndDraws,
  denied: ReadonlySet<string>,
): ActorWeek {
  const events: ActorWeek["events"] = [];
  const margins = new Map<string, number>();
  const emit: ResolutionEmitter = { emit: (...args) => { events.push(args); } };
  const result = resolveWeekEnd(source, resolvedChanges, content, emit, {
    ...draws,
    denied,
    margin: (jobId, margin) => margins.set(jobId, margin),
  });
  return { ...result, margins, events };
}

const jobOf = (state: SimulationKindState): string | undefined => state.player.career.currentEmployment?.jobId;

/** The week's end for the player and every rival. Each runs its own; where two take up more
 *  positions than a job has, the larger margin keeps it and the others run again without it
 *  (§7.18). */
export function endRivalWeek(
  state: SimulationKindState,
  resolvedChanges: readonly StateChange[],
  content: SimulationCampaign,
  ctx: KindContext,
  draws: WeekEndDraws,
  turns: RivalWeeks,
): { state: SimulationKindState; changes: StateChange[]; rivalChanges: StateChange[]; messages: OutcomeMessage[] } {
  const scenario = content.scenarios.find((s) => s.id === content.scenarioId);
  const playing = state.world.agents.filter((a) => a.life !== undefined && a.life.resolution === null);
  const actors = [
    {
      id: "player",
      source: { ...state, world: { ...state.world, agents: [] } },
      changes: resolvedChanges,
      // A stream is spent as it is drawn from, so a week run again is given it from the start.
      draws: (): WeekEndDraws => ({ ...draws, rng: ctx.derive({ kind: "system", system: "end_of_week", seq: ctx.seq }) }),
    },
    ...playing.map((agent) => {
      const own = rivalContext(ctx, agent.id);
      const seated = seat(state, agent, agent.life!);
      const { changes: planned, ...week } = turns.get(agent.id) ?? { changes: [] };
      return {
        id: agent.id,
        source: { ...seated, world: { ...seated.world, agents: [] } },
        changes: planned,
        draws: (): WeekEndDraws => ({
          ...week,
          // Judged on what waits now, before the week's own events arrive.
          held: seated.pendingEventResponses.length > 0,
          rng: own.derive({ kind: "system", system: "end_of_week", seq: ctx.seq }),
          checkRng: (key: string) => own.derive({ kind: "system", system: `simulation.check.${key}`, seq: ctx.seq }),
          rival: true,
        }),
      };
    }),
  ];

  const everyone = [state.player, ...state.world.agents.map((a) => a.actor)];
  const full = content.jobs.filter((job) => job.positionsAvailable !== undefined
    && everyone.filter((a) => a.career.currentEmployment?.jobId === job.id).length >= job.positionsAvailable);
  const denied = actors.map(({ source }) => new Set(full.filter((j) => jobOf(source) !== j.id).map((j) => j.id)));
  const weeks = actors.map((a, i) => runWeek(a.source, a.changes, content, a.draws(), denied[i]!));
  const lost: string[] = [];

  // A loser's week can move it into a post already judged, so the posts are judged again until
  // none is overfull. Every turn of the outer loop denies somebody a post it was not denied,
  // so it ends.
  const limited = [...content.jobs].sort((a, b) => a.id.localeCompare(b.id, "en-US-POSIX"))
    .filter((job) => job.positionsAvailable !== undefined);
  for (let again = true; again;) {
    again = false;
    for (const job of limited) {
      const holding = weeks.map((w, i) => ({ i, now: jobOf(w.state) === job.id, before: jobOf(actors[i]!.source) === job.id }))
        .filter((a) => a.now);
      const newcomers = holding.filter((a) => !a.before);
      // Holders outside this week's runs are rivals who are no longer playing.
      const idle = state.world.agents.filter((a) => !playing.includes(a) && a.actor.career.currentEmployment?.jobId === job.id).length;
      const free = job.positionsAvailable! - idle - (holding.length - newcomers.length);
      if (newcomers.length <= Math.max(0, free)) continue;
      const tie = ctx.derive({ kind: "system", system: `simulation.contest.${job.id}`, seq: ctx.seq });
      const ranked = newcomers.map((a) => ({ i: a.i, margin: weeks[a.i]!.margins.get(job.id) ?? 0, roll: tie.nextInt(1, 1_000_000) }))
        .sort((a, b) => b.margin - a.margin || b.roll - a.roll || a.i - b.i);
      for (const loser of ranked.slice(Math.max(0, free))) {
        if (denied[loser.i]!.has(job.id)) continue;
        denied[loser.i]!.add(job.id);
        const lose = actors[loser.i]!;
        weeks[loser.i] = runWeek(lose.source, lose.changes, content, lose.draws(), denied[loser.i]!);
        if (loser.i === 0) lost.push(job.id);
        again = true;
      }
    }
  }

  const player = weeks[0]!;
  for (const args of player.events) ctx.emit.emit(...args);
  const changes = [...player.changes];
  const messages = [...player.messages];
  for (const jobId of lost) {
    // Already said, where the week's run reported this post itself.
    if (changes.some((c) => c.reason === "position_filled" && c.path.split(".").includes(jobId))) continue;
    changes.push({ path: `player.career.contests.${jobId}`, op: "set", value: "position_filled", reason: "position_filled", visible: true });
    messages.push({ key: "simulation.reason.position_filled", visible: true });
  }

  let next: SimulationKindState = { ...player.state, world: { ...player.state.world, agents: state.world.agents } };
  const rivalChanges: StateChange[] = [];
  let winnerId: string | undefined;
  for (let i = 1; i < actors.length; i++) {
    const agent = playing[i - 1]!;
    const seated = weeks[i]!.state;
    next = withAgent(next, unseat(agent, seated));
    rivalChanges.push(...publicNews(agent, seated));
    if (seated.resolution?.resolution === "goals_met") winnerId ??= agent.id;
  }

  // A post that is free again is reported anew the next time it is taken.
  const stale = content.jobs.filter((job) => next.player.flags[postTakenFlag(job.id)] === true
    && !positionFilled(next, content, job.id)).map((job) => postTakenFlag(job.id));
  if (stale.length > 0) {
    const flags = Object.fromEntries(Object.entries(next.player.flags).filter(([key]) => !stale.includes(key)));
    next = { ...next, player: { ...next.player, flags } };
  }

  // §7.18 — in `classic`, a rival that finished first ends the game. The player's own goals,
  // met or failed this week, stand: a tie is the player's.
  const own = next.resolution?.resolution;
  if (winnerId !== undefined && scenario?.mode === "classic" && own !== "goals_met" && own !== "failed") {
    const resolution: SimulationResolution = {
      resolution: "rival_won",
      winnerId,
      goalsMet: next.goals.filter((g) => g.status === "completed").map((g) => g.definitionId).sort(),
      goalsFailed: next.goals.filter((g) => g.status === "failed").map((g) => g.definitionId).sort(),
      resolvedAtWeek: next.calendar.currentWeek,
    };
    next = { ...next, resolution };
    rivalChanges.push({ path: `world.agents.${winnerId}.resolution`, op: "set", value: "rival_won", reason: "rival_won", visible: true });
    messages.push({ key: "simulation.reason.rival_won", visible: true });
  }

  return { state: next, changes, rivalChanges, messages };
}

/** What anyone can see of a rival's week: a new job, a finished course, or that it is out. */
function publicNews(before: AgentState, after: SimulationKindState): StateChange[] {
  const base = `world.agents.${before.id}.actor`;
  const news: StateChange[] = [];
  const job = after.player.career.currentEmployment?.jobId;
  if (job !== undefined && job !== before.actor.career.currentEmployment?.jobId) {
    news.push({ path: `${base}.career.currentEmployment.jobId`, op: "set", value: job, reason: "rival_job_changed", visible: true });
  }
  for (const courseId of after.player.education.completedCourseIds) {
    if (before.actor.education.completedCourseIds.includes(courseId)) continue;
    news.push({ path: `${base}.education.completedCourseIds`, op: "set", value: courseId, reason: "rival_course_completed", visible: true });
  }
  if (after.resolution?.resolution === "failed") {
    news.push({ path: `world.agents.${before.id}.resolution`, op: "set", value: "failed", reason: "rival_out", visible: true });
  }
  return news;
}
