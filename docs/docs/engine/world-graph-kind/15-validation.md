---
title: '15. Validation'
sidebar_label: '15. Validation'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 15. Validation

`Kind.validateCampaign(campaign, strings)` (04 §3) is where all of this is implemented. It
runs at registry construction, before the registry is frozen, and it is pure and total —
no simulation, no search, no I/O.

Validation paths address source/runtime fields exactly as written in §14: catalog array
index, then nested field (for example `buildings[0].entrances[1].x`). A validator may add
details, but it may not replace a precise path with an unstructured message.

**Tier 1 — load-time hard failure:**

- The root narrows to `WorldGraphCampaign`; `ticksPerDay` and `maxTicksPerAction` are positive
  integers; `startScenarioId` resolves.
- Every authored id the kind reads is non-empty and contains no `.`. Definition ids are
  unique within their catalog; map-local zone ids are unique within their map. Tags and
  referenced-id lists contain no duplicates.
- Every `RuntimeDefinitionText` key resolves in the registry string table. At the source
  boundary, duplicate `AuthoredText.key` values must carry byte-identical text; a conflict
  is a hard builder error before kind validation.
- Every foreign key resolves in its declared namespace: maps → terrain; scenarios → map,
  placements, unlocks, policies, objectives, failures, and guest pool; buildings → terrain,
  products, roles, incidents, zones, and adjacency targets; archetypes → meter catalogs;
  conditions/effects/metrics → their typed target catalogs.
- Every number is an integer and within its documented range. Ranges are ordered; curve
  inputs are unique and strictly increasing; price defaults lie inside their bands; stock
  capacity contains finite initial stock; costs/capacities/weights are non-negative or
  positive exactly where §14 says.
- Map dimensions are positive; every coordinate is in bounds; terrain overrides are unique;
  every spawn and exit is walkable; zone cells are non-empty and unique; explicit edges have
  in-bounds endpoints and no duplicate directed `(from, to)` pair. Every traversable
  `edgeCost + destination.moveCost` is positive, and worst-case simple path cost is safe.
- Footprints are positive; rotations are unique and supported; every building has an
  entrance exactly one orthogonal cell outside one unrotated edge; placement rules have
  non-empty target ids and valid distance bounds.
- Scenario placements reference real definitions, fit the selected map after rotation,
  satisfy terrain/zone rules, do not overlap, and leave each building with at least one
  walkable approach cell. Building placements are checked by the same pure geometry used by
  `build`, never a scenario-only approximation.
- Building service product ids are unique; each runtime building's price/inventory key sets
  equal its definition's product-id set. A non-product service may have an empty product
  list; any other empty list or
  unresolved staff requirement is invalid. Task priorities are integers;
  `resolverTaskPriority` is null iff `resolverTaskType` is null.
- An archetype declares unique meter entries, every initial range fits its meter definition,
  and runtime guest records have exactly those keys. Urgency and price-resistance curves
  have non-negative outputs; penalty/threshold/fallback fields satisfy §14; the derived
  worst-case utility score is safe. A staff role has one positive work rate for every
  supported task and no extra rate.
- `WorldCondition`/`WorldEffect` discriminators and payloads match. `all`/`any` are non-empty;
  expression depth is at most 32; finance metrics select numeric fields; inventory metrics
  name a product; aggregate and selector references resolve. Context selectors occur only
  where that context exists—for example, `current_incident_building` and
  `resolve_incident.incidents: "current"` in an incident occurrence's effects. No arbitrary
  state path exists to validate or execute.
- Objectives/failures have positive duration; non-null objective progress metrics can be
  compared to their targets, and progress effects target only null-metric objectives;
  incident ranges, cooldowns, weights, roll scope/chance, target modes, task
  kinds, and policy costs satisfy their declared domains.
- A scenario's time limit is null or positive and `timeLimitFailureId` is null iff the limit
  is null; otherwise it resolves within that scenario's `failureIds`. Its guest pool is
  non-empty with unique archetypes and positive weights, and definition limits are unique
  and non-negative. Scheduled due ticks are non-negative, effects are non-empty, and
  `resolutionPrecedence` is recognized.

**Tier 2 — load-time warning:**

