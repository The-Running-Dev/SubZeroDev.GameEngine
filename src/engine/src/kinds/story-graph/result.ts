/**
 * Story-graph kind — a host-reported encounter result (03 §8.2, S184).
 *
 * Contract: `03-story-graph-kind.md` §3 (`ChoiceNode.awaits`), §8.2, §9; `20-contract.md` §3.
 *
 * A choice node may wait on a result only the host application can report, alongside its
 * player choices. `pendingResult` tells the host what it is waiting on — the id, the current
 * ticket and the declarations with their bounds read — and `acceptResult` resolves a report
 * the way `advance` resolves a choice: effects (with the reported values as parameters), the
 * `goto`, settle, achievements. A refusal mutates nothing, and the checks run in a fixed
 * order: the awaited id, then the ticket, then the values — so a report for a wait the game
 * has moved past is `stale_result` whatever it carries.
 */

import type { AdvanceResult, KindContext, PendingResult, ResultReport } from "../../core/kernel/types.js";
import type { Campaign } from "../../core/registry/types.js";
import { applyConsequences } from "./variables.js";
import { requireNode, type ResultAwait } from "./nodes.js";
import { invalidParam, resolveParams, undeclaredParam } from "./params.js";
import { enterAndEmit, settle } from "./settle.js";
import { evaluateAchievements } from "./achievements.js";
import { storyGraphContent, type StoryGraphCampaign } from "./campaign.js";
import type { StoryGraphKindState } from "./state.js";

/** The current node's `awaits`, or `undefined` once the game has ended or the node waits on none. */
function awaitingAt(content: StoryGraphCampaign, state: StoryGraphKindState): ResultAwait | undefined {
  if (state.endingId !== undefined) return undefined;
  const node = requireNode(content.nodes, state.currentNodeId);
  return node.kind === "choice" ? node.awaits : undefined;
}

/** `Kind.pendingResult` — the result the current node waits on, or `null`. */
export function pendingResult(state: StoryGraphKindState, campaign: Campaign): PendingResult | null {
  const awaits = awaitingAt(storyGraphContent(campaign.content), state);
  if (awaits === undefined) return null;
  return { resultId: awaits.result, ticket: state.ticket ?? 0, values: resolveParams(awaits.values, state.variables) };
}

function refused(state: StoryGraphKindState, code: "no_pending_result" | "stale_result" | "invalid_result"): AdvanceResult<StoryGraphKindState> {
  const messageKey = `core.reason.${code}`;
  return { state, status: "active", changes: [], messages: [{ key: messageKey, visible: true }], error: { code, messageKey } };
}

/** `Kind.acceptResult` — resolves `report` against the wait it names, or refuses it unchanged. */
export function acceptResult(
  state: StoryGraphKindState,
  report: ResultReport,
  ctx: KindContext,
): AdvanceResult<StoryGraphKindState> {
  const content = storyGraphContent(ctx.campaign.content);
  const awaits = awaitingAt(content, state);

  if (awaits === undefined || awaits.result !== report.resultId) return refused(state, "no_pending_result");
  if (report.ticket !== (state.ticket ?? 0)) return refused(state, "stale_result");
  if (undeclaredParam(awaits.values, report.values) !== undefined || invalidParam(awaits.values, report.values, state.variables) !== undefined) {
    return refused(state, "invalid_result");
  }

  const applied = applyConsequences(content.variables, state.variables, awaits.effects ?? [], ctx.emit, report.values);
  const transitioned = enterAndEmit(
    content.nodes,
    { ...state, variables: applied.variables, turn: state.turn + 1 },
    awaits.goto,
    ctx.emit,
  );
  const settled = settle(content.nodes, content.variables, transitioned, ctx.rng, ctx.emit);
  const achieved = evaluateAchievements(content.achievements, settled.state, ctx.emit);

  return {
    state: { ...settled.state, unlockedAchievements: achieved.unlockedAchievements },
    status: settled.status,
    changes: [...applied.changes, ...settled.changes, ...achieved.changes],
    messages: [],
  };
}
