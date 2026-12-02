import { describe, it, expect, vi } from "vitest";

import { createPlaytest, type Playtest, type PlaytestRecord } from "./playtest.js";
import { buildTier3UnreachableEndingFixtureCampaign, TIER3_UNREACHABLE_ENDING_FIXTURE_CAMPAIGN_ID } from "../campaigns/tier3-unreachable-ending-fixture.js";
import { buildBulgariaBureaucracyCampaign } from "../campaigns/bulgaria-bureaucracy.js";
import { buildBulgariaStableLifeCampaign } from "../campaigns/bulgaria-stable-life.js";
import { buildWorldGraphMvpCampaign } from "../campaigns/world-graph-mvp.js";
import * as reachability from "./reachability.js";
import { buildValidatedContentRegistry } from "../core/validation/tiered.js";
import { createInMemoryProfileStore } from "../core/session/profile-store.js";
import { TextClient } from "../clients/text/client.js";
import { storyGraphKind } from "../kinds/story-graph/kind.js";
import { storyGraphContent, type StoryGraphCampaign } from "../kinds/story-graph/campaign.js";
import type { KindRegistry } from "../core/kernel/types.js";
import type { BuiltCampaign } from "../core/registry/types.js";

function built(make: () => { ok: boolean; value?: BuiltCampaign }): BuiltCampaign {
  const result = make();
  if (!result.ok || !result.value) throw new Error("campaign failed to build");
  return result.value;
}

const door = (): BuiltCampaign => built(buildTier3UnreachableEndingFixtureCampaign);

/** The door campaign with `retreat` rewired to the winning ending, version unchanged. */
function editedDoor(version?: string): BuiltCampaign {
  const base = door();
  const content: StoryGraphCampaign = storyGraphContent(base.campaign.content);
  const start = content.nodes["start"];
  if (start?.kind !== "choice") throw new Error("expected a choice node");
  return {
    ...base,
    campaign: {
      ...base.campaign,
      ...(version !== undefined ? { version } : {}),
      content: {
        ...content,
        nodes: {
          ...content.nodes,
          start: { ...start, choices: start.choices.map((c) => (c.id === "retreat" ? { ...c, goto: "victory" } : c)) },
        },
      },
    },
  };
}

function playtestOf(campaigns: readonly BuiltCampaign[]): Playtest {
  const result = createPlaytest(campaigns);
  if (!result.ok || !result.value) throw new Error(`createPlaytest failed: ${JSON.stringify(result.errors)}`);
  return result.value;
}

/** Starts the door campaign through the text client and takes `retreat` to its ending. */
async function playToEnding(playtest: Playtest): Promise<string> {
  const created = await playtest.client.createSession({ campaignId: TIER3_UNREACHABLE_ENDING_FIXTURE_CAMPAIGN_ID, seed: "1" });
  const { sessionId, scene } = created.value;
  const retreat = scene.actions.find((action) => action.id.includes("retreat"));
  if (retreat === undefined) throw new Error(`no retreat action in ${JSON.stringify(scene.actions)}`);
  const result = await playtest.client.submitAction(sessionId, retreat.id);
  expect(result.value.ok).toBe(true);
  expect(result.value.scene?.status).not.toBe(scene.status);
  return sessionId;
}

async function recordedDoorRun(): Promise<PlaytestRecord> {
  const playtest = playtestOf([door()]);
  return playtest.record(await playToEnding(playtest), "first-run");
}

