/** The kinds this package ships — every campaign a command can be handed is one of these. */

import type { KindRegistry } from "../core/kernel/types.js";
import { simulationKind } from "../kinds/simulation/kind.js";
import { storyGraphKind } from "../kinds/story-graph/kind.js";
import { worldGraphKind } from "../kinds/world-graph/kind.js";

export function shippedKinds(): KindRegistry {
  return { "story-graph": storyGraphKind, simulation: simulationKind, "world-graph": worldGraphKind } as unknown as KindRegistry;
}
