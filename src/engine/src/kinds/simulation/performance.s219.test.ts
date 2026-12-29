/** S219 — a week's work is scored by the job's own factors; a poor score warns, then dismisses. */
import { describe, expect, it } from "vitest";
import type { SimulationPlanning } from "./planning.js";
import { type Edit, play, setup } from "./review.s212.test-support.js";
import type { SimulationCampaignSource } from "./source.js";

type Factors = SimulationCampaignSource["jobs"][number]["performance"]["factors"];
const ATTENDANCE: Factors[number] = { source: "attendance", key: "attendanceRatio", weight: 1 };
const factors = (list: Factors, minimumAcceptable = 0, extra: Edit = () => {}): Edit => (s) => {
  s.performanceRules = "factors";
  s.jobs[0]!.performance = { ...s.jobs[0]!.performance, factors: list, minimumAcceptable };
  s.jobs[0]!.terminationRules = [];
  s.jobs[0]!.promotionPaths = [];
  s.employmentRules = { allowJobChange: true, enforceTermination: true };
  s.events = [];
  s.goals = [];
  s.scenarios[0]!.goalIds = [];
  s.scenarios[0]!.weekLimit = 100;
  s.housing[0]!.weeklyCostCents = 0;
  s.needDriftPerWeek = { health: 0, energy: 0, happiness: 0, satiety: 0, stress: 0 };
  extra(s);
};
type Game = ReturnType<typeof play>;
const standing = (game: Game) => (game.engine.view(game.state, "player").kindView as { planning: SimulationPlanning }).planning.performance!;
const held = (game: Game) => game.kind.player.career.currentEmployment;
const week = (game: Game, worked: boolean) => {
  if (worked) expect(game.plan("work").ok).toBe(true);
  const shown = standing(game);
  const result = game.endWeek();
  expect(result.ok).toBe(true);
  // The view never says one thing and the week another.
  if (held(game)) {
    expect(held(game)).toMatchObject({ performance: shown.nextPerformance, warnings: shown.nextWarnings });
    expect(shown.dismissed).toBe(false);
  } else expect(shown.dismissed).toBe(true);
  return { shown, result };
};

