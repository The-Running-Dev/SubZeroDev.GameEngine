/**
 * S146 — the simulation kind checks every record under its `kindState` at the deserialize
 * boundary, not only the top level (10 §2). Driven through `Engine.deserialize` and a real
 * `SessionStore` with the real kind and a real campaign.
 *
 * Counts: 10 positive cases — the full state round-trips, a full state without `resolution`
 * (pre-W57, 10 §2's one named absence) loads, and 8 fields bounded as `integer` accept a
 * negative value — and 205 negative ones: 8 for S146.4, 32 for unions, records and absent fields,
 * and 165 for numeric bounds (10 §2: each of 71 `count` fields fractional and negative, each of
 * 23 `integer` fields fractional). Plus one store case for S146.5.
 */

import { describe, it, expect } from "vitest";
import { buildStableLifeCampaign } from "../../campaigns/stable-life.js";
import { createCountingIds } from "../../core/determinism/counting-ids.js";
import { createEngine } from "../../core/kernel/engine.js";
import type { GameState, KindRegistry } from "../../core/kernel/types.js";
import { createInMemorySessionStore } from "../../core/session/store.js";
import type { SaveRecordStore, StoredSaveRecord, StoredSessionRecord } from "../../core/session/types.js";
import { buildSaveEnvelope, serializeSaveEnvelope } from "../../core/persistence/envelope.js";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import type { ActorState } from "./actor.js";
import { simulationKind } from "./kind.js";
import type { AgentState, GoalState, NPCState, SimulationKindState } from "./state.js";

function setup() {
  const built = buildStableLifeCampaign();
  if (!built.ok || !built.value) throw new Error("expected the Stable Life campaign to build");
  const kinds = { simulation: simulationKind } as unknown as KindRegistry;
  const registry = buildValidatedContentRegistry([built.value], kinds);
  if (!registry.ok || !registry.value) throw new Error("expected the Stable Life campaign to validate");
  const engine = createEngine({ kinds, registry: registry.value, ids: createCountingIds() });
  const created = engine.createGame({ campaignId: built.value.campaign.id, seed: "s146" });
  if (!created.ok || !created.value) throw new Error("expected createGame to succeed");
  return { engine, kinds, registry: registry.value, campaignId: built.value.campaign.id, state: created.value };
}

/** `player` with one valid record of every type `ActorState` reaches, every optional field set. */
function fullActor(player: ActorState): ActorState {
  return {
    ...player,
    finances: {
      ...player.finances,
      debtCents: 1_500,
      creditScore: 640,
      accounts: [{
        id: "account:s146", kind: "credit_card", label: "Card", balanceCents: -1_500, interestRate: 1_999,
        minimumPaymentCents: 200, paymentDueWeek: 4, openedWeek: 1, closedWeek: 9,
      }],
    },
    education: {
      enrollments: [{
        courseId: "course-bookkeeping", startedWeek: 1, weeksCompleted: 2, attendedUnits: 4, studyUnits: 3,
        missedSessions: 1, tuitionPaidCents: 10_000, tuitionOutstandingCents: 5_000, retainedProgress: 42.5,
        status: "active",
      }],
      credentials: [{
        id: "course-basics-credential-3", courseId: "course-basics", awardedWeek: 3, level: "certificate",
        labelKey: "credential.basics",
      }],
      completedCourseIds: ["course-basics"],
      failedCourseIds: ["course-hard"],
    },
    career: {
      currentEmployment: {
        jobId: "job-clerk", employerId: "employer-office", startedWeek: 2, performance: 61.5, attendanceRatio: 0.9,
        warnings: 1, probationUntilWeek: 6, weeklyPayCents: 40_000, weeksAtCurrentPay: 3,
      },
      history: [{
        jobId: "job-cashier", employerId: "employer-shop", tier: "entry", startedWeek: 1, endedWeek: 2,
        endReason: "simulation.reason.quit", finalPerformance: 55,
      }],
      totalWeeksEmployed: 4,
      pendingApplications: [{ jobId: "job-analyst", submittedWeek: 3, resolvesWeek: 5, contested: true, outcome: "pending" }],
      highestTierAchieved: "skilled",
    },
    housing: { ...player.housing, overdueRentCents: 2_500, missedPayments: 1, landlordNpcId: "npc:landlord" },
    inventory: [{
      instanceId: "item:s146", definitionId: "item-bike", quantity: 1, acquiredWeek: 2, purchasePriceCents: 15_000,
      condition: 80, weeksSinceMaintenance: 2, broken: false,
    }],
    relationships: [{
      npcId: "npc:landlord", category: "transactional", affinity: -10, trust: 20, respect: 30, resentment: 5,
      knownSinceWeek: 1, lastInteractionWeek: 3, interactionCount: 2,
    }],
    projects: [{
      instanceId: "project:s146", definitionId: "project-blog", startedWeek: 2, progressUnits: 5, status: "completed",
      completedWeek: 4,
    }],
    businesses: [{
      instanceId: "business:s146", definitionId: "business-stall", startedWeek: 2, cashOnHandCents: -300,
      weeksOperated: 2, status: "closed", closedWeek: 4, closedReason: "simulation.reason.bankrupt",
    }],
    skills: { ...player.skills, bookkeeping: 12.5 },
    traits: ["trait-frugal"],
    reputation: { office: -2.5 },
    flags: { met_landlord: true },
    counters: { "simulation.reason.worked": 2 },
  };
}

