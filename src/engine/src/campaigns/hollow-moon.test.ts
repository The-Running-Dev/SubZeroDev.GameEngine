/**
 * S181 — Hollow Moon as an engine-owned story-graph campaign; S189 — its whole journey; S190 — the
 * Wick Coast.
 *
 * S181.7–S181.9 check the campaign's shape and rules directly against the engine. S181.10 plays
 * every path of the S177 transcript (`fixtures/hollow-moon/characterization.json`) through the
 * session layer — each player step an action, each wave a host report — and compares every value
 * the transcript recorded with the state the session's own log rebuilds.
 */

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildValidatedContentRegistry } from "../core/validation/tiered.js";
import { createEngine } from "../core/kernel/engine.js";
import { createCountingIds } from "../core/determinism/counting-ids.js";
import { createRecordingEmitter } from "../core/observability/emitter.js";
import { createSessionLayer } from "../core/session/store.js";
import type { Engine, GameState, KindRegistry, ResultReport } from "../core/kernel/types.js";
import type { ReplayFixture } from "../core/replay/types.js";
import type { SessionActionResult } from "../core/session/types.js";
import type { StoryGraphCampaign } from "../kinds/story-graph/campaign.js";
import type { StoryGraphKindState } from "../kinds/story-graph/state.js";
import type { StoryGraphView } from "../kinds/story-graph/view.js";
import { STORY_GRAPH_EVENTS } from "../kinds/story-graph/events.js";
import { storyGraphKind } from "../kinds/story-graph/kind.js";
import { buildHollowMoonCampaign, HOLLOW_MOON_CAMPAIGN_ID } from "./hollow-moon.js";

const kinds = { "story-graph": storyGraphKind } as unknown as KindRegistry;

const ITEMS = ["debtfang", "hartheart", "bellmantle", "saintveil", "wyrmscale", "brokencrown", "soundiron", "wickblade", "sword", "arming", "cleaver", "moonsteel", "leather", "mail", "plate", "charm", "potion", "elixir"] as const;
const PLACES = ["town", "road", "forest", "camp", "cross", "ruins", "quarry", "barrow", "marsh", "woods", "crypt", "spring", "gate", "ferry", "kiln", "ossuary", "beacon"] as const;
const SECRETS = ["toll", "hunt", "bell", "moth"] as const;
const SEARCHABLE = ["town", "forest", "ruins", "marsh", "spring", "ferry"] as const;

function built() {
  const result = buildHollowMoonCampaign();
  if (!result.ok || !result.value) throw new Error(`expected hollow-moon to build — ${JSON.stringify(result.errors)}`);
  return result.value;
}

function registry() {
  const result = buildValidatedContentRegistry([built()], kinds);
  if (!result.ok || !result.value) throw new Error(`expected hollow-moon to validate — ${JSON.stringify(result.errors)}`);
  return result.value;
}

function engineOf(): Engine {
  return createEngine({ kinds, registry: registry(), ids: createCountingIds() });
}

function started(engine: Engine): GameState {
  const created = engine.createGame({ campaignId: HOLLOW_MOON_CAMPAIGN_ID, seed: "s181" });
  if (!created.ok || !created.value) throw new Error(`expected a game — ${JSON.stringify(created.errors)}`);
  return created.value;
}

function act(engine: Engine, state: GameState, actionId: string, params?: Record<string, number>): GameState {
  const result = engine.submitAction(state, actionId, params);
  if (!result.ok || !result.value) throw new Error(`expected ${actionId} — ${JSON.stringify(result.errors)}`);
  return result.value;
}

function wave(engine: Engine, state: GameState, hp: number): GameState {
  const pending = engine.pendingResult(state);
  if (!pending) throw new Error("expected a pending wave");
  const result = engine.reportResult(state, { resultId: pending.resultId, ticket: pending.ticket, values: { hp } });
  if (!result.ok || !result.value) throw new Error(`expected the wave accepted — ${JSON.stringify(result.errors)}`);
  return result.value;
}

