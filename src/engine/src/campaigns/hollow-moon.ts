/**
 * S181 — Hollow Moon as an engine-owned `story-graph` campaign. S189 — the whole journey. S190 —
 * the Wick Coast.
 *
 * Briarhaven, the thirteen places of the March as far as the Hollow Keep, the four places of the
 * Wick Coast beyond it, the four secrets, the six searchable discoveries, the smith's shop, rest
 * and equipment, with every id and number the game uses: locations and their links, waves, gold,
 * experience, rewards, relics, item prices, the road locks, and the level curve (`level × 65`
 * experience per level, +14 maximum health and +30 health on each). The rules are the game's
 * `campaign.ts` at the commit S177 characterizes (`scripts/characterize-hollow-moon.ts`); the
 * tables below are that file's, cut to what the journey reads. The Hollow King's fall no longer
 * ends the journey: it unlocks the achievement `king-fallen` and opens the coast road, and the
 * March stays open behind it. Lighting Widowlight Beacon — its last wave won — wins the journey at
 * `beacon-lit`, where the game stops its journey clock. Falling anywhere ends it at `fallen`.
 *
 * The application runs the arena. A pending wave is an awaiting node whose result `wave`
 * declares `hp` from 0 to the current maximum health; only the host's `reportResult` supplies
 * it (S184). The engine decides what the report means: zero ends the journey at `fallen`, any
 * other value wins the wave, and the last wave wins the encounter and applies its gold,
 * experience, levels, items, relic and a potion in the commit that accepts it.
 *
 * What a state cannot compare to a constant is spelled out per value. Conditions compare a
 * variable with a constant only, so "health below maximum" and "health above maximum" are one
 * arm per reachable maximum (110 + 14 per level, levels 1–10), and a level-up is one arm per
 * level. Ten levels is a bound, not a game rule: the whole journey awards about 1,160 experience,
 * enough for level 6, and level 10 needs 2,925, so play never reaches it. A full heal copies
 * maximum health.
 *
 * Every re-entry to an awaiting node issues a new ticket (S184): abandoning the wave does so on
 * purpose, a wave won short of the last re-enters for the next, and a draught mid-encounter
 * leaves and re-enters the node.
 *
 * S188 — mid-encounter, the health that matters is the arena's, which only the host holds. A
 * wave's draught or elixir takes it as the parameter `hp`, from 1 to the current maximum, and
 * heals from it. A requirement cannot read a parameter, so a draught at full health is not
 * refused there: it is accepted, drinks nothing and keeps the draught, and the wave is owed under
 * a new ticket. The journey's place, equipment, items, discoveries and cleared encounters are
 * visible, so a host draws them from the projection rather than from `kindState`.
 *
 * The journey never draws the random stream: the game's one roll, a purse on a first visit to a
 * place with no encounter, is unreachable, since every such place but the spring has waves and
 * the spring's first visit is its own.
 *
 * S182 — a journey the game saved before the engine owned it is imported, not replayed. A new
 * session starts at `start`, which offers what Briarhaven offers and awaits the result `import`:
 * the host reads the game's save and reports its values, bounded and limited to the journey's
 * ids. Maximum health is not reported; it follows from the level, as the game's own curve sets
 * it, and health above it is brought down to it. The first player action leaves `start`, after
 * which an import is `no_pending_result`. The game's own `rngSeed` is not imported: the engine's
 * stream starts from the session seed.
 */

import type { AuthoredText, BuiltCampaign, Campaign } from "../core/registry/types.js";
import type { CommandResult } from "../core/kernel/reasons.js";
import type { Condition } from "../core/condition/types.js";
import type { BranchArm, ResultAwait } from "../kinds/story-graph/nodes.js";
import type { ParamDecls } from "../kinds/story-graph/params.js";
import type { Consequence } from "../kinds/story-graph/variables.js";
import type { PortableCatalog } from "../portable/format.js";
import { buildCampaign } from "../core/registry/build.js";
import {
  buildStoryGraphCampaign,
  type ChoiceSource,
  type NodeSource,
  type StoryGraphCampaignSource,
} from "../kinds/story-graph/source.js";

export const HOLLOW_MOON_CAMPAIGN_ID = "hollow-moon";

/**
 * The catalog entry the packed file carries (S183). Hidden: the campaign is a host's to run, and
 * a client that cannot report a wave would stop at the first one.
 */
export const hollowMoonCatalog: PortableCatalog = {
  title: "Hollow Moon",
  description:
    "Hollow Moon's whole journey, Briarhaven past the Hollow King to the Wick Coast's beacon, with its four secrets. The host fights each wave; the engine keeps the journey.",
  duration: "One journey",
  contentNotice: "Fantasy combat and the death of the player character.",
  featured: false,
  hidden: true,
};

const NAMESPACE = "hollow-moon";

function authored(id: string, field: string, text: string): AuthoredText {
  return { key: `${NAMESPACE}.${id}.${field}`, text };
}

const BASE_MAX_HP = 110;
const HP_PER_LEVEL = 14;
const HEAL_ON_LEVEL = 30;
const XP_PER_LEVEL = 65;
const MAX_LEVEL = 10;

/** Every maximum health the journey's levels can produce: 110, 124, … 236. */
const MAXIMA = Array.from({ length: MAX_LEVEL }, (_, j) => BASE_MAX_HP + HP_PER_LEVEL * j);
const TOP_HP = MAXIMA[MAXIMA.length - 1]!;

// ── The game's tables ───────────────────────────────────────────────────────────────────────

