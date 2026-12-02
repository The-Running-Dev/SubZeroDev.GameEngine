---
title: 'Your First Campaign'
sidebar_label: First Campaign
---

# Your First Campaign

Six steps take a small [story-graph](/docs/engine/story-graph-kind) campaign from source to a
regression test of your own, with no checkout of this engine. The campaign is one parcel, one
missing stamp and two endings.

The two calls steps 3 to 6 depend on, `checkCampaignReachability` and `createPlaytest`, first
ship in **`0.16.0`**. The latest published version is
**<!-- fact:package-version -->0.15.0<!-- /fact -->**; while that is below `0.16.0`, the two
calls are not in a published release yet.
[Companion consumption](/docs/guide/engine-package#companion-consumption) says where the package
is published.

The code on this page is two files, `campaign.ts` and `main.ts`. It is copied from the engine's
own `src/engine/examples/first-campaign/`, which the engine's build runs against the package it
is about to ship.

## 1. Author

Everything an author needs comes from the `/authoring` subpath. `campaign.ts` starts with:

<!-- example:first-campaign/campaign.ts#imports -->
```ts
import {
  buildCampaign,
  buildStoryGraphCampaign,
  type AuthoredText,
  type BuiltCampaign,
  type StoryGraphCampaignSource,
} from "@the-running-dev/game-engine/authoring";
```
<!-- /example -->

A campaign is variables, nodes and a starting node. Every player-facing line carries the key it
is published under, written beside the text:

<!-- example:first-campaign/campaign.ts#define -->
```ts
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
```
<!-- /example -->

## 2. Build

`buildStoryGraphCampaign` turns the source into content and the authored text it used.
`buildCampaign` joins them into the campaign a registry loads. It returns its errors instead of
throwing them:

<!-- example:first-campaign/campaign.ts#build -->
```ts
export function buildParcelCampaign(): BuiltCampaign {
  const { content, authoredText } = buildStoryGraphCampaign(source);
  const built = buildCampaign(
    { id: "first-campaign", kindId: "story-graph", version: "1.0.0", titleKey: "parcel.title", content },
    [authored("title", "The Parcel"), ...authoredText],
  );
  if (!built.ok || !built.value) throw new Error(`build failed: ${JSON.stringify(built.errors)}`);
  return built.value;
}
```
<!-- /example -->

## 3. Check

`main.ts` takes the campaign from the first file:

<!-- example:first-campaign/main.ts#imports -->
```ts
import { checkCampaignReachability, createPlaytest, reportHasFailures } from "@the-running-dev/game-engine/authoring";
import { buildParcelCampaign } from "./campaign.js";

const campaign = buildParcelCampaign();
```
<!-- /example -->

`checkCampaignReachability` searches the states the campaign can reach. `reportHasFailures` is
true when some ending is unreachable, or some choice has a requirement that no reached state
satisfies. The search is bounded: a verdict of `unknown` is not a failure, and the report's
`bounded` field says the search stopped early. Nothing else runs this check for you.

<!-- example:first-campaign/main.ts#check -->
```ts
const report = checkCampaignReachability(campaign);
if (reportHasFailures(report)) throw new Error(`check failed: ${JSON.stringify(report)}`);
```
<!-- /example -->

## 4. Play

`createPlaytest` validates your campaigns and gives you a text client over them, held in memory.
Start a session with a seed, then submit actions until the story ends:

<!-- example:first-campaign/main.ts#play -->
```ts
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
```
<!-- /example -->

## 5. Record

A record holds the session's configuration, the actions the game accepted and the outcome it
reached. A refused action is not in it, so a record cannot show that an action stays refused:

<!-- example:first-campaign/main.ts#record -->
```ts
const record = await playtest.value.record(sessionId, "post-the-parcel");
```
<!-- /example -->

## 6. Replay

Replaying a record plays those actions again on a fresh game and compares the outcomes:

<!-- example:first-campaign/main.ts#replay -->
```ts
const verdict = await playtest.value.replay(record);
if (verdict.kind !== "match") throw new Error(`replay failed: ${JSON.stringify(verdict)}`);
console.log(`replay: ${verdict.kind}`);
```
<!-- /example -->

This is the step to keep. Save the record beside your campaign and replay it in your tests. A
verdict of `diverged` means an edit changed how that playthrough goes: whether each recorded
action is still accepted, the final status, the ending or the achievements. A rewording does not. The record
names the campaign's id and version, so under a new version it is `unrunnable` rather than
compared.