const kindStateOf = (state: GameState): StoryGraphKindState => state.kindState as StoryGraphKindState;
const vars = (state: GameState): Record<string, unknown> => kindStateOf(state).variables;
const offered = (engine: Engine, state: GameState): string[] => engine.availableActions(state).map((a) => a.id);
const offeredAvailable = (engine: Engine, state: GameState): string[] =>
  engine.availableActions(state).filter((a) => a.available).map((a) => a.id);

function refusedWith(engine: Engine, state: GameState, actionId: string, params?: Record<string, number>): string[] {
  const before = engine.serialize(state);
  const result = engine.submitAction(state, actionId, params);
  expect(result.ok).toBe(false);
  expect(engine.serialize(state)).toBe(before);
  return result.errors.map((e) => e.code);
}

describe("S181.7 — the campaign", () => {
  it("is a versioned story-graph campaign that builds and passes both validation tiers without warnings", () => {
    const campaign = built();
    expect(campaign.campaign).toMatchObject({ id: "hollow-moon", kindId: "story-graph", version: "1.3.0" });
    expect(buildValidatedContentRegistry([campaign], kinds)).toMatchObject({ ok: true, errors: [], warnings: [] });
  });

  it("holds the game's state in its own variables, with the game's ids and starting values, and no run or step", () => {
    const content = built().campaign.content as StoryGraphCampaign;
    const clearable = PLACES.filter((p) => p !== "town");
    const expected: Record<string, unknown> = {
      location: "town", pending_encounter: "none", pending_wave: 0, hp: 110, max_hp: 110, level: 1, xp: 0, gold: 25,
      weapon: "sword", armor: "leather", boss_defeated: false, journey_turn: 0,
      ...Object.fromEntries(PLACES.map((p) => [`visited_${p}`, p === "town"])),
      ...Object.fromEntries(clearable.map((p) => [`cleared_${p}`, false])),
      ...Object.fromEntries(SECRETS.map((q) => [`won_${q}`, false])),
      ...Object.fromEntries(ITEMS.map((i) => [`item_${i}`, i === "potion" ? 2 : i === "sword" || i === "leather" ? 1 : 0])),
      ...Object.fromEntries(SEARCHABLE.map((p) => [`discovery_${p}`, "none"])),
    };
    expect(Object.keys(content.variables).sort()).toEqual(Object.keys(expected).sort());
    expect(content.variables["location"]).toMatchObject({ type: "enum", values: [...PLACES] });
    expect(content.variables["pending_encounter"]).toMatchObject({ type: "enum", values: ["none", ...clearable.filter((p) => p !== "spring"), ...SECRETS] });
    expect(content.variables["weapon"]).toMatchObject({ type: "enum", values: ["debtfang", "wickblade", "sword", "arming", "cleaver", "moonsteel"] });
    expect(content.variables["armor"]).toMatchObject({ type: "enum", values: ["bellmantle", "wyrmscale", "soundiron", "leather", "mail", "plate"] });
    expect(content.variables["discovery_town"]).toMatchObject({ type: "enum", values: ["none", "0", "1"] });
    expect(vars(started(engineOf()))).toEqual(expected);
  });

  it("has no random node, so nothing on the route can draw the stream", () => {
    const content = built().campaign.content as StoryGraphCampaign;
    expect(Object.values(content.nodes).filter((n) => n.kind === "random")).toEqual([]);
  });
});