type Slot = "weapon" | "armor" | "charm" | "consumable";

interface ItemRow {
  id: string;
  name: string;
  slot: Slot;
  /** The smith's price; 0 when the smith does not sell it. */
  price: number;
  /** For a consumable, the health it restores; a moon elixir restores all of it. */
  heal?: number | "full";
}

const ITEMS: readonly ItemRow[] = [
  { id: "debtfang", name: "Debt-Fang", slot: "weapon", price: 0 },
  { id: "hartheart", name: "Red Hart’s Heart", slot: "charm", price: 0 },
  { id: "bellmantle", name: "Mantle of the Last Toll", slot: "armor", price: 0 },
  { id: "saintveil", name: "Veil of the Unshriven", slot: "charm", price: 0 },
  { id: "wyrmscale", name: "Ash-Wyrm Cuirass", slot: "armor", price: 0 },
  { id: "brokencrown", name: "The Hollow Crown", slot: "charm", price: 0 },
  { id: "soundiron", name: "Salt-fired mail", slot: "armor", price: 0 },
  { id: "wickblade", name: "Keeper’s wickblade", slot: "weapon", price: 0 },
  { id: "sword", name: "Notched sword", slot: "weapon", price: 0 },
  { id: "arming", name: "Arming sword", slot: "weapon", price: 45 },
  { id: "cleaver", name: "Headsman’s blade", slot: "weapon", price: 100 },
  { id: "moonsteel", name: "Moonsteel", slot: "weapon", price: 0 },
  { id: "leather", name: "Worn leather", slot: "armor", price: 0 },
  { id: "mail", name: "Riveted mail", slot: "armor", price: 50 },
  { id: "plate", name: "Blackened plate", slot: "armor", price: 110 },
  { id: "charm", name: "Ashen talisman", slot: "charm", price: 65 },
  { id: "potion", name: "Red draught", slot: "consumable", price: 15, heal: 45 },
  { id: "elixir", name: "Moon elixir", slot: "consumable", price: 35, heal: "full" },
];

const ITEM = new Map(ITEMS.map((i) => [i.id, i]));
const item = (id: string): ItemRow => {
  const row = ITEM.get(id);
  if (row === undefined) throw new Error(`hollow-moon: no item "${id}"`);
  return row;
};
const CONSUMABLES = ITEMS.filter((i) => i.slot === "consumable");
const EQUIPMENT = ITEMS.filter((i) => i.slot === "weapon" || i.slot === "armor");

/** A boss's or a secret's named spoil, claimed once alongside the ordinary reward. */
const RELICS: Readonly<Record<string, string>> = {
  toll: "debtfang",
  hunt: "hartheart",
  bell: "bellmantle",
  moth: "saintveil",
  barrow: "wyrmscale",
  gate: "brokencrown",
};

interface LocationRow {
  id: string;
  name: string;
  type: "town" | "wild" | "lair" | "boss" | "treasure";
  /** A place of the Wick Coast: its road opens only after the Hollow King falls. */
  coast?: true;
  links: readonly string[];
  waves: number;
  gold: number;
  xp: number;
  reward?: string;
  description: string;
}

const LOCATIONS: readonly LocationRow[] = [
  { id: "town", name: "Briarhaven", type: "town", links: ["road", "cross", "barrow"], waves: 0, gold: 0, xp: 0, description: "A fire, a bed, and a blacksmith. Rest freely; stock up before the road." },
  { id: "road", name: "Old road", type: "wild", links: ["town", "forest", "quarry"], waves: 1, gold: 22, xp: 24, description: "A lone raider watches the western road. A good place to learn your blade." },
  { id: "forest", name: "Wychwood", type: "wild", links: ["road", "camp", "cross"], waves: 2, gold: 30, xp: 38, description: "A Carrion Hound feeds beneath the trees. Bait its lunge, then beware the raider following its trail." },
  { id: "camp", name: "Thorn camp", type: "lair", links: ["forest", "ruins"], waves: 3, gold: 60, xp: 80, reward: "arming", description: "The first moon seal. Break the raiders’ line and face their captain." },
  { id: "cross", name: "Gallows crossing", type: "wild", links: ["town", "forest", "ruins", "marsh"], waves: 1, gold: 35, xp: 40, description: "The Crypt Executioner holds the gallows bridge. Sidestep the falling axe; evade its red sweep and punish the recovery." },
  { id: "ruins", name: "Ancient ruins", type: "wild", links: ["cross", "camp", "crypt", "spring"], waves: 2, gold: 45, xp: 60, description: "A Belfry Gargoyle guards the broken arches. Dodge its rush before facing the dead within." },
  { id: "quarry", name: "Ironmaw quarry", type: "lair", links: ["road"], waves: 3, gold: 75, xp: 100, reward: "mail", description: "The second moon seal lies beneath the iron chieftains. Slow steel, heavy wounds." },
  { id: "barrow", name: "Wyrm’s Barrow", type: "treasure", links: ["town", "marsh"], waves: 2, gold: 35, xp: 65, reward: "moonsteel", description: "An optional detour. Crouch under the Ash Wyrm’s fire and strike upward to claim Moonsteel." },
  { id: "marsh", name: "Widow’s marsh", type: "wild", links: ["cross", "barrow", "woods"], waves: 2, gold: 48, xp: 60, description: "The Thornbound Witch raises her staff above the black water. Sidestep her hex and evade the briar snare; her brood waits beyond." },
  { id: "woods", name: "Blackbriar", type: "wild", links: ["marsh", "crypt", "gate"], waves: 2, gold: 60, xp: 80, description: "The last stretch before the keep. The dead and the living hunt together." },
  { id: "crypt", name: "Hollow crypt", type: "lair", links: ["ruins", "woods", "spring"], waves: 3, gold: 85, xp: 115, reward: "plate", description: "The third moon seal. Defensive knights punish reckless light attacks." },
  { id: "spring", name: "Silver spring", type: "treasure", links: ["ruins", "crypt"], waves: 0, gold: 0, xp: 15, reward: "potion", description: "A quiet spring. Once per journey, restore your health and find two red draughts." },
  { id: "gate", name: "The Hollow Keep", type: "boss", links: ["woods", "ferry"], waves: 2, gold: 150, xp: 200, description: "Three moon seals open the gate. Survive the vanguard, then face the Hollow King." },
  { id: "ferry", coast: true, name: "Last Ferry", type: "wild", links: ["gate", "kiln", "ossuary"], waves: 2, gold: 54, xp: 72, description: "The ferryman has lashed his oar to his arm. Parry its short return stroke and step sideways when he poles forward." },
  { id: "kiln", coast: true, name: "Brine Kiln", type: "wild", links: ["ferry", "beacon"], waves: 3, gold: 68, xp: 95, reward: "soundiron", description: "The Kilnback carries a live furnace under its shell. Its short rake invites a guard, but the rising vent of steam must be dodged. Recover the lamp glass." },
  { id: "ossuary", coast: true, name: "Whitecap Ossuary", type: "wild", links: ["ferry", "beacon"], waves: 3, gold: 72, xp: 90, reward: "elixir", description: "The Bone Weaver feels for footsteps with its ribs. Walk across the narrow stitch, then back away from the wide cast. Recover the wick from its loom." },
  { id: "beacon", coast: true, name: "Widowlight Beacon", type: "wild", links: ["kiln", "ossuary"], waves: 3, gold: 130, xp: 180, reward: "wickblade", description: "Fit the glass and wick to the lantern. The Wick-Eater sweeps low, then drives its cage straight ahead. At half health, the narrow thrust comes twice." },
];

