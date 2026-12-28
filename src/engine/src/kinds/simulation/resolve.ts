/**
 * Simulation kind — one action, resolved (10 §5.1, §7.16).
 *
 * `end_week` and the planning view both resolve a planned action through this function, so
 * what the view previews is what the week does. `apply` receives no `ctx`, so the rules that
 * need campaign content beyond the resolver's own outcome run here, after it.
 */

import type { KindContext } from "../../core/kernel/types.js";
import type { OutcomeMessage, StateChange } from "../../core/kernel/reasons.js";
import { simulationContent } from "./campaign.js";
import type { GameAction } from "./plan.js";
import { RESOLVER_TABLE, type ActionOutcome } from "./resolvers.js";
import { grantRewards, syncOverdueBalance, type Ruled } from "./rules.js";
import type { SimulationKindState } from "./state.js";

export interface Resolved {
  state: SimulationKindState;
  outcome: ActionOutcome;
  changes: StateChange[];
  messages: OutcomeMessage[];
  /** The job an accepted offer names. It takes effect at the week's end, after pay. */
  acceptedJobId?: string;
}

/** `action` must have passed `canExecute` against `state`. */
export function resolveAction(state: SimulationKindState, action: GameAction, ctx: KindContext): Resolved {
  const resolver = RESOLVER_TABLE[action.type as keyof typeof RESOLVER_TABLE];
  const outcome = resolver.calculate(state, action, ctx);
  let next = resolver.apply(state, outcome);
  const changes = [...outcome.changes];
  const settle = (ruled: Ruled): void => {
    next = ruled.state;
    changes.push(...ruled.changes);
  };
  const content = simulationContent(ctx.campaign.content);
  let acceptedJobId: string | undefined;

  if (action.actorId === "player") {
    if (action.type === "accept_opportunity" && content.rewards === "all") {
      const offer = state.activeOpportunities.find((o) => o.id === action.targetId)!;
      const def = content.opportunities.find((o) => o.id === offer.definitionId);
      const job = offer.kind === "job_offer" || offer.kind === "promotion" ? content.jobs.find((j) => j.id === offer.targetId) : undefined;
      if (job && next.player.career.currentEmployment?.jobId !== job.id) acceptedJobId = job.id;
      settle(grantRewards(next, content, def?.acceptRewards ?? [], { sourceId: offer.definitionId, reason: "reward_granted" }));
    }
    if (action.type === "work_on_project" && content.rewards === "all") {
      const before = state.player.projects.find((p) => p.instanceId === action.targetId);
      const after = next.player.projects.find((p) => p.instanceId === action.targetId);
      if (after?.status === "completed" && before?.status !== "completed") {
        const def = content.projects.find((p) => p.id === after.definitionId);
        // Skill rewards are already the resolver's own.
        settle(grantRewards(next, content, (def?.rewards ?? []).filter((r) => r.type !== "skill"), { sourceId: after.definitionId, reason: "reward_granted" }));
      }
    }
    if (action.type === "pay_bills" && content.corrections === "apply") settle(syncOverdueBalance(next));
  }

  return { state: next, outcome, changes, messages: [...outcome.messages], ...(acceptedJobId !== undefined ? { acceptedJobId } : {}) };
}