describe("S181.8 — player actions are offered where the game allows them and refused where it refuses", () => {
  it("Briarhaven offers its three roads, its search, rest and the smith, and a potion only below maximum health", () => {
    const engine = engineOf();
    const town = started(engine);
    expect(offered(engine, town)).toEqual([
      "travel-road", "travel-cross", "travel-barrow", "use-potion", "use-elixir", "explore-0", "explore-1", "rest",
      "buy-arming", "buy-cleaver", "buy-mail", "buy-plate", "buy-charm", "buy-potion", "buy-elixir",
    ]);
    // Twenty-five gold buys only a potion; the sword and leather already owned are not for sale.
    expect(offeredAvailable(engine, town)).toEqual(["travel-road", "travel-cross", "travel-barrow", "explore-0", "explore-1", "rest", "buy-potion"]);
    expect(refusedWith(engine, town, "buy-plate")).toEqual(["requirement_unmet"]);
    expect(refusedWith(engine, town, "buy-sword")).toEqual(["unknown_action"]);
    expect(refusedWith(engine, town, "use-potion")).toEqual(["requirement_unmet"]);
    expect(refusedWith(engine, town, "travel-forest")).toEqual(["unknown_action"]);
  });

  it("a pending wave offers abandon and a potion, holds travel back, hides the secret, and has no action that resolves it", () => {
    const engine = engineOf();
    const pending = act(engine, started(engine), "travel-road");
    // Ticket 1 was the start node's import (S182); the first wave is owed under ticket 2.
    expect(engine.pendingResult(pending)).toEqual({ resultId: "wave", ticket: 2, values: { hp: { type: "int", min: 0, max: 110 } } });
    expect(offered(engine, pending)).toEqual(["abandon", "use-potion", "use-elixir", "travel-town", "travel-forest", "travel-quarry"]);
    // S188: at the engine's full health the draught is still offered — the arena's may be lower.
    expect(offeredAvailable(engine, pending)).toEqual(["abandon", "use-potion"]);
    expect(refusedWith(engine, pending, "travel-town")).toEqual(["requirement_unmet"]);
    expect(refusedWith(engine, pending, "begin-toll")).toEqual(["unknown_action"]);
    expect(refusedWith(engine, pending, "resolve-wave")).toEqual(["unknown_action"]);
  });

  it("abandoning keeps the encounter pending and owes the wave under a new ticket", () => {
    const engine = engineOf();
    const pending = act(engine, started(engine), "travel-road");
    const abandoned = act(engine, pending, "abandon");
    expect(vars(abandoned)).toMatchObject({ pending_encounter: "road", hp: 110, journey_turn: 1 });
    expect(engine.pendingResult(abandoned)).toMatchObject({ resultId: "wave", ticket: 3 });
    const stale = engine.reportResult(abandoned, { resultId: "wave", ticket: 2, values: { hp: 50 } });
    expect(stale.errors.map((e) => e.code)).toEqual(["stale_result"]);
  });

  it("a potion mid-wave heals from the arena's health, caps at maximum, and returns to the wave under a new ticket", () => {
    const engine = engineOf();
    const pending = act(engine, started(engine), "travel-road");
    // The engine still holds 110: the arena's 40 is what the draught heals from (#739).
    const drank = act(engine, pending, "use-potion", { hp: 40 });
    expect(vars(drank)).toMatchObject({ hp: 85, item_potion: 1, pending_encounter: "road", journey_turn: 1 });
    expect(kindStateOf(drank).currentNodeId).toBe("road-wave");
    expect(engine.pendingResult(drank)).toMatchObject({ ticket: 3 });
    expect(vars(act(engine, pending, "use-potion", { hp: 80 }))).toMatchObject({ hp: 110, item_potion: 1 });
  });

  it("a potion mid-wave at the arena's full health is accepted, keeps the draught, and owes the wave under a new ticket", () => {
    const engine = engineOf();
    const pending = act(engine, started(engine), "travel-road");
    const kept = act(engine, pending, "use-potion", { hp: 110 });
    expect(vars(kept)).toMatchObject({ hp: 110, item_potion: 2, pending_encounter: "road" });
    expect(kindStateOf(kept).currentNodeId).toBe("road-wave");
    expect(engine.pendingResult(kept)).toMatchObject({ resultId: "wave", ticket: 3 });
  });

  it("a potion mid-wave needs the arena's health, from 1 to the current maximum, and a draught to drink", () => {
    const engine = engineOf();
    const pending = act(engine, started(engine), "travel-road");
    expect(refusedWith(engine, pending, "use-potion")).toEqual(["invalid_param"]);
    expect(refusedWith(engine, pending, "use-potion", { hp: 0 })).toEqual(["invalid_param"]);
    expect(refusedWith(engine, pending, "use-potion", { hp: 111 })).toEqual(["invalid_param"]);
    const dry = { ...pending, kindState: { ...kindStateOf(pending), variables: { ...vars(pending), item_potion: 0 } } };
    expect(refusedWith(engine, dry, "use-potion", { hp: 40 })).toEqual(["requirement_unmet"]);
    const view = engine.view(pending, "player").kindView as StoryGraphView;
    const arena = { hp: { type: "int", min: 1, max: 110 } };
    expect(view.choiceParams).toEqual({ "use-potion": arena, "use-elixir": arena });
  });

  it("projects the journey's place, equipment, items and cleared encounters, so a host need not read kindState (#738)", () => {
    const engine = engineOf();
    const town = started(engine);
    const stats = (state: GameState) =>
      Object.fromEntries((engine.view(state, "player").kindView as StoryGraphView).stats.map((s) => [s.var, s.value]));
    expect(stats(town)).toMatchObject({
      hp: 110, max_hp: 110, level: 1, xp: 0, gold: 25, location: "town", weapon: "sword", armor: "leather",
      item_sword: 1, item_leather: 1, item_potion: 2, item_arming: 0, item_debtfang: 0, cleared_road: false, won_toll: false,
      boss_defeated: false, discovery_town: "none",
    });
    for (const item of ITEMS) expect(stats(town), item).toHaveProperty(`item_${item}`);
    const won = wave(engine, act(engine, wave(engine, act(engine, town, "travel-road"), 50), "begin-toll"), 80);
    expect(stats(won)).toMatchObject({ location: "road", item_arming: 1, item_debtfang: 1, cleared_road: true, won_toll: true });
  });

  it("the toll opens once the road is cleared, and not before", () => {
    const engine = engineOf();
    const cleared = wave(engine, act(engine, started(engine), "travel-road"), 50);
    expect(offered(engine, cleared)).toEqual(["travel-town", "travel-forest", "travel-quarry", "use-potion", "use-elixir", "begin-toll"]);
    const toll = act(engine, cleared, "begin-toll");
    expect(vars(toll)).toMatchObject({ pending_encounter: "toll", journey_turn: 2 });
    expect(engine.pendingResult(toll)).toMatchObject({ resultId: "wave", ticket: 3 });
  });

  it("a wave report above the current maximum is invalid_result and changes nothing", () => {
    const engine = engineOf();
    const pending = act(engine, started(engine), "travel-road");
    const before = engine.serialize(pending);
    const over = engine.reportResult(pending, { resultId: "wave", ticket: 2, values: { hp: 111 } });
    expect(over.errors.map((e) => e.code)).toEqual(["invalid_result"]);
    expect(engine.serialize(pending)).toBe(before);
  });
});