const LOCATION = new Map(LOCATIONS.map((l) => [l.id, l]));
const location = (id: string): LocationRow => {
  const row = LOCATION.get(id);
  if (row === undefined) throw new Error(`hollow-moon: no location "${id}"`);
  return row;
};
/** The places with waves: each is an encounter, and each is cleared once. */
const WAVE_LOCATIONS = LOCATIONS.filter((l) => l.waves > 0);
/** The places a journey marks cleared: every encounter, and the spring once visited. */
const CLEARABLE = LOCATIONS.filter((l) => l.id !== "town");
const LAIRS = LOCATIONS.filter((l) => l.type === "lair");

interface SecretRow {
  id: string;
  location: string;
  name: string;
  waves: number;
  gold: number;
  xp: number;
  reward: string;
  requires?: string;
  description: string;
}

const SECRETS: readonly SecretRow[] = [
  { id: "toll", location: "road", name: "The Hanged Tollkeeper", waves: 1, gold: 28, xp: 30, reward: "arming", description: "The Chained Collector bows over his blade before a long tithe thrust. Sidestep the thrust and the iron levy; answer his slow recovery." },
  { id: "hunt", location: "forest", name: "The Red-Thread Hunt", waves: 1, gold: 38, xp: 45, reward: "charm", description: "The Red Hart lowers its antlers and crouches before a committed red rush. A Threadbound hunter circles behind." },
  { id: "bell", location: "ruins", name: "The Bell Beneath the Earth", waves: 2, gold: 55, xp: 70, reward: "plate", requires: "toll", description: "The Mute Cantor tolls a broad knell; beyond him, the Bell Headsman braces for a shield crusher." },
  { id: "moth", location: "marsh", name: "The Moth-Eaten Saint", waves: 2, gold: 65, xp: 80, reward: "elixir", description: "The Veiled Saint rises with arms spread for a broad requiem. Its unveiled form is joined by a Candle Eater." },
];

interface DiscoveryChoiceRow {
  label: string;
  gold?: number;
  cost?: number;
  potionCost?: true;
  item?: string;
  heal?: number;
  xp?: number;
}

/** What searching a cleared place offers: one of two, once per place. */
const DISCOVERIES: Readonly<Record<string, readonly [DiscoveryChoiceRow, DiscoveryChoiceRow]>> = {
  town: [{ label: "Take the red draught", item: "potion" }, { label: "Take the burial coins · +12 gold", gold: 12 }],
  forest: [{ label: "Warm your wounds · heal 40", heal: 40 }, { label: "Keep the flask · red draught", item: "potion" }],
  ruins: [{ label: "Make an offering · 20 gold → talisman", cost: 20, item: "charm" }, { label: "Empty the bowl · +18 gold", gold: 18 }],
  marsh: [{ label: "Pour a draught · spend 1 → heal 45, +30 XP", potionCost: true, heal: 45, xp: 30 }, { label: "Recover his purse · +20 gold", gold: 20 }],
  spring: [{ label: "Study the sentries · +25 XP", xp: 25 }, { label: "Search for the moon elixir", item: "elixir" }],
  ferry: [{ label: "Give her passage money (12 gold)", cost: 12, item: "elixir" }, { label: "Share the watch fire", heal: 55 }],
};

