/** S212 — the week rules survive the portable form: the pinned schema accepts them, the checker
 *  passes them, and the loaded campaign plays as the built one does. */

import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { stableLifeSource } from "../../campaigns/stable-life.js";
import { CAMPAIGN_SCHEMA_URL, compileCampaignSchema } from "../../cli/mcp/campaign-schema.js";
import { checkDocuments } from "../../cli/check/checker.js";
import { createEngine } from "../../core/kernel/engine.js";
import type { ActionParams, GameState, KindRegistry } from "../../core/kernel/types.js";
import { buildCampaign } from "../../core/registry/build.js";
import type { BuiltCampaign } from "../../core/registry/types.js";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import { fromPortable, toPortable, type PortableCampaign } from "../../portable/format.js";
import { simulationKind } from "./kind.js";
import { buildSimulationCampaign } from "./source.js";

const KINDS = { simulation: simulationKind } as unknown as KindRegistry;
const CATALOG = { title: "S212", description: "S212", duration: "short", contentNotice: "none", featured: false };

const weekRules = {
  corrections: "apply",
  minimumFreeTimeUnits: 8,
  employmentRules: { commitsTime: true, payRequiresAttendance: true, allowJobChange: true, enforceTermination: true },
  needThresholds: [{ need: "energy", atOrBelow: 20, committedTimeUnits: 4, needDeltas: { health: -2 } }],
  eventEffects: "once",
  rentShortfall: "arrears",
  checks: "roll",
  rewards: "all",
  planValidation: "strict",
  housingEffects: "weekly",
  debtInterestBasisPointsPerWeek: 100,
  borrowing: { payWeeks: 4, percentOfPay: 50, baseCents: 0 },
  raises: { waitWeeks: 8, ceilingBasisPoints: 1500, charismaPercent: 50, performancePercent: 50 },
  performanceRules: "factors",
  rivalRules: "full",
  locationUnlocks: "enforced",
  actionTimeCosts: { withdraw_savings: 1 },
  traitEffects: "apply",
  locationGatedActions: ["eat", "rest"],
} as const;

function built(): BuiltCampaign {
  const source = structuredClone(stableLifeSource);
  Object.assign(source, structuredClone(weekRules));
  source.jobs[0]!.hiringCheck = { attribute: "discipline", difficulty: 10 };
  source.jobs[0]!.performance = {
    factors: [{ source: "attendance", key: "attendanceRatio", weight: 4 }, { source: "need", key: "stress", weight: -1 }],
    weeklyDriftToward: 50, minimumAcceptable: 30, warningsBeforeTermination: 2,
  };
  source.jobs[0]!.terminationRules = [{
    code: "attendance_too_low", warningsBeforeTermination: 1, messageKey: "s212.title", warningMessageKey: "s212.title",
    condition: { field: "player.career.currentEmployment.attendanceRatio", operator: "less_than", value: 60 },
  }];
  source.locations[0]!.actionTypes.push("deposit_savings", "withdraw_savings");
  source.items = [{
    id: "item-rice", name: { key: "s212.rice", text: "Rice" }, description: { key: "s212.rice.d", text: "Rice." }, category: "food",
    purchasePriceCents: 500, baseResaleValueCents: 0, effects: [], stacking: "stack", requirements: [], tags: [],
    consumable: { group: "food", needDeltas: { energy: 5 } },
  }];
  const { content, authoredText } = buildSimulationCampaign(source);
  return buildCampaign(
    { id: "s212", kindId: "simulation", version: "1.1.0", titleKey: "s212.title", content },
    [{ key: "s212.title", text: "S212" }, ...authoredText],
  ).value!;
}

/** As a host receives it: through JSON text. */
const document = (): PortableCampaign => JSON.parse(JSON.stringify(
  toPortable(built(), CATALOG, { fromVersion: "1.0.0", steps: [{ op: "remove", domain: "goal", ids: ["goal-gone"] }] }),
)) as PortableCampaign;

/** Six weeks of looking for, taking and doing a job, as the state each accepted action left. */
function weeks(campaign: BuiltCampaign): readonly string[] {
  const registry = buildValidatedContentRegistry([campaign], KINDS);
  expect(registry.ok).toBe(true);
  const engine = createEngine({ kinds: KINDS, registry: registry.value!, ids: { newGameId: () => "game", newSeed: () => "seed" } });
  let state: GameState = engine.createGame({ campaignId: "s212", seed: "s212" }).value!;
  const seen: string[] = [];
  const act = (actionId: string, params?: ActionParams): void => {
    const result = engine.submitAction(state, actionId, params);
    if (!result.ok) return;
    state = result.value!;
    seen.push(JSON.stringify([state, result.changes]));
  };
  for (let week = 0; week < 6; week++) {
    act("plan.add", { actionType: "search_for_work" });
    act("plan.add", { actionType: "apply_for_job", targetId: "job-cashier" });
    act("plan.add", { actionType: "work" });
    act("end_week");
  }
  return seen;
}

describe("S212 — week rules in a portable campaign", () => {
  it("passes the pinned schema and the checker with every rule set", () => {
    expect(compileCampaignSchema()(document())).toEqual({ ok: true });
    const checked = checkDocuments([{ input: "s212.json", document: document() }], KINDS);
    expect(JSON.stringify(checked)).toContain("s212");
    expect(checked).toMatchObject({ errors: [] });
  });

  it("is refused by the schema when a rule is misspelled or misvalued", () => {
    const refuses = (patch: Record<string, unknown>): boolean => {
      const changed = document() as unknown as { campaign: { content: Record<string, unknown> } };
      Object.assign(changed.campaign.content, patch);
      return !compileCampaignSchema()(changed).ok;
    };
    expect([
      refuses({ correction: "apply" }),
      refuses({ corrections: true }),
      refuses({ rentShortfall: "ignore" }),
      refuses({ needThresholds: [{ atOrBelow: 20 }] }),
    ]).toEqual([true, true, true, true]);
  });

  it("plays the same weeks after export and import", () => {
    const direct = weeks(built());
    expect(direct.join()).toContain("wage_payment");
    expect(weeks(fromPortable(document()).built)).toEqual(direct);
  });

  it("names every rule in the pinned schema", () => {
    const schema = JSON.parse(readFileSync(CAMPAIGN_SCHEMA_URL, "utf8")) as {
      definitions: Record<string, { properties: Record<string, unknown> }>;
    };
    expect(Object.keys(schema.definitions["simulation__SimulationCampaign"]!.properties)).toEqual(
      expect.arrayContaining(Object.keys(weekRules)),
    );
  });
});
