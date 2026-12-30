/** S217-S219 for a rival: its new state is checked on load, read as its own, and kept to itself. */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../core/kernel/types.js";
import type { ActorState } from "./actor.js";
import { type Edit, play } from "./review.s212.test-support.js";
import type { SimulationView } from "./view.js";

const GOAL = 900_000;
/** Every S217-S219 rule on, one rival, and a goal that counts cash and savings together. */
const everything: Edit = (s) => {
  s.rivalRules = "full";
  s.performanceRules = "factors";
  s.raises = { waitWeeks: 8, ceilingBasisPoints: 1500, charismaPercent: 50, performancePercent: 50 };
  s.locations[0]!.actionTypes.push("deposit_savings", "withdraw_savings");
  s.jobs[0]!.performance = { ...s.jobs[0]!.performance, factors: [{ source: "attendance", key: "attendanceRatio", weight: 1 }] };
  for (const job of s.jobs) job.terminationRules = [];
  s.scenarios[0]!.rivals = [{ agentId: "rival", strategyId: "steady", displayNameKey: "s212.title", startingBackgroundId: s.backgrounds[0]!.id }];
  const goal = s.goals.find((g) => g.id === s.scenarios[0]!.goalIds[0])!;
  goal.conditions = { all: [{ field: "player.finances.cashAndSavingsCents", operator: "greater_or_equal", value: GOAL }] };
  delete goal.failureConditions;
};
type Game = ReturnType<typeof play>;
const rivalOf = (state: GameState): ActorState => (state.kindState as Game["kind"]).world.agents[0]!.actor;
/** The game with `edit` made to the rival, as a save would hold it. */
const saved = (game: Game, edit: (actor: ActorState) => void): GameState => {
  const state = structuredClone(game.state);
  edit(rivalOf(state));
  return state;
};
const STANDING = { jobId: "job-accountant", performance: 40, attendanceRatio: 60, warnings: 1, warningCauses: ["performance_too_low"] };
const used = (actor: ActorState): void => {
  actor.finances.savingsCents = 5_000;
  actor.career.raiseRequestedWeek = 1;
  actor.career.formerStandings = [structuredClone(STANDING)];
};
/** Answers what the player must, then ends the week. */
const endWeek = (game: Game) => {
  for (const pending of game.kind.pendingEventResponses) {
    for (const choiceId of [...pending.availableChoiceIds].reverse()) {
      if (game.plan("respond_to_event", { targetId: pending.id, choiceId }).ok) break;
    }
  }
  return game.endWeek();
};