- A scenario already resolves at tick 0, or declares no objectives (a legal sandbox).
- A map region is disconnected from every spawn/exit, or a placed building has no reachable
  spawn even though a geometric approach cell exists.
- A definition is unreachable from every scenario through starting content, unlock effects,
  incident effects, objective/failure effects, or another reachable definition.
- A building service has no guest need/opinion demand; a staff role has no task source; an
  incident has neither expiry, resolution condition, nor supported resolver task.
- An achievement or policy condition references a counter/meter no reachable effect or
  system can change.

> **The draft's "Tier 3 simulation findings" is not validation.** Dominant buildings,
> infinite-money loops, queue deadlock and unavoidable bankruptcy are **content-balance**
> findings from a simulation harness, not load-time checks over a campaign. Calling them a
> validation tier would put a long-running search inside registry construction, which 04
> §10.1 requires to be pure and total. They belong to the balance harness, which is a game
> concern (§17).

### 15.1 Smallest valid Sun Trap-shaped source

This fixture is deliberately tiny and its numbers are illustrative, not recommended
balance. It proves the schema can author the flagship slice without `unknown`: one map,
thirst/toilet, price opinion, drink/toilet/waste buildings, a drink, a cleaner, litter, one
objective, and cash/cleanliness/deadline failure paths. The five omitted post-MVP catalogs
exercise the builder defaults in §14.8.