/** Every encounter a wave can belong to: a place with waves, or a secret fought there. */
interface Encounter {
  id: string;
  at: LocationRow;
  name: string;
  waves: number;
  gold: number;
  xp: number;
  reward?: string;
  description: string;
  /** The variable its victory sets. */
  marks: string;
}

const ENCOUNTERS: readonly Encounter[] = [
  ...WAVE_LOCATIONS.map((l) => ({
    id: l.id,
    at: l,
    name: l.name,
    waves: l.waves,
    gold: l.gold,
    xp: l.xp,
    ...(l.reward === undefined ? {} : { reward: l.reward }),
    description: l.description,
    marks: `cleared_${l.id}`,
  })),
  ...SECRETS.map((q) => ({
    id: q.id,
    at: location(q.location),
    name: q.name,
    waves: q.waves,
    gold: q.gold,
    xp: q.xp,
    reward: q.reward,
    description: q.description,
    marks: `won_${q.id}`,
  })),
];

// ── Conditions ──────────────────────────────────────────────────────────────────────────────

const is = (name: string, value: unknown): Condition => ({ field: `var.${name}`, operator: "equals", value });
const atLeast = (name: string, value: number): Condition => ({ field: `var.${name}`, operator: "greater_or_equal", value });

/** Health below the current maximum, one arm per reachable maximum. */
const BELOW_MAX: Condition = {
  any: MAXIMA.map((m) => ({ all: [is("max_hp", m), { field: "var.hp", operator: "less_than", value: m }] })),
};

/** Arms that bring health back to the current maximum after a heal overshoots it. */
function capArms(goto: string): BranchArm[] {
  return MAXIMA.map((m) => ({
    when: { all: [is("max_hp", m), { field: "var.hp", operator: "greater_than", value: m }] },
    effects: [{ op: "set", var: "hp", value: m }],
    goto,
  }));
}

/** One arm per level: enough experience spends `level × 65` and raises the level. */
const LEVEL_ARMS: BranchArm[] = Array.from({ length: MAX_LEVEL - 1 }, (_, i) => {
  const level = i + 1;
  return {
    when: { all: [is("level", level), atLeast("xp", level * XP_PER_LEVEL)] },
    effects: [
      { op: "decrement", var: "xp", by: level * XP_PER_LEVEL },
      { op: "increment", var: "level", by: 1 },
      { op: "increment", var: "max_hp", by: HP_PER_LEVEL },
      { op: "increment", var: "hp", by: HEAL_ON_LEVEL },
    ],
    goto: "award-cap",
  };
});

/**
 * The game's road locks, in its order: the keep needs the three moon seals until the King has
 * fallen; the coast needs the King's fall; the beacon needs the lamp glass and the wick, from Brine
 * Kiln and Whitecap Ossuary. A choice has one refusal text, so the beacon's is its own: the game
 * would name the coast road first, but the beacon's only roads are from the coast, which a knight
 * stands on only after the King's fall.
 */
function roadLock(to: string): { requirements: Condition; text: string } | undefined {
  const fallen = is("boss_defeated", true);
  if (to === "gate") {
    return { requirements: { any: [{ all: LAIRS.map((l) => is(`cleared_${l.id}`, true)) }, fallen] }, text: "Find the three moon seals in the lairs first." };
  }
  if (to === "beacon") {
    return {
      requirements: { all: [fallen, is("cleared_kiln", true), is("cleared_ossuary", true)] },
      text: "Recover the lamp glass at Brine Kiln and the wick at Whitecap Ossuary.",
    };
  }
  if (location(to).coast === true) return { requirements: fallen, text: "The coast road opens after the Hollow King falls." };
  return undefined;
}

/** Where a journey stands when no encounter is pending: the node of its location. */
const LOCATION_ARMS: BranchArm[] = LOCATIONS.filter((l) => l.id !== "town").map((l) => ({ when: is("location", l.id), goto: l.id }));
const LOCATION_FALLBACK = { goto: "town" };

/** The wave a pending encounter is owed. */
const PENDING_ARMS: BranchArm[] = ENCOUNTERS.map((e) => ({ when: is("pending_encounter", e.id), goto: `${e.id}-wave` }));

// ── Choices ─────────────────────────────────────────────────────────────────────────────────

function travel(nodeId: string, to: string): ChoiceSource {
  const lock = roadLock(to);
  const arrives = to === "town" ? "town" : `${to}-arrive`;
  return {
    id: `travel-${to}`,
    label: authored(nodeId, `travel-${to}`, `Travel to ${location(to).name}`),
    ...(lock === undefined
      ? {}
      : { requirements: lock.requirements, requirementFail: authored(nodeId, `travel-${to}.fail`, lock.text) }),
    effects: [
      { op: "set", var: "location", value: to },
      { op: "set", var: "visited_" + to, value: true },
      { op: "increment", var: "journey_turn", by: 1 },
    ],
    goto: arrives,
  };
}

/** A heal's effects on the journey's own health, which away from a wave is the knight's. */
function healEffects(row: ItemRow): Consequence[] {
  return [
    { op: "decrement", var: `item_${row.id}`, by: 1 },
    row.heal === "full" ? { op: "copy", var: "hp", from: "max_hp" } : { op: "increment", var: "hp", by: row.heal ?? 0 },
  ];
}

/**
 * A draught or elixir outside a wave: the engine's own health is the knight's, so one at full
 * health is refused, as the game refuses it.
 */
