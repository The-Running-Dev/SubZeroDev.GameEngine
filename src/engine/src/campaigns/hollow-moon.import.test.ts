/**
 * S182 — a journey Hollow Moon saved before the engine owned it is imported through the host-only
 * result `import` on the campaign's start node, then played on from there.
 *
 * `fromSave` is a model of the host's half: it reads a save in the game's own shape (the S177
 * transcript's states) and reports its values. Reading the real save file is Hollow Moon's code.
 */

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildValidatedContentRegistry } from "../core/validation/tiered.js";
import { createEngine } from "../core/kernel/engine.js";
import { createCountingIds } from "../core/determinism/counting-ids.js";
import { createSessionLayer } from "../core/session/store.js";
import type { ActionParams, Engine, GameState, KindRegistry } from "../core/kernel/types.js";
import type { StoryGraphCampaign } from "../kinds/story-graph/campaign.js";
import type { StoryGraphKindState } from "../kinds/story-graph/state.js";
import { storyGraphKind } from "../kinds/story-graph/kind.js";
import { buildHollowMoonCampaign, HOLLOW_MOON_CAMPAIGN_ID, IMPORT_COUNT_CEILING } from "./hollow-moon.js";

const kinds = { "story-graph": storyGraphKind } as unknown as KindRegistry;

function registry() {
  const built = buildHollowMoonCampaign();
  if (!built.ok || !built.value) throw new Error(`expected hollow-moon to build — ${JSON.stringify(built.errors)}`);
  const result = buildValidatedContentRegistry([built.value], kinds);
  if (!result.ok || !result.value) throw new Error(`expected hollow-moon to validate — ${JSON.stringify(result.errors)}`);
  return result.value;
}

const engineOf = (): Engine => createEngine({ kinds, registry: registry(), ids: createCountingIds() });

function started(engine: Engine): GameState {
  const created = engine.createGame({ campaignId: HOLLOW_MOON_CAMPAIGN_ID, seed: "s182" });
  if (!created.ok || !created.value) throw new Error(`expected a game — ${JSON.stringify(created.errors)}`);
  return created.value;
}

function act(engine: Engine, state: GameState, actionId: string): GameState {
  const result = engine.submitAction(state, actionId);
  if (!result.ok || !result.value) throw new Error(`expected ${actionId} — ${JSON.stringify(result.errors)}`);
  return result.value;
}

function report(engine: Engine, state: GameState, resultId: string, values: ActionParams): GameState {
  const pending = engine.pendingResult(state);
  if (pending?.resultId !== resultId) throw new Error(`expected ${resultId} pending, got ${JSON.stringify(pending)}`);
  const result = engine.reportResult(state, { resultId, ticket: pending.ticket, values });
  if (!result.ok || !result.value) throw new Error(`expected ${resultId} accepted — ${JSON.stringify(result.errors)}`);
  return result.value;
}

const kindStateOf = (state: GameState): StoryGraphKindState => state.kindState as StoryGraphKindState;
const vars = (state: GameState): Record<string, unknown> => kindStateOf(state).variables;

const ITEMS = [
  "debtfang", "bellmantle", "sword", "arming", "cleaver", "moonsteel", "leather", "mail", "plate", "charm", "potion", "elixir",
  "hartheart", "saintveil", "wyrmscale", "brokencrown", "soundiron", "wickblade",
] as const;
const PLACES = ["town", "road", "forest", "camp", "cross", "ruins", "quarry", "barrow", "marsh", "woods", "crypt", "spring", "gate", "ferry", "kiln", "ossuary", "beacon"] as const;
const SECRETS = ["toll", "hunt", "bell", "moth"] as const;
const SEARCHABLE = ["town", "forest", "ruins", "marsh", "spring", "ferry"] as const;

/** A save in the game's own shape: the fields of an S177 transcript state the journey uses. */
interface Save {
  player: { hp: number; maxHp: number; level: number; xp: number; gold: number; weapon: string; armor: string };
  currentLocationId: string;
  inventory: string[];
  defeatedEncounters: string[];
  visited: string[];
  turn: number;
  rngSeed: number;
  pending: { location: string; wave: number; secret?: string } | null;
  dead: boolean;
  bossDefeated: boolean;
  secretsWon?: string[];
  discoveries?: Record<string, number>;
}
interface Step { id: string; call: string; args: unknown[]; state: Save }

