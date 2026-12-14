---
title: '4. The Turn Is a Tick Batch'
sidebar_label: '4. The Turn Is a Tick Batch'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 4. The Turn Is a Tick Batch

Actions split into two groups, exactly as `simulation`'s do:

```text
build · demolish · hire_staff · fire_staff · assign_staff ·
set_price · open_building · close_building ·
dismiss_alert                                      → mutate the world, no time passes

advance_ticks { ticks }                            → run the tick pipeline `ticks` times
```

**Nine mutate without advancing time, not eight.** `dismiss_alert` is one of them: §3 makes
an alert state precisely because it persists until dismissed and dismissal is a player
action, and §6 has always listed it. An earlier revision of this split omitted it, and the
undercount spread to two other documents before it was caught.

### 4.1 One atomic tick

**The pipeline order is normative.** At the beginning of every loop iteration:

```typescript
const processingTick = state.tick;
```

Systems 1–19 read that immutable value. System 20 performs cleanup and sets
`state.tick = processingTick + 1` exactly once. No system reads the requested batch size,
`ctx.seq`, or whether a previous API call processed the preceding tick. A terminal result
does not interrupt the tick: systems 19 and 20 still run, then the outer loop stops before
starting another iteration.

Initial `tick: 0` therefore means zero completed ticks and tick 0 is next. Day `d` begins
when `floor(processingTick / ticksPerDay) === d` and
`processingTick % ticksPerDay === 0`; system 1 resets the daily accumulators before any
new-tick amount is recorded.

```text
 1  scenario             11  staff-work
 2  guest-spawn          12  construction
 3  guest-needs          13  buildings
 4  guest-service        14  cleanliness-wear
 5  queues               15  finance
 6  guest-intent         16  incidents
 7  guest-path           17  objectives
 8  guest-move           18  failure
 9  task-generate        19  alerts
10  task-assign          20  tick-finalize
```

### 4.2 Tick scratch and complete comparators

`TickScratch` is a disposable value initialized for one tick. It may carry validated
content indexes, path/distance caches keyed by `map.revision`, transient `TaskCandidate`s,
typed service/construction/finance/cleanliness deltas, and batch-change aggregation
metadata. It is never serialized, projected, or read by `outcome()`. Disabling every cache
must leave state, changes, messages, events, and outcome identical.

The following comparators are the only canonical orders systems may use:

| Domain | Complete comparator |
|---|---|
| Runtime entity | prefix lexicographic, then numeric ordinal |
| Definition | validated id, ordinal-code-unit lexicographic |
| Position | row-major `(y, x)` |
| Queue | persisted FIFO arrival position; same-tick admissions by runtime entity id |
| Utility candidate | utility descending, building entity id, product id (`null` first) |
| Task candidate | priority descending, path cost ascending, task-kind order, target entity id or position, source definition id, required role id (`null` first), slot ordinal |
| Path-search open node | accumulated cost `g` ascending, then position row-major (§9.3 — the search carries no heuristic, so there is no `f`/`h` to order by first) |
| Equal-cost path parent | predecessor position row-major |
| Scheduled effect | due tick, priority descending, source definition id, authored change index, authored effect index |

The task-kind order is `service`, `clean`, `restock`, `build`. A definition id is not an
entity id, and a coordinate has no id; “ties use entity id” is therefore not a complete
rule and is superseded by this registry.

### 4.3 System 1 — `scenario`

**Reads:** `processingTick`, the selected scenario's scheduled changes, active policies,
and their conditions. **Writes:** daily finance resets and typed effects. **Order:** reset
daily accumulators first at a day boundary; snapshot conditions against system-entry state;
then apply due changes by the scheduled-effect comparator. Finally apply active policies by
definition id, with `whileActive` effects in authored order. Effects never change another
condition snapshot in this system. **No-op:** no boundary, due change, or active-policy tick effect.
**Records:** `scenario.effect.applied`; scalar effects join the batch `StateChange`
aggregator under `scenario_effect`.

### 4.4 System 2 — `guest-spawn`

