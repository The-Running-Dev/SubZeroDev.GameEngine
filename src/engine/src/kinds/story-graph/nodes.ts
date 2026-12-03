/**
 * Story-graph kind — the node graph (03 §3, §4).
 *
 * Contract: `03-story-graph-kind.md` §3, §4.
 *
 * `Choice`/`RandomTransition` (§4) aren't in this unit's own cited sections, but
 * `ChoiceNode`/`RandomNode` need them to compile — see
 * `plans/18-w11-nodes-turn-and-settle.md`, Decision 5. Nothing here evaluates
 * `showWhen`/`requirements`; that's W12's `availableActions`.
 */

import type { LocKey } from "../../core/localization/types.js";
import type { Condition } from "../../core/condition/types.js";
import type { Consequence } from "./variables.js";
import type { ParamDecls } from "./params.js";

export interface Choice {
  id: string;
  labelKey: LocKey;

  showWhen?: Condition;
  requirements?: Condition;
  requirementFailKey?: LocKey;

  /** Declared, bounded values the player supplies with this choice (03 §4, S178). */
  params?: ParamDecls;

  effects?: Consequence[];
  goto: string;
}

export interface RandomTransition {
  weight: number;
  effects?: Consequence[];
  goto: string;
}

interface NodeBase {
  id: string;
  textKey: LocKey;
}

/**
 * An encounter result the host application reports while a choice node waits (03 §3, S184).
 * `values` are S178's declarations; `effects` may `set_param` from them. Only the host's
 * `reportResult` can resolve it — a client sees which result is awaited, never a way to send it.
 */
export interface ResultAwait {
  result: string;
  values: ParamDecls;
  effects?: Consequence[];
  goto: string;
}

export interface ChoiceNode extends NodeBase {
  kind: "choice";
  choices: Choice[];
  /** The host result this node also waits on, alongside its player choices (S184). */
  awaits?: ResultAwait;
}

export interface RandomNode extends NodeBase {
  kind: "random";
  transitions: RandomTransition[];
}

export interface AutoNode extends NodeBase {
  kind: "auto";
  effects?: Consequence[];
  goto: string;
}

/** One arm of a `branch` node: taken when `when` holds and no earlier arm's does (03 §3, S179). */
export interface BranchArm {
  when: Condition;
  effects?: Consequence[];
  goto: string;
}

/**
 * Picks its first arm whose `when` holds, or `otherwise`, during settle, with no player
 * choice and no roll (03 §3, §8.2, S179).
 */
export interface BranchNode extends NodeBase {
  kind: "branch";
  branches: BranchArm[];
  otherwise: { effects?: Consequence[]; goto: string };
}

export interface EndingNode extends NodeBase {
  kind: "ending";
  endingId: string;
  outcome?: "win" | "loss" | "neutral";
}

export type Node = ChoiceNode | RandomNode | AutoNode | BranchNode | EndingNode;

/**
 * `nodes` is content-controlled (authored, potentially parsed from JSON/YAML), so
 * `Object.hasOwn` guards against an id like `"toString"` resolving an inherited
 * `Object.prototype` value instead of a real missing-node error — the same class of
 * lookup `variables.ts`'s `requireDecl` guards. Shared here (rather than duplicated in
 * every module that walks a node map) since `settle.ts`, `scene.ts`, `advance.ts`, and
 * `view.ts` all need the identical check.
 */
export function requireNode(nodes: Record<string, Node>, nodeId: string): Node {
  if (!Object.hasOwn(nodes, nodeId)) {
    throw new Error(`story-graph nodes: node "${nodeId}" does not exist`);
  }
  return nodes[nodeId] as Node;
}