const ENGINE = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const transcript = JSON.parse(readFileSync(join(ENGINE, "fixtures", "hollow-moon", "characterization.json"), "utf8")) as {
  paths: { id: string; steps: Step[] }[];
};
const victory = transcript.paths.find((p) => p.id === "victory")!.steps;
const journey = transcript.paths.find((p) => p.id === "journey")!.steps;

/** The host's half: a save's values, as the import reports them. `maxHp` and `rngSeed` are not reported. */
function fromSave(save: Save): ActionParams {
  const count = (item: string): number => save.inventory.filter((i) => i === item).length;
  const found = (place: string): string => {
    const choice = save.discoveries?.[place];
    return choice === undefined ? "none" : String(choice);
  };
  return {
    location: save.currentLocationId,
    ...Object.fromEntries(PLACES.map((p) => [`visited_${p}`, save.visited.includes(p)])),
    pending_encounter: save.pending === null ? "none" : (save.pending.secret ?? save.pending.location),
    pending_wave: save.pending?.wave ?? 0,
    hp: save.player.hp,
    level: save.player.level,
    xp: save.player.xp,
    gold: save.player.gold,
    ...Object.fromEntries(ITEMS.map((i) => [`item_${i}`, count(i)])),
    weapon: save.player.weapon,
    armor: save.player.armor,
    ...Object.fromEntries(PLACES.filter((p) => p !== "town").map((p) => [`cleared_${p}`, save.defeatedEncounters.includes(p)])),
    ...Object.fromEntries(SECRETS.map((q) => [`won_${q}`, (save.secretsWon ?? []).includes(q)])),
    boss_defeated: save.bossDefeated,
    ...Object.fromEntries(SEARCHABLE.map((p) => [`discovery_${p}`, found(p)])),
    journey_turn: save.turn,
  };
}

/** Plays one journey step on from `state` the way the host and the player would. */
function playStep(engine: Engine, state: GameState, step: Step): GameState {
  const [arg] = step.args;
  switch (step.call) {
    case "travel":
      return act(engine, state, `travel-${String(arg)}`);
    case "beginSecret":
      return act(engine, state, `begin-${String(arg)}`);
    case "buy":
      return act(engine, state, `buy-${String(arg)}`);
    case "equip":
      return act(engine, state, `equip-${String(arg)}`);
    case "consume":
      return act(engine, state, `use-${String(arg)}`);
    case "explore":
      return act(engine, state, `explore-${String(arg)}`);
    case "rest":
      return act(engine, state, "rest");
    case "resolveWave":
      return report(engine, state, "wave", { hp: step.args[0] as number });
    default:
      throw new Error(`no ${step.call} after the start`);
  }
}

const valid = (): ActionParams => fromSave(victory[0]!.state);

function refusedReport(engine: Engine, state: GameState, values: ActionParams, ticket = 1): string[] {
  const before = engine.serialize(state);
  const result = engine.reportResult(state, { resultId: "import", ticket, values });
  expect(result.ok).toBe(false);
  expect(engine.serialize(state)).toBe(before);
  return result.errors.map((e) => e.code);
}