describe("S220 — savings, raises and scored work in a rival's hands", () => {
  it("S220.4 a rival's save loads, and plays on as the unsaved game does", () => {
    const game = play([everything]);
    game.load(saved(game, used));
    const loaded = game.engine.deserialize(game.engine.serialize(game.state));
    expect(loaded.ok && loaded.value).toEqual(game.state);
    const again = play([everything]);
    again.load(loaded.value!);
    for (let i = 0; i < 6; i++) { endWeek(game); endWeek(again); }
    expect(again.state).toEqual(game.state);
  });

  it.each<[string, (career: Record<string, unknown>, actor: ActorState) => void]>([
    ["savings that are not whole cents", (_c, a) => { a.finances.savingsCents = 0.5; }],
    ["a week asked that is negative", (c) => { c["raiseRequestedWeek"] = -1; }],
    ["a week asked that is null", (c) => { c["raiseRequestedWeek"] = null; }],
    ["standings that are not a list", (c) => { c["formerStandings"] = {}; }],
    ["a null standing", (c) => { c["formerStandings"] = [null]; }],
    ["a standing with no job", (c) => { c["formerStandings"] = [{ performance: 40 }]; }],
    ["a standing with no score", (c) => { c["formerStandings"] = [{ jobId: "job-accountant" }]; }],
    ["a standing with half a warning", (c) => { c["formerStandings"] = [{ ...STANDING, warnings: 0.5 }]; }],
    ["a standing with a null cause", (c) => { c["formerStandings"] = [{ ...STANDING, warningCauses: [null] }]; }],
    ["a held job with a null cause", (c) => {
      c["currentEmployment"] = {
        jobId: "job-cashier", employerId: "employer-1", startedWeek: 1, performance: 50, attendanceRatio: 100,
        warnings: 1, weeklyPayCents: 1, weeksAtCurrentPay: 0, warningCauses: [null],
      };
    }],
  ])("S220.5 a save is refused where a rival has %s", (_what, spoil) => {
    const game = play([everything]);
    const bad = saved(game, (actor) => { used(actor); spoil(actor.career as unknown as Record<string, unknown>, actor); });
    expect(game.engine.deserialize(game.engine.serialize(bad)).ok).toBe(false);
  });

  it("S220.6 a goal on cash and savings is read from the rival, not from the player", () => {
    const game = play([everything]);
    const met = (player: number, rival: [number, number]) => {
      const state = saved(game, (actor) => { [actor.finances.cashCents, actor.finances.savingsCents] = rival; });
      (state.kindState as Game["kind"]).player.finances.cashCents = player;
      return (game.engine.view(state, "player").kindView as SimulationView).rivals![0]!.milestones[0]!.met;
    };
    expect(met(GOAL, [GOAL - 2, 1])).toBe(false);
    expect(met(0, [GOAL - 1, 1])).toBe(true);
  });

  it("S220.7 what the rival's own job and savings tell it does not reach the player", () => {
    const game = play([everything]);
    const own = new Set(["wage_lost", "savings_not_used", "performance_warning", "raise_refused", "job_standing_kept", "promotion_held_back"]);
    let owed = 0;
    for (let i = 0; i < 25 && game.state.status === "active"; i++) {
      game.load(saved(game, (actor) => { actor.finances.cashCents = 0; actor.finances.savingsCents = 1; }));
      const result = endWeek(game);
      expect(result.errors).toEqual([]);
      // The player holds no job and no savings, so any of these would be the rival's.
      expect(result.messages.map((m) => m.key.split(".").at(-1)!).filter((key) => own.has(key))).toEqual([]);
      expect(result.changes.filter((c) => /savings|raiseRequested|Standing|warnings/.test(c.path) && c.path.startsWith("world.agents"))).toEqual([]);
      if (rivalOf(game.state).housing.overdueRentCents > 0) owed += 1;
    }
    // Its bills did go unpaid beside its savings, so there was something to keep quiet about.
    expect(owed).toBeGreaterThan(0);
  });

  it("S220.8 a promotion lost and another taken instead leaves one job, one record and one place each", () => {
    const ladder: Edit = (s) => {
      const [low, high] = [s.jobs[0]!, s.jobs[1]!];
      const up = (toJobId: string) => ({ toJobId, minimumWeeksInRole: 0, minimumPerformance: 0, requirements: [], baseChance: 100, contested: true });
      const factors = low.performance;
      s.jobs = [
        ...s.jobs,
        ...["job-a", "job-b"].map((id) => ({ ...structuredClone(high), id, performance: structuredClone(factors), promotionPaths: [], positionsAvailable: 1 })),
        { ...structuredClone(low), id: "feeder", promotionPaths: [up("job-b"), up("job-a")] },
      ];
      s.scenarios[0]!.rivals = ["rival", "rival2"].map((agentId) => ({ ...s.scenarios[0]!.rivals![0]!, agentId }));
    };
    const outcomes = new Set<string>();
    for (let n = 0; n < 12; n++) {
      const once = () => {
        const game = play([everything, ladder], `contest-${n}`);
        const state = structuredClone(game.state);
        const kind = state.kindState as Game["kind"];
        for (const actor of [kind.player, ...kind.world.agents.map((a) => a.actor)]) {
          actor.career.currentEmployment = {
            jobId: "feeder", employerId: "employer-1", startedWeek: 0, performance: 60, attendanceRatio: 100, warnings: 1,
            weeklyPayCents: 20_500, weeksAtCurrentPay: 3, warningCauses: ["performance_too_low"],
          };
          // Asked this week already, so no raise comes between.
          actor.career.raiseRequestedWeek = 1;
        }
        game.load(state);
        return { game, result: endWeek(game) };
      };
      const { game, result } = once();
      const careers = [game.kind.player, ...game.kind.world.agents.map((a) => a.actor)].map((a) => a.career);
      const jobs = careers.map((c) => c.currentEmployment!.jobId);
      expect([...jobs].sort()).toEqual(["feeder", "job-a", "job-b"]);
      for (const career of careers) {
        const { jobId, weeklyPayCents, warnings } = career.currentEmployment!;
        if (jobId === "feeder") {
          expect([weeklyPayCents, career.formerStandings]).toEqual([20_500, undefined]);
        } else {
          expect([weeklyPayCents, warnings, career.formerStandings!.map((f) => f.jobId)]).toEqual([30_000, 0, ["feeder"]]);
        }
      }
      const said = result.messages.map((m) => m.key.split(".").at(-1)!);
      expect(said.filter((key) => key === "job_promoted")).toHaveLength(jobs[0] === "feeder" ? 0 : 1);
      expect(said.filter((key) => key === "position_filled")).toHaveLength(jobs[0] === "feeder" ? 2 : jobs[0] === "job-a" ? 1 : 0);
      expect(once().game.state).toEqual(game.state);
      outcomes.add(jobs[0]!);
    }
    // Every way it can end for the player came up.
    expect([...outcomes].sort()).toEqual(["feeder", "job-a", "job-b"]);
  });

  it("S220.9 neither side takes out savings to pay for an answer it cannot give", () => {
    const dear: Edit = (s) => {
      (s as unknown as { events: unknown[] }).events = [{
        id: "event-ask", category: "s220", weight: 0, tags: [],
        title: { key: "s220.ask", text: "Ask" }, description: { key: "s220.ask.d", text: "Ask" },
        conditions: { field: "player.needs.energy", operator: "greater_or_equal", value: 0 },
        choices: [{ id: "pay", labelKey: "s212.title", moneyCostCents: 50_000, outcomes: [{ outcome: { effects: [], messages: [] } }] }],
      }];
    };
    const pending = { id: "pending-0", eventId: "event-ask", rolledWeek: 0, presentWeek: 1, availableChoiceIds: ["pay"] };
    const game = play([everything, dear]);
    const state = structuredClone(game.state);
    const kind = state.kindState as Game["kind"];
    const rival = kind.world.agents[0]!;
    for (const actor of [kind.player, rival.actor]) Object.assign(actor.finances, { cashCents: 1_000, savingsCents: 80_000 });
    rival.life!.pendingEventResponses = [pending];
    game.load(structuredClone(state));
    endWeek(game);
    expect(rivalOf(game.state).finances.savingsCents).toBe(80_000);
    kind.pendingEventResponses = [pending];
    game.load(state);
    expect(game.plan("withdraw_savings", { amountCents: 80_000 }).errors.map((e) => e.code)).toEqual(["event_response_pending"]);
  });

  it("S220.10 a rival plans the same week whether its raise is granted or refused", () => {
    const plans = new Map<boolean, Set<string>>();
    for (let n = 0; n < 24; n++) {
      const game = play([everything, (s) => { s.events = []; }], `raise-${n}`);
      const state = structuredClone(game.state);
      const actor = rivalOf(state);
      actor.career.currentEmployment = {
        jobId: "job-cashier", employerId: "employer-1", startedWeek: 0, performance: 60, attendanceRatio: 100,
        warnings: 0, weeklyPayCents: 20_000, weeksAtCurrentPay: 3,
      };
      Object.assign(actor.finances, { cashCents: 1_000, savingsCents: 80_000 });
      game.load(state);
      endWeek(game);
      const after = rivalOf(game.state);
      const granted = after.career.currentEmployment!.weeklyPayCents > 20_000;
      expect(after.career.raiseRequestedWeek).toBe(1);
      expect(after.finances.savingsCents).toBe(0);
      const did = Object.entries(after.counters).filter(([key]) => key.startsWith("action_") && key !== "action_negotiate_job_terms");
      plans.set(granted, (plans.get(granted) ?? new Set()).add(JSON.stringify(did.sort())));
    }
    expect([...plans.keys()].sort()).toEqual([false, true]);
    expect(plans.get(true)).toEqual(plans.get(false));
    expect(plans.get(true)!.size).toBe(1);
  });

  it("S220.11 a rival held up by an answer it cannot give is judged on its job, keeps its savings and does not win", () => {
    const dear: Edit = (s) => {
      s.jobs[0]!.performance = { ...s.jobs[0]!.performance, minimumAcceptable: 45, warningsBeforeTermination: 1 };
      s.goals.find((g) => g.id === s.scenarios[0]!.goalIds[0])!.requiredDurationWeeks = 2;
      (s as unknown as { events: unknown[] }).events = [{
        id: "event-ask", category: "s220", weight: 0, tags: [],
        title: { key: "s220.ask", text: "Ask" }, description: { key: "s220.ask.d", text: "Ask" },
        conditions: { field: "player.needs.energy", operator: "greater_or_equal", value: 0 },
        choices: [{ id: "pay", labelKey: "s212.title", moneyCostCents: 50_000, outcomes: [{ outcome: { effects: [], messages: [] } }] }],
      }];
    };
    const start = (pending: boolean) => {
      const game = play([everything, dear]);
      const state = structuredClone(game.state);
      const rival = (state.kindState as Game["kind"]).world.agents[0]!;
      Object.assign(rival.actor.finances, { cashCents: 40_000, savingsCents: GOAL });
      rival.actor.career.currentEmployment = {
        jobId: "job-cashier", employerId: "employer-1", startedWeek: 0, performance: 50, attendanceRatio: 100,
        warnings: 1, weeklyPayCents: 20_000, weeksAtCurrentPay: 3, warningCauses: ["performance_too_low"],
      };
      Object.assign(rival.goals[0]!, { satisfiedThisWeek: true, consecutiveWeeksSatisfied: 1, firstSatisfiedWeek: 1 });
      if (pending) rival.life!.pendingEventResponses = [{ id: "pending-0", eventId: "event-ask", rolledWeek: 0, presentWeek: 1, availableChoiceIds: ["pay"] }];
      game.load(state);
      return game;
    };
    const free = start(false);
    endWeek(free);
    expect(free.kind.world.agents[0]!.goals[0]!.status).toBe("completed");

    const game = start(true);
    expect(endWeek(game).ok).toBe(true);
    const held = () => game.kind.world.agents[0]!;
    // It missed the week's work, so it is dismissed for it, unpaid, and its bills are charged.
    expect(held().actor.career.currentEmployment).toBeUndefined();
    expect(held().actor.finances.cashCents).toBeLessThan(40_000);
    expect(held().actor.finances.savingsCents).toBe(GOAL);
    expect(held().actor.career.raiseRequestedWeek).toBeUndefined();
    expect(held().life!.resolution).toBeNull();
    expect(held().goals[0]!.status).toBe("active");
    expect(game.state.status).toBe("active");

    // With the money in hand it answers, and its goal goes on from there.
    const funded = structuredClone(game.state);
    rivalOf(funded).finances.cashCents = 60_000;
    game.load(funded);
    for (let i = 0; i < 3 && game.state.status === "active"; i++) endWeek(game);
    expect(held().life!.pendingEventResponses).toEqual([]);
    expect(held().goals[0]!.status).toBe("completed");
  });

  it("S220.12 a week a rival is held up brings no raise nearer, clears no warning and raises no score", () => {
    const ask: Edit = (s) => {
      s.jobs[0]!.performance = { ...s.jobs[0]!.performance, minimumAcceptable: 10, factors: [{ source: "need", key: "energy", weight: 1 }] };
      (s as unknown as { events: unknown[] }).events = [{
        id: "event-ask", category: "s220", weight: 0, tags: [],
        title: { key: "s220.ask", text: "Ask" }, description: { key: "s220.ask.d", text: "Ask" },
        conditions: { field: "player.needs.energy", operator: "greater_or_equal", value: 0 },
        choices: [{ id: "pay", labelKey: "s212.title", moneyCostCents: 50_000, outcomes: [{ outcome: { effects: [], messages: [] } }] }],
      }];
    };
    const after = (pending: boolean) => {
      const game = play([everything, ask]);
      const state = structuredClone(game.state);
      const rival = (state.kindState as Game["kind"]).world.agents[0]!;
      rival.actor.finances.cashCents = 40_000;
      rival.actor.needs.energy = 100;
      rival.actor.career.raiseRequestedWeek = 1;
      rival.actor.career.currentEmployment = {
        jobId: "job-cashier", employerId: "employer-1", startedWeek: 1, performance: 50, attendanceRatio: 100,
        warnings: 1, weeklyPayCents: 20_000, weeksAtCurrentPay: 0, warningCauses: ["performance_too_low"],
      };
      if (pending) rival.life!.pendingEventResponses = [{ id: "pending-0", eventId: "event-ask", rolledWeek: 0, presentWeek: 1, availableChoiceIds: ["pay"] }];
      game.load(state);
      expect(endWeek(game).ok).toBe(true);
      game.load(structuredClone(game.state));
      return rivalOf(game.state).career;
    };
    expect(after(false)).toMatchObject({ raiseRequestedWeek: 1, currentEmployment: { startedWeek: 1, warnings: 0 } });
    expect(after(false).currentEmployment!.performance).toBeGreaterThan(50);
    expect(after(true)).toMatchObject({
      raiseRequestedWeek: 2,
      currentEmployment: { startedWeek: 2, performance: 50, warnings: 1, warningCauses: ["performance_too_low"] },
    });
  });
});
