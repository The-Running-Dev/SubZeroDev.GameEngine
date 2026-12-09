/**
 * S181 — Hollow Moon's first route as an engine-owned `story-graph` campaign.
 *
 * Briarhaven, the Old Road, the Hanged Tollkeeper and the Debt-Fang reward, with every id and
 * number the game uses on that route: the locations, the `toll` secret, the items, the relic,
 * gold, experience, health and the level curve (`level × 65` experience per level, +14 maximum
 * health and +30 health on each). The rest of the map is not in this campaign; defeating the
 * Tollkeeper ends the pilot at `debt-fang`.
 *
 * The application runs the arena. A pending wave is an awaiting node whose result `wave`
 * declares `hp` from 0 to the current maximum health; only the host's `reportResult` supplies
 * it (S184). The engine decides what the report means: zero ends the journey at `fallen`, any
 * other value wins the encounter and applies its gold, experience, levels, items and a potion
 * in the commit that accepts it.
 *
 * What a state cannot compare to a constant is spelled out per value. Conditions compare a
 * variable with a constant only, so "health below maximum" and "health above maximum" are one
 * arm per reachable maximum (110 + 14 per level, levels 1–10), and a level-up is one arm per
 * level. Ten levels is a bound, not a game rule: the whole map awards about 1,190 experience and
 * level 10 needs 2,925, so the route never reaches it.
 *
 * Every re-entry to an awaiting node issues a new ticket (S184): abandoning the wave does so on
 * purpose, and so does drinking a potion mid-encounter, which leaves and re-enters the node.
 *
 * S188 — mid-encounter, the health that matters is the arena's, which only the host holds. The
 * wave's draught takes it as the parameter `hp`, from 1 to the current maximum, and heals from it.
 * A requirement cannot read a parameter, so a draught at full health is not refused there: it is
 * accepted, drinks nothing and keeps the draught, and the wave is owed under a new ticket. The
 * journey's place, equipment, items and cleared encounters are visible, so a host draws them from
 * the projection rather than from `kindState`.
 * The route never draws the random stream: the game's one roll on it, a purse on a first visit
 * to a location with no encounter, is unreachable here.
 *
 * S182 — a journey the game saved before the engine owned it is imported, not replayed. A new
 * session starts at `start`, which offers what Briarhaven offers and awaits the result `import`:
 * the host reads the game's save and reports its values, bounded and limited to the route's ids.
 * Maximum health is not reported; it follows from the level, as the game's own curve sets it, and
 * health above it is brought down to it. The first player action leaves `start`, after which an
 * import is `no_pending_result`; a session that never imports plays exactly as it did before,
 * except that every wave's ticket is one higher, the import having taken ticket 1. The game's own
 * `rngSeed` is not imported: the engine's stream starts from the session seed.
 */

import type { AuthoredText, BuiltCampaign, Campaign } from "../core/registry/types.js";
import type { CommandResult } from "../core/kernel/reasons.js";
import type { Condition } from "../core/condition/types.js";
import type { BranchArm, ResultAwait } from "../kinds/story-graph/nodes.js";
import type { ParamDecls } from "../kinds/story-graph/params.js";
import type { PortableCatalog } from "../portable/format.js";
import { buildCampaign } from "../core/registry/build.js";
import { buildStoryGraphCampaign, type ChoiceSource, type StoryGraphCampaignSource } from "../kinds/story-graph/source.js";

export const HOLLOW_MOON_CAMPAIGN_ID = "hollow-moon";

/**
 * The catalog entry the packed file carries (S183). Hidden: the campaign is a host's to run, and
 * a client that cannot report a wave would stop at the first one.
 */
