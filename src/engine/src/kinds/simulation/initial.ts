/**
 * Simulation kind — `Kind.initialState` (10-simulation-kind.md §3; W52.2).
 *
 * Contract: `10-simulation-kind.md` §3.
 *
 * **Builds week one from a `ScenarioDefinition`, not from literal state blobs.** Prior units
 * (W40–W51) authored `SimulationCampaign.startingCalendar`/`startingPlayer`/`startingEconomy`/
 * `startingWorld` directly; this unit resolves `campaign.scenarioId` against
 * `campaign.scenarios` and assembles the same four state slices from it plus the supporting
 * content it references (`backgrounds`, `housing`, `locations`, `items`) — the authoring
 * surface `campaign.ts`'s own header describes.
 *
 * Assumes `campaign` already passed `Kind.validateCampaign` (`validate.ts`): every id this
 * file resolves — `scenario.startingBackgroundIds`, `startingHousingId`, `startingLocationId`,
 * `startingInventory[].definitionId` — is Tier-1-checked to exist before a game ever starts,
 * so lookups here assume success rather than re-deriving a validation error.
 *
 * **Three judgement calls the contract doesn't settle, recorded here rather than guessed at
 * silently:**
 * - `startingBackgroundIds` is a *list*; `ActorIdentity.backgroundId` is a single field.
 *   `identity.backgroundId` takes the *first* listed background — the "primary" one for
 *   display — while every listed background still contributes mechanically below.
 * - Combining multiple backgrounds has no stated merge rule. Applied in listed order:
 *   `startingAttributes` (a complete `AttributeState` per background) replaces wholesale,
 *   later background wins; `startingSkills` merges key-by-key, later wins on conflict;
 *   `startingTraits` accumulates (union); `startingCashModifierCents` sums.
 *   `startingCredentials: CredentialLevel[]` is **not** converted into `EducationState`'s
 *   `Credential[]` — a `Credential` needs an `id`, a `courseId` and a `labelKey` a background
 *   has none of, and inventing that mapping here would be exactly the kind of "narrowing
 *   upstream never made" `content.ts`'s own `Reward` callout declines to do. Deferred until a
 *   real need forces the shape, the same status `Reward.value` already carries.
 * - `HousingDefinition` has no `ownership` field; every scenario starts `"renting"`, the
 *   only ownership mode a fresh move-in can be without a purchase/mortgage action this kind
 *   doesn't have yet (`resolvers.ts`).
 * - `ActorIdentity.name`/`age` and `NeedState`'s starting values have no source in §7 either
 *   — held as fixed engine defaults (`DEFAULT_PLAYER_NAME`/`DEFAULT_PLAYER_AGE`/
 *   `DEFAULT_STARTING_NEEDS` below), the same treatment `totalTimeUnits` and the starting
 *   `EconomyState` already get. A real per-scenario source for all three is a follow-up
 *   design decision, not one this unit's `Touches` covers.
 *
 * `ScenarioDefinition.weekLimit`/`mode` are read nowhere below — `outcome.ts`'s own header
 * already defers `week_limit_reached` for the identical reason (no settled precedence, no
 * state field to compare against); `mode`'s only stated effect (`WorldState.agents` doc
 * comment, `state.ts`) is rival configuration `content.ts` §7.10 calls a real, still-open gap.
 * Both stay authored-but-unconsumed, the same deferred status those sections already record.
 *
 * `totalTimeUnits` (14) and the starting `EconomyState` indicators are fixed engine
 * defaults, not sourced from any §7 content type — no collection here declares them
 * (upstream fixes `totalTimeUnits` at the same constant, 10 §2.1's own callout).
 */