**Reads:** the scenario spawn rule, active guest count, spawn points, and archetype pool.
**Writes:** new guests, `guestsEntered`, and `nextEntityOrdinal`. **Order:** one spawn rule
per scenario; spawn points row-major and pool entries by archetype id before weighted
selection. The only RNG is `tick:${processingTick}:guest-spawn`. A successful spawn gets
the next entity id; cash, stay, patience, satisfaction, and ranged meters then draw in field
order from `agent:${guestId}:${drawCount}`, incrementing after each draw. It starts with a
`lifecycle: "arriving"` and a `wait` intent expiring now. Failed capacity/schedule checks
allocate nothing and draw
nothing. **No-op:** terminal state, non-spawn tick, or active cap reached. **Records:**
`guest.spawned`; membership change is hidden and batch-aggregated.

### 4.5 System 3 — `guest-needs`

**Reads:** active guests, meter definitions/profiles, and active typed effects. **Writes:**
meter values, `spentTicks`, satisfaction, queued patience, and a typed leave/wait intent
when a configured threshold is crossed. **Order:** guests by entity id; meter kinds in
`need`, `condition`, `opinion`, `preference` order; definition ids within each kind. Sum all
deltas for one meter, then clamp once. Queued patience decrements before system 4, never
below zero. Reaching `stayDurationTicks` selects leave with `stay_complete` unless the guest
is already in a service that completes in system 4; that completion wins, then system 5
materializes leave. An arriving guest becomes `seeking` after its first update. **No-op:**
no non-terminal guests. **Records:** trace-only
`guest.meter.changed`; no per-meter `StateChange`.

### 4.6 System 4 — `guest-service`

**Reads:** buildings, FIFO queue heads, `serviceStartedAtTick`, head intents, prices,
inventory, product/service definitions, and staff requirements. **Writes:** guest/building
cash and stock, finance totals, product effects, service/litter incidents, counters, and
guest lifecycle. **Order:** buildings by entity id. A positive-duration service started at
tick `s` completes on the first tick where
`processingTick - s >= serviceDurationTicks`; it cannot finish where it starts. At
completion revalidate the same guest, product, price, stock, and staff facts atomically. A
staff requirement counts only staff at the building with a valid `service` duty task; an
assignment alone is not labor. A
product sale subtracts price from guest cash, adds price minus unit cost to world cash,
adds price to revenue, adds unit cost to expenses, and decrements finite stock. Litter is a
durable incident occurrence at the guest position with the serving building id; its amount
increments `litterCreated` exactly once. **No-op:**
no due valid head. **Records:** `guest.served` and `incident.raised`; finance changes are
batch-aggregated, agent detail is event-only.

### 4.7 System 5 — `queues`

**Reads:** queues, guest intents/positions/patience, entrances, service eligibility, and
the pure utility evaluator from §9. **Writes:** FIFO membership, lifecycle, abandonment
intent, and `serviceStartedAtTick`. **Order:** buildings by entity id; preserve surviving
FIFO order; guests reaching one entrance in the same tick are admitted by entity id.
First remove the head completed by system 4 and every invalid member. Next abandon still-
queued guests whose patience is zero or whose best eligible alternative exceeds the current
candidate by `switchThresholdUtility`. Then admit arrivals up to capacity and start the
head clock only when the building can serve; clear an existing clock whenever its head or
service eligibility changes, so resumed service starts a full new duration. Completion on
the tick patience reaches zero wins because system 4 ran first. Admission resets
`patienceRemainingTicks` to the guest's sampled capacity. A served guest becomes `seeking`
with `wait.untilTick = processingTick` so system 6 must choose again, unless its
stay/threshold state requires leave. Abandonment uses the same immediate wait intent;
rejoining always appends. **No-op:** no queue mutation or start. **Records:**
`queue.joined`, `queue.abandoned`, `service.started`; membership detail is event-only.

### 4.8 System 6 — `guest-intent`

**Reads:** seeking guests, content, finances, buildings, queues, incidents, and canonical
path costs. **Writes:** the single `Guest.intent`; a changed destination clears the
committed path and resets its index. **Order:** guests by entity id; candidates use §9's
eligibility, component, and comparator rules. Queued and currently served guests are not
rescored. If no candidate survives, materialize the archetype's typed fallback. Any
content-declared random choice uses `agent:${guest.id}:${guest.drawCount}` and increments
the counter immediately; deterministic scoring consumes no draw. **No-op:** no guest needs
a decision. **Records:** `guest.intent.selected` with optional trace components; no audit
row.

### 4.9 System 7 — `guest-path`

