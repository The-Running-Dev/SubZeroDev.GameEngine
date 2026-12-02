/**
 * Command line over the package's Tier 3 reachability check (S165).
 *
 * The search lives in `src/authoring/reachability.ts`, exported on `/authoring` as
 * `checkCampaignReachability`; this script only names the campaigns this repository still
 * holds, prints the report, and sets the exit code. Contract: `design/20-contract.md` §19.
 *
 * Run with `npm run validate-campaign -- <campaign-id>` from `src/engine/`.
 */

import type { CommandResult } from "../src/core/kernel/reasons.js";
import type { BuiltCampaign } from "../src/core/registry/types.js";
import { checkCampaignReachability, reportHasFailures, type CampaignCheckReport } from "../src/authoring/reachability.js";
import { runIfMainModule } from "./run-if-main.js";

import { buildBulgariaBureaucracyCampaign, BULGARIA_BUREAUCRACY_CAMPAIGN_ID } from "../src/campaigns/bulgaria-bureaucracy.js";
import {
  buildTier3UnreachableEndingFixtureCampaign,
  TIER3_UNREACHABLE_ENDING_FIXTURE_CAMPAIGN_ID,
} from "../src/campaigns/tier3-unreachable-ending-fixture.js";

/**
 * Every story-graph campaign this repository still holds. Published narrative moved to
 * Adventures.Content with the breaking ownership release (W74c), so what remains is not a
 * catalog: `bulgaria-bureaucracy` is frozen regression evidence (W74a) and the tier-3 fixture
 * exists to be found unreachable. An author checking a *published* campaign calls
 * `checkCampaignReachability` from `/authoring` against their own built campaign.
 */
const CAMPAIGNS: Record<string, () => CommandResult<BuiltCampaign>> = {
  [BULGARIA_BUREAUCRACY_CAMPAIGN_ID]: buildBulgariaBureaucracyCampaign,
  [TIER3_UNREACHABLE_ENDING_FIXTURE_CAMPAIGN_ID]: buildTier3UnreachableEndingFixtureCampaign,
};

function printReport(report: CampaignCheckReport): void {
  const boundedNote = report.bounded ? " (search bound reached — remaining verdicts are unknown, not proven)" : "";
  console.log(`Explored ${report.exploredStates} state(s)${boundedNote}.\n`);

  console.log("Endings:");
  for (const e of report.endings) {
    console.log(`  ${e.status.padEnd(11)} ${e.endingId} (node "${e.nodeId}")`);
  }

  const gated = report.choiceRequirements.filter((c) => c.status !== "satisfiable");
  if (gated.length > 0) {
    console.log("\nChoices whose requirements were never satisfied:");
    for (const c of gated) {
      console.log(`  ${c.status.padEnd(11)} node "${c.nodeId}" choice "${c.choiceId}"`);
    }
  }
}

async function main(): Promise<void> {
  const campaignId = process.argv[2];
  const entry = campaignId !== undefined ? CAMPAIGNS[campaignId] : undefined;
  if (!entry) {
    console.error(`Usage: validate-campaign <campaign-id>\nKnown campaign ids: ${Object.keys(CAMPAIGNS).join(", ")}`);
    process.exitCode = 1;
    return;
  }

  const built = entry();
  if (!built.ok || !built.value) {
    console.error(`validate-campaign: campaign failed to build — ${JSON.stringify(built.errors)}`);
    process.exitCode = 1;
    return;
  }

  if (built.value.campaign.kindId !== "story-graph") {
    console.error(`validate-campaign: "${campaignId}" is a "${built.value.campaign.kindId}" campaign — Tier 3 validation only supports story-graph.`);
    process.exitCode = 1;
    return;
  }

  const report = checkCampaignReachability(built.value);
  printReport(report);
  process.exitCode = reportHasFailures(report) ? 1 : 0;
}

runIfMainModule(import.meta.url, main);
