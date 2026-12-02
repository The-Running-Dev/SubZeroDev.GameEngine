/**
 * Tier 3 validation — an author-facing reachability check for story-graph campaigns.
 *
 * Contract: `design/20-contract.md` §19 (`checkCampaignReachability`, `reportHasFailures`);
 * `04-core.md` §11 ("Tier 3 — simulation-time... found by running, not reading. Not part of
 * load."); `03-story-graph-kind.md` §11 (the two story-graph Tier 3 cases: an ending no path
 * reaches, and a choice whose `requirements` no reachable state satisfies).
 *
 * Exported on `/authoring` only. No module `buildValidatedContentRegistry` imports, directly
 * or through others, imports this file — Tier 3 is simulation-time by contract, and the
 * registry build stays untouched by it (S165.5, pinned by `reachability.test.ts`).
 *
 * The search explores every state reachable from `startNodeId`: a `random` node branches
 * into *every* transition (not one RNG pick, since a checker asks "can any sequence of
 * choices reach X", not "what does one seeded playthrough do"), and a `choice` node
 * branches into every choice whose `showWhen` and `requirements` the current state
 * satisfies. Achievements are recomputed at every `choice` node (mirroring `advance.ts`'s
 * "evaluate after settle" boundary), so a choice gated on `achieved.<id>` is judged
 * correctly rather than always false.
 *
 * States are deduplicated by node, variables, visited counts, and achievements — turn is
 * deliberately excluded: it strictly increases on every transition, so including it would
 * mean two structurally identical states reached at different turn numbers never collapse,
 * defeating dedup for any stable loop.
 *
 * Two independent caps bound the search: `MAX_EXPLORED_STATES`/`MAX_TURN_DEPTH` guarantee
 * termination even when a loop's state never stops changing, and a per-chain
 * `SETTLE_STEPS` cap (imported from `settle.ts`, the same constant the real engine's settle
 * loop enforces) mirrors the real crash: a path whose auto/random chain between two
 * choice/ending nodes would trip `settle_guard_tripped` in real play is never credited as
 * "reachable" here either. Hitting any cap sets `bounded = true` and stops that state from
 * expanding further; it is not examined as a hit (an ending found exactly at a cap is not
 * counted), matching this checker's promise to never claim to have proven more than it
 * actually explored. The exploded-states cap stops *pushing new work* rather than aborting
 * the whole search outright, so states already queued from unrelated, already-mostly-explored
 * branches still get drained instead of being discarded — reducing, though not eliminating,
 * cross-branch "unknown" bleed from one runaway branch (`bounded` is still one flag for the
 * whole search, so a cap tripped anywhere can still downgrade an unrelated verdict that
 * would otherwise have been a definite "unreachable"/"unsatisfiable").
 *
 * A choice is only reported in `choiceRequirements` if it was visible (`showWhen`) in at
 * least one reached state — a choice hidden by `showWhen` in every reached state is a
 * reachability/authoring concern distinct from "requirements no state satisfies," and
 * reporting it as "unsatisfiable" would send an author to the wrong field.
 *
 * Pure: no RNG, no I/O, no emitter, no clock. The same campaign gives the same report,
 * field for field and in the same order.
 */

import type { BuiltCampaign } from "../core/registry/types.js";
import { applyConsequences, buildInitialVariables } from "../kinds/story-graph/variables.js";
import { enter, type StoryGraphKindState } from "../kinds/story-graph/state.js";
import { requireNode } from "../kinds/story-graph/nodes.js";
import { evaluateStoryGraphCondition, toConditionContext } from "../kinds/story-graph/conditions.js";
import { evaluateAchievements } from "../kinds/story-graph/achievements.js";
import { SETTLE_STEPS } from "../kinds/story-graph/settle.js";
import { storyGraphContent, type StoryGraphCampaign } from "../kinds/story-graph/campaign.js";

/** Distinct states explored before the search gives up and reports the rest as unknown.
 *  Not exported: the contract lets it rise in a minor version (20-contract §19). */
const MAX_EXPLORED_STATES = 20_000;
/** Turn-depth of a single path before that path stops expanding. Not exported, as above. */
const MAX_TURN_DEPTH = 200;

export type ReachabilityStatus = "reachable" | "unreachable" | "unknown";

export interface EndingCheck {
  readonly endingId: string;
  readonly nodeId: string;
  readonly status: ReachabilityStatus;
}

export interface ChoiceRequirementCheck {
  readonly nodeId: string;
  readonly choiceId: string;
  readonly status: "satisfiable" | "unsatisfiable" | "unknown";
}

export interface CampaignCheckReport {
  readonly endings: readonly EndingCheck[];
  readonly choiceRequirements: readonly ChoiceRequirementCheck[];
  /** true when a search cap stopped the search; affected verdicts are "unknown". */
  readonly bounded: boolean;
  readonly exploredStates: number;
}

function canonicalStateKey(state: StoryGraphKindState): string {
  const vars = Object.keys(state.variables)
    .sort()
    .map((k) => `${k}=${JSON.stringify(state.variables[k])}`)
    .join(",");
  const visits = Object.keys(state.visitedCounts)
    .sort()
    .map((k) => `${k}:${state.visitedCounts[k]}`)
    .join(",");
  const achieved = [...state.unlockedAchievements].sort().join(",");
  return `${state.currentNodeId}|${vars}|${visits}|${achieved}`;
}

/** A queued search node: the game state plus how many auto/random hops it is into its
 *  current settle chain — reset at every choice pick, mirroring `settle()`'s own
 *  per-call `step` counter. */
interface SearchNode {
  state: StoryGraphKindState;
  chainSteps: number;
}