describe("S182.6 — the start node awaits import", () => {
  it("a new session owes import under ticket 1, its values every S181.7 variable but maximum health, with the journey's ids", () => {
    const engine = engineOf();
    const pending = engine.pendingResult(started(engine));
    expect(pending).toMatchObject({ resultId: "import", ticket: 1 });
    const built = buildHollowMoonCampaign();
    const content = built.value!.campaign.content as StoryGraphCampaign;
    const expected = Object.keys(content.variables).filter((name) => name !== "max_hp").sort();
    expect(Object.keys(pending!.values).sort()).toEqual(expected);
    expect(pending!.values).toMatchObject({
      location: { type: "enum", values: [...PLACES] },
      pending_encounter: { type: "enum", values: ["none", ...PLACES.filter((p) => p !== "town" && p !== "spring"), ...SECRETS] },
      weapon: { type: "enum", values: ["debtfang", "wickblade", "sword", "arming", "cleaver", "moonsteel"] },
      armor: { type: "enum", values: ["bellmantle", "wyrmscale", "soundiron", "leather", "mail", "plate"] },
      discovery_ruins: { type: "enum", values: ["none", "0", "1"] },
      pending_wave: { type: "int", min: 0, max: 2 },
      hp: { type: "int", min: 0, max: 236 },
      level: { type: "int", min: 1, max: 10 },
      item_arming: { type: "int", min: 0, max: 1 },
      item_potion: { type: "int", min: 0, max: IMPORT_COUNT_CEILING },
      gold: { type: "int", min: 0, max: IMPORT_COUNT_CEILING },
      cleared_road: { type: "bool" },
      boss_defeated: { type: "bool" },
    });
  });

  const OUT_OF_ROUTE: [string, ActionParams][] = [
    ["a location off the journey", { location: "coast" }],
    ["a pending encounter off the journey", { pending_encounter: "wolfden" }],
    ["a weapon the journey never gives", { weapon: "greatsword" }],
    ["a discovery the game never offers", { discovery_town: "2" }],
    ["a wave past the longest lair", { pending_wave: 3 }],
    ["health above the route's highest maximum", { hp: 237 }],
    ["a level past the curve", { level: 11 }],
    ["gold past the ceiling", { gold: IMPORT_COUNT_CEILING + 1 }],
    ["a second relic", { item_debtfang: 2 }],
    ["a count that is not an integer", { xp: 1.5 }],
    ["a flag that is not a boolean", { cleared_road: "yes" }],
  ];

  it.each(OUT_OF_ROUTE)("%s is invalid_result and changes nothing", (_, change) => {
    const engine = engineOf();
    expect(refusedReport(engine, started(engine), { ...valid(), ...change })).toEqual(["invalid_result"]);
  });

  it("a save missing a value is invalid_result", () => {
    const engine = engineOf();
    const missing: Record<string, string | number | boolean> = { ...valid() };
    delete missing.gold;
    expect(refusedReport(engine, started(engine), missing)).toEqual(["invalid_result"]);
  });

  it("a session that never imports offers what Briarhaven offers, and its first action ends the import", () => {
    const engine = engineOf();
    const start = started(engine);
    expect(engine.availableActions(start).map((a) => a.id)).toEqual([
      "travel-road", "travel-cross", "travel-barrow", "use-potion", "use-elixir", "explore-0", "explore-1", "rest",
      "buy-arming", "buy-cleaver", "buy-mail", "buy-plate", "buy-charm", "buy-potion", "buy-elixir",
    ]);
    // A refused action does not move the session, so the import is still owed.
    expect(engine.submitAction(start, "use-potion").errors.map((e) => e.code)).toEqual(["requirement_unmet"]);
    expect(engine.pendingResult(start)).toMatchObject({ resultId: "import", ticket: 1 });
    const road = act(engine, start, "travel-road");
    expect(engine.pendingResult(road)).toMatchObject({ resultId: "wave", ticket: 2 });
    expect(refusedReport(engine, road, valid())).toEqual(["no_pending_result"]);
  });

  it("an import after a wave has settled is no_pending_result", () => {
    const engine = engineOf();
    const road = report(engine, act(engine, started(engine), "travel-road"), "wave", { hp: 50 });
    expect(engine.pendingResult(road)).toBeNull();
    expect(refusedReport(engine, road, valid())).toEqual(["no_pending_result"]);
  });

  it("a client submitting the import as an action is refused as S184.5 requires", () => {
    const engine = engineOf();
    const start = started(engine);
    expect(engine.submitAction(start, "import").errors.map((e) => e.code)).toEqual(["unknown_action"]);
    expect(engine.submitAction(start, "import", valid()).errors.map((e) => e.code)).toEqual(["unexpected_params"]);
  });

  it("the session layer offers a client no way to import", async () => {
    const reg = registry();
    const store = createSessionLayer({ engine: createEngine({ kinds, registry: reg, ids: createCountingIds() }), registry: reg });
    const { sessionId } = await store.createSession({ campaignId: HOLLOW_MOON_CAMPAIGN_ID, seed: "s182-session" });
    const viaAction = await store.submitAction(sessionId, "import", valid());
    expect(viaAction.errors.map((e) => e.code)).toEqual(["unexpected_params"]);
    expect(await store.pendingResult(sessionId)).toMatchObject({ resultId: "import", ticket: 1 });
  });
});

