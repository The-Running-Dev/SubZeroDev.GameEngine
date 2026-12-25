/**
 * S145 — the world-graph kind checks every record under its `kindState` at the deserialize
 * boundary, not only the top level (12 §3). Driven through `Engine.deserialize` and a real
 * `SessionStore` with the real kind and a real campaign.
 *
 * Counts: 8 positive cases — the full state round-trips, and 7 fields bounded as `integer`
 * accept a negative value — and 149 negative ones: 7 for S145.4, 14 for unions and records, and
 * 128 for numeric bounds (12 §3: each of 53 `count` fields fractional and negative, each of 22
 * `integer` fields fractional). Plus one store case for S145.5.
 */

import { describe, it, expect } from "vitest";
import { buildWorldGraphMvpCampaign } from "../../campaigns/world-graph-mvp.js";
import { createCountingIds } from "../../core/determinism/counting-ids.js";
import { createEngine } from "../../core/kernel/engine.js";
import type { GameState, KindRegistry } from "../../core/kernel/types.js";
import { createInMemorySessionStore } from "../../core/session/store.js";
import type { SaveRecordStore, StoredSaveRecord, StoredSessionRecord } from "../../core/session/types.js";
import { buildSaveEnvelope, serializeSaveEnvelope } from "../../core/persistence/envelope.js";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import { worldGraphKind } from "./kind.js";
import type {
  Alert, Building, ConstructionSite, FailureProgress, Guest, Incident, Loan, ObjectiveProgress,
  Scenery, Staff, WorldGraphKindState, WorldResolution,
} from "./state.js";

function setup() {
  const built = buildWorldGraphMvpCampaign();
  if (!built.ok || !built.value) throw new Error("expected the world-graph MVP campaign to build");
  const kinds = { "world-graph": worldGraphKind } as unknown as KindRegistry;
  const registry = buildValidatedContentRegistry([built.value], kinds);
  if (!registry.ok || !registry.value) throw new Error("expected the world-graph MVP campaign to validate");
  const engine = createEngine({ kinds, registry: registry.value, ids: createCountingIds() });
  const created = engine.createGame({ campaignId: built.value.campaign.id, seed: "s145" });
  if (!created.ok || !created.value) throw new Error("expected createGame to succeed");
  return { engine, kinds, registry: registry.value, campaignId: built.value.campaign.id, state: created.value };
}

const scenery: Scenery = { id: "scenery:1", definitionId: "palm", x: 0, y: 0, width: 1, height: 1, rotation: 90 };

const building: Building = {
  id: "building:s145", definitionId: "kiosk", x: 1, y: 1, width: 2, height: 1, rotation: 0, status: "open",
  buildStartTick: 0, wear: 0.5, cleanliness: 1,
  queue: { id: "queue:s145", guestIds: ["guest:a"], serviceStartedAtTick: 3 },
  pricesCents: { lemonade: 150 }, inventory: { lemonade: 4, towel: null },
};

const site: ConstructionSite = {
  id: "site:s145", definitionId: "kiosk", x: 4, y: 4, width: 1, height: 1, rotation: 180, startedAtTick: 2,
  workRemaining: 2.5, completedBuildingId: "building:s145b", completedQueueId: "queue:s145b",
};

function guest(id: string, intent: Guest["intent"]): Guest {
  return {
    id, archetypeId: "tourist", lifecycle: "seeking", tickEntered: 1, stayDurationTicks: 20, x: 2, y: 3,
    path: [{ x: 2, y: 3 }, { x: 2, y: 4 }], pathIndex: 0, drawCount: 2, cashCents: 500.5, intent,
    needs: { thirst: 0.5 }, conditions: {}, opinions: { kiosk: -1 }, preferences: { quiet: 0.25 },
    satisfaction: 0.75, patienceCapacityTicks: 6, patienceRemainingTicks: 4, lastServedTick: 5, spentTicks: 3,
  };
}

const staff: Staff = {
  id: "staff:s145", roleId: "cleaner", x: 0, y: 1, status: "working", path: [{ x: 0, y: 1 }], pathIndex: 0,
  moveProgressTicks: 1, assignedBuildingId: "building:s145", assignedZoneId: null, drawCount: 1, tasksCompleted: 2,
  task: {
    id: "task:s145", type: "clean", status: "in_progress", guestId: null, queueId: null,
    buildingId: "building:s145", constructionSiteId: null, incidentId: "incident:s145", targetProductId: null,
    startedAtTick: 4, endedAtTick: 6, priority: 1.5, effortRemaining: 0.5,
  },
};

