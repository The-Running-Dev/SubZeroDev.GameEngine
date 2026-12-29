/**
 * S215 — a lender's limit: the player may owe a share of the wages actually paid over the last
 * few weeks, and the view says how much is left before the player asks.
 */
import { describe, expect, it } from "vitest";
import { runFixture, type PlaythroughFixture } from "../../core/determinism/harness.js";
import type { ActionParams, GameState } from "../../core/kernel/types.js";
import type { SimulationPlanning } from "./planning.js";
import { type Edit, play, setup } from "./review.s212.test-support.js";
import type { SimulationCampaignSource } from "./source.js";
import type { SimulationKindState } from "./state.js";

type Rules = NonNullable<SimulationCampaignSource["borrowing"]>;
const PAY = 30000;
const bank: Edit = (s) => {
  s.locations[0]!.actionTypes.push("borrow_money", "repay_debt");
  s.jobs[0]!.compensation = { baseWeeklyPayCents: PAY };
  s.goals = [];
  s.scenarios[0]!.goalIds = [];
  s.events = [];
  s.planValidation = "strict";
  s.employmentRules = { payRequiresAttendance: true, allowJobChange: true };
};
const limited = (rules: Rules): Edit => (s) => { s.borrowing = rules; };
type Game = ReturnType<typeof play>;
const planningOf = (game: Game) => (game.engine.view(game.state, "player").kindView as { planning: SimulationPlanning }).planning;
const left = (game: Game) => planningOf(game).borrowing!.availableCents;
const borrow = (game: Game, amountCents: number) => game.plan("borrow_money", { amountCents });
const debt = (game: Game) => game.kind.player.finances.debtCents;
const refusal = (result: ReturnType<Game["plan"]>) => (result.ok ? "accepted" : JSON.stringify(result.errors));

/** Hired, with no wage paid yet. */
function hired(rules: Rules, ...edits: Edit[]): Game {
  const game = play([bank, limited(rules), ...edits]);
  game.plan("search_for_work");
  game.plan("apply_for_job", { targetId: "job-cashier" });
  for (let i = 0; i < 4 && !game.kind.player.career.currentEmployment; i++) game.endWeek();
  expect(game.kind.player.career.currentEmployment?.jobId).toBe("job-cashier");
  return game;
}
const work = (game: Game): void => { expect(game.plan("work").ok).toBe(true); expect(game.endWeek().ok).toBe(true); };