describe("S182.7 — play continues from the imported values", () => {
  it("a retried import is already_accepted and applied once", () => {
    const engine = engineOf();
    const start = started(engine);
    const values = fromSave(victory[2]!.state);
    const imported = report(engine, start, "import", values);
    const retried = engine.reportResult(imported, { resultId: "import", ticket: 1, values });
    expect(retried.errors.map((e) => e.code)).toEqual(["already_accepted"]);
    expect(retried.value ?? imported).toBe(imported);
    expect(imported.actionLog).toHaveLength(1);
  });

  it("maximum health follows the imported level, and health above it is brought down to it", () => {
    const engine = engineOf();
    const imported = report(engine, started(engine), "import", { ...valid(), level: 3, hp: 200 });
    expect(vars(imported)).toMatchObject({ level: 3, max_hp: 138, hp: 138 });
  });

  it("a save of a fallen journey imports at fallen", () => {
    const engine = engineOf();
    const imported = report(engine, started(engine), "import", { ...fromSave(victory[1]!.state), hp: 0 });
    expect(kindStateOf(imported).endingId).toBe("fallen");
  });

  it("an imported pending wave is owed under a new ticket and reported like any wave", () => {
    const engine = engineOf();
    const imported = report(engine, started(engine), "import", fromSave(victory[3]!.state));
    expect(engine.pendingResult(imported)).toMatchObject({ resultId: "wave", ticket: 2 });
    const won = report(engine, imported, "wave", { hp: 80 });
    expect(vars(won)).toMatchObject({ won_toll: true, pending_encounter: "none", location: "road" });
  });

  it("a save at the beacon's last wave imports there, and the wave ends the journey at beacon-lit", () => {
    const engine = engineOf();
    const last = journey.at(-2)!;
    const imported = report(engine, started(engine), "import", fromSave(last.state));
    expect(vars(imported)).toMatchObject({ location: "beacon", pending_encounter: "beacon", pending_wave: 2 });
    const lit = report(engine, imported, "wave", { hp: journey.at(-1)!.args[0] as number });
    expect(kindStateOf(lit).endingId).toBe("beacon-lit");
  });

  it("a save after the beacon is lit imports at beacon-lit", () => {
    const engine = engineOf();
    const imported = report(engine, started(engine), "import", fromSave(journey.at(-1)!.state));
    expect(kindStateOf(imported).endingId).toBe("beacon-lit");
  });

  it("S190: a save after the King's fall imports with the journey open and king-fallen unlocked", () => {
    const engine = engineOf();
    const fell = journey.findIndex((step) => step.state.bossDefeated);
    const imported = report(engine, started(engine), "import", fromSave(journey[fell]!.state));
    expect(imported.status).toBe("active");
    expect(kindStateOf(imported).endingId).toBeUndefined();
    expect(kindStateOf(imported).unlockedAchievements).toEqual(["king-fallen"]);
    expect(vars(imported)).toMatchObject({ location: "gate", boss_defeated: true });
  });
});

describe("S182.8 — importing each journey checkpoint, then continuing, ends where playing from the start ends", () => {
  const playedFromStart = (() => {
    const engine = engineOf();
    return vars(journey.slice(1).reduce((state, step) => playStep(engine, state, step), started(engine)));
  })();

  // The last checkpoint is the beacon's last wave itself: a save of an ended journey, covered in S182.7.
  it.each(journey.slice(0, -1).map((step, index) => [step.id, index] as const))("%s", (_, index) => {
    const engine = engineOf();
    const imported = report(engine, started(engine), "import", fromSave(journey[index]!.state));
    // The imported state is the checkpoint itself, maximum health included.
    expect(vars(imported)).toMatchObject({ ...fromSave(journey[index]!.state), max_hp: journey[index]!.state.player.maxHp });
    const finished = journey.slice(index + 1).reduce((state, step) => playStep(engine, state, step), imported);
    expect(vars(finished)).toEqual(playedFromStart);
    expect(kindStateOf(finished).endingId).toBe("beacon-lit");
  });

  it("the import itself is the only thing logged before the continuation, and the game's seed is not carried", () => {
    const engine = engineOf();
    const imported = report(engine, started(engine), "import", fromSave(victory[2]!.state));
    expect(imported.actionLog).toHaveLength(1);
    expect(JSON.stringify(imported)).not.toContain(String(victory[2]!.state.rngSeed));
    expect(imported.actionLog[0]).toMatchObject({ seq: 0, system: "result", report: { resultId: "import", ticket: 1 } });
  });
});