function useItem(nodeId: string, row: ItemRow): ChoiceSource {
  return {
    id: `use-${row.id}`,
    label: authored(nodeId, `use-${row.id}`, `Drink a ${row.name.toLowerCase()}`),
    requirements: { all: [{ field: `var.item_${row.id}`, operator: "greater_than", value: 0 }, BELOW_MAX] },
    requirementFail: authored(nodeId, `use-${row.id}.fail`, `You need a ${row.name.toLowerCase()}, and wounds for it to close.`),
    effects: healEffects(row),
    goto: "heal-cap",
  };
}

/**
 * A draught or elixir during a wave (S188). The host reports the arena's current health as `hp`;
 * the journey takes it, and `wave-<item>` heals from it only below the maximum, so one drunk at
 * full health is kept. Only an empty satchel refuses it.
 */
function waveItem(nodeId: string, row: ItemRow): ChoiceSource {
  return {
    id: `use-${row.id}`,
    label: authored(nodeId, `use-${row.id}`, `Drink a ${row.name.toLowerCase()}`),
    params: { hp: { type: "int", min: 1, max: { var: "max_hp" } } },
    requirements: { field: `var.item_${row.id}`, operator: "greater_than", value: 0 },
    requirementFail: authored(nodeId, `use-${row.id}.fail`, `You have no ${row.name.toLowerCase()} left.`),
    effects: [{ op: "set_param", var: "hp", param: "hp" }],
    goto: `wave-${row.id}`,
  };
}

/** Offered during a wave and always refused there: the encounter must finish first. */
function travelWhilePending(nodeId: string, to: string): ChoiceSource {
  return {
    id: `travel-${to}`,
    label: authored(nodeId, `travel-${to}`, `Travel to ${location(to).name}`),
    requirements: is("pending_encounter", "none"),
    requirementFail: authored(nodeId, `travel-${to}.fail`, "Finish the current encounter first."),
    goto: to === "town" ? "town" : `${to}-arrive`,
  };
}

function abandon(nodeId: string): ChoiceSource {
  return { id: "abandon", label: authored(nodeId, "abandon", "Break off and face the wave again"), goto: nodeId };
}

/** Equipment the knight carries and is not wearing; charms are carried, never equipped. */
function equip(nodeId: string, row: ItemRow): ChoiceSource {
  const slot = row.slot === "weapon" ? "weapon" : "armor";
  return {
    id: `equip-${row.id}`,
    label: authored(nodeId, `equip-${row.id}`, `Equip the ${row.name}`),
    showWhen: { all: [is(`item_${row.id}`, 1), { not: is(slot, row.id) }] },
    effects: [{ op: "set", var: slot, value: row.id }],
    goto: nodeId === "start" ? "town" : nodeId,
  };
}

/** The smith sells what has a price; a weapon, armor or charm only to a knight without one. */
function buy(nodeId: string, row: ItemRow): ChoiceSource {
  const consumable = row.slot === "consumable";
  return {
    id: `buy-${row.id}`,
    label: authored(nodeId, `buy-${row.id}`, `Buy the ${row.name} (${row.price} gold)`),
    ...(consumable ? {} : { showWhen: is(`item_${row.id}`, 0) }),
    requirements: atLeast("gold", row.price),
    requirementFail: authored(nodeId, `buy-${row.id}.fail`, "You cannot afford it."),
    effects: [
      { op: "decrement", var: "gold", by: row.price },
      consumable ? { op: "increment", var: `item_${row.id}`, by: 1 } : { op: "set", var: `item_${row.id}`, value: 1 },
    ],
    goto: "town",
  };
}

function rest(nodeId: string): ChoiceSource {
  return {
    id: "rest",
    label: authored(nodeId, "rest", "Rest by the fire"),
    effects: [
      { op: "copy", var: "hp", from: "max_hp" },
      { op: "increment", var: "journey_turn", by: 2 },
    ],
    goto: "town",
  };
}

/**
 * One search of a cleared place, in the game's order: gold less the cost, the spent draught, the
 * item (a consumable always, anything else once), the heal, then experience.
 */
function explore(nodeId: string, at: LocationRow, index: 0 | 1, row: DiscoveryChoiceRow): ChoiceSource {
  const costs: Condition[] = [
    ...(row.cost === undefined ? [] : [atLeast("gold", row.cost)]),
    ...(row.potionCost === undefined ? [] : [{ field: "var.item_potion", operator: "greater_than" as const, value: 0 }]),
  ];
  const net = (row.gold ?? 0) - (row.cost ?? 0);
  const found = row.item === undefined ? undefined : item(row.item);
  const effects: Consequence[] = [
    ...(net === 0 ? [] : [{ op: "increment" as const, var: "gold", by: net }]),
    ...(row.potionCost === undefined ? [] : [{ op: "decrement" as const, var: "item_potion", by: 1 }]),
    ...(found === undefined
      ? []
      : [
          found.slot === "consumable"
            ? ({ op: "increment", var: `item_${found.id}`, by: 1 } as const)
            : ({ op: "set", var: `item_${found.id}`, value: 1 } as const),
        ]),
    ...(row.heal === undefined ? [] : [{ op: "increment" as const, var: "hp", by: row.heal }]),
    ...(row.xp === undefined ? [] : [{ op: "increment" as const, var: "xp", by: row.xp }]),
    { op: "set", var: `discovery_${at.id}`, value: String(index) },
  ];
  const cleared: Condition[] = at.waves > 0 ? [is(`cleared_${at.id}`, true)] : [];
  return {
    id: `explore-${index}`,
    label: authored(nodeId, `explore-${index}`, row.label),
    showWhen: { all: [is(`discovery_${at.id}`, "none"), ...cleared] },
    ...(costs.length === 0
      ? {}
      : {
          requirements: costs.length === 1 ? costs[0]! : { all: costs },
          requirementFail: authored(nodeId, `explore-${index}.fail`, "You cannot pay this offering."),
        }),
    effects,
    goto: row.xp !== undefined ? "award-cap" : row.heal !== undefined ? "heal-cap" : at.id,
  };
}

