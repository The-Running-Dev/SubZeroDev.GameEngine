/**
 * S215 — a lender's limit: the player may owe a share of the wages actually paid over the last
 * few weeks, and the view says how much is left before the player asks.
 */
import { describe, expect, it } from "vitest";
import type { SimulationPlanning } from "./planning.js";
import { type Edit, play, setup } from "./review.s212.test-support.js";
import type { SimulationCampaignSource } from "./source.js";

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