import type { Campaign } from "../../core/registry/types.js";
import type { InitialStateResult, KindContext } from "../../core/kernel/types.js";
import { simulationContent, type SimulationCampaign } from "./campaign.js";
import type {
  AgentState,
  CalendarState,
  EconomyState,
  EventChainState,
  WorldState,
  GoalState,
  LocationState,
  Modifier,
  NPCMemory,
  NPCState,
  SimulationKindState,
} from "./state.js";
import type { ActorState, InventoryItem, PlayerState } from "./actor.js";
import type { BackgroundDefinition, NPCDefinition, RivalConfig, ScenarioDefinition } from "./content.js";
import { combineModifiers, type ResolvedModifier } from "./modifiers.js";
import type { StateChange } from "../../core/kernel/reasons.js";
import type { StatusEffect } from "./state.js";
import { furthestStepsFor, resolveProfileData } from "./profile.js";

/** Upstream's fixed weekly time budget (§2.1's own callout — not campaign-authored). */
const WEEKLY_TIME_UNITS = 14;

/** `ActorIdentity.name`/`age` have no source anywhere in §7: no `ScenarioDefinition` or
 *  `BackgroundDefinition` field names a starting player name or age. Held as the same fixed
 *  engine default every campaign predating this unit hardcoded, alongside
 *  `WEEKLY_TIME_UNITS`/`STARTING_ECONOMY` above — an open gap, not a scenario-specific
 *  value, until a real content type is added to carry it. */
const DEFAULT_PLAYER_NAME = "Alex";
const DEFAULT_PLAYER_AGE = 28;

/** `NeedState`'s starting values have no §7 source either — `BackgroundDefinition` declares
 *  `startingAttributes`/`startingSkills` but no `startingNeeds`. A real per-scenario or
 *  per-background field is the honest fix (out of scope: it would change `content.ts`'s
 *  declared shape, a signature change this unit's own `Touches` doesn't cover); until then
 *  every campaign starts at the same fixed baseline every campaign already hardcoded. */
const DEFAULT_STARTING_NEEDS: PlayerState["needs"] = { health: 80, energy: 50, happiness: 60, stress: 20, satiety: 80 };

/** Fixed engine starting economy — no §7 content type supplies these yet (this file's own
 *  header). */
const STARTING_ECONOMY: EconomyState = {
  inflation: 200,
  unemploymentRate: 500,
  interestRate: 300,
  sectorDemand: {},
  marketPrices: {},
  publishedIndicators: [],
  flags: {},
};

/** §7.16 — under `traitEffects: "apply"`, each of the player's traits stands as an effect
 *  from the first week. */
function traitStatusEffects(campaign: SimulationCampaign, traits: readonly string[]): StatusEffect[] {
  if (campaign.traitEffects !== "apply") return [];
  return traits.flatMap((id) => {
    const def = campaign.traits.find((t) => t.id === id);
    if (!def || def.effects.length === 0) return [];
    return [{
      id: `trait:${id}`, sourceId: id, sourceKind: "trait" as const, modifiers: def.effects, appliedWeek: 1,
      stacking: "refresh" as const, descriptionKey: def.nameKey, visible: true,
    }];
  });
}

function traitChanges(effects: readonly StatusEffect[]): StateChange[] {
  return effects.filter((e) => e.sourceKind === "trait")
    .map((e) => ({ path: `activeEffects.${e.id}`, op: "set", value: e.sourceId, reason: "trait_applied", visible: true }));
}

function findScenario(campaign: SimulationCampaign): ScenarioDefinition {
  return campaign.scenarios.find((s) => s.id === campaign.scenarioId)!;
}

function findBackgrounds(campaign: SimulationCampaign, scenario: ScenarioDefinition): BackgroundDefinition[] {
  return scenario.startingBackgroundIds.map((id) => campaign.backgrounds.find((b) => b.id === id)!);
}

function buildCalendar(campaign: SimulationCampaign): CalendarState {
  return {
    currentWeek: 1,
    currentYear: 1,
    totalTimeUnits: campaign.weeklyTimeUnits ?? WEEKLY_TIME_UNITS,
    committedTimeUnits: 0,
    spentTimeUnits: 0,
  };
}