/**
 * Explores every state reachable from `content.startNodeId`, in breadth-first order.
 * Pure — no RNG, no I/O, no emitter — every branch a `random` node could take is walked,
 * not sampled.
 */
function checkStoryGraphContent(content: StoryGraphCampaign): CampaignCheckReport {
  const declaredEndings = new Map<string, string>(); // endingId -> nodeId
  for (const [nodeId, node] of Object.entries(content.nodes)) {
    if (node.kind === "ending") declaredEndings.set(node.endingId, nodeId);
  }

  const reachedEndings = new Set<string>();
  const choiceEverSatisfied = new Set<string>(); // `${nodeId}::${choiceId}`
  const choicesWithRequirements = new Map<string, { nodeId: string; choiceId: string }>();

  const seeded: StoryGraphKindState = {
    currentNodeId: content.startNodeId,
    variables: buildInitialVariables(content.variables),
    turn: 0,
    visitedCounts: {},
    unlockedAchievements: [],
  };
  const start: SearchNode = { state: enter(seeded, content.startNodeId), chainSteps: 0 };

  const visitedKeys = new Set<string>();
  const queue: SearchNode[] = [start];
  let head = 0;
  let bounded = false;
  let explored = 0;
  let atCap = false;

  while (head < queue.length) {
    const { state, chainSteps } = queue[head]!;
    head++;

    const key = canonicalStateKey(state);
    if (visitedKeys.has(key)) continue;
    visitedKeys.add(key);
    explored++;

    if (explored > MAX_EXPLORED_STATES) atCap = true;
    if (atCap || state.turn > MAX_TURN_DEPTH || chainSteps >= SETTLE_STEPS) {
      // This state stops expanding: already-queued siblings (from unrelated branches
      // explored before the cap was hit) still run, but nothing new is pushed once
      // `atCap` is set — the queue can only shrink from here.
      bounded = true;
      continue;
    }

    const node = requireNode(content.nodes, state.currentNodeId);

    if (node.kind === "ending") {
      reachedEndings.add(node.endingId);
      continue;
    }

    if (node.kind === "auto") {
      const applied = applyConsequences(content.variables, state.variables, node.effects ?? []);
      queue.push({
        state: enter({ ...state, variables: applied.variables, turn: state.turn + 1 }, node.goto),
        chainSteps: chainSteps + 1,
      });
      continue;
    }

    if (node.kind === "random") {
      for (const transition of node.transitions) {
        const applied = applyConsequences(content.variables, state.variables, transition.effects ?? []);
        queue.push({
          state: enter({ ...state, variables: applied.variables, turn: state.turn + 1 }, transition.goto),
          chainSteps: chainSteps + 1,
        });
      }
      continue;
    }

    // choice — a settle boundary in the real engine, so achievements are recomputed here
    // (evaluateAchievements is only ever called after a settle chain completes, per
    // advance.ts), and this state's own downstream pushes reset chainSteps to 0.
    const achieved = evaluateAchievements(content.achievements, state);
    const currentState =
      achieved.unlockedAchievements.length === state.unlockedAchievements.length
        ? state
        : { ...state, unlockedAchievements: achieved.unlockedAchievements };

    const context = toConditionContext(currentState);
    for (const choice of node.choices) {
      const choiceKey = `${node.id}::${choice.id}`;

      const visible = !choice.showWhen || evaluateStoryGraphCondition(choice.showWhen, context);
      if (!visible) continue;

      if (choice.requirements !== undefined) choicesWithRequirements.set(choiceKey, { nodeId: node.id, choiceId: choice.id });

      const requirementsOk = !choice.requirements || evaluateStoryGraphCondition(choice.requirements, context);
      if (!requirementsOk) continue;

      choiceEverSatisfied.add(choiceKey);
      const applied = applyConsequences(content.variables, currentState.variables, choice.effects ?? []);
      queue.push({
        state: enter({ ...currentState, variables: applied.variables, turn: currentState.turn + 1 }, choice.goto),
        chainSteps: 0,
      });
    }
  }

  const endings: EndingCheck[] = [...declaredEndings.entries()].map(([endingId, nodeId]) => ({
    endingId,
    nodeId,
    status: reachedEndings.has(endingId) ? "reachable" : bounded ? "unknown" : "unreachable",
  }));

  const choiceRequirements: ChoiceRequirementCheck[] = [...choicesWithRequirements.values()].map(({ nodeId, choiceId }) => {
    const satisfiable = choiceEverSatisfied.has(`${nodeId}::${choiceId}`);
    return {
      nodeId,
      choiceId,
      status: satisfiable ? "satisfiable" : bounded ? "unknown" : "unsatisfiable",
    };
  });

  return { endings, choiceRequirements, bounded, exploredStates: explored };
}

/**
 * Checks that every ending of a built story-graph campaign is reachable and every choice's
 * requirements are satisfiable by some reached state. Throws for any other kind — Tier 3
 * has no search for `simulation` or `world-graph` (20-contract §19, Unresolved).
 */
export function checkCampaignReachability(campaign: BuiltCampaign): CampaignCheckReport {
  const kindId = campaign.campaign.kindId;
  if (kindId !== "story-graph") {
    throw new Error(`checkCampaignReachability: campaign "${campaign.campaign.id}" is a "${kindId}" campaign — reachability is only checked for kindId "story-graph".`);
  }
  return checkStoryGraphContent(storyGraphContent(campaign.campaign.content));
}

/** True iff `report` names a finding the author needs to fix — the exit-code condition.
 *  `unknown` is not a failure: a bounded search proves nothing either way. */
export function reportHasFailures(report: CampaignCheckReport): boolean {
  return report.endings.some((e) => e.status === "unreachable") || report.choiceRequirements.some((c) => c.status === "unsatisfiable");
}
