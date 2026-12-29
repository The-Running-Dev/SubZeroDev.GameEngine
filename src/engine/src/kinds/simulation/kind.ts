/**
 * The real `simulation` `Kind` assembly — the single definition every consumer imports.
 *
 * Contract: `04-core.md` §3, `10-simulation-kind.md`.
 *
 * Mirrors `kinds/story-graph/kind.ts`'s own role exactly: the one production `Kind`
 * object, not a test double reassembled at every call site (`plans/27-replay-oracle-
 * programme.md` Decision 5 is why story-graph's exists at all).
 *
 * `scene`/`availableActions`/`project` are real (W50) — `view.ts`/`scene.ts`/`available.ts`
 * implement §9 against the now-declared `SimulationView`/`PublicWorldState` shapes. This is
 * the first unit that needs `Kind.project`'s `state`/`audience`/`ctx` all wired through.
 *
 * `eventNames` lists all nine names now — `plan.changed`/`week.started`/
 * `action.resolved`/`goal.achieved`/`goal.failed`/`week.ended` join `system.ran`/
 * `effect.expired` (already emitted since W37/W39) with this unit's own emit sites in
 * `advance.ts`, `startOfWeek.ts` and `endOfWeek.ts`. `employment.application_lost` (W53) is
 * the newest — `endOfWeek.ts`'s `resolveApplications`, the only otherwise-silent trace of a
 * `pendingApplications` entry dropped because its `jobId` no longer resolves.
 */

import type {
  ActionParams,
  AdvanceResult,
  AvailableAction,
  InitialStateResult,
  Kind,
  KindContext,
  SceneBody,
} from "../../core/kernel/types.js";
import type { ProjectionAudience } from "../../core/projection/types.js";
import { advance } from "./advance.js";
import { availableActions } from "./available.js";
import { simulationContent } from "./campaign.js";
import { actOnSavedResponses } from "./endOfWeek.js";
import { SIMULATION_EVENT_NAMES } from "./events.js";
import { initialState } from "./initial.js";
import { migrateSimulationKindState } from "./kindMigration.js";
import { outcome } from "./outcome.js";
import { simulationProfileData } from "./profile.js";
import { SIMULATION_ENGINE_MESSAGES, SIMULATION_REASON_CODES, SIMULATION_REASON_MESSAGES } from "./reasons.js";
import { scene } from "./scene.js";
import type { SimulationKindState } from "./state.js";
import { validateCampaign } from "./validate.js";
import { validateSimulationState } from "./validateState.js";
import { project, type SimulationView } from "./view.js";

/** Every read and every action goes through this, so what is shown is what is then played. */
const acted = (state: SimulationKindState, ctx: Pick<KindContext, "campaign">) => actOnSavedResponses(state, simulationContent(ctx.campaign.content));

function advanceActed(state: SimulationKindState, actionId: string, params: ActionParams | undefined, ctx: KindContext): AdvanceResult<SimulationKindState> {
  const settled = acted(state, ctx);
  if (settled.state === state) return advance(state, actionId, params, ctx);
  const result = advance(settled.state, actionId, params, ctx);
  if (result.error !== undefined) return { ...result, state };
  return { ...result, changes: [...settled.changes, ...result.changes], messages: [...settled.messages, ...result.messages] };
}

export const simulationKind: Kind<SimulationKindState> = {
  id: "simulation",
  version: "1.1.0",
  reasonCodes: SIMULATION_REASON_CODES,
  reasonMessages: new Map([...SIMULATION_REASON_MESSAGES, ...SIMULATION_ENGINE_MESSAGES]),
  /** Generated from `events.ts`'s name-to-severity table so this list and the call sites
   *  cannot drift (W96). */
  eventNames: SIMULATION_EVENT_NAMES,
  initialState: (c, ctx, profileData): InitialStateResult<SimulationKindState> => initialState(c, ctx, profileData),
  availableActions: (state, ctx): AvailableAction[] => availableActions(acted(state, ctx).state, ctx),
  scene: (state, ctx): SceneBody => scene(acted(state, ctx).state, ctx),
  advance: (state, actionId, params, ctx): AdvanceResult<SimulationKindState> => advanceActed(state, actionId, params, ctx),
  project: (state, audience: ProjectionAudience, ctx): SimulationView => project(acted(state, ctx).state, audience, ctx),
  validateCampaign: (campaign, strings) => validateCampaign(campaign, strings),
  validateState: (kindState) => validateSimulationState(kindState),
  outcome: (state) => outcome(state),
  migrateState: migrateSimulationKindState,
  profileData: simulationProfileData,
};
