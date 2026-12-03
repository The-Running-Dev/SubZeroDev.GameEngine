/**
 * Story-graph kind — the projection (03 §9).
 *
 * Contract: `03-story-graph-kind.md` §9; `04-core.md` §9.
 *
 * `StoryGraphView` repeats nothing the generic `Scene`/`PlayerView` already carries —
 * scene text is `Scene.body`, the choice list is `Scene.actions`, `gameId`/`status` are
 * on `Scene`/`PlayerView` already. Repeating any of them here is exactly the
 * envelope-duplication drift `CLAUDE.md`'s ledger tracks.
 */

import type { ProjectionContext } from "../../core/kernel/types.js";
import type { ProjectionAudience } from "../../core/projection/types.js";
import type { LocKey } from "../../core/localization/types.js";
import { requireNode } from "./nodes.js";
import { resolveParams, type ResolvedParamDecl } from "./params.js";
import { evaluateStoryGraphCondition, toConditionContext } from "./conditions.js";
import { visibleVariables, type VarValue } from "./variables.js";
import { storyGraphContent } from "./campaign.js";
import type { StoryGraphKindState } from "./state.js";

export interface VisibleStat {
  var: string;
  labelKey: LocKey;
  value: VarValue;
  /** The declared clamp floor (03 §2), when the declaration has one. */
  min?: number;
  /** The declared clamp ceiling (03 §2), when the declaration has one. */
  max?: number;
}

export interface StoryGraphView {
  turn: number;
  stats: VisibleStat[];
  unlockedAchievements: string[];
  ending?: { endingId: string; outcome: "win" | "loss" | "neutral" };
  /**
   * Choice id → its declared parameters with every bound resolved, for each shown choice
   * at the current node that declares any (03 §9, S178). Absent when none does, so a
   * campaign without parameters projects exactly what it did before.
   */
  choiceParams?: Record<string, Record<string, ResolvedParamDecl>>;
  /**
   * The result id the current node waits on the host to report (S184), absent when it waits
   * on none. A client is told what it is waiting for, never how to send it: the ticket and
   * the bounds are the host's, through `pendingResult`.
   */
  awaitedResult?: string;
}

/**
 * `unlockedAchievements` passes through unfiltered, on purpose — 03 §9's field comment
 * says "non-hidden, unlocked", but 03 §7 defines `hidden` as "not listed **until
 * unlocked**", which only makes sense if unlocking is exactly what makes an achievement
 * listed. The two read in tension; §7's full-prose definition wins over §9's three-word
 * gloss (written before `AchievementDefinition` existed — plan 19, Decision 5). A hidden
 * achievement becomes visible here at the moment it unlocks, same as any other. See
 * `plans/20-w13-endings-and-achievements.md`, Decision 3, and `TODO.md`'s Known Open
 * Items for the unresolved doc-level tension.
 *
 * `ending.outcome` reads `content.nodes[state.currentNodeId]` rather than needing a new
 * state field — that id is already the ending node's own once `status === "ended"`
 * (`settle.ts`'s `enterAndEmit` sets `currentNodeId` on the way in; the `"ending"` branch
 * only stamps `endingId` afterward, never re-enters). Same plan, same decision.
 *
 * `audience` is accepted (the `Kind.project` signature requires it) but not branched on —
 * nothing in 03 §9 describes an `ai`-specific narrowing for this single-player kind.
 */
export function project(
  state: StoryGraphKindState,
  _audience: ProjectionAudience,
  ctx: ProjectionContext,
): StoryGraphView {
  const content = storyGraphContent(ctx.campaign.content);

  const visible = visibleVariables(content.variables, state.variables);
  const stats: VisibleStat[] = Object.keys(visible)
    .sort()
    .map((name) => {
      const decl = content.variables[name]!;
      const labelKey = decl.labelKey;
      if (labelKey === undefined) {
        throw new Error(`story-graph view: visible variable "${name}" has no labelKey`);
      }
      return {
        var: name,
        labelKey,
        value: visible[name]!,
        ...(decl.min !== undefined ? { min: decl.min } : {}),
        ...(decl.max !== undefined ? { max: decl.max } : {}),
      };
    });

  let ending: StoryGraphView["ending"];
  if (state.endingId !== undefined) {
    const node = requireNode(content.nodes, state.currentNodeId);
    if (node.kind === "ending") {
      ending = { endingId: state.endingId, outcome: node.outcome ?? "neutral" };
    }
  }

  // Every choice `Scene.actions` offers — `showWhen` passing, gated or not — so a client
  // can render a greyed-out choice's inputs too (90-decisions, S178).
  const node = requireNode(content.nodes, state.currentNodeId);
  const context = toConditionContext(state);
  const choiceParams =
    state.endingId === undefined && node.kind === "choice"
      ? Object.fromEntries(
          node.choices
            .filter((c) => c.params !== undefined && Object.keys(c.params).length > 0)
            .filter((c) => !c.showWhen || evaluateStoryGraphCondition(c.showWhen, context))
            .map((c) => [c.id, resolveParams(c.params!, state.variables)] as const),
        )
      : {};

  return {
    turn: state.turn,
    stats,
    unlockedAchievements: state.unlockedAchievements,
    ...(ending ? { ending } : {}),
    ...(Object.keys(choiceParams).length > 0 ? { choiceParams } : {}),
    ...(state.endingId === undefined && node.kind === "choice" && node.awaits !== undefined ? { awaitedResult: node.awaits.result } : {}),
  };
}
