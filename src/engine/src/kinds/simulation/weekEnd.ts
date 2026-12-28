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
import { jobCommitment, passedThresholds, runStartOfWeek, uncommittedFlag } from "./startOfWeek.js";
import type { SimulationKindState } from "./state.js";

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
function foldCounters(state: SimulationKindState, changes: readonly StateChange[]): SimulationKindState {
  if (changes.length === 0) return state;

  const tallied: Record<string, number> = { ...state.player.counters };
  for (const change of changes) {
    tallied[change.reason] = (tallied[change.reason] ?? 0) + 1;
  }

  const counters: Record<string, number> = {};
  for (const key of Object.keys(tallied).sort()) counters[key] = tallied[key]!;

  return { ...state, player: { ...state.player, counters } };
}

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
export type WeekEndDraws = Pick<EndOfWeekWorld, "rng" | "checkRng" | "weekStartEmployment" | "acceptedOffers">;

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
  const endOfWeekResult = runEndOfWeek(
    working, emit, content.goals, content.goalFailurePrecedence,
    content.jobs, content.courses, content.items,
    {
      events: content.events,
      opportunities: content.opportunities,
      headlines: content.headlines,
      achievements: content.achievements,
      businesses: content.businesses,
      ...(scenario?.weekLimit !== undefined ? { weekLimit: scenario.weekLimit } : {}),
      ...(content.relationshipDrift !== undefined ? { relationshipDrift: content.relationshipDrift } : {}),
      ...(content.attendanceTracking !== undefined ? { attendanceTracking: content.attendanceTracking } : {}),
      ...(content.needDriftPerWeek !== undefined ? { needDriftPerWeek: content.needDriftPerWeek } : {}),
      ...(content.lateFeeBasisPoints !== undefined ? { lateFeeBasisPoints: content.lateFeeBasisPoints } : {}),
      ...(content.evictionStages !== undefined ? { evictionStages: content.evictionStages } : {}),
      ...(content.performanceDriftRate !== undefined ? { performanceDriftRate: content.performanceDriftRate } : {}),
      ...(content.performanceWorkBonus !== undefined ? { performanceWorkBonus: content.performanceWorkBonus } : {}),
      ...(content.strangenessPerEvent !== undefined ? { strangenessPerEvent: content.strangenessPerEvent } : {}),
      ...(content.eventChains !== undefined ? { eventChains: content.eventChains } : {}),
      ...draws,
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
