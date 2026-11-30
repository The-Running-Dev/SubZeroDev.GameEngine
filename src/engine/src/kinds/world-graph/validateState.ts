/**
 * World-graph kind — `Kind.validateState` (12 §3; 04 §3, §4).
 *
 * The core checks `kindState` for presence only. This is the kind's half: every record under
 * `WorldGraphKindState`, not only the top level, through shape tables (`../shape.ts`) typed
 * against `state.ts`, so a field added to a state type and not here fails the build.
 *
 * Strings, numbers and booleans are checked by type, every string-literal union by membership,
 * `Rotation` by its four values. A number is bounded only where world-graph code relies on the
 * bound — the fields and the code are listed in 12 §3:
 *
 * - `count` (non-negative integer): ticks, tick counters, `nextEntityOrdinal`, `pathIndex`,
 *   `drawCount`, `tasksCompleted`, `map.revision`, every `WorldCounters` field, and the grid
 *   sizes `width`/`height`.
 * - `integer`: grid coordinates `x`/`y`, and the `Finances` cents fields.
 *
 * Not checked: whether an id in state resolves against the campaign. Every field has existed
 * since W46, so none may be absent.
 */

import type { ContentReference } from "./content.js";
import type {
  Alert, Building, ConstructionSite, FailureProgress, Finances, Guest, GuestIntent, Incident, Loan,
  ObjectiveProgress, PathCell, Position, Queue, Scenery, Staff, StaffTask, TerrainCell,
  WorldCounters, WorldGraphKindState, WorldMap, WorldResolution, Zone,
} from "./state.js";
import {
  array, boolean, count, integer, literal, nullable, number, object, record, string, variants,
  type Check,
} from "../shape.js";

const tick = count;
const rotation = literal(0, 90, 180, 270);

const position: Check<Position> = object<Position>({ x: integer, y: integer });

const terrainCell = object<TerrainCell>({ x: integer, y: integer, terrainId: string });

const pathCell = object<PathCell>({ from: position, to: position, edgeCost: number, allowed: boolean });

const zone = object<Zone>({
  id: string,
  nameKey: string,
  cells: array(position),
  serviceRadius: number,
  maxOccupancy: nullable(number),
});

const scenery = object<Scenery>({
  id: string,
  definitionId: string,
  x: integer,
  y: integer,
  width: count,
  height: count,
  rotation,
});

const worldMap = object<WorldMap>({
  width: count,
  height: count,
  revision: count,
  terrain: array(terrainCell),
  paths: array(pathCell),
  zones: array(zone),
  spawnPoints: array(position),
  exits: array(position),
  scenery: array(scenery),
});

const queue = object<Queue>({ id: string, guestIds: array(string), serviceStartedAtTick: nullable(tick) });

const building = object<Building>({
  id: string,
  definitionId: string,
  x: integer,
  y: integer,
  width: count,
  height: count,
  rotation,
  status: literal("open", "closed", "broken"),
  buildStartTick: tick,
  wear: number,
  cleanliness: number,
  queue,
  pricesCents: record(number),
  inventory: record(nullable(number)),
});

const constructionSite = object<ConstructionSite>({
  id: string,
  definitionId: string,
  x: integer,
  y: integer,
  width: count,
  height: count,
  rotation,
  startedAtTick: tick,
  workRemaining: number,
  completedBuildingId: string,
  completedQueueId: string,
});

const guestIntent = variants<GuestIntent>({
  seek_service: {
    kind: literal("seek_service"),
    buildingId: string,
    productId: nullable(string),
    selectedAtTick: tick,
  },
  leave: {
    kind: literal("leave"),
    exit: position,
    reason: literal(
      "stay_complete", "unaffordable", "unreachable", "dissatisfied",
      "unsafe", "critical_need", "ejected", "scenario",
    ),
    selectedAtTick: tick,
  },
  wait: { kind: literal("wait"), untilTick: tick, selectedAtTick: tick },
});

const guest = object<Guest>({
  id: string,
  archetypeId: string,
  lifecycle: literal("arriving", "seeking", "queued", "served", "departed", "removed"),
  tickEntered: tick,
  stayDurationTicks: count,
  x: integer,
  y: integer,
  path: array(position),
  pathIndex: count,
  drawCount: count,
  cashCents: number,
  intent: guestIntent,
  needs: record(number),
  conditions: record(number),
  opinions: record(number),
  preferences: record(number),
  satisfaction: number,
  patienceCapacityTicks: count,
  patienceRemainingTicks: count,
  lastServedTick: nullable(tick),
  spentTicks: count,
});

