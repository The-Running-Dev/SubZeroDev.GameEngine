/** S217 — savings come back out, count towards a goal, and are never drawn on for the player. */
import { describe, expect, it } from "vitest";
import type { SimulationPlanning } from "./planning.js";
import { bike, type Edit, owns, play } from "./review.s212.test-support.js";

const total = "player.finances.cashAndSavingsCents";
const CASH = 10_000;
const bank: Edit = (s) => {
  s.locations[0]!.actionTypes.push("deposit_savings", "withdraw_savings", "borrow_money");
  s.scenarios[0]!.startingCashCents = CASH;
  s.events = [];
};
const goal = (...extra: object[]): Edit => (s) => {
  s.goals[0]!.conditions = { all: [{ field: total, operator: "greater_or_equal", value: CASH - 1000 }, ...extra] } as never;
  s.goals[0]!.requiredDurationWeeks = 1;
  s.housing[0]!.weeklyCostCents = 1000;
};
type Game = ReturnType<typeof play>;
const planningOf = (game: Game) => (game.engine.view(game.state, "player").kindView as { planning: SimulationPlanning }).planning;
const money = ({ kind }: Game) => { const { cashCents, savingsCents } = kind.player.finances; return { cashCents, savingsCents }; };
const refusal = (result: ReturnType<Game["plan"]>) => (result.ok ? "accepted" : JSON.stringify(result.errors));
const rent = (weeklyCostCents: number): Edit => (s) => { s.housing[0]!.weeklyCostCents = weeklyCostCents; };