export const hollowMoonCatalog: PortableCatalog = {
  title: "Hollow Moon: The Old Road",
  description: "Hollow Moon's first route, Briarhaven to the Debt-Fang. The host fights each wave; the engine keeps the journey.",
  duration: "One route",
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
const POTION_HEAL = 45;

/** Every maximum health the route's levels can produce: 110, 124, … 236. */
const MAXIMA = Array.from({ length: MAX_LEVEL }, (_, j) => BASE_MAX_HP + HP_PER_LEVEL * j);

const is = (name: string, value: unknown): Condition => ({ field: `var.${name}`, operator: "equals", value });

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
    when: { all: [is("level", level), { field: "var.xp", operator: "greater_or_equal", value: level * XP_PER_LEVEL }] },
    effects: [
      { op: "decrement", var: "xp", by: level * XP_PER_LEVEL },
      { op: "increment", var: "level", by: 1 },
      { op: "increment", var: "max_hp", by: HP_PER_LEVEL },
      { op: "increment", var: "hp", by: HEAL_ON_LEVEL },
    ],
    goto: "award-cap",
  };
});

function travelRoad(nodeId: string): ChoiceSource {
  return {
    id: "travel-road",
    label: authored(nodeId, "travel-road", "Take the Old Road"),
    effects: [
      { op: "set", var: "location", value: "road" },
      { op: "set", var: "visited_road", value: true },
      { op: "increment", var: "journey_turn", by: 1 },
    ],
    goto: "road-arrive",
  };
}

/**
 * The draught outside a wave: the engine's own health is the knight's, so a draught at full
 * health is refused, as the game refuses it.
 */
function usePotion(nodeId: string): ChoiceSource {
  return {
    id: "use-potion",
    label: authored(nodeId, "use-potion", "Drink a red draught"),
    requirements: { all: [{ field: "var.item_potion", operator: "greater_than", value: 0 }, BELOW_MAX] },
    requirementFail: authored(nodeId, "use-potion.fail", "You need a draught, and wounds for it to close."),
    effects: [
      { op: "decrement", var: "item_potion", by: 1 },
      { op: "increment", var: "hp", by: POTION_HEAL },
    ],
    goto: "potion-cap",
  };
}

/**
 * The draught during a wave (S188). The host reports the arena's current health as `hp`; the
 * journey takes it, and `wave-potion` heals from it only below the maximum, so a draught at full
 * health is kept. Only an empty satchel refuses it.
 */
function wavePotion(nodeId: string): ChoiceSource {
  return {
    id: "use-potion",
    label: authored(nodeId, "use-potion", "Drink a red draught"),
    params: { hp: { type: "int", min: 1, max: { var: "max_hp" } } },
    requirements: { field: "var.item_potion", operator: "greater_than", value: 0 },
    requirementFail: authored(nodeId, "use-potion.fail", "You have no draught left."),
    effects: [{ op: "set_param", var: "hp", param: "hp" }],
    goto: "wave-potion",
  };
}

/** Offered during a wave and always refused there: the encounter must finish first. */
function travelWhilePending(nodeId: string): ChoiceSource {
  return {
    id: "travel-town",
    label: authored(nodeId, "travel-town", "Go back to Briarhaven"),
    requirements: is("pending_encounter", "none"),
    requirementFail: authored(nodeId, "travel-town.fail", "The encounter is not finished."),
    goto: "town",
  };
}

function abandon(nodeId: string): ChoiceSource {
  return { id: "abandon", label: authored(nodeId, "abandon", "Break off and face the wave again"), goto: nodeId };
}

function waveAwait(goto: string): ResultAwait {
  return {
    result: "wave",
    values: { hp: { type: "int", min: 0, max: { var: "max_hp" } } },
    effects: [{ op: "set_param", var: "hp", param: "hp" }],
    goto,
  };
}

