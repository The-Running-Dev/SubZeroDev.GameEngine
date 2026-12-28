/**
 * S212 — the week rules (10 §2, §7.15, §7.16), each played through the real engine over the
 * Stable Life fixture. An opt-in rule is asserted both ways: without its field the campaign
 * behaves as it did, which is the behaviour the rule exists to change.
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

const KINDS = { simulation: simulationKind } as unknown as KindRegistry;

type Edit = (source: SimulationCampaignSource) => void;

function setup(...edits: Edit[]) {
  const source = structuredClone(stableLifeSource);
  for (const edit of edits) edit(source);
  const { content, authoredText } = buildSimulationCampaign(source);
  const built = buildCampaign(
    { id: "s212", kindId: "simulation", version: "1.0.0", titleKey: "s212.title", content },
    [{ key: "s212.title", text: "S212" }, ...authoredText],
  );
  const result = buildValidatedContentRegistry([built.value!], KINDS);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  const registry = result.value!;
  const engine = createEngine({ kinds: KINDS, registry, ids: { newGameId: () => "game", newSeed: () => "seed" } });
  return { engine, registry };
}

function play(...edits: Edit[]) {
  const { engine } = setup(...edits);
  let state: GameState = engine.createGame({ campaignId: "s212", seed: "seed" }).value!;
  const changes: StateChange[] = [];
  const game = {
    changes,
    get kind() {
      return state.kindState as SimulationKindState;
    },
    act(actionId: string, params?: ActionParams) {
      const result = engine.submitAction(state, actionId, params);
      if (result.ok && result.value) state = result.value;
      changes.push(...result.changes);
      return result;
    },
    plan(actionType: string, extra: Record<string, string | number> = {}) {
      return game.act("plan.add", { actionType, ...extra });
    },
    endWeek() {
      return game.act("end_week");
    },
    /** Applies for `jobId` and runs the weeks until the application resolves. */
    hire(jobId = "job-cashier") {
      game.plan("search_for_work");
      game.plan("apply_for_job", { targetId: jobId });
      game.endWeek();
      game.endWeek();
      return game;
    },
    reasons: () => changes.map((c) => c.reason),
  };
  return game;
}

const rules = (employmentRules: SimulationCampaignSource["employmentRules"]): Edit => (s) => {
  s.employmentRules = employmentRules;
};
const skilledCashier: Edit = (s) => { s.jobs[0]!.tier = "skilled"; };
const openAccountant: Edit = (s) => { s.jobs[1]!.requirements = []; };
const cash = (cents: number): Edit => (s) => { s.scenarios[0]!.startingCashCents = cents; };

const corrected: Edit = (s) => { s.corrections = "apply"; };

describe("S212 — corrections a campaign opts into, and reads that no longer throw", () => {
  it("E1: a hire records the tier reached, with a visible change", () => {
    const game = play(corrected, skilledCashier).hire();
    expect(game.kind.player.career.highestTierAchieved).toBe("skilled");
    expect(game.changes).toContainEqual(expect.objectContaining({ reason: "career_tier_reached", visible: true }));
  });

  it("E6: the overdue total matches the arrears", () => {
    const game = play(corrected, (s) => { s.rentShortfall = "arrears"; }, cash(0));
    game.endWeek();
    expect(game.kind.player.housing.overdueRentCents).toBeGreaterThan(0);
    expect(game.kind.player.finances.overdueBalanceCents).toBe(game.kind.player.housing.overdueRentCents);
  });

  it("reads a skill never gained as zero instead of throwing", async () => {
    const juggler: Edit = (s) => {
      s.jobs[0]!.requirements = [{ ...s.jobs[1]!.requirements[0]!, condition: { field: "player.skills.juggling", operator: "greater_or_equal", value: 1 } }];
    };
    const { engine, registry } = setup(juggler);
    const client = new TextClient(createInMemorySessionStore({ engine, registry }));
    const session = (await client.createSession({ campaignId: "s212", seed: "seed" })).value.sessionId;
    await client.submitAction(session, "plan.add", { actionType: "search_for_work" });
    await expect(client.getScene(session)).resolves.toBeDefined();
    // Applying reads the requirement; before S212 this threw.
    const game = play(juggler);
    game.plan("search_for_work");
    expect(() => game.plan("apply_for_job", { targetId: "job-cashier" })).not.toThrow();
    expect(() => game.endWeek()).not.toThrow();
  });
});