/** A secret is known on the Old Road, or once its place is searched, and after what it requires. */
function beginSecret(nodeId: string, q: SecretRow): ChoiceSource {
  const known: Condition[] = q.location === "road" ? [] : [{ not: is(`discovery_${q.location}`, "none") }];
  const requires: Condition[] = q.requires === undefined ? [] : [is(`won_${q.requires}`, true)];
  return {
    id: `begin-${q.id}`,
    label: authored(nodeId, `begin-${q.id}`, `Seek ${q.name}`),
    showWhen: { all: [is(`cleared_${q.location}`, true), ...known, ...requires, is(`won_${q.id}`, false)] },
    effects: [
      { op: "set", var: "pending_encounter", value: q.id },
      { op: "set", var: "pending_wave", value: 0 },
      { op: "increment", var: "journey_turn", by: 1 },
    ],
    goto: `${q.id}-wave`,
  };
}

/** Everything a knight standing at a place, with no encounter pending, may do there. */
function locationChoices(nodeId: string, at: LocationRow): ChoiceSource[] {
  const discovery = DISCOVERIES[at.id];
  return [
    ...at.links.map((to) => travel(nodeId, to)),
    ...CONSUMABLES.map((row) => useItem(nodeId, row)),
    ...EQUIPMENT.map((row) => equip(nodeId, row)),
    ...(discovery === undefined ? [] : [explore(nodeId, at, 0, discovery[0]), explore(nodeId, at, 1, discovery[1])]),
    ...SECRETS.filter((q) => q.location === at.id).map((q) => beginSecret(nodeId, q)),
    ...(at.type === "town" ? [rest(nodeId), ...ITEMS.filter((row) => row.price > 0).map((row) => buy(nodeId, row))] : []),
  ];
}

// ── Awaits ──────────────────────────────────────────────────────────────────────────────────

function waveAwait(goto: string): ResultAwait {
  return {
    result: "wave",
    values: { hp: { type: "int", min: 0, max: { var: "max_hp" } } },
    effects: [{ op: "set_param", var: "hp", param: "hp" }],
    goto,
  };
}

/**
 * The ceiling on an imported count the journey's variables leave unbounded above — gold,
 * experience, draughts, elixirs and the journey turn. S178 requires every reported integer
 * bounded; the whole journey, the coast included, pays about 1,250 gold and 1,650 experience, so
 * a save past this is not a save of this journey.
 */
export const IMPORT_COUNT_CEILING = 9_999;

/** The variables an import does not report: maximum health follows from the level. */
const DERIVED_ON_IMPORT = new Set(["max_hp"]);

/** One declared value per imported variable, each with the variable's own ids or bounds. */
function importValues(variables: StoryGraphCampaignSource["variables"]): ParamDecls {
  const values: ParamDecls = {};
  for (const [name, decl] of Object.entries(variables)) {
    if (DERIVED_ON_IMPORT.has(name)) continue;
    if (decl.type === "bool") values[name] = { type: "bool" };
    else if (decl.type === "enum") values[name] = { type: "enum", values: [...(decl.values ?? [])] };
    else values[name] = { type: "int", min: decl.min ?? 0, max: decl.max ?? IMPORT_COUNT_CEILING };
  }
  return values;
}

function importAwait(variables: StoryGraphCampaignSource["variables"]): ResultAwait {
  const values = importValues(variables);
  return {
    result: "import",
    values,
    effects: Object.keys(values).map((name) => ({ op: "set_param" as const, var: name, param: name })),
    goto: "import-max",
  };
}

/** One arm per level: maximum health is the game's curve, 110 + 14 per level past the first. */
const IMPORT_MAX_ARMS: BranchArm[] = MAXIMA.map((m, j) => ({
  when: is("level", j + 1),
  effects: [{ op: "set", var: "max_hp", value: m }],
  goto: "import-cap",
}));

// ── Variables ───────────────────────────────────────────────────────────────────────────────

const visible = (id: string, text: string) => ({ visible: true, label: authored("var", id, text) });

