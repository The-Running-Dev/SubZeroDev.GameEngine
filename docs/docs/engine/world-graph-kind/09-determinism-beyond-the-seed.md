---
title: '9. Determinism Beyond the Seed'
sidebar_label: '9. Determinism Beyond the Seed'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 9. Determinism Beyond the Seed

`story-graph` and `simulation` get determinism almost free: few draws, small state, no
geometry. This kind does not, and the rules below are the contract.

**Integer arithmetic only.** Utility scores, path costs, condition and cleanliness values,
and all money are integers — fixed-point where a fraction is needed, with the scaling
factor part of the content contract. The determinism guard in `src/engine/eslint.config.js`
([Engine Package](/docs/guide/engine-package)) already bans the non-bit-stable `Math.*`
functions; this states the positive rule those bans imply.

**No `Math.sqrt` in distance.** Comparisons use squared Euclidean, Manhattan or Chebyshev
distance — all integer, all order-preserving for the comparisons that matter.

**Every tie uses §4.2's complete comparator.** Entity id is only one domain; positions,
definitions, FIFO arrivals, canonical-path nodes, and transient task candidates have their own complete
tuples. Iteration order is likewise canonical except where FIFO/authored order is semantic.

**Entity ids are derived, never supplied.** Guests, staff, buildings, sites, queues and
tasks take ids from `nextEntityOrdinal` in `kindState`, formatted `<prefix>:<ordinal>`.
They may **not** come from the `IdSource` port — 06 §2's rule is that a host may supply
anything that *cannot change `serialize()` output*, and entity ids are serialized. `gameId`
and `seed` come from `IdSource` precisely because they are inputs; these are not.

**Derived caches are never serialized.** Path caches and distance fields keyed by
`map.revision` are recomputed, not persisted — a cache in serialized state is a field free
to drift, the same objection §3 makes to `rng`.

### 9.1 Utility eligibility and score

Eligibility is a filter before arithmetic. A candidate is absent—not assigned a very
negative score—when its content is locked, building is not `open`, queue is full, guest
cannot afford the price, product is not offered/in stock, a typed condition rejects it, or
no canonical path reaches an entrance. The path-cost query uses the same canonical-path rules as §9.3;
it may share scratch cache but not a second reachability rule.

For each survivor evaluate these signed integer components in order:

```text
need urgency
 preference match
 social relevance
 quality
 attractiveness
- price resistance
- travel cost
- queue penalty
- safety concern
```

- **Need urgency** is the greatest `NeedProfile.utilityByCurrentValue` output among need
  deltas the service can satisfy; a service satisfying none contributes zero.
- **Preference match** sums matching preference meter values for definitions whose
  `targetTags` intersect product/building tags, then multiplies once by
  `preferenceUtilityPerPoint`.
- **Social relevance** is exactly zero in v1 because groups are not represented; adding
  groups must add a typed input before this component can become non-zero.
- **Quality** is truncation-toward-zero of `(cleanliness + wear) / 2`, multiplied by
  `qualityUtilityPerPoint`.
- **Attractiveness** is the canonically summed applicable adjacency input multiplied by
  `attractivenessUtilityPerPoint`.
- **Price resistance** is the non-negative `priceResistance` curve output at the actual
  integer-cent price.
- **Travel cost** is canonical path cost multiplied by non-negative
  `travelPenaltyPerCost`.
- **Queue penalty** is estimated wait ticks multiplied by non-negative
  `queuePenaltyPerTick`. Estimated wait is the sum of remaining head service time and the
  declared duration for each guest ahead; unlimited capacity does not mean zero wait.
- **Safety concern** sums active incident severity points within the building footprint or
  entrance cells (`info: 0`, `minor: 1`, `major: 10`, `critical: 100`), then multiplies by
  `safetyPenaltyPerPoint`. The severity ladder is engine-mechanical and code-owned.

Each curve/multiplication boundary rounds once; the final sum is not normalized or rounded.
Checked safe-integer addition is mandatory. Tier 1 derives worst-case bounds from validated
meter ranges, curves, map path bounds, queue caps, prices, and incident severity points and
rejects a campaign whose candidate score can leave JavaScript's safe-integer range.

The highest score wins by the utility comparator. A queued guest switches only when
`alternativeUtility - currentUtility > switchThresholdUtility`; equality stays put. With
the current queued candidate, eligibility ignores queue capacity for that guest but still
checks closure, product, affordability, stock, and reachability.
With
no candidate, `fallback.kind: "leave"` selects the row-major nearest equal-cost exit, while
`"wait"` stores `untilTick = processingTick + ticks` and cannot create an implicit retry
inside the current tick. The optional decision trace reports components in the order above
and is trace event data, never state or projection.

### 9.2 Curves, multiplication, and rounding

Step curves select the point with greatest `input <= x`, clamping outside the authored
domain to the nearest endpoint. Linear interpolation between `(x0, y0)` and `(x1, y1)` is
evaluated as one exact rational:

```text
y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
```

and rounded once **half away from zero**. Signed fixed-point multiplication follows the
same rule after the complete product; intermediate rounding is forbidden. Implementations
may use `bigint` for scratch numerators/products, but the checked result returned to state
or scoring is a safe integer `number`. This is deterministic integer arithmetic, not
serialized BigInt state.

