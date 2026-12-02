/**
 * Builds, checks, plays, records and replays the first campaign. Any step that fails throws,
 * so the process exits non-zero.
 */

// #region imports
import { checkCampaignReachability, createPlaytest, reportHasFailures } from "@the-running-dev/game-engine/authoring";
import { buildParcelCampaign } from "./campaign.js";

const campaign = buildParcelCampaign();
// #endregion

// #region check
const report = checkCampaignReachability(campaign);
if (reportHasFailures(report)) throw new Error(`check failed: ${JSON.stringify(report)}`);
// #endregion

// #region play
const playtest = createPlaytest([campaign]);
if (!playtest.ok || !playtest.value) throw new Error(`playtest failed: ${JSON.stringify(playtest.errors)}`);
const { client } = playtest.value;

const session = await client.createSession({ campaignId: campaign.campaign.id, seed: "1" });
const { sessionId } = session.value;
console.log(session.text);

for (const actionId of ["buy_stamp", "post"]) {
  const turn = await client.submitAction(sessionId, actionId);
  console.log(turn.text);
  if (!turn.value.ok) throw new Error(`play failed at "${actionId}": ${JSON.stringify(turn.value.errors)}`);
}

const last = await client.getScene(sessionId);
if (last.value.status !== "ended") throw new Error(`play did not reach an ending: ${last.value.status}`);
// #endregion

// #region record
const record = await playtest.value.record(sessionId, "post-the-parcel");
// #endregion

// #region replay
const verdict = await playtest.value.replay(record);
if (verdict.kind !== "match") throw new Error(`replay failed: ${JSON.stringify(verdict)}`);
console.log(`replay: ${verdict.kind}`);
// #endregion