**Reads:** service/leave intents, committed paths, map revision, dynamic footprints, and
definition entrances. **Writes:** `Guest.path` and `pathIndex`. **Order:** guests by id;
goals row-major; canonical replanning follows §9. A changed target has no old path to preserve. A path made
invalid by a map revision remains committed only until canonical replanning succeeds; on
failure it is cleared and the archetype fallback is materialized. **No-op:** waiting,
queued, served, already-at-goal, or still-valid path. **Records:**
`guest.path.committed` or `guest.path.failed` for an actual attempted commitment.

### 4.10 System 8 — `guest-move`

**Reads:** guest paths and lifecycle. **Writes:** position, path index, and departure
lifecycle. **Order:** guests by id. An eligible guest moves at most one directed edge per
tick; overlap is allowed in v1. Reaching a service entrance makes the guest eligible for
system 5 on the next tick—it does not enqueue here because queues already ran. Reaching an
exit under a leave intent marks `departed`, increments departure counters, and leaves
pruning to system 20. **No-op:** no movable guest. **Records:** `guest.moved` at trace and
`guest.departed` at debug; no per-edge audit row.

A guest that must leave and can reach no exit takes the map's first exit: its path fails, it
stays in place, and the commitment is retried each tick, so a route that reopens is used.

### 4.11 System 9 — `task-generate`

**Reads:** unresolved staff-resolvable incidents, finite inventory, queue demand,
construction sites, role capabilities, and path costs. **Writes:** canonical transient
`TaskCandidate`s in scratch only. A candidate has task kind, typed target, priority,
required effort (`null` for continuing service duty), path cost, source definition id,
required role id, and slot ordinal; it has no entity id. Service demand creates one
candidate for each missing `(roleId, slot)` from `StaffRequirement.count`. Priority comes
directly from the owning service operation, service
product, building definition, or incident definition—systems add no hidden weighting.
Finite effort is incident amount for clean, missing units to capacity for restock, and site
work remaining for build. `path cost` in the comparator is calculated from the currently
considered staff member; it is scratch, not candidate state shared across staff.
**Order:** generate by the task tuple with path omitted; system 10 inserts the current
staff's path cost and applies the complete comparator. **No-op:** no demand or compatible role.
**Records:** optional `task.candidate.generated` trace; no state, event at normal levels, or
`StateChange`.

### 4.12 System 10 — `task-assign`

**Reads:** staff, valid existing tasks, and scratch candidates. **Writes:** new persisted
tasks, staff paths/status, and `nextEntityOrdinal`. **Order:** preserve valid assignments;
when service demand shrinks, preserve the lowest staff ids up to each role count and cancel
the rest;
canonically replan a preserved task whose committed path was invalidated, cancelling it if
the target is now unreachable; then idle staff by id greedily take their highest compatible
candidate. Remove a candidate
after assignment. Only assignment allocates a task id. Plan the canonical staff path at
the same moment; unreachable candidates were ineligible in system 9. **No-op:** no
assignment, replan, or cancellation. **Records:** `staff.task.assigned`; hidden membership
audit only; invalid preserved work emits `staff.task.cancelled`.

### 4.13 System 11 — `staff-work`

**Reads:** assigned tasks, role work/movement rates, committed paths, and targets.
**Writes:** staff position/path/status, task effort/status, incident resolution, and typed
work deltas for systems 12–14. **Order:** staff by id. Away from target, increment
`moveProgressTicks`; when it reaches `moveTicksPerTile`, traverse one edge and reset it.
At target, subtract the role's positive `effortPerTick` once, clamped at zero. A `null`
effort is continuing service duty and remains valid while its queue demand exists. Missing
targets cancel deterministically. Cleaning first writes its incident's `resolvedAtTick`, then
applies `onResolve` effects; the occurrence is retained but no longer active during that list.
Only building-meter deltas defer to system 14; construction/restock deltas wait for their
owning systems.
**No-op:** off-duty or taskless staff. **Records:** task moved/completed/cancelled events;
no per-work-unit audit.

### 4.14 System 12 — `construction`