Conditions read one immutable system-entry snapshot. `all`/`any` children evaluate in
authored order without short-circuiting (useful for identical traces even though leaves are
pure); `not` evaluates its one child. Integer metrics compare directly. Rational averages
compare by cross multiplication, never division. An unavailable aggregate follows §14.2.
`tick` is `processingTick`; `day` is `floor(processingTick / ticksPerDay)`; entity counts
include persisted buildings/staff and guests not marked departed/removed; queue length is
persisted FIFO length; incident state uses the active/retained meanings in §14.10.

Effects apply in their owning system's declared order and select runtime targets by the
relevant canonical comparator. Ordered `unlock`/`lock` or policy writes to the same id use
last-write-wins. Each producing system groups numeric deltas by target/scalar, sums, then
clamps once before it exits; systems 1, 4, and 11 explicitly defer building-meter deltas to
system 14 so policy/service/litter/staff sources compose there. Systems after 14 apply their own
group locally—effects never wait for the next tick without persisted state. A `wear` delta is
therefore not authorable on a list one of those later systems owns (`objectives.onCompleted`,
`failures.onTriggered`, and `incidents.onResolve` on a duration-bearing incident): it would clamp
independently and could never reach §4.16's broken transition, so validation rejects it rather
than leaving the gap reachable by content. `cleanliness` carries no such transition and stays
legal there, clamped locally like any other late group.
Finance/counter/objective deltas use checked addition. An effect cannot emit another effect
or call a system recursively. If starting an incident must sample
a non-constant duration range, it draws from the owning system's
`tick:${processingTick}:<stable-system-id>` handle in effect/target order; a constant range
and `null` duration consume no draw.

### 9.3 Canonical shortest path

Nodes are `Position`s. Outgoing neighbours are allowed authored `PathCell`s whose `from`
matches the current node, ordered by destination row-major. The destination terrain must be
walkable. Building and construction-site footprint cells are blocked; entrance approach
cells remain outside footprints and are valid goals. Guest overlap does not block a cell.

```text
stepCost(current, next) = edge.edgeCost + terrain(next).moveCost
```

Both terms are non-negative and Tier 1 requires every traversable sum to be positive.

**The search is uniform-cost — Dijkstra, with no heuristic.** The open list is ordered by
accumulated cost `g`, ties broken row-major by position (§4.2), and the first goal popped is
returned. `canonicalPath` (`src/engine/src/kinds/world-graph/spatial.ts`) implements exactly
that.

> **This is a deliberate simplification of an earlier A\* prescription, not an oversight.**
> This section previously fixed a heuristic — Manhattan distance to the nearest goal times
> the campaign's minimum traversable step cost. Reintroducing one is not a free optimization,
> for two reasons:
>
> - **Admissibility depends on the topology.** Manhattan distance bounds the remaining cost
>   only when every edge joins orthogonal neighbours, as the implicit grid's do. An explicit
>   `PathCell` need only have a positive `edgeCost` (`invalid_edge_cost`), not join adjacent
>   cells, so on an explicit topology that heuristic overestimates. With A(0,0)→T(9,9) and
>   T→G(1,0) at cost 1 each, and A→G at cost 5, A\* commits the cost-5 path and this search
>   the cost-2 one.
> - **Even an admissible, consistent heuristic orders by `f`, not `g`.** The goal can then be
>   popped while an equal-`f` node that would have been its row-major-smaller predecessor, or a
>   row-major-smaller goal, is still open, so the committed path could change while its cost
>   does not. This is not reproduced — 400,000 random grids found no case — and not ruled out.
>
> Before any heuristic lands, it must be shown admissible on every topology validation accepts
> and proven to give the same committed path as this search, not only the same cost.
> Determinism is the only axis §9 exists to fix, and equal cost does not fix it.

Open nodes and equal-cost parents use §4.2. A closed node reopens only for smaller `g`;
equal `g` replaces its parent only for a row-major-smaller predecessor. Multiple entrances
are goals and equal total cost chooses row-major. The returned committed path includes the
start at index 0 and chosen goal at the final index. Unreachable returns a typed failure,
not an empty successful path.

A cache key is `(map.revision, start, orderedGoals, movementProfile)`, where v1 profiles are
the literal `guest` and `staff` (speed never changes route cost). It may memoize the
canonical answer only; cache enabled/disabled must return the same path and events. A map
mutation increments `revision`, invalidating all old keys without serializing a cache.

### 9.4 Exact passive-rate proration

For non-negative integer `amountPerPeriod`, positive `ticksPerPeriod`, and zero-based
`processingTick`, the amount due is:

```text
floor(amountPerPeriod * (processingTick + 1) / ticksPerPeriod)
- floor(amountPerPeriod * processingTick / ticksPerPeriod)
```

This applies to wages and passive operating cost. It distributes remainder cents
deterministically and sums to exactly `amountPerPeriod` at every period boundary without a
persisted remainder. Implementations evaluate the cumulative products as exact scratch
integers (or by an algebraically equivalent quotient/remainder form), then safe-check the
per-tick result. Product sales and restock costs remain atomic integer-cent transfers.

---
