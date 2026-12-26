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
 * satisfies. A choice that declares `params` branches once per assignment the runtime would
 * accept (`params.ts`, its bounds read from the state the choice is taken in), and a node that
 * `awaits` a result also branches once per acceptable reported value set, through the
 * result's own effects and `goto` — the host's report is the only edge some endings have
 * (`result.ts`). Only parameters a `set_param` reads are enumerated; every other parameter
 * leaves the state as any accepted value would, so one value stands for all. Achievements are
 * recomputed exactly where the engine recomputes them: at a `choice` node reached by a settle
 * that followed a choice or a result (`advance.ts` and `acceptResult` evaluate after settle),
 * and never at the first choice node `initialState` settles onto, which does not evaluate
 * them (`settle.ts`). So a choice gated on `achieved.<id>` is judged as real play offers it —
 * neither always false, nor credited at the start before anything could unlock. A result's
 * ticket is not searched: every entry onto an awaiting node issues a fresh one, so a report
 * for the current wait is always the one accepted.
 *
 * States are deduplicated by node, variables, visited counts, achievements, and whether a
 * choice has been taken yet — turn is deliberately excluded: it strictly increases on every
 * transition, so including it would mean two structurally identical states reached at
 * different turn numbers never collapse, defeating dedup for any stable loop.
 *
 * Three caps bound the search: `MAX_EXPLORED_STATES`/`MAX_TURN_DEPTH` guarantee
 * termination even when a loop's state never stops changing; `MAX_ASSIGNMENTS_PER_TRANSITION`
 * stops one choice or result with a large parameter domain from being expanded past it (the
 * assignments it would generate next are never built, and `bounded` is set); and a per-chain
 * `SETTLE_STEPS` cap (imported from `settle.ts`, the same constant the real engine's settle
 * loop enforces) mirrors the real crash: a path whose auto/random chain between two
 * choice/ending nodes would trip `settle_guard_tripped` in real play is never credited as
 * "reachable" here either. Hitting the turn or settle cap sets `bounded = true` and stops
 * that state from expanding further; it is not examined as a hit (an ending found exactly at
 * a cap is not counted), matching this checker's promise to never claim to have proven more
 * than it actually explored. A state is deduplicated as it is queued, so the queue holds each
 * distinct state once; the explored-states cap is checked there too: once it is full, a new
 * state is neither queued, examined nor counted, so neither the queue nor `exploredStates`
 * ever exceeds `MAX_EXPLORED_STATES` (`bounded` is one flag for the whole search, so a cap tripped
 * anywhere downgrades every verdict that would otherwise have been a definite
 * "unreachable"/"unsatisfiable").
 *
 * The campaign is checked as given. Composition (20-contract §10.4) belongs to the registry
 * build, which needs the modules a host includes; a `BuiltCampaign` does not carry them. A
 * node the search reaches that the content does not hold — as a host whose `includes` were
 * never composed has — throws a `checkCampaignReachability:` error naming it.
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
import type { Condition } from "../core/condition/types.js";
import { applyConsequences, buildInitialVariables } from "../kinds/story-graph/variables.js";
import { enter, type StoryGraphKindState } from "../kinds/story-graph/state.js";
import type { Node } from "../kinds/story-graph/nodes.js";
import type { Consequence, VarValue } from "../kinds/story-graph/variables.js";
import { resolveParams, type ParamDecls, type ResolvedParamDecl } from "../kinds/story-graph/params.js";
import type { ActionParams } from "../core/kernel/types.js";
import { evaluateStoryGraphCondition, toConditionContext, type ConditionContext } from "../kinds/story-graph/conditions.js";
import { evaluateAchievements } from "../kinds/story-graph/achievements.js";
import { SETTLE_STEPS } from "../kinds/story-graph/settle.js";
import { storyGraphContent, type StoryGraphCampaign } from "../kinds/story-graph/campaign.js";

/** Distinct states explored before the search gives up and reports the rest as unknown.
 *  Not exported: the contract lets it rise in a minor version (20-contract §19). Raised from
 *  20,000 by S188, when Hollow Moon's mid-wave draught began taking the arena's health and
 *  the smaller cap no longer reached `debt-fang`. */