function fullGoal(base: GoalState): GoalState {
  return {
    ...base,
    satisfiedThisWeek: true,
    consecutiveWeeksSatisfied: 2,
    requiredDurationWeeks: 3,
    firstSatisfiedWeek: 2,
    completedWeek: 5,
    failedWeek: 6,
    progressNotes: [{ conditionIndex: 0, satisfied: true, currentValue: 70, targetValue: { min: 60 } }],
  };
}

const npc: NPCState = {
  id: "npc:landlord",
  definitionId: "npc-landlord",
  memories: [{
    id: "memory:s146", aboutActorId: "player", eventId: "event-late-rent", week: 2, category: "rent",
    magnitude: -3, descriptionKey: "memory.late_rent", expiresAtWeek: 10,
  }],
  currentRole: "landlord",
  availability: [{
    locationId: "home",
    fromWeek: 1,
    toWeek: 52,
    condition: {
      all: [
        { field: "player.finances.cashCents", operator: "greater_than", value: 0 },
        { any: [{ field: "player.flags", operator: "has_flag", value: "met_landlord" }, { not: { field: "x", operator: "equals" } }] },
        { exists: { collection: "player.inventory", where: { field: "broken", operator: "equals", value: false } } },
        { count: { collection: "player.relationships", where: { field: "trust", operator: "less_than", value: 50 } }, operator: "greater_or_equal", value: 1 },
      ],
    },
  }],
  flags: { friendly: false },
};

/**
 * The engine's own initial state, plus one valid record of every type the state reaches — every
 * optional field set so its bound is exercised. Typed, so it cannot drift from the state types
 * silently.
 */
function full(kindState: SimulationKindState): SimulationKindState {
  const player = fullActor(kindState.player);
  const goal = fullGoal(kindState.goals[0]!);
  const agent: AgentState = {
    id: "agent:rival", strategyId: "strategy-greedy", displayNameKey: "agent.rival", actor: player, goals: [goal],
    planningDepth: 1, strategy: { greed: 0.5 }, rngSeq: 0,
  };
  return {
    ...kindState,
    calendar: { ...kindState.calendar, currentWeek: 5, season: "autumn", committedTimeUnits: 4, spentTimeUnits: 2 },
    player,
    economy: { ...kindState.economy, sectorDemand: { retail: 1.25 }, marketPrices: { bread: 250 }, publishedIndicators: ["inflation"], flags: { recession: false } },
    world: {
      ...kindState.world,
      npcs: [npc],
      jobMarket: { openings: [{ jobId: "job-analyst", contested: true, positionsAvailable: 2, postedWeek: 3, expiresAtWeek: 6 }] },
      eventCooldowns: { "event-late-rent": 2 },
      firedUniqueEvents: ["event-intro"],
      chainStates: [{ chainId: "chain-landlord", scope: "game", currentStep: 1, startedWeek: 2, active: true }],
      strangenessBase: 0.5,
      headlinePool: { remainingIds: ["headline-1"], shownThisWeek: "headline-0", cyclesCompleted: 1 },
      agents: [agent],
      flags: { festival: true },
    },
    activeEffects: [{
      id: "effect:s146", sourceId: "item-bike", sourceKind: "item",
      modifiers: [{ target: "needs.energy", operation: "add", value: 2.5, durationWeeks: 3, sourceId: "item-bike", priority: 1 }],
      appliedWeek: 2, expiresAtWeek: 5, stacking: "refresh", descriptionKey: "effect.bike", visible: true,
    }],
    activeOpportunities: [{
      id: "opportunity:s146", definitionId: "opportunity-promotion", kind: "promotion", targetId: "job-clerk",
      offeredWeek: 4, expiresAtWeek: 6, terms: { raiseCents: 5_000 },
    }],
    scheduledEvents: [{
      id: "scheduled:s146", eventId: "event-late-rent", scheduledWeek: 6, createdWeek: 4, chainId: "chain-landlord",
      chainStep: 2, payload: { amountCents: 2_500 },
    }],
    pendingEventResponses: [{
      id: "pending:s146", eventId: "event-late-rent", rolledWeek: 4, presentWeek: 5, availableChoiceIds: ["pay", "ignore"],
    }],
    goals: [goal],
    resolution: { resolution: "goals_met", goalsMet: [goal.definitionId], goalsFailed: [], resolvedAtWeek: 5 },
    plan: {
      week: 5,
      actions: [{ id: "action:s146", type: "work", actorId: "player", targetId: "job-clerk", parameters: { units: 2 } }],
    },
  };
}