const loan: Loan = {
  id: "loan:s145", principalCents: 10_000, balanceCents: 8_000, interestBasisPoints: 250, accruedInterestCents: 12.5,
  status: "active", startedAtTick: 1, durationTicks: 100, nextPaymentTick: 10,
};

const incident: Incident = {
  id: "incident:s145", definitionId: "litter", buildingId: null, guestId: "guest:a", zoneId: null,
  position: { x: 3, y: 3 }, amount: 2, startedAtTick: 2, expiresAtTick: 9, resolvedAtTick: 8,
};

const objective: ObjectiveProgress = { id: "clean-litter", state: "active", value: 0, target: 1, satisfiedSinceTick: 2, updatedAtTick: 3 };
const failure: FailureProgress = { id: "bankrupt", state: "active", satisfiedSinceTick: 1, updatedAtTick: 3 };

const alert: Alert = {
  id: "alert:s145", type: "incident_active", semanticKey: "incident:s145", severity: "warning",
  titleKey: "world-graph.alert.title", messageKey: "world-graph.alert.message", entityId: "incident:s145",
  issuedAtTick: 2, dismissedAtTick: 3, clearedAtTick: 4,
};

const resolution: WorldResolution = { resolution: "objectives_met", objectiveIds: ["clean-litter"], failureId: null, resolvedAtTick: 7 };

/**
 * The engine's own initial state, plus one valid record of every type the state reaches — a
 * guest per intent, every nullable tick set so its bound is exercised. Typed, so it cannot
 * drift from `state.ts` silently.
 */
function full(kindState: WorldGraphKindState): WorldGraphKindState {
  return {
    ...kindState,
    tick: 7,
    map: { ...kindState.map, scenery: [...kindState.map.scenery, scenery] },
    finances: { ...kindState.finances, loan },
    buildings: [...kindState.buildings, building],
    constructionSites: [site],
    guests: [
      guest("guest:a", { kind: "seek_service", buildingId: "building:s145", productId: "lemonade", selectedAtTick: 2 }),
      guest("guest:b", { kind: "leave", exit: { x: 0, y: 0 }, reason: "stay_complete", selectedAtTick: 3 }),
      guest("guest:c", { kind: "wait", untilTick: 9, selectedAtTick: 4 }),
    ],
    staff: [staff],
    incidents: [incident],
    objectives: [objective],
    failures: [failure],
    alerts: [alert],
    resolution,
    counters: { ...kindState.counters, guestsEntered: 3 },
    unlockedContent: [{ kind: "building", id: "kiosk" }, { kind: "policy", id: "free-water" }],
    activePolicyIds: ["free-water"],
    unlockedAchievementIds: ["first-sale"],
  };
}

type Path = readonly (string | number)[];

