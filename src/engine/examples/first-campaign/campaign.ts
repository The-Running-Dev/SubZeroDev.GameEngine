/**
 * The first campaign: one parcel, one missing stamp, two endings.
 *
 * The journey page (`docs/docs/guide/first-campaign.md`) inlines the named regions of this
 * folder, and `build/Test-EnginePackage.ps1` runs `main.ts` against the built package and
 * against the packed archive. It imports only what an author outside this repository can.
 */

// #region imports
import {
  buildCampaign,
  buildStoryGraphCampaign,
  type AuthoredText,
  type BuiltCampaign,
  type StoryGraphCampaignSource,
} from "@the-running-dev/game-engine/authoring";
// #endregion

// #region define
/** Every player-facing line carries the key it is published under. */
function authored(key: string, text: string): AuthoredText {
  return { key: `parcel.${key}`, text };
}

const source: StoryGraphCampaignSource = {
  description: authored("description", "A parcel, a post office counter, and one missing stamp."),
  variables: {
    stamped: { type: "bool", initial: false },
  },
  startNodeId: "counter",
  nodes: {
    counter: {
      kind: "choice",
      text: authored("counter.text", "The clerk looks at your parcel, then at you."),
      choices: [
        {
          id: "buy_stamp",
          label: authored("counter.buy_stamp", "Buy a stamp"),
          showWhen: { field: "var.stamped", operator: "equals", value: false },
          effects: [{ op: "set", var: "stamped", value: true }],
          goto: "counter",
        },
        {
          id: "post",
          label: authored("counter.post", "Post the parcel"),
          requirements: { field: "var.stamped", operator: "equals", value: true },
          requirementFail: authored("counter.post_fail", "It needs a stamp first."),
          goto: "posted",
        },
        {
          id: "leave",
          label: authored("counter.leave", "Take it home again"),
          goto: "kept",
        },
      ],
    },
    posted: {
      kind: "ending",
      text: authored("posted.text", "The parcel drops into the sack. It is somebody else's problem now."),
      endingId: "posted",
      outcome: "win",
    },
    kept: {
      kind: "ending",
      text: authored("kept.text", "The parcel returns to the hall table, where it will stay."),
      endingId: "kept",
      outcome: "loss",
    },
  },
  achievements: [],
};
// #endregion

// #region build
export function buildParcelCampaign(): BuiltCampaign {
  const { content, authoredText } = buildStoryGraphCampaign(source);
  const built = buildCampaign(
    { id: "first-campaign", kindId: "story-graph", version: "1.0.0", titleKey: "parcel.title", content },
    [authored("title", "The Parcel"), ...authoredText],
  );
  if (!built.ok || !built.value) throw new Error(`build failed: ${JSON.stringify(built.errors)}`);
  return built.value;
}
// #endregion