describe("S212 — employment rules", () => {
  it("commitsTime: the job commits its hours and is worked once a week", () => {
    const off = play().hire();
    expect(off.kind.calendar.committedTimeUnits).toBe(0);
    const on = play(rules({ commitsTime: true })).hire();
    expect(on.kind.calendar.committedTimeUnits).toBe(6);
    expect(on.plan("work").ok).toBe(true);
    expect(on.plan("work").ok).toBe(true);
    on.endWeek();
    expect(on.reasons()).toContain("job_time_committed");
  });

  it("payRequiresAttendance: a week not worked pays nothing", () => {
    const wages = (game: ReturnType<typeof play>): number => {
      const before = game.changes.length;
      game.endWeek();
      return game.changes.slice(before).filter((c) => c.path === "player.finances.cashCents" && c.op === "increment").length;
    };
    expect(wages(play().hire())).toBeGreaterThan(0);
    const on = play(rules({ payRequiresAttendance: true })).hire();
    expect(wages(on)).toBe(0);
    on.plan("work");
    expect(wages(on)).toBeGreaterThan(0);
  });

  it("allowJobChange: an employed player can be hired elsewhere", () => {
    const off = play(openAccountant).hire().hire("job-accountant");
    expect(off.kind.player.career.currentEmployment?.jobId).toBe("job-cashier");
    const on = play(openAccountant, rules({ allowJobChange: true })).hire().hire("job-accountant");
    expect(on.kind.player.career.currentEmployment?.jobId).toBe("job-accountant");
    expect(on.kind.player.career.history.map((h) => h.jobId)).toEqual(["job-cashier"]);
    expect(on.reasons()).toContain("job_ended");
  });

  it("enforceTermination: a broken rule past its warnings ends the job", () => {
    const strict: Edit = (s) => {
      s.jobs[0]!.terminationRules = [{
        code: "job_terminated", messageKey: "core.reason.requirement_unmet", warningsBeforeTermination: 1, severanceWeeks: 1,
        condition: { field: "player.career.currentEmployment.performance", operator: "less_than", value: 101 },
      }];
    };
    const off = play(strict).hire();
    off.endWeek();
    expect(off.kind.player.career.currentEmployment).toBeDefined();
    const on = play(strict, rules({ enforceTermination: true })).hire();
    on.endWeek();
    on.endWeek();
    expect(on.kind.player.career.currentEmployment).toBeUndefined();
    expect(on.reasons()).toEqual(expect.arrayContaining(["termination_warning", "job_terminated", "severance_paid"]));
  });

  it("E1 also: a promotion is visible", () => {
    const game = play(corrected, (s) => {
      s.jobs[0]!.promotionPaths = [{ toJobId: "job-accountant", minimumWeeksInRole: 0, minimumPerformance: 0, requirements: [], contested: false, baseChance: 100 }];
    }).hire();
    game.endWeek();
    expect(game.changes).toContainEqual(expect.objectContaining({ reason: "job_promoted", visible: true }));
  });
});