/**
 * The ceiling on an imported count the route's variables leave unbounded above — gold,
 * experience, draughts and the journey turn. S178 requires every reported integer bounded; the
 * whole route pays 50 gold and 54 experience, so a save past this is not a first-route save.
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

const variables: StoryGraphCampaignSource["variables"] = {
  location: { type: "enum", values: ["town", "road"], initial: "town", visible: true, label: authored("var", "location", "Location") },
  visited_town: { type: "bool", initial: true },
  visited_road: { type: "bool", initial: false },
  pending_encounter: { type: "enum", values: ["none", "road", "toll"], initial: "none" },
  pending_wave: { type: "int", initial: 0, min: 0, max: 0 },
  hp: { type: "int", initial: BASE_MAX_HP, min: 0, max: MAXIMA[MAXIMA.length - 1]!, visible: true, label: authored("var", "hp", "Health") },
  max_hp: {
    type: "int",
    initial: BASE_MAX_HP,
    min: BASE_MAX_HP,
    max: MAXIMA[MAXIMA.length - 1]!,
    visible: true,
    label: authored("var", "max_hp", "Maximum health"),
  },
  level: { type: "int", initial: 1, min: 1, max: MAX_LEVEL, visible: true, label: authored("var", "level", "Level") },
  xp: { type: "int", initial: 0, min: 0, visible: true, label: authored("var", "xp", "Experience") },
  gold: { type: "int", initial: 25, min: 0, visible: true, label: authored("var", "gold", "Gold") },
  item_sword: { type: "int", initial: 1, min: 0, max: 1, visible: true, label: authored("var", "item_sword", "Sword") },
  item_leather: { type: "int", initial: 1, min: 0, max: 1, visible: true, label: authored("var", "item_leather", "Leather armor") },
  item_potion: { type: "int", initial: 2, min: 0, visible: true, label: authored("var", "item_potion", "Red draughts") },
  item_arming: { type: "int", initial: 0, min: 0, max: 1, visible: true, label: authored("var", "item_arming", "Arming sword") },
  item_debtfang: { type: "int", initial: 0, min: 0, max: 1, visible: true, label: authored("var", "item_debtfang", "Debt-Fang") },
  weapon: { type: "enum", values: ["sword", "arming", "debtfang"], initial: "sword", visible: true, label: authored("var", "weapon", "Weapon") },
  armor: { type: "enum", values: ["leather"], initial: "leather", visible: true, label: authored("var", "armor", "Armor") },
  cleared_road: { type: "bool", initial: false, visible: true, label: authored("var", "cleared_road", "Old Road cleared") },
  won_toll: { type: "bool", initial: false, visible: true, label: authored("var", "won_toll", "Tollkeeper defeated") },
  journey_turn: { type: "int", initial: 0, min: 0 },
};

const source: StoryGraphCampaignSource = {
  description: authored("campaign", "description", "The first road out of Briarhaven, as far as the Hanged Tollkeeper."),
  variables,
  startNodeId: "start",
  achievements: [],
  nodes: {
    start: {
      kind: "choice",
      text: authored("start", "text", "Briarhaven. A fire, a bed, and the western road beyond the gate."),
      choices: [travelRoad("start"), usePotion("start")],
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
      branches: [
        { when: is("hp", 0), goto: "fallen" },
        { when: is("won_toll", true), goto: "debt-fang" },
        { when: is("pending_encounter", "road"), goto: "road-wave" },
        { when: is("pending_encounter", "toll"), goto: "toll-wave" },
        { when: is("location", "town"), goto: "town" },
      ],
      otherwise: { goto: "road" },
    },
    town: {
      kind: "choice",
      text: authored("town", "text", "Briarhaven. A fire, a bed, and the western road beyond the gate."),
      choices: [travelRoad("town"), usePotion("town")],
    },
    "road-arrive": {
      kind: "branch",
      text: authored("road-arrive", "text", "The Old Road."),
      branches: [
        {
          when: is("cleared_road", false),
          effects: [
            { op: "set", var: "pending_encounter", value: "road" },
            { op: "set", var: "pending_wave", value: 0 },
          ],
          goto: "road-wave",
        },
      ],
      otherwise: { goto: "road" },
    },
    "road-wave": {
      kind: "choice",
      text: authored("road-wave", "text", "A raider holds the Old Road. The fight is yours to finish."),
      choices: [abandon("road-wave"), wavePotion("road-wave"), travelWhilePending("road-wave")],
      awaits: waveAwait("road-wave-resolved"),
    },
    "road-wave-resolved": {
      kind: "branch",
      text: authored("road-wave-resolved", "text", "The fight on the Old Road is over."),
      branches: [{ when: is("hp", 0), goto: "fallen" }],
      otherwise: {
        effects: [
          { op: "increment", var: "gold", by: 22 },
          { op: "increment", var: "xp", by: 24 },
          { op: "set", var: "cleared_road", value: true },
          { op: "increment", var: "item_potion", by: 1 },
          { op: "set", var: "pending_encounter", value: "none" },
        ],
        goto: "award-level",
      },
    },
    road: {
      kind: "choice",
      text: authored("road", "text", "The Old Road is quiet. A chain hangs into the empty tollhouse."),
      choices: [
        {
          id: "travel-town",
          label: authored("road", "travel-town", "Go back to Briarhaven"),
          effects: [
            { op: "set", var: "location", value: "town" },
            { op: "increment", var: "journey_turn", by: 1 },
          ],
          goto: "town",
        },
        usePotion("road"),
        {
          id: "begin-toll",
          label: authored("road", "begin-toll", "Descend into the tollhouse"),
          showWhen: { all: [is("cleared_road", true), is("won_toll", false)] },
          effects: [
            { op: "set", var: "pending_encounter", value: "toll" },
            { op: "set", var: "pending_wave", value: 0 },
            { op: "increment", var: "journey_turn", by: 1 },
          ],
          goto: "toll-wave",
        },
      ],
    },
    "toll-wave": {
      kind: "choice",
      text: authored("toll-wave", "text", "The Hanged Tollkeeper stands in the tollhouse door."),
      choices: [abandon("toll-wave"), wavePotion("toll-wave"), travelWhilePending("toll-wave")],
      awaits: waveAwait("toll-wave-resolved"),
    },
    "toll-wave-resolved": {
      kind: "branch",
      text: authored("toll-wave-resolved", "text", "The fight in the tollhouse is over."),
      branches: [{ when: is("hp", 0), goto: "fallen" }],
      otherwise: {
        effects: [
          { op: "increment", var: "gold", by: 28 },
          { op: "increment", var: "xp", by: 30 },
          { op: "set", var: "won_toll", value: true },
          { op: "set", var: "item_arming", value: 1 },
          { op: "set", var: "item_debtfang", value: 1 },
          { op: "increment", var: "item_potion", by: 1 },
          { op: "set", var: "pending_encounter", value: "none" },
        ],
        goto: "award-level",
      },
    },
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
      branches: [{ when: is("won_toll", true), goto: "debt-fang" }],
      otherwise: { goto: "road" },
    },
    "wave-potion": {
      kind: "branch",
      text: authored("wave-potion", "text", "You reach for a draught."),
      branches: [
        {
          when: BELOW_MAX,
          effects: [
            { op: "decrement", var: "item_potion", by: 1 },
            { op: "increment", var: "hp", by: POTION_HEAL },
          ],
          goto: "potion-cap",
        },
      ],
      otherwise: { goto: "potion-return" },
    },
    "potion-cap": {
      kind: "branch",
      text: authored("potion-cap", "text", "The draught takes hold."),
      branches: capArms("potion-return"),
      otherwise: { goto: "potion-return" },
    },
    "potion-return": {
      kind: "branch",
      text: authored("potion-return", "text", "Back to where you stood."),
      branches: [
        { when: is("pending_encounter", "road"), goto: "road-wave" },
        { when: is("pending_encounter", "toll"), goto: "toll-wave" },
        { when: is("location", "town"), goto: "town" },
      ],
      otherwise: { goto: "road" },
    },
    fallen: {
      kind: "ending",
      text: authored("fallen", "text", "You fall on the Old Road. The journey ends here."),
      endingId: "fallen",
      outcome: "loss",
    },
    "debt-fang": {
      kind: "ending",
      text: authored("debt-fang", "text", "The Tollkeeper is laid to rest and the Debt-Fang is yours. The pilot ends here."),
      endingId: "debt-fang",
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
    version: "1.2.0",
    titleKey: `${NAMESPACE}.campaign.title`,
    content,
  };
  return buildCampaign(campaign, [authored("campaign", "title", "Hollow Moon: The Old Road"), ...authoredText]);
}