function startingInventory(campaign: SimulationCampaign, scenario: ScenarioDefinition): InventoryItem[] {
  return scenario.startingInventory.map((entry, index) => {
    const itemDef = campaign.items.find((i) => i.id === entry.definitionId)!;
    return {
      instanceId: `item-${index}`,
      definitionId: entry.definitionId,
      quantity: entry.quantity,
      acquiredWeek: 1,
      purchasePriceCents: itemDef.purchasePriceCents,
      condition: 100,
      weeksSinceMaintenance: 0,
      broken: false,
    };
  });
}

function buildPlayer(campaign: SimulationCampaign, scenario: ScenarioDefinition): PlayerState {
  const backgrounds = findBackgrounds(campaign, scenario);
  const housingDef = campaign.housing.find((h) => h.id === scenario.startingHousingId)!;

  const attributes = Object.assign({}, ...backgrounds.map((b) => b.startingAttributes)) as PlayerState["attributes"];
  const skills = Object.assign({}, ...backgrounds.map((b) => b.startingSkills)) as Record<string, number>;
  const traits = [...new Set(backgrounds.flatMap((b) => b.startingTraits))];
  const cashModifierCents = backgrounds.reduce((sum, b) => sum + b.startingCashModifierCents, 0);

  const inventory = startingInventory(campaign, scenario);

  return {
    identity: {
      actorId: "player",
      name: DEFAULT_PLAYER_NAME,
      age: DEFAULT_PLAYER_AGE,
      backgroundId: backgrounds[0]!.id,
    },
    currentLocationId: scenario.startingLocationId,
    finances: {
      cashCents: scenario.startingCashCents + cashModifierCents,
      savingsCents: 0,
      debtCents: 0,
      weeklyIncomeCents: 0,
      weeklyExpensesCents: 0,
      overdueBalanceCents: 0,
      accounts: [],
    },
    needs: DEFAULT_STARTING_NEEDS,
    attributes,
    education: { enrollments: [], credentials: [], completedCourseIds: [], failedCourseIds: [] },
    career: { history: [], totalWeeksEmployed: 0, pendingApplications: [], highestTierAchieved: "entry" },
    housing: {
      definitionId: housingDef.id,
      movedInWeek: 1,
      ownership: "renting",
      damage: 0,
      weeklyCostCents: housingDef.weeklyCostCents,
      utilitiesCents: housingDef.utilitiesCents ?? 0,
      transportCents: housingDef.transportCents ?? 0,
      depositPaidCents: housingDef.depositCents ?? 0,
      rentDueWeek: 1,
      overdueRentCents: 0,
      missedPayments: 0,
      evictionStage: "none",
    },
    inventory,
    relationships: [],
    projects: [],
    businesses: [],
    skills,
    traits,
    reputation: {},
    flags: {},
    counters: {},
  };
}

/** Every `Modifier` targeting the same field, combined by `modifiers.ts`'s own rule (§6.1:
 *  add/subtract summed, multiply combined into one product and rounded once) and applied
 *  directly to the field it names — a one-shot construction-time transform, not an ongoing
 *  `StatusEffect`. Only `player.needs.*`/`player.attributes.*`/`player.skills.*` are
 *  meaningful on a freshly-built actor (`validate.ts`'s own `WRITABLE_TARGET_PREFIXES`);
 *  anything else is silently a no-op rather than throwing on a validated campaign's own
 *  content. Clamped to `0–100`, this kind's declared integer range for all three (§6.2). */
function applyInitialConditions(actor: ActorState, modifiers: readonly Modifier[]): ActorState {
  if (modifiers.length === 0) return actor;

  const byTarget = new Map<string, ResolvedModifier[]>();
  for (const modifier of modifiers) {
    const list = byTarget.get(modifier.target) ?? [];
    list.push({ modifier, appliedWeek: 1 });
    byTarget.set(modifier.target, list);
  }

  let needs = actor.needs;
  let attributes = actor.attributes;
  let skills = actor.skills;

  for (const [target, resolved] of byTarget) {
    const clamp = (value: number): number => Math.min(100, Math.max(0, value));
    if (target.startsWith("player.needs.")) {
      const key = target.slice("player.needs.".length) as keyof typeof needs;
      needs = { ...needs, [key]: clamp(combineModifiers(needs[key], resolved)) };
    } else if (target.startsWith("player.attributes.")) {
      const key = target.slice("player.attributes.".length) as keyof typeof attributes;
      attributes = { ...attributes, [key]: clamp(combineModifiers(attributes[key], resolved)) };
    } else if (target.startsWith("player.skills.")) {
      const key = target.slice("player.skills.".length);
      skills = { ...skills, [key]: clamp(combineModifiers(skills[key] ?? 0, resolved)) };
    }
  }

  return { ...actor, needs, attributes, skills };
}

