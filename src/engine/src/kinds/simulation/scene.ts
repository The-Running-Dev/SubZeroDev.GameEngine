/**
 * Simulation kind — `scene` (10-simulation-kind.md §9; 04 §6).
 *
 * Contract: `10-simulation-kind.md` §9; `04-core.md` §6.
 *
 * A literal `Kind<SimulationKindState>` method. There is no authored "node text" the way
 * story-graph has — this kind's `scene` is a status summary instead, the same role
 * `world-graph`'s own `scene` plays (12 §7: "tick, cash, guest count, objective progress").
 * Renders from `campaign.sceneTemplateKey` (`campaign.ts`) against the registry's string
 * table only (§9) — a template the registry cannot resolve fails registry construction
 * (Tier 1, `validate.ts`), never a raw key at play; this function's own `throw` is a runtime
 * backstop for the same reason `kinds/story-graph/scene.ts`'s is.
 */

import type { ProjectionContext, SceneBody } from "../../core/kernel/types.js";
import { resolveLocKey } from "../../core/localization/resolve.js";
import { simulationContent } from "./campaign.js";
import type { SimulationKindState } from "./state.js";
import { resolveEffectiveNeeds } from "./derived.js";

const PLACEHOLDER_PATTERN = /\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g;

/** The rendered text, plus `bindings` (04 §6): each value substituted, keyed by its placeholder. */
function interpolate(
  template: string,
  values: Readonly<Record<string, string | number>>,
): { text: string; bindings: Record<string, string> } {
  const bindings: Record<string, string> = {};
  const text = template.replace(PLACEHOLDER_PATTERN, (match, name: string) => {
    if (!Object.hasOwn(values, name)) return match;
    const value = String(values[name]);
    bindings[name] = value;
    return value;
  });
  return { text, bindings };
}

export function scene(state: SimulationKindState, ctx: ProjectionContext): SceneBody {
  const content = simulationContent(ctx.campaign.content);

  const template = resolveLocKey(ctx.registry.strings, content.sceneTemplateKey);
  if (template === undefined) {
    throw new Error(`simulation scene: no string registered for "${content.sceneTemplateKey}"`);
  }

  const cents = state.player.finances.cashCents;
  const needs = resolveEffectiveNeeds(state);
  const here = content.locations.find((l) => l.id === state.player.currentLocationId);
  const place = here && resolveLocKey(ctx.registry.strings, here.nameKey);
  const { text, bindings } = interpolate(template, {
    week: state.calendar.currentWeek,
    year: state.calendar.currentYear,
    cash: (cents / 100).toFixed(2),
    health: needs.health,
    energy: needs.energy,
    happiness: needs.happiness,
    stress: needs.stress,
    satiety: needs.satiety,
    ...(place !== undefined ? { location: place } : {}),
  });

  const body: SceneBody = { textKey: content.sceneTemplateKey, text };
  if (Object.keys(bindings).length > 0) body.bindings = bindings;
  return body;
}
