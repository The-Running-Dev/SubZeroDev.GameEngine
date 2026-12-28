/**
 * S212 — one reproduction per finding of the independent review of the week rules.
 */
import { describe, it, expect } from "vitest";
import { createEngine } from "../../core/kernel/engine.js";
import type { ActionParams, GameState, KindRegistry } from "../../core/kernel/types.js";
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
import type { SimulationCampaign } from "./campaign.js";
import { applySimulationMigration } from "./migration.js";

const KINDS = { simulation: simulationKind } as unknown as KindRegistry;

type Edit = (source: SimulationCampaignSource) => void;

function build(version: string, ...edits: Edit[]) {
  const source = structuredClone(stableLifeSource);
  for (const edit of [base, ...edits]) edit(source);
  const { content, authoredText } = buildSimulationCampaign(source);
  return buildCampaign(
    { id: "s212", kindId: "simulation", version, titleKey: "s212.title", content },
    [{ key: "s212.title", text: "S212" }, ...authoredText],
  ).value!;
}

function setup(...edits: Edit[]) {
  const result = buildValidatedContentRegistry([build("1.0.0", ...edits)], KINDS);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  const registry = result.value!;
  const engine = createEngine({ kinds: KINDS, registry, ids: { newGameId: () => "game", newSeed: () => "seed" } });
  return { engine, registry };
}