describe("S181.9 — the engine decides what a wave report means", () => {
  it("zero health ends the journey at fallen, with the encounter still pending", () => {
    const engine = engineOf();
    const fallen = wave(engine, act(engine, started(engine), "travel-road"), 0);
    expect(fallen.status).toBe("ended");
    expect(kindStateOf(fallen).endingId).toBe("fallen");
    expect(vars(fallen)).toMatchObject({ hp: 0, pending_encounter: "road", cleared_road: false });
  });

  it("the last wave applies gold, experience, the reward, the relic and a potion in one commit, and the journey goes on", () => {
    const engine = engineOf();
    const toll = act(engine, wave(engine, act(engine, started(engine), "travel-road"), 50), "begin-toll");
    const won = wave(engine, toll, 80);
    expect(won.status).toBe("active");
    expect(kindStateOf(won).currentNodeId).toBe("road");
    expect(vars(won)).toMatchObject({
      hp: 80, gold: 75, xp: 54, level: 1, item_potion: 4, item_arming: 1, item_debtfang: 1, won_toll: true, pending_encounter: "none",
    });
    expect(won.actionLog.length - toll.actionLog.length).toBe(1);
    // A secret is laid to rest once.
    expect(refusedWith(engine, won, "begin-toll")).toEqual(["unknown_action"]);
  });

  it("the keep opens on the three moon seals, and the Hollow King's fall unlocks king-fallen and the coast road without ending the journey", () => {
    const engine = engineOf();
    const town = started(engine);
    const at = (state: GameState, changes: Record<string, unknown>): GameState =>
      ({ ...state, kindState: { ...kindStateOf(state), currentNodeId: "woods", variables: { ...vars(state), ...changes } } });
    const woods = { location: "woods", visited_woods: true, cleared_woods: true, cleared_camp: true, cleared_quarry: true };
    expect(refusedWith(engine, at(town, { ...woods, cleared_crypt: false }), "travel-gate")).toEqual(["requirement_unmet"]);
    const keep = act(engine, at(town, { ...woods, cleared_crypt: true }), "travel-gate");
    expect(vars(keep)).toMatchObject({ location: "gate", pending_encounter: "gate", pending_wave: 0 });
    // Before the King falls the coast road is shut, even from the keep.
    expect(kindStateOf(keep).unlockedAchievements).toEqual([]);
    const fallen = wave(engine, wave(engine, keep, 100), 90);
    expect(fallen.status).toBe("active");
    expect(kindStateOf(fallen).endingId).toBeUndefined();
    expect(kindStateOf(fallen).unlockedAchievements).toEqual(["king-fallen"]);
    expect(vars(fallen)).toMatchObject({ boss_defeated: true, cleared_gate: true, item_brokencrown: 1, pending_encounter: "none" });
    // The March stays open behind the King, and the coast road opens.
    expect(offeredAvailable(engine, fallen)).toEqual(expect.arrayContaining(["travel-woods", "travel-ferry"]));
  });

  it("the coast opens only after the King's fall, the beacon only on the lamp glass and the wick, and its last wave ends the journey at beacon-lit", () => {
    const engine = engineOf();
    const town = started(engine);
    const at = (node: string, changes: Record<string, unknown>): GameState =>
      ({ ...town, kindState: { ...kindStateOf(town), currentNodeId: node, variables: { ...vars(town), location: node, [`visited_${node}`]: true, [`cleared_${node}`]: true, ...changes } } });
    // A keep entered on the seals, with the King alive: the ferry road is offered and refused.
    expect(refusedWith(engine, at("gate", { boss_defeated: false }), "travel-ferry")).toEqual(["requirement_unmet"]);
    const coast = { boss_defeated: true, cleared_gate: true };
    expect(refusedWith(engine, at("kiln", { ...coast, cleared_ossuary: false }), "travel-beacon")).toEqual(["requirement_unmet"]);
    expect(refusedWith(engine, at("ossuary", { ...coast, cleared_kiln: false }), "travel-beacon")).toEqual(["requirement_unmet"]);
    const beacon = act(engine, at("kiln", { ...coast, cleared_ossuary: true }), "travel-beacon");
    expect(vars(beacon)).toMatchObject({ location: "beacon", pending_encounter: "beacon", pending_wave: 0 });
    const twice = wave(engine, wave(engine, beacon, 100), 90);
    expect(twice.status).toBe("active");
    const lit = wave(engine, twice, 80);
    expect(lit.status).toBe("ended");
    expect(kindStateOf(lit).endingId).toBe("beacon-lit");
    expect(vars(lit)).toMatchObject({ cleared_beacon: true, item_wickblade: 1, pending_encounter: "none" });
  });

  it("experience past the curve levels once per threshold: +14 maximum, +30 health capped at the new maximum", () => {
    const engine = engineOf();
    const pending = act(engine, started(engine), "travel-road");
    const at = (xp: number, level = 1) => ({ ...pending, kindState: { ...kindStateOf(pending), variables: { ...vars(pending), xp, level } } });

    // 60 + 24 = 84 ≥ 65: one level, 19 left; 110 + 30 caps at 124.
    expect(vars(wave(engine, at(60), 110))).toMatchObject({ level: 2, xp: 19, max_hp: 124, hp: 124 });
    // 40 + 30 under the new maximum is kept as is.
    expect(vars(wave(engine, at(60), 40))).toMatchObject({ level: 2, max_hp: 124, hp: 70 });
    // 171 + 24 = 195: 65 for level 2, then 130 for level 3, nothing left.
    expect(vars(wave(engine, at(171), 100))).toMatchObject({ level: 3, xp: 0, max_hp: 138, hp: 138 });
    // Short of the threshold: no level.
    expect(vars(wave(engine, at(40), 100))).toMatchObject({ level: 1, xp: 64, max_hp: 110, hp: 100 });
    // Level 2 needs 130, not 65.
    expect(vars(wave(engine, { ...at(100, 2), kindState: { ...kindStateOf(at(100, 2)), variables: { ...vars(at(100, 2)), max_hp: 124 } } }, 100)))
      .toMatchObject({ level: 2, xp: 124, max_hp: 124 });
  });
});