type Path = readonly (string | number)[];
type Mutate = (kindState: Record<string, unknown>) => void;

/** A deserialize-ready blob of `state` with `kindState` replaced by `full(...)` mutated by `mutate`. */
function withFull(state: GameState, mutate: Mutate = () => {}): string {
  const raw = JSON.parse(JSON.stringify(state)) as { kindState: SimulationKindState };
  const kindState = JSON.parse(JSON.stringify(full(raw.kindState))) as Record<string, unknown>;
  mutate(kindState);
  return JSON.stringify({ ...raw, kindState });
}

/** Sets the value at `path` under `root`; the parent must exist. */
function set(root: Record<string, unknown>, path: Path, value: unknown): void {
  let parent: Record<string | number, unknown> = root;
  for (const key of path.slice(0, -1)) parent = parent[key] as Record<string | number, unknown>;
  parent[path[path.length - 1]!] = value;
}

/** Deletes the field at `path` under `root`. */
function remove(root: Record<string, unknown>, path: Path): void {
  let parent: Record<string | number, unknown> = root;
  for (const key of path.slice(0, -1)) parent = parent[key] as Record<string | number, unknown>;
  delete parent[path[path.length - 1]!];
}

function label(path: Path): string {
  return path.map((key) => (typeof key === "number" ? `[${key}]` : key)).join(".");
}

const REJECTED = [{ code: "invalid_state", messageKey: "core.reason.invalid_state", path: "kindState" }];

const PLAYER = ["player"] as const;
const AGENT_ACTOR = ["world", "agents", 0, "actor"] as const;

