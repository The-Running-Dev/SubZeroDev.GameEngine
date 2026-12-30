/**
 * Simulation kind — seating a rival (10-simulation-kind.md §7.18): its actor at `state.player`
 * with its own time, effects, offers, events and goals beside it. The week's rules and the
 * view both read a rival this way, so what is shown of one is what was judged.
 */

import type { AgentState, RivalLife, SimulationKindState } from "./state.js";

/** The player as the others see it: somebody who may be holding what they want. */
function asAgent(state: SimulationKindState): AgentState {
  return { id: "player", strategyId: "", displayNameKey: "", actor: state.player, goals: [], planningDepth: 0, strategy: {}, rngSeq: 0 };
}

export function seat(state: SimulationKindState, agent: AgentState, life: RivalLife): SimulationKindState {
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