describe("createPlaytest — play, record, replay (S166.3)", () => {
  it("plays to an ending, records the session and replays the record to a match", async () => {
    const playtest = playtestOf([door()]);
    const sessionId = await playToEnding(playtest);

    const record = await playtest.record(sessionId, "first-run");

    expect(record.fixture.name).toBe("first-run");
    expect(record.fixture.config).toEqual({ campaignId: TIER3_UNREACHABLE_ENDING_FIXTURE_CAMPAIGN_ID, seed: "1" });
    expect(record.fixture.submissions).toHaveLength(1);
    expect(record.outcome.terminal).toBeDefined();
    expect(await playtest.replay(record)).toEqual({ kind: "match" });
    expect(await playtest.replay(record)).toEqual({ kind: "match" });
  });

  it("a record replays to a match in a second playtest over the same campaigns", async () => {
    expect(await playtestOf([door()]).replay(await recordedDoorRun())).toEqual({ kind: "match" });
  });

  it("the same record over an edited campaign is not a pass", async () => {
    const verdict = await playtestOf([editedDoor()]).replay(await recordedDoorRun());

    expect(verdict.kind).toBe("diverged");
  });

  it("an edit published under a new version leaves the record unrunnable, not passing", async () => {
    const verdict = await playtestOf([editedDoor("1.1.0")]).replay(await recordedDoorRun());

    expect(verdict).toEqual({ kind: "unrunnable", reason: "campaign_version_missing" });
  });

  it("replay of a record whose campaign is absent resolves to the runner's verdict", async () => {
    const other = playtestOf([built(buildBulgariaBureaucracyCampaign)]);

    await expect(other.replay(await recordedDoorRun())).resolves.toEqual({ kind: "unrunnable", reason: "campaign_withdrawn" });
  });
});

