/**
 * Story-graph kind — the settle loop and `initialState` (03 §8.2).
 *
 * Contract: `03-story-graph-kind.md` §8.2, §8.4.
 *
 * `initialState` matches the real `Kind<KState>.initialState` signature — the core's own
 * `createGame` (`kernel/engine.ts`, built in W3) already calls it exactly this way.
 * `settle`/`enterAndEmit` are narrower internal helpers with no interface obligation. See
 * `plans/18-w11-nodes-turn-and-settle.md`, Decision 1.
 */

import type { Campaign } from "../../core/registry/types.js";
import type { InitialStateResult, KindContext } from "../../core/kernel/types.js";
import type { RngHandle } from "../../core/determinism/types.js";
import type { ResolutionEmitter } from "../../core/observability/types.js";
import type { StateChange } from "../../core/kernel/reasons.js";
import { applyConsequences, buildInitialVariables, type VariableSchema } from "./variables.js";
import { STORY_GRAPH_EVENTS } from "./events.js";
import { requireNode, type Node } from "./nodes.js";
import { storyGraphContent } from "./campaign.js";
import { enter, type StoryGraphKindState } from "./state.js";
import { evaluateStoryGraphCondition, toConditionContext } from "./conditions.js";

/** Default per 03 §8.2 — no unit before this one exposes a way to configure it. */
export const SETTLE_STEPS = 64;

/**
 * `enter` plus the `node.entered` event (03 §8.4) — shared by `initialState` (the start
 * node), `settle` (every pass-through), and `advance.ts` (a choice's own transition, 03
 * §8.2 step 5 — the identical "enter, count, emit" primitive), so "every entry counts"
 * holds everywhere without duplicating the event logic. See plan 18, Decision 2. It is also
 * where an awaiting node's ticket moves (S184), for the same reason.
 */
export function enterAndEmit(
  nodes: Record<string, Node>,
  state: StoryGraphKindState,
  nodeId: string,
  emit: ResolutionEmitter,
): StoryGraphKindState {
  const entered = enter(state, nodeId);
  const node = requireNode(nodes, nodeId);
  // S184: every transition onto an awaiting node — the start node, a self-loop, a result's
  // own `goto` — issues a fresh ticket, so a report for an earlier wait is told apart.
  const next = node.kind === "choice" && node.awaits !== undefined ? { ...entered, ticket: (entered.ticket ?? 0) + 1 } : entered;
  emit.emit(STORY_GRAPH_EVENTS.nodeEntered.name, STORY_GRAPH_EVENTS.nodeEntered.severity, {
    data: { nodeId, nodeKind: node.kind, visitCount: next.visitedCounts[nodeId]! },
  });
  return next;
}

export interface SettleResult {
  state: StoryGraphKindState;
  status: "active" | "ended";
  /** Every pass-through's applied-consequences audit trail, in transition order — a
   *  choice's own effects (03 §8.2 step 3) are not included; the caller (`advance.ts`)
   *  concatenates those separately. See plan 19, Decision 2. */
  changes: StateChange[];
}

/**
 * Resolves `auto`/`branch`/`random` pass-throughs from `state.currentNodeId` until landing on a
 * `choice` or `ending` node. Guarded by `SETTLE_STEPS`; a trip emits
 * `kind.story-graph.settle.guard_tripped` and throws — see plan 18, Decision 3 for why
 * this is not a `ValidationError`.
 *
 * **Caller contract:** `state.currentNodeId` must already have been entered (03 §8.2's
 * pseudocode always calls `enter` immediately before settling — `createGame` for the
 * start node, `submitChoice` for a choice's `goto`). `settle` only enters the nodes it
 * transitions *to*, never the node it starts on.
 */
export function settle(
  nodes: Record<string, Node>,
  schema: VariableSchema,
  initial: StoryGraphKindState,
  rng: RngHandle,
  emit: ResolutionEmitter,
): SettleResult {
  let state = initial;
  const changes: StateChange[] = [];

  for (let step = 0; step < SETTLE_STEPS; step++) {
    const node = requireNode(nodes, state.currentNodeId);
    emit.emit(STORY_GRAPH_EVENTS.settleStep.name, STORY_GRAPH_EVENTS.settleStep.severity, {
      data: { step, nodeId: node.id, nodeKind: node.kind },
    });

    if (node.kind === "choice") {
      return { state, status: "active", changes };
    }

    if (node.kind === "ending") {
      emit.emit(STORY_GRAPH_EVENTS.endingReached.name, STORY_GRAPH_EVENTS.endingReached.severity, { data: { endingId: node.endingId } });
      return { state: { ...state, endingId: node.endingId }, status: "ended", changes };
    }

    if (node.kind === "branch") {
      // The first arm whose condition holds against the state as it stands, or `otherwise`
      // (03 §8.2, S179). No roll: a branch is a pure function of state.
      const context = toConditionContext(state);
      const arm = node.branches.find((b) => evaluateStoryGraphCondition(b.when, context)) ?? node.otherwise;
      const applied = applyConsequences(schema, state.variables, arm.effects ?? [], emit);
      changes.push(...applied.changes);
      state = enterAndEmit(nodes, { ...state, variables: applied.variables, turn: state.turn + 1 }, arm.goto, emit);
      continue;
    }

    if (node.kind === "auto") {
      const applied = applyConsequences(schema, state.variables, node.effects ?? [], emit);
      changes.push(...applied.changes);
      state = enterAndEmit(nodes, { ...state, variables: applied.variables, turn: state.turn + 1 }, node.goto, emit);
      continue;
    }

    // random
    const picked = rng.weightedPick(node.transitions.map((t) => ({ item: t, weight: t.weight })));
    emit.emit(STORY_GRAPH_EVENTS.randomPicked.name, STORY_GRAPH_EVENTS.randomPicked.severity, {
      data: { nodeId: node.id, goto: picked.goto, weight: picked.weight },
    });
    const applied = applyConsequences(schema, state.variables, picked.effects ?? [], emit);
    changes.push(...applied.changes);
    state = enterAndEmit(nodes, { ...state, variables: applied.variables, turn: state.turn + 1 }, picked.goto, emit);
  }

  emit.emit(STORY_GRAPH_EVENTS.settleGuardTripped.name, STORY_GRAPH_EVENTS.settleGuardTripped.severity, {
    reason: "settle_guard_tripped",
    data: { nodeId: state.currentNodeId },
  });
  throw new Error(`story-graph settle: SETTLE_STEPS (${SETTLE_STEPS}) exceeded at node "${state.currentNodeId}"`);
}

/** `Kind<StoryGraphKindState>.initialState` — enters `startNodeId`, then settles once. */
export function initialState(campaign: Campaign, ctx: KindContext): InitialStateResult<StoryGraphKindState> {
  const content = storyGraphContent(campaign.content);

  const seeded: StoryGraphKindState = {
    currentNodeId: content.startNodeId,
    variables: buildInitialVariables(content.variables),
    turn: 0,
    visitedCounts: {},
    unlockedAchievements: [],
  };

  const entered = enterAndEmit(content.nodes, seeded, content.startNodeId, ctx.emit);
  const settled = settle(content.nodes, content.variables, entered, ctx.rng, ctx.emit);

  return { state: settled.state, status: settled.status, changes: [], messages: [] };
}