// ---------------------------------------------------------------------------
// S181.10 — the S177 transcript, through the session layer
// ---------------------------------------------------------------------------

interface TranscriptState {
  player: { hp: number; maxHp: number; level: number; xp: number; gold: number; weapon: string; armor: string };
  currentLocationId: string;
  inventory: string[];
  defeatedEncounters: string[];
  visited: string[];
  bossDefeated: boolean;
  turn: number;
  pending: { location: string; wave: number; secret?: string } | null;
  dead: boolean;
  secretsWon?: string[];
  discoveries?: Record<string, number>;
}
interface TranscriptStep { id: string; call: string; args: unknown[]; refused: boolean; state: TranscriptState }
interface TranscriptPath { id: string; from: string | null; steps: TranscriptStep[] }

const ENGINE = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const transcript = JSON.parse(readFileSync(join(ENGINE, "fixtures", "hollow-moon", "characterization.json"), "utf8")) as { paths: TranscriptPath[] };

function stepById(id: string): TranscriptStep {
  for (const path of transcript.paths) {
    const found = path.steps.find((s) => s.id === id);
    if (found) return found;
  }
  throw new Error(`no step ${id}`);
}

/** The steps that lead to and include `id`, following each path back to its branch point. */
function lineage(id: string): TranscriptStep[] {
  const [pathId, index] = id.split(".");
  const path = transcript.paths.find((p) => p.id === pathId)!;
  const own = path.steps.slice(0, Number(index) + 1);
  return path.from === null ? own : [...lineage(path.from), ...own];
}