const staffTask = object<StaffTask>({
  id: string,
  type: literal("service", "clean", "restock", "build"),
  status: literal("assigned", "in_progress", "completed", "cancelled"),
  guestId: nullable(string),
  queueId: nullable(string),
  buildingId: nullable(string),
  constructionSiteId: nullable(string),
  incidentId: nullable(string),
  targetProductId: nullable(string),
  startedAtTick: tick,
  endedAtTick: nullable(tick),
  priority: number,
  effortRemaining: nullable(number),
});

const staff = object<Staff>({
  id: string,
  roleId: string,
  x: integer,
  y: integer,
  status: literal("idle", "to_work", "working", "off_duty"),
  path: array(position),
  pathIndex: count,
  moveProgressTicks: count,
  assignedBuildingId: nullable(string),
  assignedZoneId: nullable(string),
  drawCount: count,
  task: nullable(staffTask),
  tasksCompleted: count,
});

const loan = object<Loan>({
  id: string,
  principalCents: number,
  balanceCents: number,
  interestBasisPoints: number,
  accruedInterestCents: number,
  status: literal("active", "defaulted", "repaid"),
  startedAtTick: tick,
  durationTicks: number,
  nextPaymentTick: nullable(tick),
});

const finances = object<Finances>({
  cashCents: integer,
  revenueTodayCents: integer,
  expensesTodayCents: integer,
  revenueTotalCents: integer,
  expensesTotalCents: integer,
  loan: nullable(loan),
});

const incident = object<Incident>({
  id: string,
  definitionId: string,
  buildingId: nullable(string),
  guestId: nullable(string),
  zoneId: nullable(string),
  position: nullable(position),
  amount: number,
  startedAtTick: tick,
  expiresAtTick: nullable(tick),
  resolvedAtTick: nullable(tick),
});

const objectiveProgress = object<ObjectiveProgress>({
  id: string,
  state: literal("active", "met", "failed"),
  value: number,
  target: number,
  satisfiedSinceTick: nullable(tick),
  updatedAtTick: tick,
});

const failureProgress = object<FailureProgress>({
  id: string,
  state: literal("active", "triggered"),
  satisfiedSinceTick: nullable(tick),
  updatedAtTick: tick,
});

const alert = object<Alert>({
  id: string,
  type: literal("incident_active", "building_broken", "scenario_resolved"),
  semanticKey: string,
  severity: literal("info", "warning", "critical"),
  titleKey: string,
  messageKey: string,
  entityId: nullable(string),
  issuedAtTick: tick,
  dismissedAtTick: nullable(tick),
  clearedAtTick: nullable(tick),
});

const worldResolution = object<WorldResolution>({
  resolution: literal("objectives_met", "failed"),
  objectiveIds: array(string),
  failureId: nullable(string),
  resolvedAtTick: tick,
});

const worldCounters = object<WorldCounters>({
  guestsEntered: count,
  guestsDeparted: count,
  guestsDissatisfied: count,
  servicesCompleted: count,
  buildingsCompleted: count,
  incidentsRaised: count,
  litterCreated: count,
  litterCleaned: count,
});

const contentReference = variants<ContentReference>({
  map: { kind: literal("map"), id: string },
  terrain: { kind: literal("terrain"), id: string },
  scenery: { kind: literal("scenery"), id: string },
  need: { kind: literal("need"), id: string },
  guest_condition: { kind: literal("guest_condition"), id: string },
  opinion: { kind: literal("opinion"), id: string },
  preference: { kind: literal("preference"), id: string },
  product: { kind: literal("product"), id: string },
  building: { kind: literal("building"), id: string },
  guest_archetype: { kind: literal("guest_archetype"), id: string },
  staff_role: { kind: literal("staff_role"), id: string },
  incident: { kind: literal("incident"), id: string },
  objective: { kind: literal("objective"), id: string },
  failure: { kind: literal("failure"), id: string },
  policy: { kind: literal("policy"), id: string },
  scenario: { kind: literal("scenario"), id: string },
});

const worldGraphKindState = object<WorldGraphKindState>({
  tick,
  map: worldMap,
  finances,
  buildings: array(building),
  constructionSites: array(constructionSite),
  guests: array(guest),
  staff: array(staff),
  incidents: array(incident),
  objectives: array(objectiveProgress),
  failures: array(failureProgress),
  alerts: array(alert),
  resolution: nullable(worldResolution),
  counters: worldCounters,
  unlockedContent: array(contentReference),
  activePolicyIds: array(string),
  unlockedAchievementIds: array(string),
  nextEntityOrdinal: count,
});

export function validateWorldGraphState(kindState: unknown): boolean {
  return worldGraphKindState(kindState);
}