/** 10 §2: fields bounded as non-negative integers — weeks, counts, steps and time units. */
const COUNT_PATHS: readonly Path[] = [
  ["calendar", "currentWeek"], ["calendar", "totalTimeUnits"], ["calendar", "committedTimeUnits"], ["calendar", "spentTimeUnits"],
  [...PLAYER, "finances", "accounts", 0, "openedWeek"], [...PLAYER, "finances", "accounts", 0, "paymentDueWeek"],
  [...PLAYER, "finances", "accounts", 0, "closedWeek"],
  [...PLAYER, "education", "enrollments", 0, "startedWeek"], [...PLAYER, "education", "enrollments", 0, "weeksCompleted"],
  [...PLAYER, "education", "enrollments", 0, "attendedUnits"], [...PLAYER, "education", "enrollments", 0, "studyUnits"],
  [...PLAYER, "education", "enrollments", 0, "missedSessions"], [...PLAYER, "education", "credentials", 0, "awardedWeek"],
  [...PLAYER, "career", "currentEmployment", "startedWeek"], [...PLAYER, "career", "currentEmployment", "warnings"],
  [...PLAYER, "career", "currentEmployment", "weeksAtCurrentPay"], [...PLAYER, "career", "totalWeeksEmployed"],
  [...PLAYER, "career", "currentEmployment", "probationUntilWeek"],
  [...PLAYER, "career", "history", 0, "startedWeek"], [...PLAYER, "career", "history", 0, "endedWeek"],
  [...PLAYER, "career", "pendingApplications", 0, "submittedWeek"], [...PLAYER, "career", "pendingApplications", 0, "resolvesWeek"],
  [...PLAYER, "housing", "movedInWeek"], [...PLAYER, "housing", "rentDueWeek"], [...PLAYER, "housing", "missedPayments"],
  [...PLAYER, "inventory", 0, "quantity"], [...PLAYER, "inventory", 0, "acquiredWeek"], [...PLAYER, "inventory", 0, "weeksSinceMaintenance"],
  [...PLAYER, "relationships", 0, "knownSinceWeek"], [...PLAYER, "relationships", 0, "lastInteractionWeek"],
  [...PLAYER, "relationships", 0, "interactionCount"],
  [...PLAYER, "projects", 0, "startedWeek"], [...PLAYER, "projects", 0, "progressUnits"], [...PLAYER, "projects", 0, "completedWeek"],
  [...PLAYER, "businesses", 0, "startedWeek"], [...PLAYER, "businesses", 0, "weeksOperated"], [...PLAYER, "businesses", 0, "closedWeek"],
  [...PLAYER, "counters", "simulation.reason.worked"],
  ["world", "headlinePool", "cyclesCompleted"],
  ["world", "jobMarket", "openings", 0, "positionsAvailable"], ["world", "jobMarket", "openings", 0, "postedWeek"],
  ["world", "jobMarket", "openings", 0, "expiresAtWeek"],
  ["world", "chainStates", 0, "currentStep"], ["world", "chainStates", 0, "startedWeek"],
  ["world", "eventCooldowns", "event-late-rent"],
  ["world", "npcs", 0, "memories", 0, "week"], ["world", "npcs", 0, "memories", 0, "expiresAtWeek"],
  ["world", "npcs", 0, "availability", 0, "fromWeek"], ["world", "npcs", 0, "availability", 0, "toWeek"],
  ["activeEffects", 0, "modifiers", 0, "durationWeeks"], ["activeEffects", 0, "appliedWeek"], ["activeEffects", 0, "expiresAtWeek"],
  ["activeOpportunities", 0, "offeredWeek"], ["activeOpportunities", 0, "expiresAtWeek"],
  ["scheduledEvents", 0, "scheduledWeek"], ["scheduledEvents", 0, "createdWeek"], ["scheduledEvents", 0, "chainStep"],
  ["pendingEventResponses", 0, "rolledWeek"], ["pendingEventResponses", 0, "presentWeek"],
  ["goals", 0, "consecutiveWeeksSatisfied"], ["goals", 0, "requiredDurationWeeks"], ["goals", 0, "firstSatisfiedWeek"],
  ["goals", 0, "completedWeek"], ["goals", 0, "failedWeek"], ["goals", 0, "progressNotes", 0, "conditionIndex"],
  ["plan", "week"],
  ["resolution", "resolvedAtWeek"],
  // The agent's actor and goals go through the same tables as the player's; one of each proves it.
  ["world", "agents", 0, "planningDepth"], ["world", "agents", 0, "rngSeq"],
  [...AGENT_ACTOR, "housing", "rentDueWeek"], ["world", "agents", 0, "goals", 0, "consecutiveWeeksSatisfied"],
];

/** 10 §2: money (`Cents`) and rates (`BasisPoints`) are integers of either sign. */
const INTEGER_PATHS: readonly Path[] = [
  [...PLAYER, "finances", "cashCents"], [...PLAYER, "finances", "debtCents"],
  [...PLAYER, "finances", "accounts", 0, "balanceCents"], [...PLAYER, "finances", "accounts", 0, "interestRate"],
  [...PLAYER, "housing", "overdueRentCents"], [...PLAYER, "businesses", 0, "cashOnHandCents"],
  ["economy", "inflation"], ["economy", "marketPrices", "bread"],
];

/** The rest of 10 §2's money and rate fields (fractional only). */
const MORE_INTEGER_PATHS: readonly Path[] = [
  [...PLAYER, "finances", "savingsCents"], [...PLAYER, "finances", "weeklyIncomeCents"],
  [...PLAYER, "finances", "weeklyExpensesCents"], [...PLAYER, "finances", "overdueBalanceCents"],
  [...PLAYER, "finances", "accounts", 0, "minimumPaymentCents"],
  [...PLAYER, "education", "enrollments", 0, "tuitionPaidCents"], [...PLAYER, "education", "enrollments", 0, "tuitionOutstandingCents"],
  [...PLAYER, "career", "currentEmployment", "weeklyPayCents"],
  [...PLAYER, "housing", "weeklyCostCents"], [...PLAYER, "housing", "utilitiesCents"], [...PLAYER, "housing", "transportCents"],
  [...PLAYER, "housing", "depositPaidCents"], [...PLAYER, "inventory", 0, "purchasePriceCents"],
  ["economy", "unemploymentRate"], ["economy", "interestRate"],
];