```typescript
const minimalMvpSource: WorldGraphCampaignSource = {
  startScenarioId: "beach-mvp",
  ticksPerDay: 360,
  maxTicksPerAction: 360,
  maps: [{
    id: "small-beach",
    text: {
      name: { key: "world.map.small-beach.name", text: "Small beach" },
      description: { key: "world.map.small-beach.description", text: "One quiet strip of sand." },
    },
    width: 8,
    height: 5,
    defaultTerrainId: "sand",
    terrainOverrides: [],
    topology: { kind: "orthogonal_grid" },
    zones: [],
    spawnPoints: [{ x: 0, y: 2 }],
    exits: [{ x: 7, y: 2 }],
    tags: ["mvp"],
  }],
  terrain: [{
    id: "sand",
    text: {
      name: { key: "world.terrain.sand.name", text: "Sand" },
      description: { key: "world.terrain.sand.description", text: "Walkable, buildable beach." },
    },
    walkable: true,
    buildable: true,
    moveCost: 10,
    tags: ["beach"],
  }],
  needs: [
    {
      id: "thirst",
      text: {
        name: { key: "world.need.thirst.name", text: "Thirst" },
        description: { key: "world.need.thirst.description", text: "Need for a drink." },
      },
      minimum: 0,
      maximum: 100,
      criticalBelow: 20,
      satisfiedAtOrAbove: 70,
    },
    {
      id: "toilet",
      text: {
        name: { key: "world.need.toilet.name", text: "Toilet" },
        description: { key: "world.need.toilet.description", text: "Need for facilities." },
      },
      minimum: 0,
      maximum: 100,
      criticalBelow: 20,
      satisfiedAtOrAbove: 70,
    },
  ],
  opinions: [{
    id: "price",
    text: {
      name: { key: "world.opinion.price.name", text: "Price" },
      description: { key: "world.opinion.price.description", text: "Perceived value for money." },
    },
    minimum: -100,
    maximum: 100,
    neutral: 0,
  }],
  products: [{
    id: "soft-drink",
    text: {
      name: { key: "world.product.soft-drink.name", text: "Soft drink" },
      description: { key: "world.product.soft-drink.description", text: "Cold and technically refreshing." },
    },
    unitCostCents: 100,
    price: { minimumCents: 100, maximumCents: 1000, defaultCents: 500 },
    effects: [{
      kind: "guest_meter_delta",
      meter: "need",
      definitionId: "thirst",
      delta: 25,
      guests: { kind: "current_service_guest" },
    }],
    litter: { incidentDefinitionId: "litter", unitsPerService: 1 },
    tags: ["drink"],
  }],
  buildings: [
    {
      id: "drink-stand",
      text: {
        name: { key: "world.building.drink-stand.name", text: "Drink stand" },
        description: { key: "world.building.drink-stand.description", text: "Sells one dependable drink." },
      },
      footprint: { width: 1, height: 1 },
      entrances: [{ x: -1, y: 0 }],
      allowedRotations: [0],
      constructionCostCents: 5000,
      constructionWork: 0,
      constructionTaskPriority: 0,
      operatingCostCentsPerDay: 100,
      initialWear: 100,
      initialCleanliness: 100,
      placementRules: [{ kind: "terrain", terrainIds: ["sand"] }],
      adjacencyEffects: [],
      operation: {
        kind: "service",
        products: [{
          productId: "soft-drink",
          serviceTicks: 2,
          initialUnits: null,
          capacity: null,
          restockTaskPriority: 0,
        }],
        queueMaxLength: 8,
        baseServiceTicks: 2,
        staffRequirements: [],
        staffingTaskPriority: 0,
        effects: [],
      },
      tags: ["drink"],
    },
    {
      id: "toilet-block",
      text: {
        name: { key: "world.building.toilet-block.name", text: "Toilet block" },
        description: { key: "world.building.toilet-block.description", text: "A triumph of municipal plumbing." },
      },
      footprint: { width: 1, height: 1 },
      entrances: [{ x: -1, y: 0 }],
      allowedRotations: [0],
      constructionCostCents: 4000,
      constructionWork: 0,
      constructionTaskPriority: 0,
      operatingCostCentsPerDay: 50,
      initialWear: 100,
      initialCleanliness: 100,
      placementRules: [{ kind: "terrain", terrainIds: ["sand"] }],
      adjacencyEffects: [],
      operation: {
        kind: "service",
        products: [],
        queueMaxLength: 8,
        baseServiceTicks: 2,
        staffRequirements: [],
        staffingTaskPriority: 0,
        effects: [{
          kind: "guest_meter_delta",
          meter: "need",
          definitionId: "toilet",
          delta: 25,
          guests: { kind: "current_service_guest" },
        }],
      },
      tags: ["toilet"],
    },
    {
      id: "waste-point",
      text: {
        name: { key: "world.building.waste-point.name", text: "Waste point" },
        description: { key: "world.building.waste-point.description", text: "Somewhere for the evidence." },
      },
      footprint: { width: 1, height: 1 },
      entrances: [{ x: -1, y: 0 }],
      allowedRotations: [0],
      constructionCostCents: 1000,
      constructionWork: 0,
      constructionTaskPriority: 0,
      operatingCostCentsPerDay: 0,
      initialWear: 100,
      initialCleanliness: 100,
      placementRules: [{ kind: "terrain", terrainIds: ["sand"] }],
      adjacencyEffects: [],
      operation: { kind: "waste", capacity: null, acceptedIncidentDefinitionIds: ["litter"] },
      tags: ["waste"],
    },
  ],
  guestArchetypes: [{
    id: "day-guest",
    text: {
      name: { key: "world.guest.day-guest.name", text: "Day guest" },
      description: { key: "world.guest.day-guest.description", text: "Arrives optimistic and solvent." },
    },
    cashCents: { min: 1000, max: 2000 },
    stayTicks: { min: 120, max: 240 },
    patienceTicks: { min: 20, max: 40 },
    initialSatisfaction: { min: 50, max: 50 },
    needs: [
      {
        needId: "thirst",
        initial: { min: 40, max: 70 },
        driftByCurrentValue: {
          interpolation: "step",
          points: [{ input: 0, output: -1 }, { input: 100, output: -1 }],
        },
        utilityByCurrentValue: {
          interpolation: "linear",
          points: [{ input: 0, output: 100 }, { input: 100, output: 0 }],
        },
      },
      {
        needId: "toilet",
        initial: { min: 40, max: 70 },
        driftByCurrentValue: {
          interpolation: "step",
          points: [{ input: 0, output: -1 }, { input: 100, output: -1 }],
        },
        utilityByCurrentValue: {
          interpolation: "linear",
          points: [{ input: 0, output: 100 }, { input: 100, output: 0 }],
        },
      },
    ],
    conditions: [],
    opinions: [{ definitionId: "price", initial: { min: 0, max: 0 } }],
    preferences: [],
    priceResistance: {
      interpolation: "linear",
      points: [{ input: 0, output: 0 }, { input: 1000, output: 100 }],
    },
    preferenceUtilityPerPoint: 1,
    qualityUtilityPerPoint: 1,
    attractivenessUtilityPerPoint: 1,
    travelPenaltyPerCost: 1,
    queuePenaltyPerTick: 2,
    safetyPenaltyPerPoint: 10,
    switchThresholdUtility: 10,
    fallback: { kind: "leave" },
    tags: ["mvp"],
  }],
  staffRoles: [{
    id: "cleaner",
    text: {
      name: { key: "world.staff.cleaner.name", text: "Cleaner" },
      description: { key: "world.staff.cleaner.description", text: "Restores order one incident at a time." },
    },
    hireCostCents: 1000,
    wageCentsPerDay: 500,
    moveTicksPerTile: 1,
    supportedTaskKinds: ["clean"],
    workRates: [{ taskType: "clean", effortPerTick: 1 }],
    tags: ["mvp"],
  }],
  incidents: [{
    id: "litter",
    text: {
      name: { key: "world.incident.litter.name", text: "Litter" },
      description: { key: "world.incident.litter.description", text: "A cup has completed the easy part of its journey." },
    },
    kind: "litter",
    severity: "minor",
    triggerCondition: null,
    rollScope: "world",
    rollChanceBasisPoints: 0,
    selectionWeight: 0,
    cooldownTicks: 0,
    durationTicks: null,
    resolutionCondition: null,
    resolverTaskType: "clean",
    resolverTaskPriority: 100,
    onStart: [
      {
        kind: "building_meter_delta",
        meter: "cleanliness",
        delta: -5,
        buildings: { kind: "current_incident_building" },
      },
    ],
    onResolve: [
      {
        kind: "building_meter_delta",
        meter: "cleanliness",
        delta: 5,
        buildings: { kind: "current_incident_building" },
      },
    ],
    tags: ["mvp"],
  }],
  objectives: [{
    id: "revenue-and-clean",
    text: {
      name: { key: "world.objective.revenue-and-clean.name", text: "Profitable cleanliness" },
      description: { key: "world.objective.revenue-and-clean.description", text: "Earn revenue without losing the beach." },
    },
    completion: {
      kind: "all",
      conditions: [
        { kind: "compare", metric: { kind: "finance", field: "revenueTotalCents" }, op: "gte", value: 100000 },
        {
          kind: "compare",
          metric: {
            kind: "building_metric",
            metric: "cleanliness",
            aggregate: "average",
            buildingDefinitionId: null,
            productId: null,
          },
          op: "gte",
          value: 50,
        },
      ],
    },
    progressMetric: { kind: "finance", field: "revenueTotalCents" },
    target: 100000,
    requiredDurationTicks: 1,
    onCompleted: [],
    tags: ["mvp"],
  }],
  failures: [
    {
      id: "bankrupt",
      text: {
        name: { key: "world.failure.bankrupt.name", text: "Bankrupt" },
        description: { key: "world.failure.bankrupt.description", text: "Cash fell below the emergency threshold." },
      },
      condition: { kind: "compare", metric: { kind: "finance", field: "cashCents" }, op: "lt", value: 0 },
      requiredDurationTicks: 1,
      onTriggered: [],
      tags: ["mvp"],
    },
    {
      id: "filthy-beach",
      text: {
        name: { key: "world.failure.filthy-beach.name", text: "Beach closed" },
        description: { key: "world.failure.filthy-beach.description", text: "Cleanliness remained at zero." },
      },
      condition: {
        kind: "compare",
        metric: {
          kind: "building_metric",
          metric: "cleanliness",
          aggregate: "average",
          buildingDefinitionId: null,
          productId: null,
        },
        op: "lte",
        value: 0,
      },
      requiredDurationTicks: 20,
      onTriggered: [],
      tags: ["mvp"],
    },
    {
      id: "deadline-missed",
      text: {
        name: { key: "world.failure.deadline-missed.name", text: "Deadline missed" },
        description: { key: "world.failure.deadline-missed.description", text: "Day 2 ended before the objective was met." },
      },
      condition: { kind: "compare", metric: { kind: "tick" }, op: "gte", value: 720 },
      requiredDurationTicks: 1,
      onTriggered: [],
      tags: ["mvp"],
    },
  ],
  scenarios: [{
    id: "beach-mvp",
    text: {
      name: { key: "world.scenario.beach-mvp.name", text: "Opening day" },
      description: { key: "world.scenario.beach-mvp.description", text: "Build small, serve quickly, clean afterward." },
    },
    mapId: "small-beach",
    startingCashCents: 20000,
    unlockedContent: [
      { kind: "product", id: "soft-drink" },
      { kind: "building", id: "drink-stand" },
      { kind: "building", id: "toilet-block" },
      { kind: "building", id: "waste-point" },
      { kind: "staff_role", id: "cleaner" },
    ],
    activePolicyIds: [],
    scheduledChanges: [],
    buildingPlacements: [],
    sceneryPlacements: [],
    guestSpawning: {
      everyTicks: 10,
      maxActiveGuests: 20,
      pool: [{ archetypeId: "day-guest", weight: 1 }],
    },
    objectiveIds: ["revenue-and-clean"],
    failureIds: ["bankrupt", "deadline-missed", "filthy-beach"],
    timeLimitTicks: 720,
    timeLimitFailureId: "deadline-missed",
    resolutionPrecedence: "objectives_win",
    buildingLimits: [],
    staffLimits: [{ definitionId: "cleaner", maximum: 4 }],
    tags: ["mvp"],
  }],
};
```