describe("S212 — possessions, needs, housing and money", () => {
  it("E4: a consumable is used up once a week and feeds the need", () => {
    const groceries: Edit = (s) => {
      s.items = [{
        id: "item-bread", name: { key: "s212.bread", text: "Bread" }, description: { key: "s212.bread.d", text: "Bread." },
        category: "food", purchasePriceCents: 100, baseResaleValueCents: 0, effects: [], stacking: "stack",
        requirements: [], tags: [], consumable: { group: "food", needDeltas: { satiety: 30 } },
      }];
      s.scenarios[0]!.startingInventory = [{ definitionId: "item-bread", quantity: 2 }];
    };
    const game = play(groceries);
    game.endWeek();
    expect(game.kind.player.inventory[0]?.quantity).toBe(1);
    expect(game.reasons()).toContain("item_consumed");
  });

  it("E5: a need past its bound costs health and time", () => {
    const game = play((s) => {
      s.needThresholds = [{ need: "energy", atOrBelow: 100, needDeltas: { health: -10 }, committedTimeUnits: 3 }];
    });
    const plain = play();
    game.endWeek();
    plain.endWeek();
    expect(game.kind.player.needs.health).toBe(plain.kind.player.needs.health - 10);
    expect(game.kind.calendar.committedTimeUnits).toBe(3);
  });

  it("E6: rent the cash does not cover becomes arrears instead of an overdraft", () => {
    const off = play(cash(0));
    off.endWeek();
    expect(off.kind.player.finances.cashCents).toBeLessThan(0);
    const on = play(cash(0), (s) => { s.rentShortfall = "arrears"; });
    on.endWeek();
    expect(on.kind.player.finances.cashCents).toBe(0);
    // The 5000 unpaid, plus the 10% late fee.
    expect(on.kind.player.housing.overdueRentCents).toBe(5500);
  });

  it("E11: the home's modifiers apply each week", () => {
    const cosy: Edit = (s) => { s.housing[0]!.happinessModifier = 5; };
    const off = play(cosy);
    const on = play(cosy, (s) => { s.housingEffects = "weekly"; });
    off.endWeek();
    on.endWeek();
    expect(on.kind.player.needs.happiness).toBe(off.kind.player.needs.happiness + 5);
    expect(on.reasons()).toContain("housing_effect");
  });

  it("E12: debt accrues weekly interest", () => {
    const borrowing: Edit = (s) => { s.locations[0]!.actionTypes.push("borrow_money"); };
    const off = play(borrowing);
    const on = play(borrowing, (s) => { s.debtInterestBasisPointsPerWeek = 100; });
    for (const game of [off, on]) {
      game.plan("borrow_money", { amountCents: 10000 });
      game.endWeek();
    }
    expect(off.kind.player.finances.debtCents).toBe(10000);
    expect(on.kind.player.finances.debtCents).toBe(10100);
    expect(on.reasons()).toContain("debt_interest");
  });

  it("E14: declared trait effects stand from the start", () => {
    const traited: Edit = (s) => {
      s.traits = [{
        id: "trait-early", name: { key: "s212.trait", text: "Early riser" }, description: { key: "s212.trait.d", text: "Up." },
        effects: [{ target: "player.needs.energy", operation: "add", value: 5, sourceId: "trait-early" }], conflictsWith: [],
      }];
      s.backgrounds[0]!.startingTraits = ["trait-early"];
    };
    expect(play(traited).kind.activeEffects).toEqual([]);
    expect(play(traited, (s) => { s.traitEffects = "apply"; }).kind.activeEffects).toMatchObject([{ sourceKind: "trait" }]);
  });
});