/** One `AgentState` per `RivalConfig`, in array order (§7.10, W101 — deterministic content
 *  order, not a runtime sort). A rival's starting `ActorState` is its own background —
 *  `RivalConfig.startingBackgroundId`, the same `BackgroundDefinition` mechanism the player's
 *  own `startingBackgroundIds` uses — with `initialConditions` applied on top.
 *  `DifficultyDefinition.rivalStartingAdvantages` stays unconsumed: no mechanism anywhere in
 *  this tree lets a campaign or player select a `DifficultyDefinition` yet, and wiring that
 *  selection is a different unit's `Touches`, not this one's (recorded in the slice's own
 *  plan/PR). A rival starts at the scenario's own location and housing — nothing in §7.8
 *  gives a rival its own, and `ActorState.housing` is not optional. */
function buildRivalActor(campaign: SimulationCampaign, scenario: ScenarioDefinition, rival: RivalConfig): ActorState {
  const background = campaign.backgrounds.find((b) => b.id === rival.startingBackgroundId)!;
  const housingDef = campaign.housing.find((h) => h.id === scenario.startingHousingId)!;

  const base: ActorState = {
    identity: {
      actorId: rival.agentId,
      name: rival.agentId,
      age: DEFAULT_PLAYER_AGE,
      backgroundId: background.id,
    },
    currentLocationId: scenario.startingLocationId,
    finances: {
      cashCents: background.startingCashModifierCents,
      savingsCents: 0,
      debtCents: 0,
      weeklyIncomeCents: 0,
      weeklyExpensesCents: 0,
      overdueBalanceCents: 0,
      accounts: [],
    },
    needs: DEFAULT_STARTING_NEEDS,
    attributes: background.startingAttributes,
    education: { enrollments: [], credentials: [], completedCourseIds: [], failedCourseIds: [] },
    career: { history: [], totalWeeksEmployed: 0, pendingApplications: [], highestTierAchieved: "entry" },
    housing: {
      definitionId: housingDef.id,
      movedInWeek: 1,
      ownership: "renting",
      damage: 0,
      weeklyCostCents: housingDef.weeklyCostCents,
      utilitiesCents: housingDef.utilitiesCents ?? 0,
      transportCents: housingDef.transportCents ?? 0,
      depositPaidCents: housingDef.depositCents ?? 0,
      rentDueWeek: 1,
      overdueRentCents: 0,
      missedPayments: 0,
      evictionStage: "none",
    },
    inventory: [],
    relationships: [],
    projects: [],
    businesses: [],
    skills: background.startingSkills,
    traits: [...background.startingTraits],
    reputation: {},
    flags: {},
    counters: {},
  };

  return applyInitialConditions(base, rival.initialConditions ?? []);
}

/** The most actions a rival plans in a week when its config names none. */
const DEFAULT_PLANNING_DEPTH = 14;

/** §7.18 — a rival that lives the whole week starts where the player does: the scenario's
 *  cash and possessions, its background's traits, and only the advantage the difficulty
 *  declares. */