describe("S146 — simulation validateState checks every record", () => {
  it("a state with a valid record of every type round-trips", () => {
    const { engine, state } = setup();
    const result = engine.deserialize(withFull(state));
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(engine.serialize(result.value!)).toBe(engine.serialize(JSON.parse(withFull(state)) as GameState));
  });

  it("S146.3: a full state persisted before `resolution` existed (W57) still loads", () => {
    const { engine, state } = setup();
    expect(engine.deserialize(withFull(state, (k) => { delete k.resolution; })).ok).toBe(true);
  });

  it.each(INTEGER_PATHS.map((path) => [label(path), path] as const))("%s accepts a negative integer", (_label, path) => {
    const { engine, state } = setup();
    const result = engine.deserialize(withFull(state, (k) => set(k, path, -3)));
    expect(result.ok).toBe(true);
  });

  const S146_4: [string, Mutate][] = [
    ["player: {}", (k) => { k.player = {}; }],
    ["economy: {}", (k) => { k.economy = {}; }],
    ["activeOpportunities: [null]", (k) => { k.activeOpportunities = [null]; }],
    ["a scheduled event with no id", (k) => remove(k, ["scheduledEvents", 0, "id"])],
    ["calendar.currentWeek: -1", (k) => set(k, ["calendar", "currentWeek"], -1)],
    ["a fractional money amount in the player's finances", (k) => set(k, [...PLAYER, "finances", "cashCents"], 100.5)],
    ["a plan action whose type is not an ActionType", (k) => set(k, ["plan", "actions", 0, "type"], "dance")],
    ["a goal whose status is not one of its union", (k) => set(k, ["goals", 0, "status"], "abandoned")],
  ];

  const SHAPES: [string, Mutate][] = [
    ["a season outside its four", (k) => set(k, ["calendar", "season"], "monsoon")],
    ["an account kind outside its five", (k) => set(k, [...PLAYER, "finances", "accounts", 0, "kind"], "crypto")],
    ["an enrollment status outside its union", (k) => set(k, [...PLAYER, "education", "enrollments", 0, "status"], "paused")],
    ["a credential level outside CredentialLevel", (k) => set(k, [...PLAYER, "education", "credentials", 0, "level"], "phd")],
    ["a highest tier outside JobTier", (k) => set(k, [...PLAYER, "career", "highestTierAchieved"], "intern")],
    ["an application outcome outside its union", (k) => set(k, [...PLAYER, "career", "pendingApplications", 0, "outcome"], "ghosted")],
    ["currentEmployment: null", (k) => set(k, [...PLAYER, "career", "currentEmployment"], null)],
    ["a housing ownership outside its union", (k) => set(k, [...PLAYER, "housing", "ownership"], "squatting")],
    ["an eviction stage outside EvictionStage", (k) => set(k, [...PLAYER, "housing", "evictionStage"], "pending")],
    ["a relationship category outside its union", (k) => set(k, [...PLAYER, "relationships", 0, "category"], "frenemy")],
    ["a project status outside its union", (k) => set(k, [...PLAYER, "projects", 0, "status"], "abandoned")],
    ["a business status outside its union", (k) => set(k, [...PLAYER, "businesses", 0, "status"], "paused")],
    ["a skill given as a string", (k) => set(k, [...PLAYER, "skills"], { bookkeeping: "high" })],
    ["a flag given as a string", (k) => set(k, [...PLAYER, "flags"], { met_landlord: "yes" })],
    ["an agent's actor: {}", (k) => set(k, AGENT_ACTOR, {})],
    ["a chain scope outside its two", (k) => set(k, ["world", "chainStates", 0, "scope"], "world")],
    ["a headline shownThisWeek that is a number", (k) => set(k, ["world", "headlinePool", "shownThisWeek"], 3)],
    ["an NPC memory with no descriptionKey", (k) => remove(k, ["world", "npcs", 0, "memories", 0, "descriptionKey"])],
    ["an availability condition with an unknown operator", (k) => set(k, ["world", "npcs", 0, "availability", 0, "condition", "all", 0, "operator"], "roughly")],
    ["an availability condition `not: {}`", (k) => set(k, ["world", "npcs", 0, "availability", 0, "condition", "all", 1, "any", 1, "not"], {})],
    ["a count condition whose value is a string", (k) => set(k, ["world", "npcs", 0, "availability", 0, "condition", "all", 3, "value"], "1")],
    ["a published indicator that is a number", (k) => set(k, ["economy", "publishedIndicators"], [1])],
    ["a modifier operation outside its union", (k) => set(k, ["activeEffects", 0, "modifiers", 0, "operation"], "divide")],
    ["an effect source kind outside its union", (k) => set(k, ["activeEffects", 0, "sourceKind"], "magic")],
    ["an effect stacking outside its two", (k) => set(k, ["activeEffects", 0, "stacking"], "replace")],
    ["an opportunity kind outside its union", (k) => set(k, ["activeOpportunities", 0, "kind"], "lottery")],
    ["a goal progress note: {}", (k) => set(k, ["goals", 0, "progressNotes"], [{}])],
    ["a resolution outside its three values", (k) => set(k, ["resolution", "resolution"], "abandoned")],
    ["plan.week given as a string", (k) => set(k, ["plan", "week"], "5")],
    ["a player with no projects", (k) => remove(k, [...PLAYER, "projects"])],
    ["a world with no chainStates", (k) => remove(k, ["world", "chainStates"])],
    ["a housing with no utilitiesCents", (k) => remove(k, [...PLAYER, "housing", "utilitiesCents"])],
  ];

  const BOUNDS: [string, Mutate][] = [
    ...COUNT_PATHS.flatMap((path): [string, Mutate][] => [
      [`${label(path)} fractional`, (k) => set(k, path, 1.5)],
      [`${label(path)} negative`, (k) => set(k, path, -1)],
    ]),
    ...[...INTEGER_PATHS, ...MORE_INTEGER_PATHS].map((path): [string, Mutate] =>
      [`${label(path)} fractional`, (k) => set(k, path, 0.5)]),
  ];

  it("the cases number what the header states", () => {
    expect(INTEGER_PATHS.length + 2).toBe(10);
    expect([S146_4.length, SHAPES.length, BOUNDS.length]).toEqual([8, 32, 165]);
    expect([COUNT_PATHS.length, INTEGER_PATHS.length + MORE_INTEGER_PATHS.length]).toEqual([71, 23]);
  });

  it.each([...S146_4, ...SHAPES, ...BOUNDS])("%s → invalid_state", (_label, mutate) => {
    const { engine, state } = setup();
    const result = engine.deserialize(withFull(state, mutate));
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(REJECTED);
  });

  it("S146.5: loadGame of a refused save, under an id the store holds, refuses and leaves that session byte-identical", async () => {
    const { engine, kinds, registry, campaignId, state } = setup();
    const sessions = new Map<string, StoredSessionRecord>();
    const saves = new Map<string, StoredSaveRecord>();
    const saveStore: SaveRecordStore = {
      async get(saveId) { return saves.get(saveId); },
      async put(record) { saves.set(record.saveId, record); },
      async listByProfile() { return [...saves.values()]; },
      async delete(saveId) { saves.delete(saveId); },
    };
    // Every session id the store mints is the same one, so loadGame lands on the held session.
    const store = createInMemorySessionStore({
      engine: createEngine({ kinds, registry, ids: createCountingIds() }),
      registry,
      recordIds: { newSessionId: () => "s146-session", newSaveId: () => "s146-save" },
      persistence: { sessions: { async get(id) { return sessions.get(id); }, async put(r) { sessions.set(r.sessionId, r); }, async delete(id) { sessions.delete(id); } }, saves: saveStore },
    });

    const { sessionId } = await store.createSession({ campaignId, seed: "s146" });
    const { saveId } = await store.saveGame(sessionId);
    expect(sessionId).toBe("s146-session");

    // The saved blob, its state replaced by one whose nested record is malformed and re-sealed
    // with a correct checksum, so only `validateState` can refuse it.
    const corrupt = JSON.parse(withFull(state, (k) => { k.activeOpportunities = [null]; })) as GameState;
    const campaign = registry.campaigns.get(campaignId)!;
    const record = saves.get(saveId)!;
    const replayCompatible = (JSON.parse(record.blob) as { replayCompatible: boolean }).replayCompatible;
    saves.set(saveId, { ...record, blob: serializeSaveEnvelope(buildSaveEnvelope({ state: corrupt, kind: simulationKind as never, campaign, replayCompatible })) });

    const before = sessions.get(sessionId)!.blob;
    const sceneBefore = await store.getScene(sessionId);
    await expect(store.loadGame(saveId)).rejects.toMatchObject({ code: "invalid_state" });
    expect(sessions.get(sessionId)!.blob).toBe(before);
    expect(engine.serialize(engine.deserialize(before).value!)).toBe(before);
    expect(await store.getScene(sessionId)).toEqual(sceneBefore);
  });
});