describe("S217 — savings", () => {
  it("S217.1 money put by comes back out, whole, for the time it takes", () => {
    const game = play([bank, rent(0)]);
    expect(game.plan("deposit_savings", { amountCents: 6000 }).ok).toBe(true);
    expect(game.plan("withdraw_savings", { amountCents: 2500 }).ok).toBe(true);
    expect(planningOf(game)).toMatchObject({ cashCents: CASH - 3500, savingsCents: 3500 });
    expect(planningOf(game).entries.map((e) => e.timeCost)).toEqual([1, 1]);
    expect(game.endWeek().ok).toBe(true);
    expect(money(game)).toEqual({ cashCents: CASH - 3500, savingsCents: 3500 });
  });

  it("S217.2 refuses more than is there, nothing, and a place that does not list it", () => {
    const game = play([bank, rent(0)]);
    expect(refusal(game.plan("withdraw_savings", { amountCents: 1 }))).toContain("insufficient_savings");
    game.plan("deposit_savings", { amountCents: 100 });
    expect(refusal(game.plan("withdraw_savings", { amountCents: 101 }))).toContain("insufficient_savings");
    expect(game.plan("withdraw_savings", { amountCents: 0 }).ok).toBe(false);
    expect(game.plan("withdraw_savings", { amountCents: 100 }).ok).toBe(true);
    const without = play([(s) => { s.scenarios[0]!.startingCashCents = CASH; }]);
    expect(refusal(without.plan("withdraw_savings", { amountCents: 1 }))).toContain("wrong_location");
    const planning = planningOf(without);
    expect(planning).not.toHaveProperty("savingsCents");
    expect(planning.options.some((o) => o.actionType === "withdraw_savings")).toBe(false);
  });

  it("S217.3 cash and savings together meet a goal cash alone does not", () => {
    const game = play([bank, goal()]);
    game.plan("deposit_savings", { amountCents: 8000 });
    game.endWeek();
    expect(money(game)).toEqual({ cashCents: 1000, savingsCents: 8000 });
    expect(game.kind.goals[0]!.status).toBe("completed");
  });

  it("S217.4 a debt the goal rules out still stands in the way, however much is saved", () => {
    const game = play([bank, goal({ field: "player.finances.debtCents", operator: "equals", value: 0 })]);
    game.plan("borrow_money", { amountCents: 50_000 });
    game.plan("deposit_savings", { amountCents: 50_000 });
    game.endWeek();
    expect(game.kind.player.finances).toMatchObject({ savingsCents: 50_000, debtCents: 50_000 });
    expect(game.kind.goals[0]!.status).toBe("active");
  });

  it("S217.5 a bill cash cannot meet leaves savings alone, and the plan says so first", () => {
    const game = play([bank, rent(3000)]);
    game.plan("deposit_savings", { amountCents: 9000 });
    expect(planningOf(game).forecast!.cashWarning).toEqual({ shortCents: 2000, savingsCents: 9000, savingsCover: true });
    // Taking out what is short clears it.
    const mended = play([bank, rent(3000)]);
    mended.plan("deposit_savings", { amountCents: 9000 });
    mended.plan("withdraw_savings", { amountCents: 2000 });
    expect(planningOf(mended).forecast).not.toHaveProperty("cashWarning");
    mended.endWeek();
    expect(mended.kind.player.housing.overdueRentCents).toBe(0);

    game.endWeek();
    expect(money(game)).toEqual({ cashCents: 0, savingsCents: 9000 });
    expect(game.kind.player.housing.overdueRentCents).toBeGreaterThanOrEqual(2000);
  });

  it("S217.6 warns too where savings would not be enough, and only where they can be drawn on", () => {
    const game = play([bank, rent(CASH + 5000)]);
    expect(planningOf(game).forecast!.cashWarning).toEqual({ shortCents: 5000, savingsCents: 0, savingsCover: false });
    const closed = play([(s) => { s.scenarios[0]!.startingCashCents = 0; }, rent(5000)]);
    expect(planningOf(closed).forecast!.shortfallCents).toBeGreaterThan(0);
    expect(planningOf(closed).forecast).not.toHaveProperty("cashWarning");
  });

  it("S217.7 a running cost counts, whether it is owed or overdraws", () => {
    for (const rentShortfall of ["arrears", "overdraw"] as const) {
      const game = play([bank, rent(0), (s) => {
        s.rentShortfall = rentShortfall;
        s.items = [{
          id: "item-phone", name: { key: "s217.phone", text: "Phone" }, description: { key: "s217.phone.d", text: "A phone." },
          category: "tech", purchasePriceCents: 1, baseResaleValueCents: 0, weeklyCostCents: 700, effects: [], stacking: "stack", requirements: [], tags: [],
        }];
        s.scenarios[0]!.startingInventory = [{ definitionId: "item-phone", quantity: 1 }];
      }]);
      game.plan("deposit_savings", { amountCents: CASH - 200 });
      expect(planningOf(game).forecast!.cashWarning).toMatchObject({ shortCents: 500, savingsCover: true });
    }
  });

  it("S217.8 a theft takes cash and never savings", () => {
    const game = play([bank, rent(0), (s) => {
      s.events = [{
        id: "event-theft", title: { key: "s217.theft", text: "Theft" }, description: { key: "s217.theft.b", text: "Gone." },
        category: "crime", weight: 1, conditions: { field: "calendar.currentWeek", operator: "equals", value: 1 }, unique: true, tags: [],
        automaticOutcome: { effects: [], rewards: [{ type: "money", value: -50_000 }], messages: [] },
      }];
      s.eventEffects = "once";
    }]);
    game.plan("deposit_savings", { amountCents: 4000 });
    game.endWeek();
    expect(money(game)).toEqual({ cashCents: 0, savingsCents: 4000 });
  });

  it("S217.9 a bill left unpaid beside savings says that savings are not used, in a last week too", () => {
    const said = (edits: Edit[], saved: number) => {
      const game = play([bank, rent(CASH), ...edits]);
      if (saved > 0) game.plan("deposit_savings", { amountCents: saved });
      return game.endWeek().messages.map((m) => m.key);
    };
    const line = "simulation.reason.savings_not_used";
    expect(said([], 6000)).toContain(line);
    expect(said([(s) => { s.scenarios[0]!.weekLimit = 1; }], 6000)).toContain(line);
    expect(said([], 0)).not.toContain(line);
    expect(said([rent(CASH + 1)], 0)).not.toContain(line);
    expect(said([rent(1000)], 6000)).not.toContain(line);
    expect(said([rent(0), bike({ weeklyCostCents: CASH }), owns], 6000)).toContain(line);
  });

  const LINE = "simulation.reason.savings_not_used";
  /** A week that starts on `cashCents` with `savingsCents` put by, a home at `home` and an item at `item` a week. */
  const bills = (mode: "arrears" | "overdraw", cashCents: number, savingsCents: number, home: number, item: number) => {
    const game = play([bank, rent(home), (s) => {
      s.rentShortfall = mode;
      s.housing[0]!.utilitiesCents = 0;
      s.housing[0]!.transportCents = 0;
    }, ...(item > 0 ? [bike({ weeklyCostCents: item }), owns] : [])]);
    const saved = structuredClone(game.state);
    Object.assign((saved.kindState as Game["kind"]).player.finances, { cashCents, savingsCents });
    game.load(saved);
    return game;
  };
  const warning = (game: Game) => planningOf(game).forecast!.cashWarning;
  const CHARGES = [["housing alone", 1000, 0], ["an item alone", 0, 1000], ["both", 700, 300]] as const;

  describe.each(["arrears", "overdraw"] as const)("under %s", (mode) => {
    it.each(CHARGES)("S217.10 an overdrawn balance is part of what to withdraw: %s", (_, home, item) => {
      expect(warning(bills(mode, -200, 1200, home, item))).toEqual({ shortCents: 1200, savingsCents: 1200, savingsCover: true });
      expect(warning(bills(mode, -200, 1199, home, item))).toEqual({ shortCents: 1200, savingsCents: 1199, savingsCover: false });
    });

    it.each(CHARGES)("S217.11 withdrawing what the forecast names clears it, and a cent less does not: %s", (_, home, item) => {
      for (const cash of [-200, 0, 400]) {
        const due = 1000 - cash;
        const paid = bills(mode, cash, 5000, home, item);
        expect(warning(paid)!.shortCents).toBe(due);
        expect(paid.plan("withdraw_savings", { amountCents: due }).ok).toBe(true);
        expect(warning(paid)).toBeUndefined();
        expect(paid.endWeek().messages.map((m) => m.key)).not.toContain(LINE);
        expect(paid.kind.player.finances).toMatchObject({ cashCents: 0, savingsCents: 5000 - due, debtCents: 0 });
        expect(paid.kind.player.housing.overdueRentCents).toBe(0);

        const short = bills(mode, cash, 5000, home, item);
        short.plan("withdraw_savings", { amountCents: due - 1 });
        expect(warning(short)).toMatchObject({ shortCents: 1 });
        expect(short.endWeek().messages.map((m) => m.key)).toContain(LINE);
      }
    });

    it.each(CHARGES)("S217.12 a week short of cash says savings are not used, and leaves them alone: %s", (_, home, item) => {
      for (const cash of [-200, 0, 999]) {
        const game = bills(mode, cash, 5000, home, item);
        const said = game.endWeek().messages.filter((m) => m.key === LINE);
        expect(said).toHaveLength(1);
        expect(game.kind.player.finances.savingsCents).toBe(5000);
        expect(bills(mode, cash, 0, home, item).endWeek().messages.map((m) => m.key)).not.toContain(LINE);
      }
      expect(bills(mode, 1000, 5000, home, item).endWeek().messages.map((m) => m.key)).not.toContain(LINE);
    });
  });

  it("S217.13 what is charged and owed is as it was, and an overdrawn balance with no bills warns of nothing", () => {
    const after = (mode: "arrears" | "overdraw", cash: number) => {
      const game = bills(mode, cash, 5000, 700, 300);
      game.endWeek();
      const { finances, housing } = game.kind.player;
      return [finances.cashCents, finances.debtCents, housing.overdueRentCents];
    };
    expect(after("arrears", -200)).toEqual([-200, 300, 770]);
    expect(after("arrears", 400)).toEqual([0, 0, 660]);
    expect(after("overdraw", -200)).toEqual([-1200, 0, 770]);
    expect(after("overdraw", 400)).toEqual([-600, 0, 660]);
    expect(warning(bills("arrears", -200, 5000, 0, 0))).toBeUndefined();
  });
});
