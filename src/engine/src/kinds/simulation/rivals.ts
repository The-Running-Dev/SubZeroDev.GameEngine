/**
 * Simulation kind — a rival's whole week (10-simulation-kind.md §7.17), under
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
import { runEndOfWeek, type EndOfWeekWorld } from "./endOfWeek.js";
import type { GameAction } from "./plan.js";
import { planningFor } from "./planning.js";
import { resolveAction } from "./resolve.js";
import { RESOLVER_TABLE } from "./resolvers.js";
import { foldCounters } from "./rules.js";
import { runStartOfWeek } from "./startOfWeek.js";
import type { AgentState, RivalLife, SimulationKindState, SimulationResolution } from "./state.js";
import { projectPublicWorldState } from "./view.js";
import { endOfWeekWorld } from "./world.js";

const SILENT: ResolutionEmitter = { emit: () => {} };

/** The player as the others see it: somebody who may be holding what they want. */
function asAgent(state: SimulationKindState): AgentState {
  return { id: "player", strategyId: "", displayNameKey: "", actor: state.player, goals: [], planningDepth: 0, strategy: {}, rngSeq: 0 };
}

function seat(state: SimulationKindState, agent: AgentState, life: RivalLife): SimulationKindState {
  return {
    ...state,
    calendar: { ...state.calendar, committedTimeUnits: life.committedTimeUnits, spentTimeUnits: life.spentTimeUnits },
    player: agent.actor,
    world: {
      ...state.world,
      jobMarket: { openings: life.openings },
      eventCooldowns: life.eventCooldowns,
      firedUniqueEvents: life.firedUniqueEvents,
      chainStates: life.chainStates,
      strangenessBase: life.strangenessBase,
      headlinePool: { remainingIds: [], cyclesCompleted: 0 },
      agents: [asAgent(state), ...state.world.agents.filter((a) => a.id !== agent.id)],
    },
    activeEffects: life.activeEffects,
    activeOpportunities: life.activeOpportunities,
    scheduledEvents: life.scheduledEvents,
    pendingEventResponses: life.pendingEventResponses,
    goals: agent.goals,
    resolution: life.resolution,
    plan: null,
  };
}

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

/** One rival's plan: it is asked for an action, the action resolves, and it is asked again
 *  with what its own client would now show. */
function playTurn(state: SimulationKindState, agent: AgentState, content: SimulationCampaign, ctx: KindContext): AgentState {
  const strategy = AGENT_STRATEGIES[agent.strategyId];
  if (!strategy || !agent.life || agent.life.resolution !== null) return agent;
  const own = rivalContext(ctx, agent.id);
  const projection: ProjectionContext = { ...own, engineRef: (key) => key };
  let seated = seat(state, agent, agent.life);
  const taken: GameAction[] = [];

  while (taken.length < agent.planningDepth) {
    const chosen = strategy.selectActions(projectPublicWorldState(seated), unseat(agent, seated), {
      options: planningFor(seated, "player", projection).options,
      taken,
      actor: seated.player,
      currentWeek: seated.calendar.currentWeek,
      remainingTimeUnits: seated.calendar.totalTimeUnits - seated.calendar.committedTimeUnits - seated.calendar.spentTimeUnits,
      goals: content.goals.filter((g) => seated.goals.some((held) => held.definitionId === g.id)),
      content: { jobs: content.jobs, courses: content.courses, items: content.items, locations: content.locations, events: content.events },
      pendingEventResponses: seated.pendingEventResponses,
    })[0];
    if (!chosen || chosen.type === "custom") break;
    // Seated, the rival is the player to every rule.
    const action: GameAction = { ...chosen, id: `rival-${agent.id}-${seated.calendar.currentWeek}-${taken.length}`, actorId: "player" };
    if (!RESOLVER_TABLE[chosen.type].canExecute(seated, action, own).valid) break;
    const resolved = resolveAction(seated, action, own);
    seated = foldCounters(resolved.state, resolved.changes);
    taken.push(action);
  }

  return unseat(agent, seated);
}

export function playRivalTurns(state: SimulationKindState, content: SimulationCampaign, ctx: KindContext): SimulationKindState {
  return state.world.agents.reduce((next, agent) => withAgent(next, playTurn(next, agent, content, ctx)), state);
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
  content: SimulationCampaign,
  world: EndOfWeekWorld,
  denied: ReadonlySet<string>,
): ActorWeek {
  const events: ActorWeek["events"] = [];
  const margins = new Map<string, number>();
  const emit: ResolutionEmitter = { emit: (...args) => { events.push(args); } };
  const result = runEndOfWeek(
    source, emit, content.goals, content.goalFailurePrecedence, content.jobs, content.courses, content.items,
    { ...world, denied, margin: (jobId, margin) => margins.set(jobId, margin) },
  );
  return { ...result, margins, events };
}

const jobOf = (state: SimulationKindState): string | undefined => state.player.career.currentEmployment?.jobId;