/** A deserialize-ready blob of `state` with `kindState` replaced by `full(...)` mutated by `mutate`. */
function withFull(state: GameState, mutate: (kindState: Record<string, unknown>) => void = () => {}): string {
  const raw = JSON.parse(JSON.stringify(state)) as { kindState: WorldGraphKindState };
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

const REJECTED = [{ code: "invalid_state", messageKey: "core.reason.invalid_state", path: "kindState" }];

/** 12 §3: fields bounded as non-negative integers. */
const COUNT_PATHS: readonly Path[] = [
  ["tick"], ["nextEntityOrdinal"],
  ["map", "width"], ["map", "height"], ["map", "revision"],
  ["map", "scenery", -1, "width"], ["map", "scenery", -1, "height"],
  ["buildings", -1, "width"], ["buildings", -1, "height"], ["buildings", -1, "buildStartTick"],
  ["buildings", -1, "queue", "serviceStartedAtTick"],
  ["constructionSites", 0, "width"], ["constructionSites", 0, "height"], ["constructionSites", 0, "startedAtTick"],
  ["guests", 0, "tickEntered"], ["guests", 0, "stayDurationTicks"], ["guests", 0, "pathIndex"],
  ["guests", 0, "drawCount"], ["guests", 0, "patienceCapacityTicks"], ["guests", 0, "patienceRemainingTicks"],
  ["guests", 0, "lastServedTick"], ["guests", 0, "spentTicks"],
  ["guests", 0, "intent", "selectedAtTick"], ["guests", 1, "intent", "selectedAtTick"],
  ["guests", 2, "intent", "selectedAtTick"], ["guests", 2, "intent", "untilTick"],
  ["staff", 0, "pathIndex"], ["staff", 0, "moveProgressTicks"], ["staff", 0, "drawCount"], ["staff", 0, "tasksCompleted"],
  ["staff", 0, "task", "startedAtTick"], ["staff", 0, "task", "endedAtTick"],
  ["finances", "loan", "startedAtTick"], ["finances", "loan", "nextPaymentTick"],
  ["incidents", 0, "startedAtTick"], ["incidents", 0, "expiresAtTick"], ["incidents", 0, "resolvedAtTick"],
  ["objectives", 0, "satisfiedSinceTick"], ["objectives", 0, "updatedAtTick"],
  ["failures", 0, "satisfiedSinceTick"], ["failures", 0, "updatedAtTick"],
  ["alerts", 0, "issuedAtTick"], ["alerts", 0, "dismissedAtTick"], ["alerts", 0, "clearedAtTick"],
  ["resolution", "resolvedAtTick"],
  ["counters", "guestsEntered"], ["counters", "guestsDeparted"], ["counters", "guestsDissatisfied"],
  ["counters", "servicesCompleted"], ["counters", "buildingsCompleted"], ["counters", "incidentsRaised"],
  ["counters", "litterCreated"], ["counters", "litterCleaned"],
];

/** 12 §3: fields bounded as integers of either sign — grid coordinates and the cents ledger. */
const INTEGER_PATHS: readonly Path[] = [
  ["map", "scenery", -1, "x"], ["buildings", -1, "y"], ["constructionSites", 0, "x"], ["guests", 0, "path", 1, "y"],
  ["staff", 0, "x"], ["incidents", 0, "position", "x"], ["finances", "cashCents"],
];

/** Whole-path coverage of the grid fields `INTEGER_PATHS` samples (fractional only). */
const MORE_INTEGER_PATHS: readonly Path[] = [
  ["map", "spawnPoints", 0, "x"], ["map", "exits", 0, "y"], ["map", "terrain", 0, "x"], ["map", "scenery", -1, "y"],
  ["buildings", -1, "x"], ["constructionSites", 0, "y"], ["guests", 0, "x"], ["guests", 0, "y"],
  ["guests", 1, "intent", "exit", "x"], ["staff", 0, "y"], ["staff", 0, "path", 0, "x"],
  ["finances", "revenueTodayCents"], ["finances", "expensesTodayCents"], ["finances", "revenueTotalCents"],
  ["finances", "expensesTotalCents"],
];

/** Resolves `-1` (the record `full` appended to a list the campaign may already populate) against `kindState`. */
function resolve(kindState: Record<string, unknown>, path: Path): Path {
  const out: (string | number)[] = [];
  let node: unknown = kindState;
  for (const key of path) {
    const actual = key === -1 ? (node as unknown[]).length - 1 : key;
    out.push(actual);
    node = (node as Record<string | number, unknown>)[actual];
  }
  return out;
}

function label(path: Path): string {
  return path.map((key) => (key === -1 ? "[last]" : typeof key === "number" ? `[${key}]` : key)).join(".");
}

describe("S145 — world-graph validateState checks every record", () => {
  it("a state with a valid record of every type round-trips", () => {
    const { engine, state } = setup();
    const result = engine.deserialize(withFull(state));
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it.each(INTEGER_PATHS.map((path) => [label(path), path] as const))("%s accepts a negative integer", (_label, path) => {
    const { engine, state } = setup();
    const result = engine.deserialize(withFull(state, (k) => set(k, resolve(k, path), -3)));
    expect(result.ok).toBe(true);
  });

  const S145_4: [string, (k: Record<string, unknown>) => void][] = [
    ["guests: [null]", (k) => { k.guests = [null]; }],
    ["a building with no id", (k) => { delete (k.buildings as Record<string, unknown>[])[0]!.id; }],
    ["a guest lifecycle that is not a GuestLifecycle", (k) => set(k, ["guests", 0, "lifecycle"], "wandering")],
    ["map: {}", (k) => { k.map = {}; }],
    ["a finances field that is a string", (k) => set(k, ["finances", "cashCents"], "20.00")],
    ["a Loan with a fractional startedAtTick", (k) => set(k, ["finances", "loan", "startedAtTick"], 1.5)],
    ["a Position with x: \"1\"", (k) => set(k, ["guests", 0, "path", 0, "x"], "1")],
  ];

  const SHAPES: [string, (k: Record<string, unknown>) => void][] = [
    ["a Rotation outside its four values", (k) => set(k, resolve(k, ["buildings", -1, "rotation"]), 45)],
    ["a building status outside BuildingStatus", (k) => set(k, resolve(k, ["buildings", -1, "status"]), "open ")],
    ["a queue guestIds entry that is not a string", (k) => set(k, resolve(k, ["buildings", -1, "queue", "guestIds"]), [1])],
    ["an inventory value that is a string", (k) => set(k, resolve(k, ["buildings", -1, "inventory"]), { lemonade: "4" })],
    ["a guest intent kind that is not a GuestIntent", (k) => set(k, ["guests", 0, "intent", "kind"], "dance")],
    ["a leave intent with no exit", (k) => { delete ((k.guests as Record<string, Record<string, unknown>>[])[1]!.intent!).exit; }],
    ["a guest need given as a string", (k) => set(k, ["guests", 0, "needs"], { thirst: "high" })],
    ["a staff task type outside StaffTaskType", (k) => set(k, ["staff", 0, "task", "type"], "nap")],
    ["a loan status outside LoanStatus", (k) => set(k, ["finances", "loan", "status"], "forgiven")],
    ["an alert severity outside AlertSeverity", (k) => set(k, ["alerts", 0, "severity"], "minor")],
    ["a resolution outside its two values", (k) => set(k, ["resolution", "resolution"], "abandoned")],
    ["a ContentReference kind outside its sixteen", (k) => set(k, ["unlockedContent", 0, "kind"], "ride")],
    ["a path cell allowed as a string", (k) => set(k, ["map", "paths"], [{ from: { x: 0, y: 0 }, to: { x: 0, y: 1 }, edgeCost: 1, allowed: "yes" }])],
    ["a counters field missing", (k) => { delete (k.counters as Record<string, unknown>).litterCleaned; }],
  ];

  const BOUNDS: [string, (k: Record<string, unknown>) => void][] = [
    ...COUNT_PATHS.flatMap((path) => [
      [`${label(path)} fractional`, (k: Record<string, unknown>) => set(k, resolve(k, path), 1.5)] as [string, (k: Record<string, unknown>) => void],
      [`${label(path)} negative`, (k: Record<string, unknown>) => set(k, resolve(k, path), -1)] as [string, (k: Record<string, unknown>) => void],
    ]),
    ...[...INTEGER_PATHS, ...MORE_INTEGER_PATHS].map((path) =>
      [`${label(path)} fractional`, (k: Record<string, unknown>) => set(k, resolve(k, path), 0.5)] as [string, (k: Record<string, unknown>) => void]),
  ];

  it("the negative cases number what the header states", () => {
    expect([S145_4.length, SHAPES.length, BOUNDS.length - 2 * COUNT_PATHS.length]).toEqual([7, 14, 22]);
    expect(COUNT_PATHS.length).toBe(53);
  });

  it.each([...S145_4, ...SHAPES, ...BOUNDS])("%s → invalid_state", (_label, mutate) => {
    const { engine, state } = setup();
    const result = engine.deserialize(withFull(state, mutate));
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(REJECTED);
  });

  it("S145.5: loadGame of a refused save, under an id the store holds, refuses and leaves that session byte-identical", async () => {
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
      recordIds: { newSessionId: () => "s145-session", newSaveId: () => "s145-save" },
      persistence: { sessions: { async get(id) { return sessions.get(id); }, async put(r) { sessions.set(r.sessionId, r); }, async delete(id) { sessions.delete(id); } }, saves: saveStore },
    });

    const { sessionId } = await store.createSession({ campaignId, seed: "s145" });
    const { saveId } = await store.saveGame(sessionId);
    expect(sessionId).toBe("s145-session");

    // The saved blob, its state replaced by one whose nested record is malformed and re-sealed
    // with a correct checksum, so only `validateState` can refuse it.
    const corrupt = JSON.parse(withFull(state, (k) => { k.guests = [null]; })) as GameState;
    const campaign = registry.campaigns.get(campaignId)!;
    const record = saves.get(saveId)!;
    const replayCompatible = (JSON.parse(record.blob) as { replayCompatible: boolean }).replayCompatible;
    saves.set(saveId, { ...record, blob: serializeSaveEnvelope(buildSaveEnvelope({ state: corrupt, kind: worldGraphKind as never, campaign, replayCompatible })) });

    const before = sessions.get(sessionId)!.blob;
    const sceneBefore = await store.getScene(sessionId);
    await expect(store.loadGame(saveId)).rejects.toMatchObject({ code: "invalid_state" });
    expect(sessions.get(sessionId)!.blob).toBe(before);
    expect(engine.serialize(engine.deserialize(before).value!)).toBe(before);
    expect(await store.getScene(sessionId)).toEqual(sceneBefore);
  });
});