**Reads:** sites and builder deltas. **Writes:** remaining work, completed buildings/queues,
site removal, building counters, and `map.revision`. **Order:** sites by id; apply all
builder work, clamp once, then complete zero-effort sites in that order. Completion uses
the building and queue ids reserved when the site was created, so completion timing cannot
renumber later entities. The new building materializes definition defaults, and the site is
removed. Immediate-MVP construction bypasses sites in the `build` reducer. **No-op:** no
site receives work. **Records:** `construction.progressed`/`construction.completed` and
batch-grain entity/status changes.

### 4.15 System 13 — `buildings`

**Reads:** building operations and restock work. **Writes:** finite inventory
and non-wear operational status allowed by typed operation data. **Order:** buildings by id,
then product id. Restock moves units up to capacity; product unit cost is recognized exactly
once, atomically at service in system 4, not again here. Definitions with no restock source,
decorative and unsupported post-MVP operations are honest no-ops. This system never serves
guests or applies cleanliness/wear. **No-op:** no typed production/restock/status delta.
**Records:** `building.status.changed` and batch-grain scalar changes only when a public
status changes.

### 4.16 System 14 — `cleanliness-wear`

**Reads:** service, litter/incident, staff, policy, and typed effect deltas in scratch.
**Writes:** building cleanliness/wear, litter occurrence amounts, and broken/closure status.
**Order:** buildings by id; for each meter apply sources in `service`, `litter`, `incident`,
`staff`, `policy` order, sum, then clamp once to 0..100. Incident amounts are
updated by incident id. A zero amount resolves the occurrence; transition effects run once.
Cleaning increments `litterCleaned` by the amount removed, independently of definition
effects.
Wear reaching zero changes an open/closed building to `broken`; cleanliness alone never
inventively closes a building—the scenario may fail on it through content. **No-op:** no
delta. **Records:** `building.meter.changed` and `incident.resolved`; batch audit only
for status transitions, not noisy meter steps.

### 4.17 System 15 — `finance`

**Reads:** staff roles, open buildings, loan state, and `ticksPerDay`.
**Writes:** cash and expense totals plus enabled loan fields. **Order:** wages by staff id,
building operating costs by building id, then the one loan. Passive
rates use §9.4 cumulative proration. The MVP loan is `null`; no synthetic loan behavior is
invented. **No-op:** no due amount. **Records:** `finance.charged`; coalesced scalar audit
rows use first-before/final-after values.

### 4.18 System 16 — `incidents`

**Reads:** definitions, active/retained occurrences, trigger/resolution conditions, roll
scopes, and post-finance state. **Writes:** incident resolutions, new occurrences, grouped
effects, counters, and entity ids. **Order:** first resolve active occurrences by id when
`expiresAtTick <= processingTick` or their resolution condition is true. For each, write
`resolvedAtTick: processingTick` before applying its resolve effects once, so it is retained
but no longer active during that list. Then visit scopes in world, zone id, then building id
order; eligible definitions are by id.
An active occurrence, or a retained occurrence with
`processingTick < startedAtTick + cooldownTicks`, makes the same definition/scope
ineligible.
For each declared scope, draw chance and then weighted choice only from
`tick:${processingTick}:incidents`; no eligible scope consumes no draw. Allocate selected
occurrences in resolved scope order, then apply their grouped start effects before system 17.
Effect-started incidents from earlier systems are not rolled again. **No-op:** no eligible
resolution or successful roll. **Records:** `incident.resolved` and `incident.raised`.

### 4.19 System 17 — `objectives`

**Reads:** every objective and one immutable post-system-16 metric/condition snapshot shared
with system 18. **Writes:** progress value,
`satisfiedSinceTick`, state, completion effects, and timestamps. **Order:** evaluate every
objective against the snapshot first; then commit transitions/effects by definition id.
For a non-null `progressMetric`, the evaluator projects an integer value; exact rational
averages compare by cross multiplication and project by truncation toward zero. A null
metric preserves the value changed by ordered `objective_progress` effects. Tier 1 forbids
those effects from targeting metric-driven objectives. A duration of `n` is met on
the `n`th consecutive true tick, counting the current tick as one; false clears the start.
Completion effects run once. **No-op:** no changed value/condition/state. **Records:**
`objective.progressed`/`objective.met`; batch audit is coalesced per objective scalar.

### 4.20 System 18 — `failure`