/** The week's end for the player and every rival. Each runs its own; where two take up more
 *  positions than a job has, the larger margin keeps it and the others run again without it
 *  (§7.17). */
export function endRivalWeek(
  state: SimulationKindState,
  content: SimulationCampaign,
  ctx: KindContext,
): { state: SimulationKindState; changes: StateChange[]; rivalChanges: StateChange[]; messages: OutcomeMessage[] } {
  const scenario = content.scenarios.find((s) => s.id === content.scenarioId);
  const playing = state.world.agents.filter((a) => a.life !== undefined && a.life.resolution === null);
  const actors = [
    { id: "player", source: { ...state, world: { ...state.world, agents: [] } }, world: endOfWeekWorld(content, ctx) },
    ...playing.map((agent) => {
      const own = rivalContext(ctx, agent.id);
      const world = endOfWeekWorld(content, own);
      // A rival has no profile to unlock into, no newspaper, and no week limit of its own.
      delete world.weekLimit;
      const seated = seat(state, agent, agent.life!);
      return { id: agent.id, source: { ...seated, world: { ...seated.world, agents: [] } }, world: { ...world, headlines: [], achievements: [] } };
    }),
  ];

  const everyone = [state.player, ...state.world.agents.map((a) => a.actor)];
  const full = content.jobs.filter((job) => job.positionsAvailable !== undefined
    && everyone.filter((a) => a.career.currentEmployment?.jobId === job.id).length >= job.positionsAvailable);
  const denied = actors.map(({ source }) => new Set(full.filter((j) => jobOf(source) !== j.id).map((j) => j.id)));
  const weeks = actors.map((a, i) => runWeek(a.source, content, a.world, denied[i]!));
  const lost: string[] = [];

  for (const job of [...content.jobs].sort((a, b) => a.id.localeCompare(b.id, "en-US-POSIX"))) {
    if (job.positionsAvailable === undefined) continue;
    const holding = weeks.map((w, i) => ({ i, now: jobOf(w.state) === job.id, before: jobOf(actors[i]!.source) === job.id }))
      .filter((a) => a.now);
    const newcomers = holding.filter((a) => !a.before);
    // Holders outside this week's runs are rivals who are no longer playing.
    const idle = state.world.agents.filter((a) => !playing.includes(a) && a.actor.career.currentEmployment?.jobId === job.id).length;
    const free = job.positionsAvailable - idle - (holding.length - newcomers.length);
    if (newcomers.length <= Math.max(0, free)) continue;
    const tie = ctx.derive({ kind: "system", system: `simulation.contest.${job.id}`, seq: ctx.seq });
    const ranked = newcomers.map((a) => ({ i: a.i, margin: weeks[a.i]!.margins.get(job.id) ?? 0, roll: tie.nextInt(1, 1_000_000) }))
      .sort((a, b) => b.margin - a.margin || b.roll - a.roll || a.i - b.i);
    for (const loser of ranked.slice(Math.max(0, free))) {
      denied[loser.i]!.add(job.id);
      weeks[loser.i] = runWeek(actors[loser.i]!.source, content, actors[loser.i]!.world, denied[loser.i]!);
      if (loser.i === 0) lost.push(job.id);
    }
  }

  const player = weeks[0]!;
  for (const args of player.events) ctx.emit.emit(...args);
  const changes = [...player.changes];
  const messages = [...player.messages];
  for (const jobId of lost) {
    if (changes.some((c) => c.reason === "position_filled")) break;
    changes.push({ path: `player.career.contests.${jobId}`, op: "set", value: "position_filled", reason: "position_filled", visible: true });
    messages.push({ key: "simulation.reason.position_filled", visible: true });
  }

  let next: SimulationKindState = { ...player.state, world: { ...player.state.world, agents: state.world.agents } };
  const rivalChanges: StateChange[] = [];
  let winnerId: string | undefined;
  for (let i = 1; i < actors.length; i++) {
    const agent = playing[i - 1]!;
    const seated = foldCounters(weeks[i]!.state, weeks[i]!.changes);
    next = withAgent(next, unseat(agent, seated));
    rivalChanges.push(...publicNews(agent, seated));
    if (seated.resolution?.resolution === "goals_met") winnerId ??= agent.id;
  }

  // §7.17 — in `classic`, a rival that finished first ends the game. The player's own goals,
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

export function startRivalWeek(state: SimulationKindState, content: SimulationCampaign): SimulationKindState {
  return state.world.agents.reduce((next, agent) => {
    if (!agent.life || agent.life.resolution !== null) return next;
    // The week has already turned for the player, so the seat turns from the one before.
    const seated = seat(next, agent, agent.life);
    const turning = { ...seated, calendar: { ...seated.calendar, currentWeek: seated.calendar.currentWeek - 1 } };
    const started = runStartOfWeek(turning, SILENT, content.courses, content.weeklyTimeUnits, content);
    return withAgent(next, unseat(agent, started));
  }, state);
}
