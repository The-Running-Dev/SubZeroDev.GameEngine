/**
 * What the S212 reproductions share: the Stable Life source with edits, played through the real
 * engine. Not a test itself.
 */
import { createEngine } from "../../core/kernel/engine.js";
import type { ActionParams, GameState, KindRegistry, ProjectionContext } from "../../core/kernel/types.js";
import type { StateChange } from "../../core/kernel/reasons.js";
import { buildCampaign } from "../../core/registry/build.js";
import { createInMemorySessionStore } from "../../core/session/store.js";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import { TextClient } from "../../clients/text/client.js";
import { stableLifeSource } from "../../campaigns/stable-life.js";
import { simulationKind } from "./kind.js";
import { buildSimulationCampaign, type SimulationCampaignSource } from "./source.js";
import type { SimulationPlanning } from "./planning.js";
import type { SimulationKindState } from "./state.js";


export const KINDS = { simulation: simulationKind } as unknown as KindRegistry;

export type Edit = (source: SimulationCampaignSource) => void;

export function build(version: string, edits: readonly Edit[]) {
  const source = structuredClone(stableLifeSource);
  for (const edit of edits) edit(source);
  const { content, authoredText } = buildSimulationCampaign(source);
  return buildCampaign(
    { id: "s212", kindId: "simulation", version, titleKey: "s212.title", content },
    [{ key: "s212.title", text: "S212" }, ...authoredText],
  ).value!;
}

export const setup = (...edits: Edit[]) => setupExactly([base, ...edits]);

/** Without `base`, so with none of the S212 fields. */
export function setupExactly(edits: readonly Edit[]) {
  const result = buildValidatedContentRegistry([build("1.0.0", edits)], KINDS);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  const registry = result.value!;
  const engine = createEngine({ kinds: KINDS, registry, ids: { newGameId: () => "game", newSeed: () => "seed" } });
  return { engine, registry };
}

/** Job A (`job-cashier`) pays 20000 for 6 units; job B (`job-accountant`) pays 30000 for 8. */
export const base: Edit = (s) => {
  s.jobs[0]!.compensation = { baseWeeklyPayCents: 20000 };
  s.jobs[1]!.compensation = { baseWeeklyPayCents: 30000 };
  s.jobs[1]!.schedule = { weeklyTimeCost: 8, flexibility: 50 };
  s.jobs[1]!.requirements = [];
  s.scenarios[0]!.startingCashCents = 1_000_000;
  s.corrections = "apply";
  s.minimumFreeTimeUnits = 3;
  s.rentShortfall = "arrears";
  s.planValidation = "strict";
  s.checks = "roll";
  s.rewards = "all";
  s.employmentRules = { commitsTime: true, payRequiresAttendance: true, allowJobChange: true, enforceTermination: true };
};

export function play(edits: Edit[] = [], seed = "seed") {
  const { engine, registry } = setup(...edits);
  let state: GameState = engine.createGame({ campaignId: "s212", seed }).value!;
  let weekChanges: StateChange[] = [];
  const game = {
    engine,
    registry,
    get state() { return state; },
    get kind() { return state.kindState as SimulationKindState; },
    get job() { return game.kind.player.career.currentEmployment?.jobId; },
    get week() { return weekChanges; },
    load(saved: GameState) { state = saved; },
    act(actionId: string, params?: ActionParams) {
      const result = engine.submitAction(state, actionId, params);
      if (result.ok && result.value) state = result.value;
      return result;
    },
    plan(actionType: string, extra: Record<string, string | number> = {}) {
      return game.act("plan.add", { actionType, ...extra });
    },
    endWeek() {
      const result = game.act("end_week");
      weekChanges = result.changes;
      return result;
    },
    apply(jobId: string) {
      game.plan("search_for_work");
      return game.plan("apply_for_job", { targetId: jobId });
    },
    hire(jobId = "job-cashier") {
      game.apply(jobId);
      game.endWeek();
      game.endWeek();
      return game;
    },
    wages: () => weekChanges.filter((c) => c.reason === "wage_payment").map((c) => c.value),
    severance: () => weekChanges.filter((c) => c.reason === "severance_paid").map((c) => c.value),
  };
  return game;
}


export const bike = (extra: Record<string, unknown> = {}): Edit => (s) => {
  s.items = [{
    id: "item-bike", name: { key: "s212.bike", text: "Bike" }, description: { key: "s212.bike.d", text: "A bike." },
    category: "transport", purchasePriceCents: 1000, baseResaleValueCents: 0, weeklyCostCents: 200, effects: [], stacking: "stack",
    requirements: [], tags: [], ...extra,
  }];
  s.locations[0]!.actionTypes.push("shop", "maintain_item", "repair_item", "accept_opportunity");
};
export const owns: Edit = (s) => { s.scenarios[0]!.startingInventory = [{ definitionId: "item-bike", quantity: 1 }]; };
export const broke: Edit = (s) => { s.scenarios[0]!.startingCashCents = 0; };
export const exhausted: Edit = (s) => { s.needThresholds = [{ need: "energy", atOrBelow: 100, committedTimeUnits: 7 }]; };
export const fullTime: Edit = (s) => { s.jobs[0]!.schedule = { weeklyTimeCost: 10, flexibility: 50 }; };

export async function planningOf(edits: Edit[], actions: Record<string, string | number>[]): Promise<SimulationPlanning> {
  const { engine, registry } = setup(...edits);
  const client = new TextClient(createInMemorySessionStore({ engine, registry }));
  const session = (await client.createSession({ campaignId: "s212", seed: "seed" })).value.sessionId;
  for (const params of actions) await client.submitAction(session, "plan.add", params);
  return ((await client.getScene(session)).value.view!.kindView as { planning: SimulationPlanning }).planning;
}

/** The context the projection gives `planningFor`, for a game already under way. */
export const projection = (game: ReturnType<typeof play>): ProjectionContext => ({
  campaign: game.registry.campaigns.get("s212")!, engineRef: (key: string) => key,
  seq: game.state.actionLog.length,
  derive: () => ({ nextPercent: () => 1 }),
}) as never;