const MAX_EXPLORED_STATES = 50_000;
/** Turn-depth of a single path before that path stops expanding. Not exported, as above. */
const MAX_TURN_DEPTH = 200;
/** Parameter assignments one choice or one awaited result is expanded into before the rest
 *  are left untried. Not exported, as above. */
const MAX_ASSIGNMENTS_PER_TRANSITION = 1_024;

/** Search work left to spend (20-contract §13.5). One object may cover several searches. */
export interface SearchBudget {
  remaining: number;
}

/** Thrown by `charge` to stop a search wherever it stands; caught in the search loop. */
const BUDGET_SPENT = Symbol("search budget spent");

/** Spends `units` before the operation they pay for. A budget that cannot pay is emptied, so
 *  no later search on it does anything either. */
function charge(budget: SearchBudget, units = 1): void {
  if (budget.remaining < units) {
    budget.remaining = 0;
    throw BUDGET_SPENT;
  }
  budget.remaining -= units;
}

/** `evaluateStoryGraphCondition`, charging a unit for each node of the tree it evaluates. */
function meteredCondition(budget: SearchBudget): (condition: Condition, context: ConditionContext) => boolean {
  const evaluate = (condition: Condition, context: ConditionContext): boolean => {
    charge(budget);
    if ("all" in condition) return condition.all.every((c) => evaluate(c, context));
    if ("any" in condition) return condition.any.some((c) => evaluate(c, context));
    if ("not" in condition) return !evaluate(condition.not, context);
    return evaluateStoryGraphCondition(condition, context);
  };
  return evaluate;
}

/** Every value a resolved declaration accepts, in the order the search tries them. */
function domainSize(decl: ResolvedParamDecl): number {
  switch (decl.type) {
    case "bool":
      return 2;
    case "enum":
      return decl.values.length;
    case "int":
      return decl.max < decl.min ? 0 : decl.max - decl.min + 1;
  }
}

function domainValue(decl: ResolvedParamDecl, index: number): VarValue {
  switch (decl.type) {
    case "bool":
      return index === 1;
    case "enum":
      return decl.values[index]!;
    case "int":
      return decl.min + index;
  }
}

/**
 * The parameter assignments a transition is searched under: every declaration resolved
 * against `variables` exactly as `invalidParam` resolves it, so an assignment here is one the
 * runtime accepts. Only a parameter some `set_param` in `effects` reads is enumerated — no
 * other consequence reads a parameter, so any accepted value of the rest leads to the same
 * state and its first value stands for all. A declaration with no accepted value (an int whose
 * bounds crossed) leaves the transition with no assignment: the runtime refuses every value.
 * Assignments run in sorted-name order, the last name varying fastest; past
 * `MAX_ASSIGNMENTS_PER_TRANSITION` the rest are not generated and `truncated` is set.
 */
function assignmentsFor(
  decls: Readonly<ParamDecls> | undefined,
  effects: readonly Consequence[],
  variables: Readonly<Record<string, VarValue>>,
  budget: SearchBudget,
): { assignments: ActionParams[]; truncated: boolean } {
  if (decls === undefined) return { assignments: [{}], truncated: false };
  charge(budget, Object.keys(decls).length);
  const resolved = resolveParams(decls, variables);
  const read = new Set(effects.flatMap((c) => (c.op === "set_param" ? [c.param] : [])));
  const names = Object.keys(resolved);
  const sizes = names.map((name) => {
    const size = domainSize(resolved[name]!);
    return size === 0 ? 0 : read.has(name) ? size : 1;
  });
  if (sizes.includes(0)) return { assignments: [], truncated: false };

  let total = 1;
  for (const size of sizes) total = Math.min(total * size, MAX_ASSIGNMENTS_PER_TRANSITION + 1);
  const count = Math.min(total, MAX_ASSIGNMENTS_PER_TRANSITION);
  const assignments: ActionParams[] = [];
  const digits = names.map(() => 0);
  for (let n = 0; n < count; n++) {
    charge(budget);
    assignments.push(Object.fromEntries(names.map((name, i) => [name, domainValue(resolved[name]!, digits[i]!)])));
    for (let i = names.length - 1; i >= 0; i--) {
      digits[i]!++;
      if (digits[i]! < sizes[i]!) break;
      digits[i] = 0;
    }
  }
  return { assignments, truncated: total > MAX_ASSIGNMENTS_PER_TRANSITION };
}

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