describe("S212 — planning, checks, rewards and events", () => {
  it("E3: strict validation refuses what the post-plan state would refuse", () => {
    const off = play();
    off.plan("enroll_course", { targetId: "course-bookkeeping" });
    expect(off.plan("enroll_course", { targetId: "course-bookkeeping" }).ok).toBe(true);
    const on = play((s) => { s.planValidation = "strict"; });
    on.plan("enroll_course", { targetId: "course-bookkeeping" });
    expect(on.plan("enroll_course", { targetId: "course-bookkeeping" }).ok).toBe(false);
  });

  it("E7: the view carries the authoritative planned totals", async () => {
    const { engine, registry } = setup();
    const client = new TextClient(createInMemorySessionStore({ engine, registry }));
    const session = (await client.createSession({ campaignId: "s212", seed: "seed" })).value.sessionId;
    await client.submitAction(session, "plan.add", { actionType: "enroll_course", targetId: "course-bookkeeping" });
    const scene = (await client.getScene(session)).value;
    const planning = (scene.view!.kindView as { planning: SimulationPlanning }).planning;
    expect(planning.entries).toMatchObject([{ actionType: "enroll_course", ok: true, moneyCostCents: 10000 }]);
    expect(planning.plannedTimeUnits + planning.remainingTimeUnits).toBe(14);
  });

  it("E8: a hiring check that cannot pass rejects the application", () => {
    const hopeless: Edit = (s) => { s.jobs[0]!.hiringCheck = { difficulty: 100, minimumChance: 0, maximumChance: 0 }; };
    expect(play(hopeless).hire().kind.player.career.currentEmployment).toBeDefined();
    const on = play(hopeless, (s) => { s.checks = "roll"; }).hire();
    expect(on.kind.player.career.currentEmployment).toBeUndefined();
    expect(on.reasons()).toContain("hiring_check_failed");
  });

  it("E9: a goal's rewards are granted", () => {
    const rewarding: Edit = (s) => {
      const goal = { ...s.goals[0]!, conditions: { field: "player.needs.energy", operator: "greater_or_equal" as const, value: 0 }, requiredDurationWeeks: 1, rewards: [{ type: "flag" as const, target: "celebrated" }] };
      delete goal.failureConditions;
      s.goals = [goal];
    };
    const off = play(rewarding);
    off.endWeek();
    expect(off.kind.player.flags["celebrated"]).toBeUndefined();
    const on = play(rewarding, (s) => { s.rewards = "all"; });
    on.endWeek();
    expect(on.kind.player.flags["celebrated"]).toBe(true);
  });

  it("E10: an event's need effect applies once instead of standing", () => {
    const event: Edit = (s) => {
      s.events = [{
        id: "event-rain", category: "test", title: { key: "s212.rain", text: "Rain" }, description: { key: "s212.rain.d", text: "Rain." },
        weight: 1, unique: true, conditions: { field: "calendar.currentWeek", operator: "greater_or_equal", value: 1 }, tags: [],
        automaticOutcome: { effects: [{ target: "player.needs.happiness", operation: "subtract", value: 5, sourceId: "event-rain" }], messages: [] },
      }];
    };
    const off = play(event);
    const on = play(event, (s) => { s.eventEffects = "once"; });
    off.endWeek();
    on.endWeek();
    expect(off.kind.activeEffects).toHaveLength(1);
    expect(on.kind.activeEffects).toEqual([]);
    expect(on.reasons()).toContain("event_effect");
  });

  it("E15: a gated action needs its location to list it", () => {
    const noEating: Edit = (s) => { s.locations[0]!.actionTypes = s.locations[0]!.actionTypes.filter((a) => a !== "eat"); };
    expect(play(noEating).plan("eat").ok).toBe(true);
    const on = play(noEating, (s) => { s.locationGatedActions = ["eat", "rest"]; s.planValidation = "strict"; });
    expect(on.plan("eat").ok).toBe(false);
    expect(on.plan("rest").ok).toBe(true);
  });
});

describe("S212 — Tier 1 rejects a malformed week rule", () => {
  const bad: readonly (readonly [string, Record<string, unknown>, string])[] = [
    ["an unknown switch value", { checks: "always" }, "checks"],
    ["a non-boolean employment rule", { employmentRules: { commitsTime: 1 } }, "employmentRules.commitsTime"],
    ["an unknown employment rule", { employmentRules: { overtime: true } }, "employmentRules.overtime"],
    ["a threshold with two bounds", { needThresholds: [{ need: "energy", atOrBelow: 1, atOrAbove: 2 }] }, "needThresholds.0"],
    ["a threshold on no need", { needThresholds: [{ need: "luck", atOrBelow: 1 }] }, "needThresholds.0.need"],
    ["a negative interest rate", { debtInterestBasisPointsPerWeek: -1 }, "debtInterestBasisPointsPerWeek"],
    ["an ungateable action", { locationGatedActions: ["work"] }, "locationGatedActions"],
  ];

  it.each(bad)("%s", (_name, fields, path) => {
    expect(() => setup((s) => { Object.assign(s, fields); })).toThrow(path);
  });

  it("rejects a reward naming missing content under rewards all", () => {
    const dangling: Edit = (s) => { s.courses[0]!.rewards = [{ type: "item", target: "item-nowhere" }]; };
    expect(() => setup(dangling)).not.toThrow();
    expect(() => setup(dangling, (s) => { s.rewards = "all"; })).toThrow("item-nowhere");
  });

  it("accepts every field at a legal value", () => {
    expect(() => setup((s) => {
      s.employmentRules = { commitsTime: true, payRequiresAttendance: true, allowJobChange: true, enforceTermination: true };
      s.needThresholds = [{ need: "energy", atOrBelow: 10, needDeltas: { health: -1 }, committedTimeUnits: 1 }];
      Object.assign(s, {
        eventEffects: "once", rentShortfall: "arrears", checks: "roll", rewards: "all", planValidation: "strict",
        housingEffects: "weekly", traitEffects: "apply", debtInterestBasisPointsPerWeek: 0, locationGatedActions: ["rest"],
      });
    })).not.toThrow();
  });
});