**Reads:** all failure definitions/progress, objective states, scenario precedence, and the
same immutable post-system-16 snapshot as system 17. Objective completion effects do not
retroactively alter this tick's failure facts.
**Writes:** failure duration/state, unresolved objective terminal states, and immutable
`WorldResolution`. **Order:** failures by
definition id. Update all failure durations against the same system-entry state, then form
success (at least one objective and all met) and failure candidates. A scenario time limit
adds `timeLimitFailureId` when `processingTick + 1 >= timeLimitTicks`, so exactly the
declared number of ticks completes before the deadline fires; that referenced progress row
becomes `triggered` even when its own condition is false. If success and failure both
exist, apply `resolutionPrecedence`; multiple failures choose definition-id first. On a
failed result, mark every still-active objective `failed` after capturing the already-met
ids. Apply every newly triggered failure's `onTriggered` effects once in definition order,
even when `objectives_win` selects the terminal identity; then persist resolution once and
never rewrite it. Do not stop systems 19–20. **No-op:** no
progress or terminal change. **Records:** `failure.progressed`, `failure.triggered`, and
`scenario.resolved`; resolution identity is a visible batch audit.

### 4.21 System 19 — `alerts`

**Reads:** post-resolution incidents, finance, buildings, objectives, failures,
achievements, and current alerts. **Writes:** newly unlocked achievement ids, new alerts,
and `clearedAtTick`. **Order:** first evaluate still-locked achievements by definition id
against the post-resolution state and insert unlocks canonically; profile mirroring occurs
only after the whole action succeeds. Then process alert semantic keys and existing alert
ids. A semantic key is derived only from a closed alert family plus published ids; it
contains no player/authored text. Mark a source no longer active as cleared; create only a
newly active key not represented by an uncleared alert. Alert delivery never feeds another
system. **No-op:** no achievement or active-set transition. **Records:**
`achievement.unlocked`, `alert.raised`, and `alert.cleared`; alert creation/removal audits
are hidden.

The closed keys are `incident:<incidentId>`, `building-broken:<buildingId>`, and one
`scenario-resolved`. Incident alerts reuse the definition's name/description keys; the
other two use kind-owned `world-graph.alert.<type>.title|message` strings validated with
the kind's built-in content. No balance threshold is smuggled into alert derivation.

### 4.22 System 20 — `tick-finalize`

**Reads:** lifecycle, queues, tasks, resolved incidents, cleared/dismissed alerts, and
`processingTick`. **Writes:** referential cleanup and the sole tick increment. **Order:**
entity collections by id; queue survivors retain FIFO order. Remove departed/removed guests
now, not at API-batch end; clear their queue references; clear completed/cancelled nested
tasks. Retain a resolved incident until
`max(resolvedAtTick + 1, startedAtTick + cooldownTicks)`, then prune it; this preserves both
one following audit tick and cooldown memory without a second state table. Retain a cleared
or dismissed alert while its timestamp is greater than or equal to `processingTick`; prune
it once the timestamp is smaller. This makes both lifecycle fields observable across a save
boundary without retaining alert history. Assert no queue/task reference dangles, then
set `tick = processingTick + 1`. **No-op:** cleanup may be empty, but the tick increment is
unconditional. **Records:** `tick.finalized`; only the coalesced tick audit is returned.

### 4.23 Worked causal trace

The minimum W43 fixture takes several ticks; arrows are not permission to collapse phases:

```text
t0  guest-spawn creates guest → guest-needs drifts thirst → guest-intent selects stand
    → guest-path commits canonical path → guest-move advances one edge → tick-finalize commits t1
t1+ guest-move eventually reaches entrance
next queues admits FIFO and starts service
later guest-service transfers cents, applies drink effect, and creates litter incident
    → queues removes served head → task-generate derives clean task
    → task-assign gives it to cleaner → staff-work begins route
later staff-work resolves litter → cleanliness-wear applies recovery
    → objectives updates the shared post-incident facts → failure resolves if terminal
    → alerts reflects the result → tick-finalize commits and only then stops the batch
```

If the final objective and `bankrupt` both become true on the same tick, system 17 records
the objective, system 18 records the failure, and the scenario's
`resolutionPrecedence` selects exactly one immutable result. Under `objectives_win`, outcome
is `objectives_met` with all published objective ids and `failureId: null`; under
`failure_wins`, it is `failed` with the lexicographically first triggered failure id. Both
facts remain in progress state for audit; only terminal identity is singular.

---
