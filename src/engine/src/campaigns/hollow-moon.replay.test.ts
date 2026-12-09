/**
 * S181.5 — the Hollow Moon route in the replay corpus: one wave abandoned and owed again under a
 * new ticket, one host report retried after it was accepted, a potion between the waves, and the
 * Tollkeeper's wave. S189 — the route goes on along the S177 journey to the Hollow King's fall;
 * S190 — past it, along the Wick Coast to `beacon-lit`, with `king-fallen` unlocked on the way.
 *
 * S182.2 — `hollow-moon-import` starts from an imported save instead: S190 — the journey reported
 * at the beacon's last wave, the import retried, the wave abandoned and then won.
 */

import { describe, expect, it } from "vitest";
import { createEngine } from "../core/kernel/engine.js";
import { createCountingIds } from "../core/determinism/counting-ids.js";
import type { Engine, GameState, KindRegistry } from "../core/kernel/types.js";
import { runReplayFixture, type ReplayRunnerContext } from "../core/replay/runner.js";
import type { ReplayFixture } from "../core/replay/types.js";
import { buildValidatedContentRegistry } from "../core/validation/tiered.js";
import { createInMemoryProfileStore } from "../core/session/profile-store.js";
import type { StoryGraphKindState } from "../kinds/story-graph/state.js";
import { storyGraphKind } from "../kinds/story-graph/kind.js";
import { buildHollowMoonCampaign } from "./hollow-moon.js";
import {
  COMPARING_ACROSS_VERSIONS,
  CORPUS_DIR,
  FIXTURES_DIR,
  fixtureNamesByPrefix,
  loadExpectedOutcome,
  loadFixture,
  outcomeNamesByPrefix,
  statesThatFailToDeserialize,
} from "./replay-corpus.js";

const PREFIX = "hollow-moon-";

function makeContext(): ReplayRunnerContext {
  const built = buildHollowMoonCampaign();
  if (!built.ok || !built.value) throw new Error("expected hollow-moon to build");
  const kinds = { "story-graph": storyGraphKind } as unknown as KindRegistry;
  const registry = buildValidatedContentRegistry([built.value], kinds);
  if (!registry.ok || !registry.value) throw new Error("expected hollow-moon to validate");
  return {
    engine: createEngine({ kinds, registry: registry.value, ids: createCountingIds() }),
    kinds,
    registry: registry.value,
    profiles: createInMemoryProfileStore(),
    profileId: "hollow-moon-replay-oracle-profile",
  };
}

/** The canonical state a fixture's submissions reach, refusals included and changing nothing. */
function finalState(engine: Engine, fixture: ReplayFixture): GameState {
  const created = engine.createGame(fixture.config, fixture.campaignVersion);
  if (!created.ok || !created.value) throw new Error("expected the fixture to start");
  let state = created.value;
  for (const submission of fixture.submissions) {
    if ("result" in submission) state = engine.reportResult(state, submission.result).value ?? state;
    else if ("actionId" in submission) state = engine.submitAction(state, submission.actionId, submission.params).value ?? state;
    else throw new Error("no adoption on this route");
  }
  return state;
}

describe("the hollow-moon replay corpus", () => {
  const names = fixtureNamesByPrefix(PREFIX, CORPUS_DIR);

  it("holds the route, and every fixture has its outcome", () => {
    expect(fixtureNamesByPrefix(PREFIX, FIXTURES_DIR)).toEqual(["hollow-moon-import", "hollow-moon-route"]);
    expect(outcomeNamesByPrefix(PREFIX, FIXTURES_DIR)).toEqual(fixtureNamesByPrefix(PREFIX, FIXTURES_DIR));
  });

  it.for(names)("%s: matches its committed Outcome", async (name, ctx) => {
    const verdict = await runReplayFixture(makeContext(), loadFixture(name), loadExpectedOutcome(name));
    ctx.skip(COMPARING_ACROSS_VERSIONS && verdict.kind === "unrunnable", `${name}: unrunnable against the baseline tag's corpus — not a regression (10-design.md §6)`);
    expect(verdict).toEqual({ kind: "match" });
  });

  it.for(fixtureNamesByPrefix(PREFIX, FIXTURES_DIR))("%s: every state it reaches round-trips through deserialize (S126)", (name) => {
    expect(statesThatFailToDeserialize(makeContext().engine, loadFixture(name, FIXTURES_DIR))).toEqual([]);
  });
});