function buildFullRival(campaign: SimulationCampaign, scenario: ScenarioDefinition, rival: RivalConfig): AgentState {
  const base = buildRivalActor(campaign, scenario, rival);
  const advantages = campaign.difficulties.find((d) => d.id === campaign.difficultyId)?.rivalStartingAdvantages ?? [];
  const actor = applyInitialConditions({
    ...base,
    finances: { ...base.finances, cashCents: scenario.startingCashCents + base.finances.cashCents },
    inventory: startingInventory(campaign, scenario),
  }, advantages);
  return {
    id: rival.agentId,
    strategyId: rival.strategyId,
    displayNameKey: rival.displayNameKey,
    actor,
    goals: startingGoals(campaign, scenario),
    planningDepth: rival.planningDepth ?? DEFAULT_PLANNING_DEPTH,
    strategy: {},
    rngSeq: 0,
    life: {
      committedTimeUnits: 0,
      spentTimeUnits: 0,
      activeEffects: [...(campaign.startingEffects ?? []), ...traitStatusEffects(campaign, actor.traits)],
      activeOpportunities: [],
      scheduledEvents: [],
      pendingEventResponses: [],
      openings: [],
      eventCooldowns: {},
      firedUniqueEvents: [],
      chainStates: [],
      strangenessBase: 0,
      resolution: null,
    },
  };
}

function buildAgents(campaign: SimulationCampaign, scenario: ScenarioDefinition): AgentState[] {
  if (campaign.rivalRules === "full") return (scenario.rivals ?? []).map((rival) => buildFullRival(campaign, scenario, rival));
  return (scenario.rivals ?? []).map((rival) => ({
    id: rival.agentId,
    strategyId: rival.strategyId,
    displayNameKey: rival.displayNameKey,
    actor: buildRivalActor(campaign, scenario, rival),
    goals: [],
    planningDepth: 0,
    strategy: {},
    rngSeq: 0,
  }));
}

/**
 * `"profile"`-scoped chains only (§2.2) — a `"game"`-scoped chain is never seeded, and
 * `world.chainStates` starts empty of those exactly as it always has; the `events`
 * end-of-week system creates one the first time it fires. A `"profile"`-scoped chain's
 * `currentStep` seeds from the matching `SimulationProfileChainRecord.furthestStep`, or `0`
 * when the profile (or campaign) has none; `startedWeek: 0`; `active: false` until its next
 * step fires, the same as an unseeded chain.
 */
function seedProfileChains(campaign: SimulationCampaign, campaignId: string, profileData: unknown): EventChainState[] {
  const furthestSteps = furthestStepsFor(resolveProfileData(profileData), campaignId);
  return (campaign.eventChains ?? [])
    .filter((chain) => chain.scope === "profile")
    .map((chain) => ({
      chainId: chain.id,
      scope: "profile" as const,
      currentStep: furthestSteps.get(chain.id) ?? 0,
      startedWeek: 0,
      active: false,
    }));
}

/** `NPCDefinition.startingMemories` → `NPCState.memories`, copied once at creation (W110;
 *  20-contract.md §7.7, `90-decisions.md`'s 2026-09-07 W105.4 entry). Author-supplied
 *  `NPCMemory.id`s are preserved verbatim and in authored order — never minted from an
 *  `IdSource`, the same convention every other content id in this kind already follows.
 *  Absent or empty `startingMemories` produces `[]`, today's behaviour, so no existing
 *  campaign is affected. Returns a fresh array each call — a `NPCState` this seeds never
 *  shares its `memories` array with the definition's own `startingMemories`, so removing or
 *  expiring one during play cannot reach back and mutate the authored content. */
export function seedNPCMemories(definition: NPCDefinition): NPCMemory[] {
  return definition.startingMemories ? [...definition.startingMemories] : [];
}

/** One `NPCState` per `NPCDefinition`, in content order, at game creation (W114; §7.7,
 *  `90-decisions.md` 2026-09-15; issue #425). Every definition the campaign declares, not
 *  only those a scenario names — §7.8 gives a scenario no NPC list to scope by. `id` is the
 *  definition's own id: §7.1 addresses `world.npcs.<id>` by natural key, and there is one
 *  state per definition, so nothing is minted from an `IdSource`. `currentRole` starts at
 *  `defaultRole`, `availability` is a fresh copy of the authored rules (the same no-sharing
 *  rule `seedNPCMemories` follows), and `flags` starts empty. `initialRelationship` is not
 *  copied: it seeds an actor's `RelationshipState` (§6.11), never the NPC's own state. */