/** The transcript's view of an engine state: the same fields, in the game's own shape. */
function asTranscript(state: GameState): TranscriptState {
  const v = vars(state);
  const num = (key: string): number => v[key] as number;
  const str = (key: string): string => v[key] as string;
  const ended = kindStateOf(state).endingId;
  const encounter = str("pending_encounter");
  const pending = encounter === "none"
    ? null
    : (SECRETS as readonly string[]).includes(encounter)
      ? { location: str("location"), wave: num("pending_wave"), secret: encounter }
      : { location: encounter, wave: num("pending_wave") };
  const discoveries: Record<string, number> = {};
  for (const place of SEARCHABLE) if (str(`discovery_${place}`) !== "none") discoveries[place] = Number(str(`discovery_${place}`));
  return {
    player: { hp: num("hp"), maxHp: num("max_hp"), level: num("level"), xp: num("xp"), gold: num("gold"), weapon: str("weapon"), armor: str("armor") },
    currentLocationId: str("location"),
    inventory: ITEMS.flatMap((item) => Array<string>(num(`item_${item}`)).fill(item)).sort(),
    defeatedEncounters: PLACES.filter((p) => v[`cleared_${p}`] === true),
    visited: PLACES.filter((p) => v[`visited_${p}`] === true),
    bossDefeated: v["boss_defeated"] === true,
    turn: num("journey_turn"),
    pending,
    dead: ended === "fallen",
    secretsWon: SECRETS.filter((q) => v[`won_${q}`] === true),
    discoveries,
  };
}

