/** Simulation kind — the content and randomness one actor's week's end runs on (§3). */

import type { KindContext } from "../../core/kernel/types.js";
import type { SimulationCampaign } from "./campaign.js";
import type { EndOfWeekWorld } from "./endOfWeek.js";

/**
 * The stream is `{ kind: "system", system: "end_of_week", seq }` via `ctx.derive` (04 §3.1):
 * the week's draws must not share `ctx.rng`, which is the *action* stream the same `end_week`
 * spends on resolvers, or adding a planned action would silently reroll the week's events.
 * `seq` keeps successive weeks on different streams.
 */
export function endOfWeekWorld(content: SimulationCampaign, ctx: KindContext): EndOfWeekWorld {
  const scenario = content.scenarios.find((s) => s.id === content.scenarioId);
  return {
          events: content.events,
          opportunities: content.opportunities,
          headlines: content.headlines,
          achievements: content.achievements,
          businesses: content.businesses,
          ...(scenario?.weekLimit !== undefined ? { weekLimit: scenario.weekLimit } : {}),
          ...(content.relationshipDrift !== undefined ? { relationshipDrift: content.relationshipDrift } : {}),
          ...(content.attendanceTracking !== undefined ? { attendanceTracking: content.attendanceTracking } : {}),
          ...(content.needDriftPerWeek !== undefined ? { needDriftPerWeek: content.needDriftPerWeek } : {}),
          ...(content.lateFeeBasisPoints !== undefined ? { lateFeeBasisPoints: content.lateFeeBasisPoints } : {}),
          ...(content.evictionStages !== undefined ? { evictionStages: content.evictionStages } : {}),
          ...(content.performanceDriftRate !== undefined ? { performanceDriftRate: content.performanceDriftRate } : {}),
          ...(content.performanceWorkBonus !== undefined ? { performanceWorkBonus: content.performanceWorkBonus } : {}),
          ...(content.strangenessPerEvent !== undefined ? { strangenessPerEvent: content.strangenessPerEvent } : {}),
          ...(content.eventChains !== undefined ? { eventChains: content.eventChains } : {}),
          rng: ctx.derive({ kind: "system", system: "end_of_week", seq: ctx.seq }),
          campaign: content,
          checkRng: (key) => ctx.derive({ kind: "system", system: `simulation.check.${key}`, seq: ctx.seq }),
        };
}