describe("S215 — a debt limit from recent pay", () => {
  it("S215.1 lends nothing to a player with no pay, and says why", () => {
    const game = play([bank, limited({ payWeeks: 4, percentOfPay: 100 })]);
    expect(planningOf(game).borrowing).toEqual({ limitCents: 0, availableCents: 0, recentPayCents: [] });
    expect(planningOf(game).options.find((o) => o.actionType === "borrow_money")).toMatchObject({ available: false, reasonCode: "credit_limit_reached" });
    expect(refusal(borrow(game, 1))).toContain("credit_limit_reached");
  });

  it("S215.2 a new job gives no credit until it pays, then exactly its share", () => {
    const game = hired({ payWeeks: 4, percentOfPay: 50 });
    expect(left(game)).toBe(0);
    work(game);
    expect(left(game)).toBe(PAY / 2);
    expect(refusal(borrow(game, PAY / 2 + 1))).toContain("credit_limit_reached");
    expect(borrow(game, PAY / 2).ok).toBe(true);
    expect(game.endWeek().ok).toBe(true);
    expect(debt(game)).toBe(PAY / 2);
  });

  it("S215.3 counts only the last payWeeks weeks, an unpaid week as nothing", () => {
    const game = hired({ payWeeks: 2, percentOfPay: 100 });
    const seen = [];
    for (const working of [true, true, true, false, false]) {
      if (working) work(game); else game.endWeek();
      seen.push(left(game));
    }
    expect(seen).toEqual([PAY, 2 * PAY, 2 * PAY, PAY, 0]);
    expect(game.kind.player.finances.recentPayCents).toEqual([0, 0]);
  });

  it("S215.4 borrowing in the plan uses up what is left, and repaying gives it back", () => {
    const game = hired({ payWeeks: 1, percentOfPay: 100 });
    work(game);
    expect(borrow(game, 20000).ok).toBe(true);
    expect(planningOf(game).borrowing).toEqual({ limitCents: PAY, availableCents: 10000, recentPayCents: [PAY] });
    expect(refusal(borrow(game, 10001))).toContain("credit_limit_reached");
    expect(game.plan("repay_debt", { amountCents: 5000 }).ok).toBe(true);
    expect(borrow(game, 15000).ok).toBe(true);
    expect(left(game)).toBe(0);
    expect(game.endWeek().ok).toBe(true);
    expect(debt(game)).toBe(PAY);
  });

  it("S215.5 calls nothing in when the debt passes the limit, and lends no more until it is under", () => {
    const game = hired({ payWeeks: 1, percentOfPay: 100 }, (s) => { s.debtInterestBasisPointsPerWeek = 100; });
    work(game);
    borrow(game, PAY);
    const { cashCents } = game.kind.player.finances;
    game.endWeek();
    expect(debt(game)).toBe(PAY + 300);
    expect(game.kind.player.finances.cashCents).toBeGreaterThan(cashCents);
    expect(planningOf(game).borrowing).toEqual({ limitCents: 0, availableCents: 0, recentPayCents: [0] });
    expect(refusal(borrow(game, 1))).toContain("credit_limit_reached");
    expect(game.plan("repay_debt", { amountCents: 300 }).ok).toBe(true);
  });

  it("S215.6 lends baseCents to anyone, on top of the share of pay", () => {
    const game = hired({ payWeeks: 1, percentOfPay: 10, baseCents: 5000 });
    expect(left(game)).toBe(5000);
    work(game);
    expect(left(game)).toBe(5000 + PAY / 10);
  });

  it("S215.7 without the field nothing is limited, recorded or shown", () => {
    const game = play([bank]);
    expect(borrow(game, 10_000_000).ok).toBe(true);
    expect(game.endWeek().ok).toBe(true);
    expect(game.kind.player.finances).not.toHaveProperty("recentPayCents");
    expect(planningOf(game)).not.toHaveProperty("borrowing");
  });

  it.each([
    ["no weeks", { payWeeks: 0, percentOfPay: 100 }, "borrowing.payWeeks"],
    ["a missing share", { payWeeks: 4 }, "borrowing.percentOfPay"],
    ["a negative share", { payWeeks: 4, percentOfPay: -1 }, "borrowing.percentOfPay"],
    ["a fractional base", { payWeeks: 4, percentOfPay: 100, baseCents: 0.5 }, "borrowing.baseCents"],
    ["an unknown key", { payWeeks: 4, percentOfPay: 100, maxCents: 1 }, "borrowing.maxCents"],
    ["not an object", 500, "borrowing"],
  ])("S215.8 refuses %s", (_name, rules, path) => {
    expect(() => setup(limited(rules as unknown as Rules))).toThrow(path);
  });
});

const MAX = Number.MAX_SAFE_INTEGER;
type Finances = SimulationKindState["player"]["finances"];

/** A game loaded from a save with `finances` written into it. */
function holding(rules: Rules | undefined, finances: Partial<Finances>) {
  const { engine } = setup(bank, ...(rules ? [limited(rules)] : []));
  const start = engine.createGame({ campaignId: "s212", seed: "seed" }).value!;
  const save = JSON.parse(engine.serialize(start)) as GameState;
  Object.assign((save.kindState as SimulationKindState).player.finances, { cashCents: 0, ...finances });
  const loaded = engine.deserialize(JSON.stringify(save));
  const state = loaded.value!;
  const standing = () => (engine.view(state, "player").kindView as { planning: SimulationPlanning }).planning.borrowing!;
  const tryBorrow = (amountCents: number) => engine.submitAction(state, "plan.add", { actionType: "borrow_money", amountCents });
  return { engine, loaded, state, standing, tryBorrow };
}
/** The rule in exact arithmetic, held to the largest amount a balance can hold. */
function exactLimit({ percentOfPay, baseCents = 0 }: Rules, pay: readonly number[]): number {
  const limit = BigInt(baseCents) + (pay.reduce((sum, week) => sum + BigInt(week), 0n) * BigInt(percentOfPay)) / 100n;
  return Number(limit > BigInt(MAX) ? BigInt(MAX) : limit);
}

