/**
 * Story-graph kind — `availableActions` and `scene` (03 §4, §8.4, §9; 04 §6).
 *
 * Contract: `03-story-graph-kind.md` §4, §9; `04-core.md` §6.
 *
 * Both are literal `Kind<StoryGraphKindState>` methods — the core already calls them
 * exactly this way (`kernel/engine.ts`'s `availableActions`/`scene`, built in W3).
 */

import type { AvailableAction, ProjectionContext, SceneBody } from "../../core/kernel/types.js";
import type { LocKey } from "../../core/localization/types.js";
import { resolveLocKey } from "../../core/localization/resolve.js";
import { requireNode, type ChoiceNode } from "./nodes.js";
import { visibleVariables } from "./variables.js";
import { interpolateText, interpolationScope, placeholderNames } from "./text.js";
import { evaluateStoryGraphCondition, toConditionContext } from "./conditions.js";
import { storyGraphContent } from "./campaign.js";
import type { StoryGraphKindState } from "./state.js";

/**
 * `showWhen`-hidden choices are omitted entirely (03 §9 — "the client cannot know a
 * secret path exists"); a shown-but-gated choice carries `available: false` and
 * `reasonKey` set to its `requirementFailKey`, falling back to the base
 * `core.reason.requirement_unmet` when a campaign omits one (03 §4's `requirementFailKey`
 * is optional). The fallback is engine-owned, so it goes through `ctx.engineRef` (C29); an
 * authored `requirementFailKey` never does. Returns `[]` outside a `ChoiceNode` — nothing to
 * choose from an `ending`.
 */
export function availableActions(state: StoryGraphKindState, ctx: ProjectionContext): AvailableAction[] {
  const content = storyGraphContent(ctx.campaign.content);
  const node = requireNode(content.nodes, state.currentNodeId);
  if (node.kind !== "choice") return [];
  return offeredChoices(node, state, ctx.engineRef);
}

/**
 * The choices `node` offers `state`: `showWhen`-hidden ones omitted, gated ones marked
 * unavailable. Shared with adoption (`adopt.ts`, 16 §5.5), so "at least one choice is
 * available" is judged by exactly the evaluation the scene shows the player — adoption reads
 * only `available`, so it takes the identity `engineRef`.
 */
export function offeredChoices(node: ChoiceNode, state: StoryGraphKindState, engineRef: (key: LocKey) => LocKey = (key) => key): AvailableAction[] {
  const context = toConditionContext(state);
  const actions: AvailableAction[] = [];

  for (const choice of node.choices) {
    if (choice.showWhen && !evaluateStoryGraphCondition(choice.showWhen, context)) continue;

    const gated = choice.requirements !== undefined && !evaluateStoryGraphCondition(choice.requirements, context);
    actions.push({
      id: choice.id,
      labelKey: choice.labelKey,
      available: !gated,
      ...(gated ? { reasonKey: choice.requirementFailKey ?? engineRef("core.reason.requirement_unmet") } : {}),
    });
  }

  return actions;
}

/**
 * Renders the current node's `textKey` against the registry's string table, interpolating
 * only visible variables (03 §3.1) — an undeclared or non-visible `{name}` throws
 * (`text.ts`). Also reports the substituted values as `bindings`, keyed by the template's own
 * placeholder names, so a client can re-fill a translated template without knowing the scope.
 */
export function scene(state: StoryGraphKindState, ctx: ProjectionContext): SceneBody {
  const content = storyGraphContent(ctx.campaign.content);
  const node = requireNode(content.nodes, state.currentNodeId);

  const template = resolveLocKey(ctx.registry.strings, node.textKey);
  if (template === undefined) {
    throw new Error(`story-graph scene: no string registered for "${node.textKey}"`);
  }

  const visible = visibleVariables(content.variables, state.variables);
  const scope = interpolationScope(node);
  const text = interpolateText(template, visible, scope);

  // Every name resolved above, or interpolateText would have thrown — so these lookups are safe.
  const names = placeholderNames(template);
  if (names.length === 0) return { textKey: node.textKey, text };
  const bindings: Record<string, string> = {};
  for (const name of names) bindings[name] = String(visible[scope + name]);
  return { textKey: node.textKey, text, bindings };
}