function seedNPCs(campaign: SimulationCampaign): NPCState[] {
  return campaign.npcs.map((definition) => ({
    id: definition.id,
    definitionId: definition.id,
    memories: seedNPCMemories(definition),
    currentRole: definition.defaultRole,
    availability: [...definition.availability],
    flags: {},
  }));
}

/** The active scenario's starting location is the only location discovered and accessible at
 *  game creation (issue #425). Additional authored locations remain absent until a separate
 *  discovery or unlock lifecycle adds them. A fresh object is created for every game so
 *  runtime state never aliases campaign content. */
function seedStartingLocation(scenario: ScenarioDefinition): LocationState[] {
  return [{ definitionId: scenario.startingLocationId, discovered: true, accessible: true }];
}

function buildWorld(campaign: SimulationCampaign, scenario: ScenarioDefinition, campaignId: string, profileData: unknown): WorldState {
  return {
    npcs: seedNPCs(campaign),
    locations: seedStartingLocation(scenario),
    jobMarket: { openings: [] },
    eventCooldowns: {},
    firedUniqueEvents: [],
    chainStates: seedProfileChains(campaign, campaignId, profileData),
    strangenessBase: 0,
    headlinePool: { remainingIds: [], cyclesCompleted: 0 },
    agents: buildAgents(campaign, scenario),
    flags: {},
  };
}

/** One `GoalState` per `GoalDefinition` the *active scenario* declares via its own
 *  `goalIds` (§7.8) — not every `GoalDefinition` the campaign declares. A campaign's goals
 *  are scenario-scoped: §14's Tier 2 `unreachable_content` check already treats a
 *  `GoalDefinition` no scenario's `goalIds` names as unreachable, which only holds if a
 *  scenario never seeds another scenario's goals into a game it doesn't own. The
 *  `goals`/`failure` end-of-week systems (`endOfWeek.ts`) are what moves a goal off this
 *  starting state, never `initialState` itself. */
function startingGoals(campaign: SimulationCampaign, scenario: ScenarioDefinition): GoalState[] {
  return scenario.goalIds
    .map((id) => campaign.goals.find((g) => g.id === id)!)
    .map((goal) => ({
      definitionId: goal.id,
      status: "active",
      satisfiedThisWeek: false,
      consecutiveWeeksSatisfied: 0,
      progressNotes: [],
    }));
}

/**
 * `ctx` is unused below — nothing here emits an event or draws randomness (week one gets no
 * start-of-week pass; §3's own callout is explicit that it hasn't run yet) — but is declared
 * to match `Kind.initialState`'s signature exactly, the same as every other kind's own
 * `initialState`. `profileData` (§7.1) is the resolved, already-migrated cross-game slice;
 * absent for an anonymous session or a campaign declaring no `"profile"`-scoped chains.
 */
export function initialState(campaign: Campaign, _ctx?: KindContext, profileData?: unknown): InitialStateResult<SimulationKindState> {
  const content = simulationContent(campaign.content);
  const scenario = findScenario(content);
  const calendar = buildCalendar(content);

  const player = buildPlayer(content, scenario);
  const state: SimulationKindState = {
    calendar,
    player,
    economy: STARTING_ECONOMY,
    world: buildWorld(content, scenario, campaign.id, profileData),

    activeEffects: [...(content.startingEffects ?? []), ...traitStatusEffects(content, player.traits)],
    activeOpportunities: [],
    scheduledEvents: [],
    pendingEventResponses: [],

    goals: startingGoals(content, scenario),
    // §12 — a game starts live. Only `end_week`'s `goals`/`failure`/`week_limit` systems
    // ever write this, and only once (`endOfWeek.ts`).
    resolution: null,
    plan: { week: calendar.currentWeek, actions: [] },
  };

  return { state, status: "active", changes: traitChanges(state.activeEffects), messages: [] };
}