/** Fields the game records that no path changes; S181.10 checks they hold one value throughout. */
const CONSTANT_ON_THE_ROUTE = { version: 1, rngSeed: 73921, seconds: 0 } as const;

function normalised(state: TranscriptState): TranscriptState {
  const compared: Record<string, unknown> = { ...state };
  for (const key of Object.keys(CONSTANT_ON_THE_ROUTE)) delete compared[key];
  return {
    ...(compared as unknown as TranscriptState),
    inventory: [...state.inventory].sort(),
    visited: [...state.visited].sort(),
    defeatedEncounters: [...state.defeatedEncounters].sort(),
    secretsWon: [...(state.secretsWon ?? [])].sort(),
    discoveries: state.discoveries ?? {},
  };
}

const ACTION_FOR: Record<string, (args: unknown[]) => string> = {
  travel: ([to]) => `travel-${String(to)}`,
  beginSecret: ([secret]) => `begin-${String(secret)}`,
  consume: ([item]) => `use-${String(item)}`,
  buy: ([item]) => `buy-${String(item)}`,
  equip: ([item]) => `equip-${String(item)}`,
  explore: ([choice]) => `explore-${String(choice)}`,
  rest: () => "rest",
};

/** The engine's refusal for each step the game refuses: what differs is only the reason's spelling. */
const EXPECTED_REFUSAL: Record<string, string> = {
  "travel-while-pending.0": "requirement_unmet",
  "unconnected-destination.0": "unknown_action",
  "toll-before-road-cleared.0": "unknown_action",
  "toll-after-won.0": "unknown_action",
  "potion-at-full-health.0": "requirement_unmet",
  "defeat.3": "session_ended",
  "defeat.4": "session_ended",
  // S189 — the whole journey's refusals.
  "buy-unaffordable.0": "requirement_unmet",
  "search-twice.0": "unknown_action",
  "equip-charm.0": "unknown_action",
  "hunt-unsearched.0": "unknown_action",
  "gate-without-seals.3": "requirement_unmet",
  // S190 — the beacon's road lock.
  "beacon-without-wick.0": "requirement_unmet",
};

/** A session layer over an engine that records every event, and the engine to replay captures with. */
function sessionLayer() {
  const reg = registry();
  const recorder = createRecordingEmitter();
  const engine = createEngine({ kinds, registry: reg, ids: createCountingIds() }).withEmitter(recorder);
  const replayEngine = createEngine({ kinds, registry: reg, ids: createCountingIds() }).withEmitter(recorder);
  return { recorder, replayEngine, store: createSessionLayer({ engine, registry: reg }) };
}

/** The state a captured session's own log rebuilds from its seed. */
function rebuilt(engine: Engine, fixture: ReplayFixture): GameState {
  const created = engine.createGame(fixture.config);
  if (!created.ok || !created.value) throw new Error("expected the capture to start");
  let state = created.value;
  for (const submission of fixture.submissions) {
    if ("result" in submission) state = engine.reportResult(state, submission.result as ResultReport).value!;
    else if ("actionId" in submission) state = act(engine, state, submission.actionId);
    else throw new Error("no adoption on this route");
  }
  return state;
}

