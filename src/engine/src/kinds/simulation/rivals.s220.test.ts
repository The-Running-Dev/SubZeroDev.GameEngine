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
});