### 15.2 Representative invalid source

Apply these replacements together to `minimalMvpSource`; the result remains JSON-shaped but
must fail before registry freeze. The exact paths make the fixture useful as a validator
test rather than merely an example of bad prose.

```typescript
const representativeInvalidReplacements = [
  { path: "maps[0].id", value: "small.beach" },
  { path: "scenarios[0].mapId", value: "missing-map" },
  { path: "buildings[0].entrances[0]", value: { x: 0, y: 0 } },
  { path: "products[0].price.maximumCents", value: 50 },
  { path: "guestArchetypes[0].cashCents", value: { min: 2000, max: 1000 } },
  { path: "buildings[0].text.name.key", value: "world.product.soft-drink.name" },
] as const;
```

Expected Tier-1 paths and findings:

| Path | Finding |
|---|---|
| `maps[0].id` | authored id contains `.`, which makes §13 paths ambiguous |
| `scenarios[0].mapId` | unresolved `MapDefinition` reference |
| `buildings[0].entrances[0]` | entrance is inside the 1×1 footprint, not an approach cell |
| `products[0].price.maximumCents` | maximum is below minimum/default |
| `guestArchetypes[0].cashCents` | inclusive integer range is reversed |
| `buildings[0].text.name.key` | same `AuthoredText.key` as the product name, different text |

