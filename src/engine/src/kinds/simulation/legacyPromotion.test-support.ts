/**
 * S212 — a campaign as it could be written before S212, whose promotion requires a total time
 * employed. `fixtures/compat/d8712e7/simulation-promotion.json` holds what the engine at
 * `d8712e7`, the last commit before S212, did with it.
 */
import type { SimulationCampaignSource } from "./source.js";

export const LEGACY_WEEKS = 6;

export function legacyPromotion(source: SimulationCampaignSource): void {
  source.goals[0]!.requiredDurationWeeks = 99;
  delete source.goals[0]!.failureConditions;
  source.jobs[1]!.requirements = [];
  source.jobs[0]!.promotionPaths = [{
    toJobId: "job-accountant", minimumWeeksInRole: 0, minimumPerformance: 0, contested: false, baseChance: 100,
    requirements: [{
      type: "job_tier",
      condition: { field: "player.career.totalWeeksEmployed", operator: "greater_or_equal", value: 2 },
      failureCode: "requirement_unmet", messageKey: "core.reason.requirement_unmet",
    }],
  }];
}

/** The commands of each week; `end_week` closes it. */
export const legacyWeek = (week: number): { actionId: string; params?: Record<string, string> }[] => [
  ...(week === 1 ? [{ actionType: "search_for_work" }, { actionType: "apply_for_job", targetId: "job-cashier" }]
    : week === 2 ? [{ actionType: "rest" }] : [{ actionType: "work" }]
  ).map((params) => ({ actionId: "plan.add", params: params as Record<string, string> })),
  { actionId: "end_week" },
];