describe("S215 — the limit is exact to the cent", () => {
  it.each<[string, Rules, number[], number]>([
    ["a product past the safe range, once a cent high", { payWeeks: 4, percentOfPay: 999999912 }, [99999999], 999999902000000],
    ["a product past the safe range, once a cent low", { payWeeks: 4, percentOfPay: 50 }, [MAX - 1], 4503599627370495],
    ["a sum of wages past the safe range", { payWeeks: 3, percentOfPay: 1 }, [MAX, MAX, MAX - 1], 270215977642229],
    ["a base beside a rounded share", { payWeeks: 1, percentOfPay: 33, baseCents: 7 }, [100000000000001], 33000000000007],
    ["a limit of exactly the most a balance holds", { payWeeks: 1, percentOfPay: 100 }, [MAX], MAX],
    ["a limit past what a balance holds", { payWeeks: 4, percentOfPay: 100 }, [MAX, MAX, MAX, MAX], MAX],
    ["a base that carries the limit past it", { payWeeks: 1, percentOfPay: 100, baseCents: MAX }, [1], MAX],
    ["the largest rule and record together", { payWeeks: MAX, percentOfPay: MAX, baseCents: MAX }, [MAX, MAX], MAX],
  ])("S215.9 holds for %s", (_name, rules, recentPayCents, limitCents) => {
    const { standing, tryBorrow } = holding(rules, { recentPayCents });
    expect(exactLimit(rules, recentPayCents)).toBe(limitCents);
    expect(standing()).toEqual({ limitCents, availableCents: limitCents, recentPayCents });
    expect(tryBorrow(limitCents).ok).toBe(true);
    expect(tryBorrow(limitCents + 1).ok).toBe(false);
  });

  it.each([[1, 0], [2, 1], [3, 1], [4, 2], [99, 49], [101, 50], [199, 99]])(
    "S215.9 rounds half of %i cents down to %i", (pay, limitCents) => {
      const { standing } = holding({ payWeeks: 1, percentOfPay: 50 }, { recentPayCents: [pay] });
      expect(standing().limitCents).toBe(limitCents);
    });

  it("S215.9 rounds the share of the whole, not of each week", () => {
    const { standing } = holding({ payWeeks: 3, percentOfPay: 50 }, { recentPayCents: [1, 1, 1] });
    expect(standing().limitCents).toBe(1);
  });

  it("S215.10 accepts exactly what it shows and not a cent more, whatever is owed and held", () => {
    const amounts = [0, 1, 99, 30000, 4503599627370496, MAX - 1, MAX];
    let compared = 0;
    for (const percentOfPay of [1, 33, 50, 100, 999999912]) {
      for (const pay of amounts) {
        for (const debtCents of [0, 1, 15000, MAX - 1, MAX]) {
          for (const cashCents of [0, 30000, MAX - 1, MAX]) {
            const { standing, tryBorrow } = holding({ payWeeks: 2, percentOfPay }, { recentPayCents: [pay, 1], debtCents, cashCents });
            const { limitCents, availableCents } = standing();
            expect(limitCents).toBe(exactLimit({ payWeeks: 2, percentOfPay }, [pay, 1]));
            expect(availableCents).toBeGreaterThanOrEqual(0);
            if (availableCents > 0) expect(tryBorrow(availableCents).ok).toBe(true);
            if (availableCents < MAX) expect(tryBorrow(availableCents + 1).ok).toBe(false);
            compared += 1;
          }
        }
      }
    }
    expect(compared).toBe(700);
  });

  it.each([
    ["payWeeks", { payWeeks: MAX + 1, percentOfPay: 50 }],
    ["percentOfPay", { payWeeks: 4, percentOfPay: 2 ** 60 }],
    ["baseCents", { payWeeks: 4, percentOfPay: 50, baseCents: MAX + 1 }],
  ])("S215.11 refuses a rule whose %s is past the safe range, and takes the largest that is not", (field, rules) => {
    expect(() => setup(limited(rules))).toThrow(`borrowing.${field}`);
    expect(() => setup(limited({ ...rules, [field]: MAX }))).not.toThrow();
  });

  it.each([["past the safe range", MAX + 1], ["negative", -1], ["fractional", 0.5]])("S215.11 refuses a save with a wage that is %s", (_name, wage) => {
    expect(holding({ payWeeks: 4, percentOfPay: 50 }, { recentPayCents: [PAY, wage] }).loaded.ok).toBe(false);
  });
});

