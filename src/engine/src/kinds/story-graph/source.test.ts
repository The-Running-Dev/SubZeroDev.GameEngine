/**
 * S181 — the authoring builder keeps a choice node's `awaits` (03 §3, S184).
 *
 * `buildStoryGraphCampaign` lifts authored text into keys and copies everything else. It
 * dropped `awaits`, so an authored node that waits on a host result built into one that
 * waited on nothing; the first authored campaign to await a result (Hollow Moon) found it.
 */

import { describe, it, expect } from "vitest";
import { buildStoryGraphCampaign, type StoryGraphCampaignSource } from "./source.js";

describe("buildStoryGraphCampaign — awaits (S181)", () => {
  const source: StoryGraphCampaignSource = {
    description: { key: "d", text: "A test." },
    variables: { hp: { type: "int", initial: 10, min: 0, max: 10, label: { key: "hp", text: "Health" } } },
    startNodeId: "fight",
    achievements: [],
    nodes: {
      fight: {
        kind: "choice",
        text: { key: "t.fight", text: "A fight." },
        choices: [{ id: "flee", label: { key: "c.flee", text: "Flee" }, goto: "end" }],
        awaits: {
          result: "wave",
          values: { hp: { type: "int", min: 0, max: 10 } },
          effects: [{ op: "set_param", var: "hp", param: "hp" }],
          goto: "end",
        },
      },
      plain: { kind: "choice", text: { key: "t.plain", text: "Plain." }, choices: [{ id: "go", label: { key: "c.go", text: "Go" }, goto: "end" }] },
      end: { kind: "ending", text: { key: "t.end", text: "The end." }, endingId: "end" },
    },
  };

  it("copies an authored awaits onto the built node unchanged", () => {
    const { content } = buildStoryGraphCampaign(source);
    const fight = content.nodes["fight"];
    expect(fight?.kind === "choice" ? fight.awaits : undefined).toEqual({
      result: "wave",
      values: { hp: { type: "int", min: 0, max: 10 } },
      effects: [{ op: "set_param", var: "hp", param: "hp" }],
      goto: "end",
    });
  });

  it("adds no awaits key to a node that declares none", () => {
    const { content } = buildStoryGraphCampaign(source);
    expect(Object.keys(content.nodes["plain"] ?? {})).not.toContain("awaits");
  });
});
