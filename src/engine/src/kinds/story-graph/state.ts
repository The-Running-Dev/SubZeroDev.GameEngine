/**
 * Story-graph kind — the runtime state (03 §8.1).
 *
 * Contract: `03-story-graph-kind.md` §8.1, §8.2.
 *
 * `enter` stays pure and event-free on purpose — `node.entered` (03 §8.4) fires for
 * every entry, including the initial start node, which happens *before* the settle loop
 * even begins. A shared `enterAndEmit` (`settle.ts`) wraps this for both callers instead
 * of duplicating the event here. See `plans/18-w11-nodes-turn-and-settle.md`, Decision 2.
 */

import type { ActionParams } from "../../core/kernel/types.js";
import type { VarValue } from "./variables.js";

export interface StoryGraphKindState {
  currentNodeId: string;
  variables: Record<string, VarValue>;
  turn: number;
  visitedCounts: Record<string, number>;
  unlockedAchievements: string[];
  endingId?: string;
  /** Transitions onto an awaiting node so far (S184); absent means 0, so a game that never
   *  awaits serializes exactly as it did before. A host report must name the current one. */
  ticket?: number;
  /** The last host report accepted (S185): its ticket and the values it carried. Absent until
   *  the first, so a game that never reports serializes as before. A report naming this ticket
   *  again is told apart as a retry (`already_accepted`) or a conflict (`conflicting_result`). */
  lastResult?: { ticket: number; values: ActionParams };
}

/**
 * Sets `currentNodeId` and increments `visitedCounts[nodeId]` — every entry counts.
 * `visitedCounts` is rebuilt null-prototype (`Object.create(null)`) on every call, so a
 * node id like `"toString"` or `"__proto__"` can't resolve an inherited value through
 * `[[Get]]` and corrupt the count — the same hardening W9's `variables.ts` applies to
 * schema-controlled keys.
 */
export function enter(state: StoryGraphKindState, nodeId: string): StoryGraphKindState {
  const visitedCounts: Record<string, number> = Object.create(null) as Record<string, number>;
  for (const key of Object.keys(state.visitedCounts)) visitedCounts[key] = state.visitedCounts[key]!;
  visitedCounts[nodeId] = (visitedCounts[nodeId] ?? 0) + 1;

  return { ...state, currentNodeId: nodeId, visitedCounts };
}