/** A queued search node: the game state plus how many auto/random hops it is into its
 *  current settle chain — reset at every choice pick, mirroring `settle()`'s own
 *  per-call `step` counter — and whether any choice has been taken on its path. Until one
 *  has, the path is still inside `initialState`'s settle, which never evaluates
 *  achievements. */
interface SearchNode {
  state: StoryGraphKindState;
  chainSteps: number;
  afterChoice: boolean;
}

function canonicalStateKey({ state, afterChoice }: SearchNode): string {
  const vars = Object.keys(state.variables)
    .sort()
    .map((k) => `${k}=${JSON.stringify(state.variables[k])}`)
    .join(",");
  const visits = Object.keys(state.visitedCounts)
    .sort()
    .map((k) => `${k}:${state.visitedCounts[k]}`)
    .join(",");
  const achieved = [...state.unlockedAchievements].sort().join(",");
  return `${state.currentNodeId}|${vars}|${visits}|${achieved}|${afterChoice ? 1 : 0}`;
}

/**
 * Explores every state reachable from `content.startNodeId`, in breadth-first order.
 * Pure — no RNG, no I/O, no emitter — every branch a `random` node could take is walked,
 * not sampled.
 */
function checkStoryGraphContent(campaignId: string, hasIncludes: boolean, content: StoryGraphCampaign, budget: SearchBudget): CampaignCheckReport {
  const evaluate = meteredCondition(budget);
  /** One transition attempted: its own unit and one for each consequence, then applied. */
  const apply = (variables: Readonly<Record<string, VarValue>>, effects: readonly Consequence[], params?: ActionParams) => {
    charge(budget, 1 + effects.length);
    return applyConsequences(content.variables, variables, effects, undefined, params);
  };

  const lookupNode = (nodeId: string): Node => {
    if (Object.hasOwn(content.nodes, nodeId)) return content.nodes[nodeId] as Node;
    const hint = hasIncludes
      ? " — the campaign declares includes that are not composed; check the composed campaign a validated registry holds"
      : "";
    throw new Error(`checkCampaignReachability: campaign "${campaignId}" reaches node "${nodeId}", which its content does not hold${hint}.`);
  };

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
  const start: SearchNode = { state: enter(seeded, content.startNodeId), chainSteps: 0, afterChoice: false };

  const seenKeys = new Set<string>([canonicalStateKey(start)]);
  const queue: SearchNode[] = [start];
  let head = 0;
  let bounded = false;

  /** Queues a state not seen before. A new state past the cap is neither queued nor counted,
   *  so neither the queue nor `exploredStates` ever exceeds the cap (20-contract §19). */
  const push = (next: SearchNode): void => {
    const key = canonicalStateKey(next);
    if (seenKeys.has(key)) return;
    if (seenKeys.size >= MAX_EXPLORED_STATES) {
      bounded = true;
      return;
    }
    seenKeys.add(key);
    queue.push(next);
  };

  /** Every successor of one choice or one awaited result: its effects applied under each
   *  parameter assignment, then the transition onto `goto` that opens a fresh settle chain. */
  const pushTransition = (from: StoryGraphKindState, decls: Readonly<ParamDecls> | undefined, effects: readonly Consequence[], goto: string): void => {
    const { assignments, truncated } = assignmentsFor(decls, effects, from.variables, budget);
    if (truncated) bounded = true;
    for (const params of assignments) {
      const applied = apply(from.variables, effects, params);
      push({ state: enter({ ...from, variables: applied.variables, turn: from.turn + 1 }, goto), chainSteps: 0, afterChoice: true });
    }
  };

  try {
    while (head < queue.length) {
      charge(budget);
      const { state, chainSteps, afterChoice } = queue[head]!;
      head++;

      if (state.turn > MAX_TURN_DEPTH || chainSteps >= SETTLE_STEPS) {
        bounded = true;
        continue;
      }

      const node = lookupNode(state.currentNodeId);

      if (node.kind === "ending") {
        reachedEndings.add(node.endingId);
        continue;
      }

      if (node.kind === "auto") {
        const applied = apply(state.variables, node.effects ?? []);
        push({
          state: enter({ ...state, variables: applied.variables, turn: state.turn + 1 }, node.goto),
          chainSteps: chainSteps + 1,
          afterChoice,
        });
        continue;
      }

      if (node.kind === "branch") {
        // A branch is decided by the state, not by a roll or a player: follow only the arm this
        // state takes, exactly as settle does (S179).
        const context = toConditionContext(state);
        const arm = node.branches.find((b) => evaluate(b.when, context)) ?? node.otherwise;
        const applied = apply(state.variables, arm.effects ?? []);
        push({
          state: enter({ ...state, variables: applied.variables, turn: state.turn + 1 }, arm.goto),
          chainSteps: chainSteps + 1,
          afterChoice,
        });
        continue;
      }

      if (node.kind === "random") {
        for (const transition of node.transitions) {
          const applied = apply(state.variables, transition.effects ?? []);
          push({
            state: enter({ ...state, variables: applied.variables, turn: state.turn + 1 }, transition.goto),
            chainSteps: chainSteps + 1,
            afterChoice,
          });
        }
        continue;
      }

      // choice — a settle boundary. The engine evaluates achievements after the settle that
      // follows a choice (advance.ts), never after initialState's own settle (settle.ts), so
      // they are recomputed here only once a choice has been taken. This state's downstream
      // pushes reset chainSteps to 0.
      let currentState = state;
      if (afterChoice) {
        const achieved = evaluateAchievements(content.achievements, state, undefined, evaluate);
        if (achieved.unlockedAchievements.length !== state.unlockedAchievements.length) {
          currentState = { ...state, unlockedAchievements: achieved.unlockedAchievements };
        }
      }

      const context = toConditionContext(currentState);
      for (const choice of node.choices) {
        const choiceKey = `${node.id}::${choice.id}`;

        const visible = !choice.showWhen || evaluate(choice.showWhen, context);
        if (!visible) continue;

        if (choice.requirements !== undefined) choicesWithRequirements.set(choiceKey, { nodeId: node.id, choiceId: choice.id });

        const requirementsOk = !choice.requirements || evaluate(choice.requirements, context);
        if (!requirementsOk) continue;

        choiceEverSatisfied.add(choiceKey);
        pushTransition(currentState, choice.params, choice.effects ?? [], choice.goto);
      }

      // A node that awaits a result can also be left by the host's report (`acceptResult`):
      // its values are checked against this state, its effects applied, its `goto` entered and
      // settled, and achievements evaluated after — the same order as a choice.
      if (node.awaits !== undefined) pushTransition(currentState, node.awaits.values, node.awaits.effects ?? [], node.awaits.goto);
    }
  } catch (stop) {
    if (stop !== BUDGET_SPENT) throw stop;
    bounded = true;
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

  return { endings, choiceRequirements, bounded, exploredStates: head };
}

/**
 * Checks that every ending of a built story-graph campaign is reachable and every choice's
 * requirements are satisfiable by some reached state. Throws for any other kind — Tier 3
 * has no search for `simulation` or `world-graph` (20-contract §19, Unresolved) — and when
 * the search reaches a node the content does not hold, as an uncomposed host does.
 */
export function checkCampaignReachability(campaign: BuiltCampaign): CampaignCheckReport {
  return searchWithBudget(campaign, { remaining: Number.POSITIVE_INFINITY });
}

/**
 * `checkCampaignReachability` drawing on `budget`, for the checker (20-contract §13.5). Not on
 * any library entry. A search that runs out stops there: its report is `bounded`, and what it
 * had not proven is `unknown`.
 */
export function searchWithBudget(campaign: BuiltCampaign, budget: SearchBudget): CampaignCheckReport {
  const kindId = campaign.campaign.kindId;
  if (kindId !== "story-graph") {
    throw new Error(`checkCampaignReachability: campaign "${campaign.campaign.id}" is a "${kindId}" campaign — reachability is only checked for kindId "story-graph".`);
  }
  const hasIncludes = (campaign.campaign.includes?.length ?? 0) > 0;
  return checkStoryGraphContent(campaign.campaign.id, hasIncludes, storyGraphContent(campaign.campaign.content), budget);
}

/** True iff `report` names a finding the author needs to fix — the exit-code condition.
 *  `unknown` is not a failure: a bounded search proves nothing either way. */
export function reportHasFailures(report: CampaignCheckReport): boolean {
  return report.endings.some((e) => e.status === "unreachable") || report.choiceRequirements.some((c) => c.status === "unsatisfiable");
}
