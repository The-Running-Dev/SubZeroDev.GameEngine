/**
 * The week's end and the next week's start, after the plan has resolved. `advance` runs it to
 * play the week and the planning forecast runs it on the preview (§7.16), so the two cannot
 * disagree about how a week is charged.
 */
import type { ResolutionEmitter } from "../../core/observability/types.js";
import type { OutcomeMessage, StateChange } from "../../core/kernel/reasons.js";
import type { SimulationCampaign } from "./campaign.js";
import { runEndOfWeek, type EndOfWeekWorld, type WeekFigures } from "./endOfWeek.js";
import { SIMULATION_EVENTS } from "./events.js";
import { foldCounters } from "./rules.js";
import { jobCommitment, passedThresholds, runStartOfWeek, uncommittedFlag } from "./startOfWeek.js";
import type { SimulationKindState } from "./state.js";

/** §7.15 — the week's commitments the player did not choose, as changes. `time_commit` has
 *  already applied them. */
function commitmentChanges(state: SimulationKindState, content: SimulationCampaign): { changes: StateChange[]; messages: OutcomeMessage[] } {
  const job = state.player.flags[uncommittedFlag("job")] === true ? 0 : jobCommitment(state, content);
  const need = passedThresholds(state, content).reduce((sum, t) => sum + (t.committedTimeUnits ?? 0), 0);
  const change = (reason: string): StateChange => ({
    path: "calendar.committedTimeUnits", op: "set", value: state.calendar.committedTimeUnits, reason, visible: true,
  });
  const missed = Object.entries(state.player.flags).filter(([key, set]) => set && key.startsWith("uncommitted:"));
  return {
    changes: [
      ...(job > 0 ? [change("job_time_committed")] : []),
      ...(need > 0 ? [change("need_time_committed")] : []),
      ...missed.map(([key]): StateChange => ({ path: `player.flags.${key}`, op: "set", value: true, reason: "time_not_committed", visible: true })),
    ],
    messages: [
      ...(need > 0 ? [{ key: "simulation.reason.need_time_committed", visible: true }] : []),
      ...(missed.length > 0 ? [{ key: "simulation.reason.time_not_committed", visible: true }] : []),
    ],
  };
}

/** What only a played week has: the draws and what the player did to get here. */
export type WeekEndDraws = Pick<EndOfWeekWorld, "rng" | "checkRng" | "weekStartEmployment" | "acceptedOffers" | "held" | "denied" | "margin"> & {
  /** §7.18 — a rival has no week limit, newspaper or profile to unlock into. */
  rival?: boolean;
};

export function resolveWeekEnd(
  resolved: SimulationKindState,
  resolvedChanges: readonly StateChange[],
  content: SimulationCampaign,
  emit: ResolutionEmitter,
  draws: WeekEndDraws,
): { state: SimulationKindState; changes: StateChange[]; messages: OutcomeMessage[]; figures: WeekFigures } {
  // Folded before the end-of-week pass, not after it, so a `goals`/`failure`/
  // `achievements` condition reading `player.counters.<reason>` sees what the player
  // actually did *this* week. §6.2 fixes the rule and not its timing; the boundary this
  // draws is that an end-of-week system's own changes are counted after the pass
  // (below) and so are not readable within it. Recorded in `90-decisions.md`.
  const working = foldCounters(resolved, resolvedChanges);

  // `content.items` joins `jobs`/`courses` as a plain parameter (W56) — `endOfWeek.ts`'s
  // `inventory` system needs `ItemDefinition` for decay and effect sync, the same way
  // `employment` needed `jobs` and `education` needed `courses`.
  //
  // W57's four systems need four more collections, the scenario's own `weekLimit`, and —
  // uniquely among the end-of-week systems — randomness. They arrive in one `world`
  // object rather than six more positional parameters. The stream is
  // `{ kind: "system", system: "end_of_week", seq }` via `ctx.derive` (04 §3.1): the
  // week's draws must not share `ctx.rng`, which is the *action* stream this same
  // `end_week` already spent on resolvers, or adding a planned action would silently
  // reroll the week's events. `seq` keeps successive weeks on different streams.
  const scenario = content.scenarios.find((s) => s.id === content.scenarioId);
  const { rival = false, ...drawn } = draws;
  const endOfWeekResult = runEndOfWeek(
    working, emit, content.goals, content.goalFailurePrecedence,
    content.jobs, content.courses, content.items,
    {
      events: content.events,
      opportunities: content.opportunities,
      headlines: rival ? [] : content.headlines,
      achievements: rival ? [] : content.achievements,
      businesses: content.businesses,
      ...(!rival && scenario?.weekLimit !== undefined ? { weekLimit: scenario.weekLimit } : {}),
      ...(content.relationshipDrift !== undefined ? { relationshipDrift: content.relationshipDrift } : {}),
      ...(content.attendanceTracking !== undefined ? { attendanceTracking: content.attendanceTracking } : {}),
      ...(content.needDriftPerWeek !== undefined ? { needDriftPerWeek: content.needDriftPerWeek } : {}),
      ...(content.lateFeeBasisPoints !== undefined ? { lateFeeBasisPoints: content.lateFeeBasisPoints } : {}),
      ...(content.evictionStages !== undefined ? { evictionStages: content.evictionStages } : {}),
      ...(content.performanceDriftRate !== undefined ? { performanceDriftRate: content.performanceDriftRate } : {}),
      ...(content.performanceWorkBonus !== undefined ? { performanceWorkBonus: content.performanceWorkBonus } : {}),
      ...(content.strangenessPerEvent !== undefined ? { strangenessPerEvent: content.strangenessPerEvent } : {}),
      ...(content.eventChains !== undefined ? { eventChains: content.eventChains } : {}),
      ...drawn,
      campaign: content,
    },
  );
  emit.emit(SIMULATION_EVENTS.weekEnded.name, SIMULATION_EVENTS.weekEnded.severity, { data: { week: working.calendar.currentWeek } });

  const counted = foldCounters(endOfWeekResult.state, endOfWeekResult.changes);
  const started = runStartOfWeek(counted, emit, content.courses, content.weeklyTimeUnits, content);
  const commitment = commitmentChanges(started, content);
  return {
    state: foldCounters(started, commitment.changes),
    changes: [...endOfWeekResult.changes, ...commitment.changes],
    messages: [...endOfWeekResult.messages, ...commitment.messages],
    figures: endOfWeekResult.figures,
  };
}