const variables: StoryGraphCampaignSource["variables"] = {
  location: { type: "enum", values: LOCATIONS.map((l) => l.id), initial: "town", ...visible("location", "Location") },
  ...Object.fromEntries(LOCATIONS.map((l) => [`visited_${l.id}`, { type: "bool", initial: l.id === "town" }])),
  pending_encounter: { type: "enum", values: ["none", ...ENCOUNTERS.map((e) => e.id)], initial: "none" },
  pending_wave: { type: "int", initial: 0, min: 0, max: Math.max(...ENCOUNTERS.map((e) => e.waves)) - 1 },
  hp: { type: "int", initial: BASE_MAX_HP, min: 0, max: TOP_HP, ...visible("hp", "Health") },
  max_hp: { type: "int", initial: BASE_MAX_HP, min: BASE_MAX_HP, max: TOP_HP, ...visible("max_hp", "Maximum health") },
  level: { type: "int", initial: 1, min: 1, max: MAX_LEVEL, ...visible("level", "Level") },
  xp: { type: "int", initial: 0, min: 0, ...visible("xp", "Experience") },
  gold: { type: "int", initial: 25, min: 0, ...visible("gold", "Gold") },
  ...Object.fromEntries(
    ITEMS.map((row) => {
      const initial = row.id === "potion" ? 2 : row.id === "sword" || row.id === "leather" ? 1 : 0;
      const decl =
        row.slot === "consumable"
          ? { type: "int", initial, min: 0 }
          : { type: "int", initial, min: 0, max: 1 };
      return [`item_${row.id}`, { ...decl, ...visible(`item_${row.id}`, row.name) }];
    }),
  ),
  weapon: { type: "enum", values: ITEMS.filter((i) => i.slot === "weapon").map((i) => i.id), initial: "sword", ...visible("weapon", "Weapon") },
  armor: { type: "enum", values: ITEMS.filter((i) => i.slot === "armor").map((i) => i.id), initial: "leather", ...visible("armor", "Armor") },
  ...Object.fromEntries(CLEARABLE.map((l) => [`cleared_${l.id}`, { type: "bool", initial: false, ...visible(`cleared_${l.id}`, `${l.name} cleared`) }])),
  ...Object.fromEntries(SECRETS.map((q) => [`won_${q.id}`, { type: "bool", initial: false, ...visible(`won_${q.id}`, `${q.name} laid to rest`) }])),
  boss_defeated: { type: "bool", initial: false, ...visible("boss_defeated", "The Hollow King defeated") },
  ...Object.fromEntries(
    Object.keys(DISCOVERIES).map((id) => [
      `discovery_${id}`,
      { type: "enum", values: ["none", "0", "1"], initial: "none", ...visible(`discovery_${id}`, `${location(id).name} searched`) },
    ]),
  ),
  journey_turn: { type: "int", initial: 0, min: 0 },
} as StoryGraphCampaignSource["variables"];

// ── Nodes ───────────────────────────────────────────────────────────────────────────────────

const TOWN_TEXT = "Briarhaven. A fire, a bed, and the western road beyond the gate.";

function locationNode(at: LocationRow): NodeSource {
  return {
    kind: "choice",
    text: authored(at.id, "text", at.type === "town" ? TOWN_TEXT : `${at.name}. The March remembers your victory here.`),
    choices: locationChoices(at.id, at),
  };
}

/** Arriving: an uncleared place with waves owes its first wave; the spring heals once. */
function arriveNode(at: LocationRow): NodeSource {
  if (at.id === "spring") {
    return {
      kind: "branch",
      text: authored("spring-arrive", "text", at.name),
      branches: [
        {
          when: is("cleared_spring", false),
          effects: [
            { op: "copy", var: "hp", from: "max_hp" },
            { op: "increment", var: "item_potion", by: 2 },
            { op: "set", var: "cleared_spring", value: true },
            { op: "increment", var: "xp", by: at.xp },
          ],
          goto: "award-level",
        },
      ],
      otherwise: { goto: "spring" },
    };
  }
  return {
    kind: "branch",
    text: authored(`${at.id}-arrive`, "text", at.name),
    branches: [
      {
        when: is(`cleared_${at.id}`, false),
        effects: [
          { op: "set", var: "pending_encounter", value: at.id },
          { op: "set", var: "pending_wave", value: 0 },
        ],
        goto: `${at.id}-wave`,
      },
    ],
    otherwise: { goto: at.id },
  };
}

function waveNode(e: Encounter): NodeSource {
  const id = `${e.id}-wave`;
  return {
    kind: "choice",
    text: authored(id, "text", `${e.name}. ${e.description}`),
    choices: [abandon(id), ...CONSUMABLES.map((row) => waveItem(id, row)), ...e.at.links.map((to) => travelWhilePending(id, to))],
    awaits: waveAwait(`${e.id}-wave-resolved`),
  };
}

/**
 * A wave reported: zero falls; short of the last, the next wave is owed under a new ticket; the
 * last wins the encounter. The reward and the relic are claimed only if not already carried —
 * a consumable reward too, which is why an elixir won with one in the satchel is not added.
 */
function resolvedNode(e: Encounter): NodeSource {
  const id = `${e.id}-wave-resolved`;
  const relic = RELICS[e.id];
  const reward = e.reward === undefined ? undefined : item(e.reward);
  const consumableReward = reward?.slot === "consumable" ? reward : undefined;
  const effects: Consequence[] = [
    { op: "increment", var: "gold", by: e.gold },
    { op: "increment", var: "xp", by: e.xp },
    { op: "set", var: e.marks, value: true },
    ...(reward === undefined || consumableReward !== undefined ? [] : [{ op: "set" as const, var: `item_${reward.id}`, value: 1 }]),
    ...(relic === undefined ? [] : [{ op: "set" as const, var: `item_${relic}`, value: 1 }]),
    { op: "increment", var: "item_potion", by: 1 },
    { op: "set", var: "pending_encounter", value: "none" },
    { op: "set", var: "pending_wave", value: 0 },
    ...(e.at.type === "boss" && e.id === e.at.id ? [{ op: "set" as const, var: "boss_defeated", value: true }] : []),
  ];
  return {
    kind: "branch",
    text: authored(id, "text", `The fight at ${e.name} is over.`),
    branches: [
      { when: is("hp", 0), goto: "fallen" },
      ...(e.waves > 1
        ? [{ when: { field: "var.pending_wave", operator: "less_than" as const, value: e.waves - 1 }, effects: [{ op: "increment" as const, var: "pending_wave", by: 1 }], goto: `${e.id}-wave` }]
        : []),
    ],
    otherwise: { effects, goto: consumableReward === undefined ? "award-level" : `loot-${consumableReward.id}` },
  };
}