/** Plays `steps` through one session; returns each step's outcome and the state it left. */
async function play(steps: TranscriptStep[]) {
  const { recorder, replayEngine, store } = sessionLayer();
  const outcomes: { step: TranscriptStep; result: SessionActionResult | null; state: GameState }[] = [];
  let sessionId = "";
  for (const [index, step] of steps.entries()) {
    let result: SessionActionResult | null = null;
    if (step.call === "fresh") {
      sessionId = (await store.createSession({ campaignId: HOLLOW_MOON_CAMPAIGN_ID, seed: "s181-transcript" })).sessionId;
    } else if (step.call === "resolveWave") {
      const pending = await store.pendingResult(sessionId);
      const report = { resultId: "wave", ticket: pending?.ticket ?? 0, values: { hp: step.args[0] as number } };
      result = await store.reportResult(sessionId, report);
    } else {
      result = await store.submitAction(sessionId, ACTION_FOR[step.call]!(step.args));
    }
    const state = rebuilt(replayEngine, await store.captureSession(sessionId, `hollow-moon-${index}`));
    outcomes.push({ step, result, state });
  }
  return { outcomes, recorder, store, sessionId };
}

describe("S181.10 — the S177 transcript, played through the session layer", () => {
  const leaves = transcript.paths.map((p) => `${p.id}.${p.steps.length - 1}`).filter((id) => !id.startsWith("wave-after-death"));

  it.each(leaves)("every recorded value matches along %s", async (leaf) => {
    const { outcomes } = await play(lineage(leaf));
    for (const { step, result, state } of outcomes) {
      const expectedRefusal = EXPECTED_REFUSAL[step.id];
      if (step.refused) {
        expect(result?.ok, step.id).toBe(false);
        expect(result?.errors.map((e) => e.code), step.id).toEqual([expectedRefusal]);
      } else if (result) {
        expect(result.errors, step.id).toEqual([]);
      }
      expect(normalised(asTranscript(state)), step.id).toEqual(normalised(step.state));
    }
  });

  it("covers every step of the transcript, and every refusal in it", () => {
    const covered = new Set(leaves.flatMap((leaf) => lineage(leaf).map((s) => s.id)));
    const all = transcript.paths.flatMap((p) => p.steps.map((s) => s.id));
    expect(all.filter((id) => !covered.has(id))).toEqual(["wave-after-death.0"]);
    expect(all.filter((id) => stepById(id).refused).sort()).toEqual(Object.keys(EXPECTED_REFUSAL).sort());
  });

  it("leaves out only fields the route never changes: the save format, discoveries, the game's own seed and its clock", () => {
    for (const path of transcript.paths) {
      for (const step of path.steps) {
        const state = step.state as unknown as Record<string, unknown>;
        for (const [field, value] of Object.entries(CONSTANT_ON_THE_ROUTE)) expect(state[field], `${step.id}.${field}`).toEqual(value);
      }
    }
  });

  it("never draws the random stream on any path", async () => {
    for (const leaf of leaves) {
      const { recorder } = await play(lineage(leaf));
      expect(recorder.events.filter((e) => e.name === STORY_GRAPH_EVENTS.randomPicked.name), leaf).toEqual([]);
    }
  });

  it("wave-after-death is the one difference: the game resolves it, the engine refuses it and the journey stays ended", async () => {
    expect(stepById("wave-after-death.0").refused).toBe(false);
    const { outcomes, store, sessionId } = await play(lineage("defeat.4"));
    const fallen = outcomes.at(-1)!.state;
    expect(await store.pendingResult(sessionId)).toBeNull();

    // A host that owes nothing has no ticket to report: any other ticket is no_pending_result.
    const fresh = await store.reportResult(sessionId, { resultId: "wave", ticket: 3, values: { hp: 50 } });
    expect(fresh.errors.map((e) => e.code)).toEqual(["no_pending_result"]);
    // A host replaying the death's own ticket (2: the start node's import held 1) with a
    // different value contradicts what was accepted.
    const contradicting = await store.reportResult(sessionId, { resultId: "wave", ticket: 2, values: { hp: 50 } });
    expect(contradicting.errors.map((e) => e.code)).toEqual(["conflicting_result"]);

    const { replayEngine } = sessionLayer();
    const after = rebuilt(replayEngine, await store.captureSession(sessionId, "wave-after-death"));
    expect(after.status).toBe("ended");
    expect(asTranscript(after)).toEqual(asTranscript(fallen));
  });
});