### 15.3 Resolution verification matrix for W46/W47

- One focused test per system covers mutation, no-op, comparator order, events, and changes.
- Deep canonical state equality covers `advance(a + b)` against `advance(a)` then
  `advance(b)` across departure cleanup, day reset, service/construction completion,
  incident roll, and terminal boundaries.
- Cache-on/cache-off and `recordingEmitter`/`nullEmitter` runs produce identical state;
  tick/entity events also match across batch partitions while batch diagnostics may differ.
- Canonicalized content input may be shuffled without effect; FIFO queue arrays may not,
  because their order is state.
- Canonical-path fixtures cover equal paths/parents, multiple entrances, directed edges, blocked
  footprints, unreachable goals, and map-revision invalidation.
- Queue fixtures cover simultaneous arrival, abandonment, close/reopen, rejoin, capacity,
  and save/load during service.
- Utility fixtures cover every component, every eligibility exclusion, negative totals,
  exact ties, fallback, switch threshold, rational/curve rounding, and safe-integer bounds.
- Staff fixtures cover competing staff/tasks, persisted slow movement, target removal,
  continuing service duty, cancellation, and completion order.
- Finance fixtures prove cumulative proration sums exactly at period boundaries under every
  batch partition.
- Objective/failure fixtures cover both precedence values, the exact time-limit boundary,
  progress duration, and immutable terminal identity.
- Save/load fixtures cut between every adjacent system-owned durable handoff represented in
  state: queue service, staff movement/work, incident cleanup, and terminal finalize.

---