describe("createPlaytest — composition (S166.2)", () => {
  it("registers all three kinds", () => {
    const result = createPlaytest([door(), built(buildBulgariaStableLifeCampaign), built(buildWorldGraphMvpCampaign)]);

    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("client is a TextClient over sessions", async () => {
    const playtest = playtestOf([door()]);
    expect(playtest.client).toBeInstanceOf(TextClient);

    const sessionId = await playToEnding(playtest);

    await expect(playtest.sessions.getScene(sessionId)).resolves.toBeDefined();
  });

  it("records progress in a supplied profile store", async () => {
    const profiles = createInMemoryProfileStore();
    const result = createPlaytest([door()], { profiles });
    if (!result.value) throw new Error("expected a playtest");
    const { sessions } = result.value;

    const { sessionId, scene } = await sessions.createSession({ campaignId: TIER3_UNREACHABLE_ENDING_FIXTURE_CAMPAIGN_ID, seed: "1", profileId: "author" });
    const retreat = scene.actions.find((action) => action.id.includes("retreat"));
    await sessions.submitAction(sessionId, retreat?.id ?? "");

    expect((await profiles.load("author")).profile.terminals).toEqual([
      { campaignId: TIER3_UNREACHABLE_ENDING_FIXTURE_CAMPAIGN_ID, terminalId: "defeat" },
    ]);
  });

  it("does not run the Tier-3 search: a campaign with an unreachable ending is playable", () => {
    const check = vi.spyOn(reachability, "checkCampaignReachability");
    try {
      expect(createPlaytest([door()]).ok).toBe(true);
      expect(check).not.toHaveBeenCalled();
    } finally {
      check.mockRestore();
    }
  });
});

describe("createPlaytest — refusals (S166.3)", () => {
  it("an invalid campaign set returns ok: false with the registry build's errors", () => {
    const campaigns = [door(), door()];
    const expected = buildValidatedContentRegistry(campaigns, { "story-graph": storyGraphKind } as KindRegistry);
    expect(expected.ok).toBe(false);

    const result = createPlaytest(campaigns);

    expect(result.ok).toBe(false);
    expect(result.value).toBeUndefined();
    expect(result.errors).toEqual(expected.errors);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("record rejects an unknown session with captureSession's error unchanged", async () => {
    const playtest = playtestOf([door()]);
    const original = await playtest.sessions.captureSession("nope", "x").then(
      () => undefined,
      (error: unknown) => error,
    );
    expect(original).toBeInstanceOf(Error);

    await expect(playtest.record("nope", "x")).rejects.toEqual(original);

    const sentinel = new Error("refused");
    vi.spyOn(playtest.sessions, "captureSession").mockRejectedValue(sentinel);
    await expect(playtest.record("nope", "x")).rejects.toBe(sentinel);
  });

  it("record rejects an unrunnable captured fixture, naming the reason", async () => {
    const playtest = playtestOf([door()]);
    const sessionId = await playToEnding(playtest);
    const fixture = await playtest.sessions.captureSession(sessionId, "first-run");
    vi.spyOn(playtest.sessions, "captureSession").mockResolvedValue({ ...fixture, campaignVersion: "9.9.9" });

    await expect(playtest.record(sessionId, "first-run")).rejects.toThrow(/^createPlaytest\.record:.*campaign_version_missing/);
  });
});

describe("createPlaytest — isolation (S166.3)", () => {
  it("two playtests share no state", async () => {
    const first = playtestOf([door()]);
    const second = playtestOf([door()]);

    const sessionId = await playToEnding(first);

    await expect(second.sessions.getScene(sessionId)).rejects.toThrow();
    await expect(second.record(sessionId, "x")).rejects.toThrow();
  });
});

/** Starts Bureaucracy, takes `routeActionId`, then the first offered action `extra` more times. */
async function playBureaucracyRoute(playtest: Playtest, routeActionId: string, extra: number): Promise<string> {
  const { sessionId } = (await playtest.client.createSession({ campaignId: buildBulgariaBureaucracyCampaignId(), seed: "1" })).value;
  const first = await playtest.client.submitAction(sessionId, routeActionId);
  expect(first.value.ok).toBe(true);
  for (let i = 0; i < extra; i++) {
    const scene = await playtest.sessions.getScene(sessionId);
    const next = scene.actions[0];
    if (next === undefined) throw new Error("route ended early");
    expect((await playtest.client.submitAction(sessionId, next.id)).value.ok).toBe(true);
  }
  return sessionId;
}

function buildBulgariaBureaucracyCampaignId(): string {
  return built(buildBulgariaBureaucracyCampaign).campaign.id;
}

describe("createPlaytest � replay builds a fresh context each call (#683)", () => {
  it("two different achievement-bearing routes, recorded in one playtest, each replay to a match, repeatedly", async () => {
    const playtest = playtestOf([built(buildBulgariaBureaucracyCampaign)]);

    const registry = await playBureaucracyRoute(playtest, "wait", 1);
    const archive = await playBureaucracyRoute(playtest, "ask_guard", 1);
    const first = await playtest.record(registry, "registry-route");
    const second = await playtest.record(archive, "archive-route");

    // The routes must differ and carry achievements, or a shared context would have nothing to leak.
    expect(first.outcome.achievements.length).toBeGreaterThan(0);
    expect(second.outcome.achievements.length).toBeGreaterThan(0);
    expect(first.outcome.achievements).not.toEqual(second.outcome.achievements);

    for (let round = 0; round < 3; round++) {
      expect(await playtest.replay(first)).toEqual({ kind: "match" });
      expect(await playtest.replay(second)).toEqual({ kind: "match" });
    }
  });

  it("replay and record leave a supplied profile store untouched", async () => {
    const profiles = createInMemoryProfileStore();
    const created = createPlaytest([built(buildBulgariaBureaucracyCampaign)], { profiles });
    if (!created.value) throw new Error("expected a playtest");
    const playtest = created.value;

    const sessionId = await playBureaucracyRoute(playtest, "wait", 1);
    const record = await playtest.record(sessionId, "registry-route");
    expect(record.outcome.achievements.length).toBeGreaterThan(0);
    const load = async () => JSON.stringify(await Promise.all(["replay", "author"].map((id) => profiles.load(id))));
    const before = await load();

    expect(await playtest.replay(record)).toEqual({ kind: "match" });
    expect(await playtest.replay(record)).toEqual({ kind: "match" });

    expect(await load()).toBe(before);
    expect((await profiles.load("replay")).profile.achievements).toEqual([]);
  });
});