/** Job A (`job-cashier`) pays 20000 for 6 units; job B (`job-accountant`) pays 30000 for 8. */
const base: Edit = (s) => {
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

function play(edits: Edit[] = [], seed = "seed") {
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


const bike = (extra: Record<string, unknown> = {}): Edit => (s) => {
  s.items = [{
    id: "item-bike", name: { key: "s212.bike", text: "Bike" }, description: { key: "s212.bike.d", text: "A bike." },
    category: "transport", purchasePriceCents: 1000, baseResaleValueCents: 0, weeklyCostCents: 200, effects: [], stacking: "stack",
    requirements: [], tags: [], ...extra,
  }];
  s.locations[0]!.actionTypes.push("shop", "maintain_item", "repair_item", "accept_opportunity");
};
const owns: Edit = (s) => { s.scenarios[0]!.startingInventory = [{ definitionId: "item-bike", quantity: 1 }]; };
const broke: Edit = (s) => { s.scenarios[0]!.startingCashCents = 0; };
const exhausted: Edit = (s) => { s.needThresholds = [{ need: "energy", atOrBelow: 100, committedTimeUnits: 7 }]; };
const fullTime: Edit = (s) => { s.jobs[0]!.schedule = { weeklyTimeCost: 10, flexibility: 50 }; };

async function planningOf(edits: Edit[], actions: Record<string, string | number>[]): Promise<SimulationPlanning> {
  const { engine, registry } = setup(...edits);
  const client = new TextClient(createInMemorySessionStore({ engine, registry }));
  const session = (await client.createSession({ campaignId: "s212", seed: "seed" })).value.sessionId;
  for (const params of actions) await client.submitAction(session, "plan.add", params);
  return ((await client.getScene(session)).value.view!.kindView as { planning: SimulationPlanning }).planning;
}

describe("review: employment commitment", () => {
  it("a job whose hours could not be committed cannot be worked for free", () => {
    const game = play([fullTime, (s) => { s.needThresholds = [{ need: "energy", atOrBelow: 100, committedTimeUnits: 7 }]; }]).hire();
    expect(game.plan("work").errors[0]?.code).toBe("time_not_committed");
    expect(game.plan("work_overtime").errors[0]?.code).toBe("time_not_committed");
    game.endWeek();
    expect(game.wages()).toEqual([]);
  });

  it("E18: a passed threshold leaves the minimum free time", () => {
    const game = play([fullTime, exhausted]).hire();
    const { totalTimeUnits, committedTimeUnits } = game.kind.calendar;
    expect(totalTimeUnits - committedTimeUnits).toBeGreaterThanOrEqual(3);
  });
});

describe("review: goal progress", () => {
  const goal: Edit = (s) => {
    s.goals[0]!.conditions = { all: [
      { field: "player.finances.cashCents", operator: "greater_or_equal", value: 2_000_000 },
      { field: "player.finances.debtCents", operator: "equals", value: 0 },
    ] };
  };
  const notesOf = async (edits: Edit[]) => {
    const { engine, registry } = setup(...edits);
    const client = new TextClient(createInMemorySessionStore({ engine, registry }));
    const session = (await client.createSession({ campaignId: "s212", seed: "seed" })).value.sessionId;
    const view = (await client.getScene(session)).value.view!.kindView as { goals: { progressNotes: unknown[] }[] };
    const stored = (engine.createGame({ campaignId: "s212", seed: "seed" }).value!.kindState as SimulationKindState).goals[0]!.progressNotes;
    return { notes: view.goals[0]!.progressNotes, stored };
  };

  it("shows one note per clause, without storing any", async () => {
    expect(await notesOf([goal])).toEqual({ stored: [], notes: [
      { conditionIndex: 0, satisfied: false, currentValue: 1_000_000, targetValue: 2_000_000 },
      { conditionIndex: 1, satisfied: true, currentValue: 0, targetValue: 0 },
    ] });
  });

  it("is unchanged for a campaign without corrections", async () => {
    expect((await notesOf([goal, (s) => { delete s.corrections; }])).notes).toEqual([]);
  });
});

describe("review: a withdrawn goal", () => {
  const winnable: Edit = (s) => {
    s.goals[0]!.conditions = { field: "player.finances.cashCents", operator: "greater_or_equal", value: 0 };
    delete s.goals[0]!.requiredDurationWeeks;
    delete s.goals[0]!.failureConditions;
  };
  const withdrawn: Edit = (s) => {
    s.goals = [...s.goals, { ...structuredClone(s.goals[0]!), id: "goal-withdrawn" }];
    s.scenarios[0]!.goalIds = [...s.scenarios[0]!.goalIds, "goal-withdrawn"];
  };

  it("leaves a migrated save, which can then be won on the goals that remain", () => {
    const old = play([winnable, withdrawn]);
    const next = setup(winnable);
    const content = next.registry.campaigns.get("s212")!.content as SimulationCampaign;
    const migrated = applySimulationMigration(old.state.kindState, "0.1.0", content, {
      fromVersion: "0.1.0",
      steps: [{ op: "remove", domain: "goal", ids: ["goal-withdrawn"] }, { op: "require", domain: "goal" }],
    });
    expect(migrated.ok).toBe(true);
    const state = { ...old.state, kindState: migrated.value } as GameState;
    const ended = next.engine.submitAction(state, "end_week").value!;
    expect((ended.kindState as SimulationKindState).resolution?.resolution).toBe("goals_met");
  });

  it("is refused by require when left in place", () => {
    const old = play([winnable, withdrawn]);
    const content = setup(winnable).registry.campaigns.get("s212")!.content as SimulationCampaign;
    const result = applySimulationMigration(old.state.kindState, "0.1.0", content, {
      fromVersion: "0.1.0", steps: [{ op: "require", domain: "goal" }],
    });
    expect(result.ok).toBe(false);
  });
});

describe("review: stochastic dependencies", () => {
  it("marks an entry that follows a draw as conditional", async () => {
    const hired = play([(s) => { s.locations[0]!.actionTypes.push("negotiate_job_terms"); }]).hire();
    hired.plan("negotiate_job_terms");
    hired.plan("rest");
    const { planResult } = await import("./planning.js");
    const ctx = { campaign: hired.registry.campaigns.get("s212")!, derive: () => ({ nextPercent: () => 1 }) };
    const entries = planResult(hired.kind, "player", ctx as never).entries;
    expect(entries.map((e) => e.certainty)).toEqual(["guaranteed", "conditional"]);
  });
});

describe("review: forecast", () => {
  const scenarios: readonly (readonly [string, Edit[]])[] = [
    ["rent and a running cost", [bike(), owns]],
    ["no cash for either", [bike(), owns, broke]],
    ["an item that wears out and loses its waiver", [bike({
      maintenanceRules: [{ intervalWeeks: 1, costCents: 0, timeCost: 1, conditionLossIfSkipped: 100, breakageChanceAtZeroCondition: 0 }],
      tags: ["transport"],
    }), owns, (s) => { s.debtInterestBasisPointsPerWeek = 100; }]],
  ];
  it.each(scenarios)("equals what the week then does: %s", async (_name, edits) => {
    const { forecast } = await planningOf(edits, []);
    const game = play(edits);
    game.endWeek();
    const { finances, housing } = game.kind.player;
    expect(forecast).toMatchObject({
      cashCents: finances.cashCents, debtCents: finances.debtCents ?? 0, overdueRentCents: housing.overdueRentCents,
    });
  });

  it("E19: a running cost never takes cash below zero", () => {
    const game = play([bike(), owns, broke]);
    game.endWeek();
    expect(game.kind.player.finances.cashCents).toBe(0);
    expect(game.kind.player.finances.debtCents).toBe(200);
  });
});

describe("review: targets", () => {
  const gift: Edit = (s) => {
    s.opportunities = [{
      id: "gift", kind: "job_offer", targetId: "job-accountant", name: { key: "s212.gift", text: "Gift" },
      description: { key: "s212.gift.d", text: "A gift." }, durationWeeks: 20, weight: 1, contested: false, tags: [],
      acceptRewards: [{ type: "item", target: "item-bike" }],
    }];
  };
  const wearing = bike({ maintenanceRules: [{ intervalWeeks: 4, costCents: 0, timeCost: 1, conditionLossIfSkipped: 10, breakageChanceAtZeroCondition: 0 }] });

  it("accepts an item an earlier planned reward creates, and nothing fabricated", () => {
    const game = play([wearing, gift]);
    game.endWeek();
    const offer = game.kind.activeOpportunities[0]!.id;
    expect(game.plan("accept_opportunity", { targetId: offer }).ok).toBe(true);
    const created = `reward-gift-${game.kind.calendar.currentWeek}-0`;
    expect(game.plan("maintain_item", { targetId: created }).ok).toBe(true);
    expect(game.plan("maintain_item", { targetId: "reward-gift-999-0" }).errors[0]?.code).toBe("unknown_target");
  });

  it("refuses the week, naming the entry, once the entry that created its target is removed", () => {
    const game = play([wearing, gift]);
    game.endWeek();
    game.plan("accept_opportunity", { targetId: game.kind.activeOpportunities[0]!.id });
    game.plan("maintain_item", { targetId: `reward-gift-${game.kind.calendar.currentWeek}-0` });
    game.act("plan.remove", { index: 0 });
    const before = game.state;
    const result = game.endWeek();
    expect(result.errors[0]?.details).toMatchObject({ planIndex: 0, actionType: "maintain_item" });
    expect(game.state).toBe(before);
  });
});

describe("review: rewards", () => {
  const bad: readonly (readonly [string, Record<string, unknown>])[] = [
    ["a fractional money amount", { type: "money", value: 1.5 }],
    ["a skill above 100", { type: "skill", target: "x", value: 101 }],
    ["an unknown attribute", { type: "attribute", target: "height", value: 1 }],
    ["a negative item quantity", { type: "item", target: "item-bike", value: -1 }],
    ["an unknown credential level", { type: "credential", target: "course-bookkeeping", value: "wizard" }],
    ["a relationship with no such person", { type: "relationship", target: "nobody", value: 1 }],
    ["a modifier on a read-only path", { type: "modifier", value: { target: "player.housing.quality", operation: "add", value: 1, sourceId: "x" } }],
    ["a non-boolean flag", { type: "flag", target: "x", value: "yes" }],
  ];
  const sources: readonly (readonly [string, (s: SimulationCampaignSource, reward: never) => void])[] = [
    ["a course", (s, r) => { s.courses[0]!.rewards = [r]; }],
    ["a goal", (s, r) => { s.goals[0]!.rewards = [r]; }],
    ["a project", (s, r) => {
      s.projects = [{
        id: "p", name: { key: "s212.p", text: "P" }, description: { key: "s212.p.d", text: "P." }, requirements: [],
        startCostCents: 0, requiredUnits: 1, weeklyTimeCost: 1, rewards: [r], tags: [],
      } as never];
    }],
  ];
  it.each(bad)("refuses %s from every source", (_name, reward) => {
    for (const [, place] of sources) {
      expect(() => setup(bike(), (s) => place(s, reward as never))).toThrow();
    }
  });

  it("gives two modifier rewards of one source distinct effects", () => {
    const boost = { type: "modifier" as const, value: { target: "player.needs.energy", operation: "add", value: 1, sourceId: "g" } };
    const game = play([(s) => {
      const goal = { ...s.goals[0]!, conditions: { field: "player.needs.energy", operator: "greater_or_equal" as const, value: 0 }, requiredDurationWeeks: 1, rewards: [boost, boost] };
      delete goal.failureConditions;
      s.goals = [goal];
    }]);
    game.endWeek();
    const ids = game.kind.activeEffects.map((e) => e.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });
});
