/**
 * S216 — a rival that lives the week by the player's rules (10 §7.18), played through the
 * real engine over the Stable Life fixture.
 */
import { describe, it, expect } from "vitest";
import { createEngine } from "../../core/kernel/engine.js";
import type { GameState, KindRegistry } from "../../core/kernel/types.js";
import { buildCampaign } from "../../core/registry/build.js";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import { stableLifeSource } from "../../campaigns/stable-life.js";
import { simulationKind } from "./kind.js";
import { buildSimulationCampaign, type SimulationCampaignSource } from "./source.js";
import type { SimulationKindState } from "./state.js";
import type { SimulationView } from "./view.js";

const KINDS = { simulation: simulationKind } as unknown as KindRegistry;

type Edit = (source: SimulationCampaignSource) => void;

const rival: Edit = (source) => {
  source.scenarios[0]!.rivals = [{
    agentId: "rival",
    strategyId: "steady",
    displayNameKey: "s216.title",
    startingBackgroundId: source.backgrounds[0]!.id,
  }];
};
const fullRules: Edit = (source) => { source.rivalRules = "full"; };

/** A goal nobody reaches and nothing fails, so neither side ends the game early. */
const openEnded: Edit = (source) => {
  const goal = source.goals.find((g) => g.id === source.scenarios[0]!.goalIds[0])!;
  goal.conditions = { field: "player.finances.cashCents", operator: "greater_than", value: 1_000_000_000 };
  delete goal.failureConditions;
};

function play(...edits: Edit[]) {
  const source = structuredClone(stableLifeSource);
  openEnded(source);
  for (const edit of edits) edit(source);
  const { content, authoredText } = buildSimulationCampaign(source);
  const built = buildCampaign(
    { id: "s216", kindId: "simulation", version: "1.0.0", titleKey: "s216.title", content },
    [{ key: "s216.title", text: "S216" }, ...authoredText],
  );
  const registry = buildValidatedContentRegistry([built.value!], KINDS);
  if (!registry.ok) throw new Error(JSON.stringify(registry.errors));
  const engine = createEngine({ kinds: KINDS, registry: registry.value!, ids: { newGameId: () => "game", newSeed: () => "seed" } });
  let state: GameState = engine.createGame({ campaignId: "s216", seed: "seed" }).value!;
  const game = {
    get state() {
      return state;
    },
    load(saved: GameState) {
      state = saved;
      return game;
    },
    get kind() {
      return state.kindState as SimulationKindState;
    },
    get view() {
      return engine.view(state, "player").kindView as SimulationView;
    },
    act(actionId: string, params?: Record<string, string>) {
      const result = engine.submitAction(state, actionId, params);
      if (result.ok && result.value) state = result.value;
      return result;
    },
    /** Ends `count` weeks, answering whatever must be answered first. */
    weeks(count: number) {
      for (let week = 0; week < count && state.status === "active"; week++) {
        for (const pending of game.kind.pendingEventResponses) {
          game.act("plan.add", { actionType: "respond_to_event", targetId: pending.id, choiceId: pending.availableChoiceIds.at(-1)! });
        }
        const ended = game.act("end_week");
        if (!ended.ok) throw new Error(JSON.stringify(ended.errors));
      }
      return game;
    },
  };
  return game;
}

describe("S216 — opt-in", () => {
  it("without rivalRules a rival keeps the earlier behaviour and shape", () => {
    const game = play(rival).weeks(4);
    expect(game.kind.world.agents[0]!.life).toBeUndefined();
    expect(game.view.rivals).toBeUndefined();
  });

  it("with it, the rival has a week of its own and the view shows only public progress", () => {
    const game = play(rival, fullRules).weeks(4);
    expect(game.kind.world.agents[0]!.life).toBeDefined();
    expect(Object.keys(game.view.rivals![0]!).sort()).toEqual(expect.arrayContaining(["id", "milestonesMet", "status"]));
    expect(JSON.stringify(game.view.rivals)).not.toMatch(/cashCents|needs|inventory/);
  });
});

describe("S216 — the rival and the player", () => {
  it("acts through the player's rules", () => {
    const game = play(rival, fullRules).weeks(6);
    expect(game.kind.world.agents[0]!.actor.career.currentEmployment).toBeDefined();
    expect(game.kind.player.career.currentEmployment).toBeUndefined();
  });

  it("leaves the player's week as it was where nothing is contested", () => {
    const solo = play(fullRules).weeks(10);
    const raced = play(rival, fullRules).weeks(10);
    expect(raced.kind.player).toEqual(solo.kind.player);
    expect(raced.kind.pendingEventResponses).toEqual(solo.kind.pendingEventResponses);
  });

  it("replays identically from the same seed and inputs", () => {
    expect(play(rival, fullRules).weeks(12).state).toEqual(play(rival, fullRules).weeks(12).state);
  });

  it("continues exactly from a saved game", () => {
    const straight = play(rival, fullRules).weeks(12);
    const half = play(rival, fullRules).weeks(5);
    const resumed = play(rival, fullRules).load(JSON.parse(JSON.stringify(half.state)) as GameState).weeks(7);
    expect(resumed.state).toEqual(straight.state);
  });

  it("refuses a position the rival holds", () => {
    const onePost: Edit = (source) => { source.jobs[0]!.positionsAvailable = 1; source.planValidation = "strict"; };
    const game = play(rival, fullRules, onePost).weeks(6);
    expect(game.kind.world.agents[0]!.actor.career.currentEmployment?.jobId).toBe("job-cashier");
    game.act("plan.add", { actionType: "search_for_work" });
    const applied = game.act("plan.add", { actionType: "apply_for_job", targetId: "job-cashier" });
    expect(applied.ok).toBe(false);
    expect(applied.errors).toContainEqual(expect.objectContaining({ code: "position_filled" }));
  });
});
