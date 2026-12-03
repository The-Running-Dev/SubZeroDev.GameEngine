/**
 * S171 — the demo plays world-graph. Drives `demo-commands.ts`, the demo's own command
 * handling, rather than a terminal: every line below is a line a player types at `> `.
 */

import { describe, expect, it } from "vitest";

import { BULGARIA_BUREAUCRACY_CAMPAIGN_ID } from "../src/campaigns/bulgaria-bureaucracy.js";
import { STABLE_LIFE_CAMPAIGN_ID } from "../src/campaigns/stable-life.js";
import { WORLD_GRAPH_MVP_CAMPAIGN_ID } from "../src/campaigns/world-graph-mvp.js";

import { buildDemoClient, handleCommand, parseParams, parseParamValue, type DemoSession } from "./demo-commands.js";

async function start(campaignId: string, seed: string): Promise<DemoSession> {
  const client = buildDemoClient();
  const created = await client.createSession({ campaignId, seed });
  return { client, sessionId: created.value.sessionId };
}

describe("S171.1 — the demo registers the world-graph reference campaign", () => {
  it("lists world-graph-mvp beside the two campaigns it already played", async () => {
    const listed = await buildDemoClient().listCampaigns();
    expect(listed.value.map((c) => c.campaignId)).toEqual(expect.arrayContaining([
      BULGARIA_BUREAUCRACY_CAMPAIGN_ID,
      STABLE_LIFE_CAMPAIGN_ID,
      WORLD_GRAPH_MVP_CAMPAIGN_ID,
    ]));
    expect(listed.text).toContain(WORLD_GRAPH_MVP_CAMPAIGN_ID);
  });
});

describe("S171.2 — key=value parameters are typed", () => {
  it.each([
    ["10", 10],
    ["-3", -3],
    ["2.5", 2.5],
    ["0", 0],
    ["true", true],
    ["false", false],
    ["cleaner", "cleaner"],
    ["1e3", "1e3"],
    ["Infinity", "Infinity"],
    ["NaN", "NaN"],
    ["1.", "1."],
    ["True", "True"],
    ["", ""],
  ] as const)("%j parses as %j", (raw, expected) => {
    expect(parseParamValue(raw)).toBe(expected);
  });

  it("keeps everything after the first = as the value", () => {
    expect(parseParams(["note=a=b"])).toEqual({ params: { note: "a=b" }, malformed: [] });
  });

  it("returns no params for no tokens", () => {
    expect(parseParams([])).toEqual({ malformed: [] });
  });

  it("reports a token with no = and one with an empty key, in order, without dropping the good ones", () => {
    expect(parseParams(["ticks=2", "oops", "=5"])).toEqual({ params: { ticks: 2 }, malformed: ["oops", "=5"] });
  });

  it("tells the player about a malformed token and submits nothing", async () => {
    const session = await start(WORLD_GRAPH_MVP_CAMPAIGN_ID, "s171-malformed");
    const before = (await session.client.getView(session.sessionId)).value;

    const outcome = await handleCommand(session, "advance_ticks ticks=2 oops");

    expect(outcome.accepted).toBeUndefined();
    expect(outcome.text).toContain('"oops"');
    expect(outcome.text).toContain("expected key=value");
    expect((await session.client.getView(session.sessionId)).value).toEqual(before);
  });
});

describe("S171.3 — world-graph plays through the demo, across a save and load", () => {
  it("hires with typed params, advances, saves, loads to the same projection, and plays on", async () => {
    const session = await start(WORLD_GRAPH_MVP_CAMPAIGN_ID, "s171-world-graph");

    const hired = await handleCommand(session, "hire_staff definitionId=cleaner");
    expect(hired.accepted, hired.text).toBe(true);

    // `ticks` arrives as the number 3, not the string "3" — the kind refuses a string.
    const advanced = await handleCommand(session, "advance_ticks ticks=3");
    expect(advanced.accepted, advanced.text).toBe(true);

    const savedView = (await session.client.getView(session.sessionId)).value;
    const savedSessionId = session.sessionId;
    const saved = await handleCommand(session, "save");
    expect(saved.saveId).toEqual(expect.any(String));

    const loaded = await handleCommand(session, `load ${saved.saveId!}`);
    expect(session.sessionId).not.toBe(savedSessionId);
    expect(loaded.saveId).toBe(saved.saveId);
    expect((await session.client.getView(session.sessionId)).value).toEqual(savedView);

    const further = await handleCommand(session, "advance_ticks ticks=1");
    expect(further.accepted, further.text).toBe(true);
    expect((await session.client.getView(session.sessionId)).value).not.toEqual(savedView);
  });

  it("the string the old parser sent is refused, so the typed parse is what makes it playable", async () => {
    const session = await start(WORLD_GRAPH_MVP_CAMPAIGN_ID, "s171-string-ticks");
    const result = await session.client.submitAction(session.sessionId, "advance_ticks", { ticks: "3" });
    expect(result.value.ok).toBe(false);
  });
});

describe("S171.4 — the two campaigns the demo already played still play", () => {
  it("bulgaria-bureaucracy: starts and accepts the first choice its scene offers", async () => {
    const session = await start(BULGARIA_BUREAUCRACY_CAMPAIGN_ID, "s171-bureaucracy");
    const scene = (await session.client.getScene(session.sessionId)).value;
    const choice = scene.actions.find((a) => a.available);
    expect(choice, "the opening scene offers no available choice").toBeDefined();

    const outcome = await handleCommand(session, choice!.id);
    expect(outcome.accepted, outcome.text).toBe(true);
  });

  // Simulation's scene lists plan-entry types, which a player queues through `plan.add`
  // (10 §4); the turn itself is `end_week`, which needs no parameters.
  it("stable-life: starts and accepts a week ending", async () => {
    const session = await start(STABLE_LIFE_CAMPAIGN_ID, "s171-stable-life");
    const outcome = await handleCommand(session, "end_week");
    expect(outcome.accepted, outcome.text).toBe(true);
  });
});

describe("the demo's other commands", () => {
  it("a blank line does nothing, and quit and exit both quit", async () => {
    const session = await start(WORLD_GRAPH_MVP_CAMPAIGN_ID, "s171-commands");
    expect(await handleCommand(session, "   ")).toEqual({ text: "", quit: false });
    expect((await handleCommand(session, "quit")).quit).toBe(true);
    expect((await handleCommand(session, "exit")).quit).toBe(true);
    expect((await handleCommand(session, "view")).text).not.toBe("");
  });
});