describe("S215 — what the record holds", () => {
  it.each([["fractional", 100.75], ["negative", -500], ["past the safe range", MAX + 1], ["missing", undefined]])(
    "S215.11 refuses a wage that is %s, where a lender would read it", (_name, wage) => {
      const pays: Edit = (s) => { s.jobs[0]!.compensation = { baseWeeklyPayCents: wage as number }; };
      expect(() => setup(bank, pays, limited({ payWeeks: 4, percentOfPay: 50 }))).toThrow("jobs.job-cashier.compensation.baseWeeklyPayCents");
      expect(() => setup(bank, pays)).not.toThrow();
    });

  const reload = (engine: Game["engine"], state: GameState) => engine.deserialize(engine.serialize(state)).value!;
  const HIRE: [string, ActionParams?][] = [
    ["plan.add", { actionType: "search_for_work" }], ["plan.add", { actionType: "apply_for_job", targetId: "job-cashier" }], ["end_week"], ["end_week"],
  ];
  const WORK: [string, ActionParams?][] = [["plan.add", { actionType: "work" }], ["end_week"]];
  const loan = (amountCents: number): [string, ActionParams] => ["plan.add", { actionType: "borrow_money", amountCents }];
  const back = (amountCents: number): [string, ActionParams] => ["plan.add", { actionType: "repay_debt", amountCents }];

  it("S215.12 plays the same from a save at any point and from its own log, through loans, repayment and wages that expire", () => {
    const { engine } = setup(bank, limited({ payWeeks: 2, percentOfPay: 50 }), (s) => { s.debtInterestBasisPointsPerWeek = 100; });
    const steps = [...HIRE, ...WORK, ...WORK, loan(20000), ["end_week"], back(10000), loan(1), ["end_week"], ["end_week"], loan(2), ...WORK, loan(100), loan(10000), ["end_week"]] as [string, ActionParams?][];
    const run = (saving: boolean) => {
      const records: unknown[] = [];
      const refused: unknown[] = [];
      const state = steps.reduce((at, [id, params]) => {
        const result = engine.submitAction(at, id, params);
        const next = result.ok ? result.value! : at;
        if (!result.ok) refused.push(params?.amountCents ?? id);
        if (id === "end_week") records.push((next.kindState as SimulationKindState).player.finances.recentPayCents);
        return saving ? reload(engine, next) : next;
      }, engine.createGame({ campaignId: "s212", seed: "seed" }).value!);
      return { state, records, refused };
    };
    const played = run(false);
    // Refused once the wages have expired, and again for more than one new wage supports.
    expect(played.refused).toEqual([2, 10000]);
    expect(played.records).toContainEqual([PAY, PAY]);
    expect(played.records).toContainEqual([0, 0]);
    expect(run(true).records).toEqual(played.records);
    expect(engine.serialize(run(true).state)).toBe(engine.serialize(played.state));
    const recording = { name: "loans", config: { campaignId: "s212", seed: "seed" }, actionLog: played.state.actionLog };
    expect(runFixture(engine, recording as unknown as PlaythroughFixture)).toBe(engine.serialize(played.state));
  });

  it("S215.12 starts a save from before the rule without credit, and its next wage gives some", () => {
    const old = setup(bank).engine;
    const { engine } = setup(bank, limited({ payWeeks: 4, percentOfPay: 50 }));
    const steps = [...HIRE, ...WORK, loan(500), ["end_week"]] as [string, ActionParams?][];
    const saved = steps.reduce((at, [id, params]) => old.submitAction(at, id, params).value!, old.createGame({ campaignId: "s212", seed: "seed" }).value!);
    const text = old.serialize(saved);
    expect(text).not.toContain("recentPayCents");
    let state = engine.deserialize(text).value!;
    const shown = () => (engine.view(state, "player").kindView as { planning: SimulationPlanning }).planning.borrowing;
    expect(shown()).toEqual({ limitCents: 0, availableCents: 0, recentPayCents: [] });
    expect(engine.serialize(state)).toBe(text);
    for (const [id, params] of WORK) state = engine.submitAction(state, id, params).value!;
    expect(shown()).toEqual({ limitCents: PAY / 2, availableCents: PAY / 2 - 500, recentPayCents: [PAY] });
  });

  it("S215.13 counts overtime as wages", () => {
    const game = hired({ payWeeks: 4, percentOfPay: 100 }, (s) => {
      s.jobs[0]!.compensation = { baseWeeklyPayCents: PAY, overtimeRate: 5000 };
      s.locations[0]!.actionTypes.push("work_overtime");
    });
    expect(game.plan("work_overtime").ok).toBe(true);
    work(game);
    expect(game.wages().reduce<number>((sum, value) => sum + (value as number), 0)).toBe(PAY * 1.5);
    expect(planningOf(game).borrowing!.limitCents).toBe(PAY * 1.5);
    expect(planningOf(game).borrowing!.recentPayCents.at(-1)).toBe(PAY * 1.5);
  });

  it("S215.13 does not count severance", () => {
    const game = hired({ payWeeks: 4, percentOfPay: 100 }, (s) => {
      s.employmentRules = { ...s.employmentRules, enforceTermination: true };
      s.jobs[0]!.terminationRules = [{
        condition: { field: "player.career.currentEmployment.jobId", operator: "equals", value: "job-cashier" },
        warningsBeforeTermination: 0, severanceWeeks: 2, code: "no_show", messageKey: "core.reason.requirement_unmet",
      }];
    });
    work(game);
    expect(game.severance()).toEqual([2 * PAY]);
    expect(planningOf(game).borrowing!.limitCents).toBe(PAY);
    expect(planningOf(game).borrowing!.recentPayCents.at(-1)).toBe(PAY);
  });

  it("S215.13 does not count what a business or an event brings in", () => {
    const text = (key: string) => ({ key: `s215.${key}`, text: key });
    const game = play([bank, limited({ payWeeks: 4, percentOfPay: 100 }), (s) => {
      s.locations[0]!.actionTypes.push("start_business");
      s.businesses = [{
        id: "stall", name: text("stall"), description: text("stall.d"), requirements: [], startupCostCents: 100,
        weeklyRevenueCents: 9000, weeklyExpensesCents: 1000, minimumCashCents: 0, tags: [],
      }];
      s.events = [{
        id: "windfall", category: "crime", title: text("windfall"), description: text("windfall.d"), weight: 1, tags: [],
        conditions: { field: "calendar.currentWeek", operator: "greater_or_equal", value: 1 },
        automaticOutcome: { effects: [], rewards: [{ type: "money", value: 7000 }], messages: [] },
      }];
    }]);
    expect(game.plan("start_business", { targetId: "stall" }).ok).toBe(true);
    const reasons: string[] = [];
    for (let week = 0; week < 3; week++) {
      expect(game.endWeek().ok).toBe(true);
      reasons.push(...game.week.map((c) => c.reason));
    }
    expect(reasons).toContain("business_revenue");
    expect(reasons.some((reason) => reason.startsWith("reward_"))).toBe(true);
    expect(planningOf(game).borrowing).toEqual({ limitCents: 0, availableCents: 0, recentPayCents: [0, 0, 0] });
  });

  it("S215.14 leaves a campaign without the rule as it was, a loan as large as a balance holds included", () => {
    const { standing, tryBorrow } = holding(undefined, { cashCents: 1 });
    expect(standing()).toBeUndefined();
    expect(tryBorrow(MAX - 1).ok).toBe(true);
    const refused = tryBorrow(MAX);
    expect(refused.ok).toBe(false);
    expect(JSON.stringify(refused.errors)).toContain("requirement_unmet");
  });
});
