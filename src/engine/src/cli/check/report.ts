/**
 * The checker's report (04 §13.5): the findings, then the reachability search over each
 * story-graph campaign as the built registry holds it, so composed includes are searched composed.
 */

import { reportHasFailures, searchWithBudget, type CampaignCheckReport } from "../../authoring/reachability.js";
import type { CheckedDocuments, CheckFinding } from "./checker.js";
import type { DataFindings } from "./data.js";

export interface CheckedCampaign {
  readonly campaignId: string;
  readonly kindId: string;
  readonly version: string;
  readonly input: string;
  /** `null` for a kind with no search. */
  readonly reachability: CampaignCheckReport | null;
}

export interface CheckReport {
  readonly reportVersion: 1;
  /** No error, and no reachability report has failures. */
  readonly ok: boolean;
  /** No file has an error, and no reachability report is `bounded` or holds an `unknown`. */
  readonly complete: boolean;
  readonly errors: readonly CheckFinding[];
  readonly warnings: readonly CheckFinding[];
  /** Sorted by id. Empty when any file has an error. */
  readonly campaigns: readonly CheckedCampaign[];
}

/** True when the search finished and proved every verdict it reports. */
function proven(report: CampaignCheckReport): boolean {
  return !report.bounded && [...report.endings, ...report.choiceRequirements].every(({ status }) => status !== "unknown");
}

/**
 * The units of search one request may spend (04 §13.5), across its campaigns in id order. Not
 * exported by the package; it may rise in a minor version. The measurement it came from is in
 * the decisions log (S205).
 */
export const CHECK_SEARCH_BUDGET = 5_000_000;

/** `data` is what `--data` found. Its errors clear `ok` and leave `complete` and `campaigns`. */
export function buildCheckReport(checked: CheckedDocuments, budgetUnits: number = CHECK_SEARCH_BUDGET, data: DataFindings = { errors: [], warnings: [] }): CheckReport {
  const { registry } = checked;
  const errors = [...checked.errors, ...data.errors];
  const warnings = [...checked.warnings, ...data.warnings];
  const campaigns: CheckedCampaign[] = [];
  if (registry !== undefined) {
    const budget = { remaining: budgetUnits };
    const sorted = [...checked.campaigns].sort((a, b) => (a.built.campaign.id < b.built.campaign.id ? -1 : 1));
    for (const { input, built } of sorted) {
      const campaign = registry.campaigns.get(built.campaign.id)!;
      const reachability = campaign.kindId === "story-graph" ? searchWithBudget({ campaign, strings: built.strings }, budget) : null;
      campaigns.push({ campaignId: campaign.id, kindId: campaign.kindId, version: campaign.version, input, reachability });
    }
  }
  const searched = campaigns.flatMap(({ reachability }) => (reachability === null ? [] : [reachability]));
  return {
    reportVersion: 1,
    ok: errors.length === 0 && !searched.some(reportHasFailures),
    complete: checked.errors.length === 0 && searched.every(proven),
    errors,
    warnings,
    campaigns,
  };
}