describe("S219 — performance", () => {
  it("S219.1 each factor counts by its weight, and a negative one by how low it is", () => {
    const game = play([factors([
      { ...ATTENDANCE, weight: 4 }, { source: "skill", key: "none-yet", weight: 2 },
      { source: "need", key: "energy", weight: 2 }, { source: "need", key: "stress", weight: -2 },
    ], 0, (s) => { s.skills = []; })]).hire();
    game.plan("work");
    const { energy, stress } = game.kind.player.needs;
    const shown = standing(game);
    expect(shown.factors.map((f) => f.value)).toEqual([100, 0, energy, stress]);
    expect(shown.target).toBe(Math.round((400 + 2 * energy + 2 * (100 - stress)) / 10));
  });

  it("S219.2 work done tired and stressed is worth less than the same work done well", () => {
    const list: Factors = [ATTENDANCE, { source: "need", key: "energy", weight: 1 }, { source: "need", key: "stress", weight: -1 }];
    const after = (energy: number, stress: number) => {
      const game = play([factors(list, 0, (s) => { s.needDriftPerWeek = { health: 0, energy, happiness: 0, satiety: 0, stress }; })]).hire();
      for (let i = 0; i < 12; i++) week(game, true);
      return held(game)!.performance;
    };
    expect(after(-40, 40)).toBeLessThan(after(40, -40) - 40);
  });

  it("S219.3 a gap is always closed in the end", () => {
    const game = play([factors([ATTENDANCE])]).hire();
    for (let i = 0; i < 30; i++) week(game, true);
    expect(held(game)!.performance).toBe(100);
    for (let i = 0; i < 40; i++) week(game, false);
    expect(held(game)!.performance).toBe(0);
  });

  it("S219.4 a score below the minimum warns, says why, and ends in dismissal", () => {
    const game = play([factors([ATTENDANCE], 45)]).hire();
    // 50 falls to 40, then further: two warnings, then out.
    const first = week(game, false);
    expect(first.shown).toMatchObject({ nextWarnings: 1, causes: [{ code: "performance_too_low", messageKey: expect.stringContaining("performance_warning") }] });
    expect(first.result.messages.map((m) => m.key)).toContain("simulation.reason.performance_warning");
    expect(first.result.changes.map((c) => c.reason)).toEqual(expect.arrayContaining(["performance_changed", "termination_warning"]));
    expect(held(game)).toMatchObject({ warnings: 1, warningCauses: ["performance_too_low"] });
    expect(standing(game).warningCauses).toEqual(["performance_too_low"]);
    week(game, false);
    const last = week(game, false);
    expect(held(game)).toBeUndefined();
    expect(last.result.messages.map((m) => m.key)).toContain("simulation.reason.performance_too_low");
    expect(game.kind.player.career.history.at(-1)!.endReason).toBe("performance_too_low");
  });

  it("S219.5 improving stops the warnings at once and passing the minimum clears them", () => {
    const game = play([factors([ATTENDANCE], 45)]).hire();
    week(game, false);
    week(game, false);
    expect(held(game)).toMatchObject({ performance: 32, warnings: 2 });
    // A third bad week would end it. A good one does not, though 46 has to be reached for a clean slate.
    const { shown } = week(game, true);
    expect(shown).toMatchObject({ recovering: false, nextPerformance: 46, nextWarnings: 0, causes: [] });
    expect(held(game)).not.toHaveProperty("warningCauses");
  });

  it("S219.6 a week that improves but is still short keeps the warnings and adds none", () => {
    const game = play([factors([ATTENDANCE], 60, (s) => { s.jobs[0]!.performance.warningsBeforeTermination = 3; })]).hire();
    week(game, false);
    week(game, false);
    week(game, false);
    expect(held(game)).toMatchObject({ performance: 26, warnings: 3 });
    const { shown } = week(game, true);
    expect(shown).toMatchObject({ recovering: true, nextWarnings: 3, causes: [] });
    expect(held(game)).toMatchObject({ performance: 41, warnings: 3, warningCauses: ["performance_too_low"] });
    for (let i = 0; i < 2; i++) week(game, true);
    expect(held(game)!.warnings).toBe(0);
  });

  it("S219.7 a job's own rule warns in its own words", () => {
    const game = play([factors([ATTENDANCE], 0, (s) => {
      s.attendanceTracking = { windowWeeks: 2 };
      s.jobs[0]!.terminationRules = [{
        code: "attendance_too_low", warningsBeforeTermination: 1, messageKey: "s212.title", warningMessageKey: "s212.title",
        condition: { field: "player.career.currentEmployment.attendanceRatio", operator: "less_than", value: 60 },
      }];
    })]).hire();
    const { shown, result } = week(game, false);
    expect(shown.causes).toEqual([{ code: "attendance_too_low", messageKey: "s212.title" }]);
    expect(result.messages.map((m) => m.key)).toContain("s212.title");
    expect(held(game)!.warningCauses).toEqual(["attendance_too_low"]);
  });

  it("S219.8 a poor score holds back a promotion a good one earns", () => {
    const promoted = (worked: boolean) => {
      const game = play([factors([ATTENDANCE], 0, (s) => {
        s.jobs[0]!.promotionPaths = [{ toJobId: "job-accountant", minimumWeeksInRole: 4, minimumPerformance: 60, requirements: [], contested: false, baseChance: 100 }];
      })]).hire();
      for (let i = 0; i < 8 && game.job === "job-cashier"; i++) week2(game, worked);
      return game.job;
    };
    const week2 = (game: Game, worked: boolean) => { if (worked) game.plan("work"); game.endWeek(); };
    expect(promoted(true)).toBe("job-accountant");
    expect(promoted(false)).toBe("job-cashier");
  });

  it("S219.9 a job without factors, and a campaign without the rule, move as they did", () => {
    for (const edit of [factors([]), factors([ATTENDANCE], 90, (s) => { delete s.performanceRules; })]) {
      const game = play([edit]).hire();
      expect(standing(game)).toBeUndefined();
      game.plan("work");
      const result = game.endWeek();
      expect(held(game)).toMatchObject({ performance: 58, warnings: 0 });
      expect(result.changes.map((c) => c.reason)).not.toContain("performance_changed");
    }
  });

  it("S219.10 refuses a factor it could not score, and accepts each one it can", () => {
    const loads = (factor: Record<string, unknown>) => {
      try { setup(factors([factor as never])); return "loads"; } catch (e) { return String(e); }
    };
    for (const factor of [
      { source: "attribute", key: "luck", weight: 1 }, { source: "attribute", key: "nerve", weight: 1 },
      { source: "housing", key: "quality", weight: 1 }, { source: "need", key: "sleep", weight: 1 },
      { source: "attendance", key: "other", weight: 1 }, { source: "need", key: "energy", weight: 0 }, { source: "need", key: "energy", weight: 0.5 },
    ]) expect(loads(factor)).toContain("invalid_tuning_value");
    expect(loads({ source: "item", key: "item-none", weight: 1 })).toContain("dangling_reference");
    for (const factor of [{ source: "attribute", key: "discipline", weight: 1 }, { source: "need", key: "stress", weight: -3 }]) {
      expect(loads(factor)).toBe("loads");
    }
  });
});