/** A consumable reward is claimed only by a knight carrying none. */
function lootNode(row: ItemRow): NodeSource {
  return {
    kind: "branch",
    text: authored(`loot-${row.id}`, "text", `A ${row.name.toLowerCase()} among the spoils.`),
    branches: [{ when: is(`item_${row.id}`, 0), effects: [{ op: "set", var: `item_${row.id}`, value: 1 }], goto: "award-level" }],
    otherwise: { goto: "award-level" },
  };
}

/** A draught or elixir drunk mid-wave: it heals only below the maximum, and the wave is owed again. */
function waveHealNode(row: ItemRow): NodeSource {
  return {
    kind: "branch",
    text: authored(`wave-${row.id}`, "text", `You reach for a ${row.name.toLowerCase()}.`),
    branches: [{ when: BELOW_MAX, effects: healEffects(row), goto: "heal-cap" }],
    otherwise: { goto: "heal-return" },
  };
}

const source: StoryGraphCampaignSource = {
  description: authored("campaign", "description", "The whole journey out of Briarhaven, past the Hollow King to the Wick Coast's beacon."),
  variables,
  startNodeId: "start",
  achievements: [
    {
      id: "king-fallen",
      name: authored("achievement-king-fallen", "name", "The Hollow King has fallen"),
      description: authored("achievement-king-fallen", "description", "The Hollow King is dead, and the coast road opens."),
      condition: is("boss_defeated", true),
      hidden: false,
    },
  ],
  nodes: {
    start: {
      kind: "choice",
      text: authored("start", "text", TOWN_TEXT),
      choices: locationChoices("start", location("town")),
      awaits: importAwait(variables),
    },
    "import-max": {
      kind: "branch",
      text: authored("import-max", "text", "The journey so far is taken up."),
      branches: IMPORT_MAX_ARMS,
      otherwise: { goto: "import-cap" },
    },
    "import-cap": {
      kind: "branch",
      text: authored("import-cap", "text", "Health settles at its maximum."),
      branches: capArms("import-resume"),
      otherwise: { goto: "import-resume" },
    },
    "import-resume": {
      kind: "branch",
      text: authored("import-resume", "text", "The journey resumes where it was saved."),
      branches: [{ when: is("hp", 0), goto: "fallen" }, { when: is("cleared_beacon", true), goto: "beacon-lit" }, ...PENDING_ARMS, ...LOCATION_ARMS],
      otherwise: LOCATION_FALLBACK,
    },
    ...Object.fromEntries(LOCATIONS.map((l) => [l.id, locationNode(l)])),
    ...Object.fromEntries(CLEARABLE.map((l) => [`${l.id}-arrive`, arriveNode(l)])),
    ...Object.fromEntries(ENCOUNTERS.map((e) => [`${e.id}-wave`, waveNode(e)])),
    ...Object.fromEntries(ENCOUNTERS.map((e) => [`${e.id}-wave-resolved`, resolvedNode(e)])),
    "loot-elixir": lootNode(item("elixir")),
    "award-level": {
      kind: "branch",
      text: authored("award-level", "text", "Experience is counted."),
      branches: LEVEL_ARMS,
      otherwise: { goto: "award-done" },
    },
    "award-cap": {
      kind: "branch",
      text: authored("award-cap", "text", "Health settles at its new maximum."),
      branches: capArms("award-level"),
      otherwise: { goto: "award-level" },
    },
    "award-done": {
      kind: "branch",
      text: authored("award-done", "text", "The road ahead."),
      branches: [{ when: is("cleared_beacon", true), goto: "beacon-lit" }, ...LOCATION_ARMS],
      otherwise: LOCATION_FALLBACK,
    },
    ...Object.fromEntries(CONSUMABLES.map((row) => [`wave-${row.id}`, waveHealNode(row)])),
    "heal-cap": {
      kind: "branch",
      text: authored("heal-cap", "text", "The wounds close."),
      branches: capArms("heal-return"),
      otherwise: { goto: "heal-return" },
    },
    "heal-return": {
      kind: "branch",
      text: authored("heal-return", "text", "Back to where you stood."),
      branches: [...PENDING_ARMS, ...LOCATION_ARMS],
      otherwise: LOCATION_FALLBACK,
    },
    fallen: {
      kind: "ending",
      text: authored("fallen", "text", "You fall in the March. The journey ends here."),
      endingId: "fallen",
      outcome: "loss",
    },
    "beacon-lit": {
      kind: "ending",
      text: authored("beacon-lit", "text", "The beacon burns. Fishing lamps answer, one by one. The Wick Coast is free."),
      endingId: "beacon-lit",
      outcome: "win",
    },
  },
};

/** The `hollow-moon` campaign, built and validated the way every shipped campaign is. */
export function buildHollowMoonCampaign(): CommandResult<BuiltCampaign> {
  const { content, authoredText } = buildStoryGraphCampaign(source);
  const campaign: Campaign = {
    id: HOLLOW_MOON_CAMPAIGN_ID,
    kindId: "story-graph",
    version: "1.3.0",
    titleKey: `${NAMESPACE}.campaign.title`,
    content,
  };
  return buildCampaign(campaign, [authored("campaign", "title", "Hollow Moon"), ...authoredText]);
}
