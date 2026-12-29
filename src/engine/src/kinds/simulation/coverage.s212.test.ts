/**
 * S212 — behaviours of the week rules that no other test protected (10 §7.15, §7.16), each
 * played through the real engine over the Stable Life fixture.
 */
import { describe, it, expect } from "vitest";
import { planResult } from "./planning.js";
import { simulationKind } from "./kind.js";
import type { SimulationKindState } from "./state.js";
import { play, planningOf, projection, setup, broke, type Edit } from "./review.s212.test-support.js";

const allow = (...types: ("pay_bills" | "borrow_money" | "start_project" | "work_on_project")[]): Edit => (s) => {
  s.locations[0]!.actionTypes.push(...types);
};

describe("S212 coverage: overdue balance after paying bills", () => {
  /** A week without cash leaves 5500 overdue; the next week borrows enough to pay it. */
  const paid = (...edits: Edit[]) => {
    const game = play([broke, allow("pay_bills", "borrow_money"), ...edits]);
    game.endWeek();
    expect(game.kind.player.housing.overdueRentCents).toBe(5500);
    game.plan("borrow_money", { amountCents: 10000 });
    return game;
  };
  /** The plan resolved without ending the week, so the week's own sync has not run. */
  const resolved = (game: ReturnType<typeof play>, state: SimulationKindState) =>
    planResult(state, "player", projection(game));

  it("falls with the arrears in the same resolution", () => {
    const game = paid();
    expect(game.kind.player.finances.overdueBalanceCents).toBe(5500);
    expect(game.plan("pay_bills").ok).toBe(true);
    const { state, changes } = resolved(game, game.kind);
    expect(state.player.housing.overdueRentCents).toBe(0);
    expect(state.player.finances.overdueBalanceCents).toBe(0);
    expect(changes).toContainEqual(expect.objectContaining({
      path: "player.finances.overdueBalanceCents", value: 0, previous: 5500, reason: "overdue_balance_updated",
    }));
  });

  it("is left alone without corrections", () => {
    const game = paid((s) => { delete s.corrections; });
    expect(game.plan("pay_bills").ok).toBe(true);
    // A figure stored by an earlier save.
    const { player } = game.kind;
    const stored = { ...game.kind, player: { ...player, finances: { ...player.finances, overdueBalanceCents: 5500 } } };
    const { state, changes } = resolved(game, stored);
    expect(state.player.housing.overdueRentCents).toBe(0);
    expect(state.player.finances.overdueBalanceCents).toBe(5500);
    expect(changes.map((c) => c.reason)).not.toContain("overdue_balance_updated");
  });
});

describe("S212 coverage: unmet requirements on planning options", () => {
  it("lists every failed requirement, only those, and nothing where none failed", async () => {
    const need = (field: string, value: number, messageKey: string) => ({
      type: "money" as const, condition: { field, operator: "greater_or_equal" as const, value },
      failureCode: "requirement_unmet" as const, messageKey,
    });
    const demanding: Edit = (s) => {
      s.jobs[1]!.requirements = [
        need("player.finances.cashCents", 2_000_000, "core.reason.insufficient_funds"),
        need("player.finances.cashCents", 0, "core.reason.requirement_unmet"),
        need("player.finances.debtCents", 1, "core.reason.wrong_location"),
      ];
    };
    const { options } = await planningOf([demanding], [{ actionType: "search_for_work" }]);
    const option = (jobId: string) => options.find((o) => o.actionType === "apply_for_job" && o.targetId === jobId)!;
    expect(option("job-accountant").unmet).toEqual(["core.reason.insufficient_funds", "core.reason.wrong_location"]);
    expect(option("job-cashier")).toBeDefined();
    expect(option("job-cashier")).not.toHaveProperty("unmet");
  });
});

describe("S212 coverage: an event choice's check decides the outcome", () => {
  const leap = (chance: number): Edit => (s) => {
    const outcome = (flag: string) => ({ effects: [], messages: [], rewards: [{ type: "flag" as const, target: flag }] });
    s.events = [{
      id: "event-leap", category: "test", title: { key: "s212.leap", text: "Leap" }, description: { key: "s212.leap.d", text: "Leap?" },
      weight: 1, unique: true, conditions: { field: "calendar.currentWeek", operator: "greater_or_equal", value: 1 }, tags: [],
      choices: [{
        id: "jump", labelKey: "s212.title",
        check: { difficulty: 50, attribute: "discipline", minimumChance: chance, maximumChance: chance },
        outcomes: [
          { onDegree: ["success", "critical"], outcome: outcome("landed") },
          { onDegree: ["failure", "critical_failure"], outcome: outcome("fell") },
        ],
      }],
    }];
  };
  const answer = (chance: number, seed = "seed") => {
    const game = play([leap(chance)], seed);
    game.endWeek();
    const pending = game.kind.pendingEventResponses[0]!;
    expect(game.plan("respond_to_event", { targetId: pending.id, choiceId: "jump" }).ok).toBe(true);
    game.endWeek();
    return {
      degree: game.week.find((c) => c.path === "checks.event-leap.jump")?.value,
      flags: ["landed", "fell"].filter((flag) => game.kind.player.flags[flag] === true),
    };
  };

  it("applies the success outcome on a certain success, and the failure outcome on a certain failure", () => {
    expect(answer(100)).toEqual({ degree: "success", flags: ["landed"] });
    expect(answer(0)).toEqual({ degree: "failure", flags: ["fell"] });
  });

  it("draws from the seed: both outcomes occur, each repeatably and matching its degree", () => {
    const seeds = Array.from({ length: 12 }, (_, n) => `seed-${n}`);
    const results = seeds.map((seed) => answer(50, seed));
    expect(new Set(results.map((r) => r.degree))).toEqual(new Set(["success", "failure"]));
    for (const result of results) expect(result.flags).toEqual([result.degree === "success" ? "landed" : "fell"]);
    expect(seeds.map((seed) => answer(50, seed))).toEqual(results);
  });
});