describe("S181.5 — the route replays to the same canonical state", () => {
  const fixture = loadFixture("hollow-moon-route", FIXTURES_DIR);

  it("carries one abandoned wave and one retried report", () => {
    expect(fixture.submissions.filter((s) => "actionId" in s && s.actionId === "abandon")).toHaveLength(1);
    const reports = fixture.submissions.flatMap((s) => ("result" in s ? [JSON.stringify(s.result)] : []));
    expect(reports.length - new Set(reports).size).toBe(1);
  });

  it("two replays serialize byte for byte the same, with the retry applied once", () => {
    const first = finalState(makeContext().engine, fixture);
    const second = finalState(makeContext().engine, fixture);
    const { engine } = makeContext();
    expect(engine.serialize(second)).toBe(engine.serialize(first));
    expect(first.actionLog).toHaveLength(80);
    expect((first.kindState as StoryGraphKindState).endingId).toBe("beacon-lit");
    expect((first.kindState as StoryGraphKindState).unlockedAchievements).toEqual(["king-fallen"]);
    expect((first.kindState as StoryGraphKindState).variables).toMatchObject({
      boss_defeated: true, item_brokencrown: 1, won_toll: true, won_hunt: true, won_bell: true, won_moth: true,
      cleared_kiln: true, cleared_ossuary: true, cleared_beacon: true, item_wickblade: 1, armor: "soundiron", location: "beacon",
    });
  });

  it("the Tollkeeper's wave pays once and leaves the journey open", () => {
    const tollkeeper: ReplayFixture = { ...fixture, submissions: fixture.submissions.slice(0, 7) };
    const state = finalState(makeContext().engine, tollkeeper);
    expect(state.status).toBe("active");
    // 60 after the road, +45 from the potion = 105; the Tollkeeper's wave leaves 70.
    expect((state.kindState as StoryGraphKindState).variables).toMatchObject({
      hp: 70, gold: 75, xp: 54, item_potion: 3, item_arming: 1, item_debtfang: 1, cleared_road: true, won_toll: true, journey_turn: 2,
    });
  });

  it("without the retry the route reaches the same state", () => {
    const quiet: ReplayFixture = { ...fixture, submissions: fixture.submissions.filter((_, index) => index !== 3) };
    // A fresh engine for each replay, so both games get the same counted game id.
    const { engine } = makeContext();
    expect(engine.serialize(finalState(makeContext().engine, quiet))).toBe(engine.serialize(finalState(makeContext().engine, fixture)));
  });
});

describe("S182.2 — an imported session replays from its log to the same canonical state", () => {
  const fixture = loadFixture("hollow-moon-import", FIXTURES_DIR);

  it("starts with an import, retried once, and carries no other report until the wave", () => {
    const reports = fixture.submissions.flatMap((s) => ("result" in s ? [s.result.resultId] : []));
    expect(reports).toEqual(["import", "import", "wave"]);
  });

  it("two replays serialize byte for byte the same, with the import applied once", () => {
    const first = finalState(makeContext().engine, fixture);
    const second = finalState(makeContext().engine, fixture);
    const { engine } = makeContext();
    expect(engine.serialize(second)).toBe(engine.serialize(first));
    expect(first.actionLog).toHaveLength(3);
    expect((first.kindState as StoryGraphKindState).endingId).toBe("beacon-lit");
    expect((first.kindState as StoryGraphKindState).unlockedAchievements).toEqual(["king-fallen"]);
    expect((first.kindState as StoryGraphKindState).variables).toMatchObject({
      hp: 130, boss_defeated: true, cleared_beacon: true, item_wickblade: 1, pending_encounter: "none",
    });
  });

  it("without the retry the session reaches the same state", () => {
    const quiet: ReplayFixture = { ...fixture, submissions: fixture.submissions.filter((_, index) => index !== 1) };
    const { engine } = makeContext();
    expect(engine.serialize(finalState(makeContext().engine, quiet))).toBe(engine.serialize(finalState(makeContext().engine, fixture)));
  });
});