describe("S212 coverage: project completion rewards", () => {
  const project: Edit = (s) => {
    s.projects = [{
      id: "project-shed", name: { key: "s212.shed", text: "Shed" }, description: { key: "s212.shed.d", text: "A shed." },
      requirements: [], requiredUnits: 2, weeklyTimeCost: 1, startCostCents: 0, tags: [],
      rewards: [{ type: "reputation", target: "local", value: 10 }, { type: "skill", target: "bookkeeping", value: 30 }],
    }];
  };
  const run = (...edits: Edit[]) => {
    const game = play([project, allow("start_project", "work_on_project"), ...edits]);
    expect(game.plan("start_project", { targetId: "project-shed" }).ok).toBe(true);
    game.endWeek();
    const targetId = game.kind.player.projects[0]!.instanceId;
    const week = () => {
      const added = game.plan("work_on_project", { targetId });
      game.endWeek();
      const granted = (path: string) => game.week.filter((c) => c.path === path).length;
      return {
        ok: added.ok,
        status: game.kind.player.projects[0]!.status,
        reputation: game.kind.player.reputation["local"],
        skill: game.kind.player.skills["bookkeeping"],
        grants: [granted("player.reputation.local"), granted("player.skills.bookkeeping")],
      };
    };
    return [week(), week(), week()];
  };

  it("grants each reward once, on completion and not before or after", () => {
    expect(run()).toEqual([
      { ok: true, status: "in_progress", reputation: undefined, skill: 0, grants: [0, 0] },
      { ok: true, status: "completed", reputation: 10, skill: 30, grants: [1, 1] },
      { ok: false, status: "completed", reputation: 10, skill: 30, grants: [0, 0] },
    ]);
  });

  it("grants only the skill without rewards all", () => {
    expect(run((s) => { delete s.rewards; })[1]).toEqual({ ok: true, status: "completed", reputation: undefined, skill: 30, grants: [0, 1] });
  });
});

describe("S212 coverage: the applied trait is reported", () => {
  const traited: Edit = (s) => {
    s.traits = [{
      id: "trait-early", name: { key: "s212.trait", text: "Early riser" }, description: { key: "s212.trait.d", text: "Up." },
      effects: [{ target: "player.needs.energy", operation: "add", value: 5, sourceId: "trait-early" }], conflictsWith: [],
    }];
    s.backgrounds[0]!.startingTraits = ["trait-early"];
  };
  // `createGame` returns no changes, so the kind's own `initialState` is where this one is read.
  const started = (...edits: Edit[]) => {
    const { registry } = setup(traited, ...edits);
    return { registry, ...simulationKind.initialState(registry.campaigns.get("s212")!, {} as never, undefined) };
  };

  it("emits a visible trait_applied change with registered text", () => {
    const { changes, registry } = started((s) => { s.traitEffects = "apply"; });
    expect(changes).toEqual([
      { path: "activeEffects.trait:trait-early", op: "set", value: "trait-early", reason: "trait_applied", visible: true },
    ]);
    expect(registry.strings.get("simulation.reason.trait_applied")).toBeDefined();
  });

  it("emits nothing without traitEffects", () => {
    expect(started().changes).toEqual([]);
  });
});

describe("S212 coverage: a rival's career tier", () => {
  const rival: Edit = (s) => {
    s.scenarios[0]!.rivals = [{ agentId: "rival", strategyId: "aggressive", displayNameKey: "s212.title", startingBackgroundId: "background-default" }];
  };
  /** The player only searches; the rival applies to the posting and is hired a week later. */
  const hired = (...edits: Edit[]) => {
    const game = play([rival, ...edits]);
    game.plan("search_for_work");
    game.endWeek();
    game.endWeek();
    const agent = () => game.kind.world.agents[0]!.actor;
    expect(agent().career.currentEmployment?.jobId).toBe("job-accountant");
    return { game, agent };
  };

  it("rises to the hired job's tier, unseen by the player, whose own tier stays", () => {
    const { game, agent } = hired();
    expect(agent().career.highestTierAchieved).toBe("skilled");
    expect(game.kind.player.career.highestTierAchieved).toBe("entry");
    expect(game.week.filter((c) => c.reason === "career_tier_reached")).toEqual([
      { path: "world.agents.rival.actor.career.highestTierAchieved", op: "set", value: "skilled", previous: "entry", reason: "career_tier_reached", visible: false },
    ]);
  });

  it("is not recorded without corrections", () => {
    const { game, agent } = hired((s) => { delete s.corrections; });
    expect(agent().career.highestTierAchieved).toBe("entry");
    expect(game.week.map((c) => c.reason)).not.toContain("career_tier_reached");
  });
});
