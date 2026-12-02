---
title: '13. StateChange at Batch Grain'
sidebar_label: '13. StateChange at Batch Grain'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 13. `StateChange` at Batch Grain

`advance_ticks 360` cannot return a `StateChange` per guest transaction — `StateChange` is
a player-facing audit record whose `visible` flag gates client display (04 §12), and no
client renders 10⁵ rows.

**So `StateChange` carries batch-grain audit only**: money aggregated per category, building
status transitions, objective progress, scenario resolution. Per-guest and per-tick detail
is an **event** (§12), where it is discardable by design. This is the boundary 05 §1 draws,
applied to the first kind with the volume to test it.

Within one `advance_ticks` call, aggregate by resolved scalar path plus reason. `previous`
is the first value before the batch and `value` is the final value after it; omit the row
when they are equal and no membership transition occurred. Creation/removal `.exists`
records remain separate transitions. Sort returned rows by first causal system, then path,
then reason, comparing path and reason by ordinal code unit as definition ids are (§4.2),
never by the host locale. Different batch partitions may therefore return different audit arrays; §5
requires their final kind state, not their per-call presentation records, to agree.

**Batch grain is about *which* records, not *whether*.** The nine no-time-passes actions
(§4) are single, player-initiated mutations with no volume problem at all, and each returns
its `StateChange`:

| Action | `path` | `value` (`previous`) | `reason` |
|---|---|---|---|
| `build` | `finances.cashCents` | cash after (cash before) | `building_placed` |
| — immediate | `buildings.<buildingId>.exists` | `true` | `building_placed` |
| — with build time | `constructionSites.<siteId>.exists` | `true` | `construction_started` |
| `demolish` | `buildings.<buildingId>.exists` | `false` (`true`) | `building_demolished` |
| `hire_staff` | `finances.cashCents` | cash after (cash before) | `staff_hired` |
| | `staff.<staffId>.exists` | `true` | `staff_hired` |
| `fire_staff` | `staff.<staffId>.exists` | `false` (`true`) | `staff_fired` |
| `assign_staff` | `staff.<id>.assignedBuildingId` / `.assignedZoneId` | the id, or `""` | `staff_assigned` |
| `set_price` | `buildings.<id>.pricesCents.<productId>` | integer cents (previous cents) | `price_set` |
| `open_building` / `close_building` | `buildings.<id>.status` | `"open"` / `"closed"` (previous) | `building_opened` / `building_closed` |
| `dismiss_alert` | `alerts.<id>.dismissedAtTick` | the tick | `alert_dismissed` |
| `advance_ticks` | `tick` | tick after (tick before) | `ticks_advanced` |
| — terminal | `resolution.resolution` | `"objectives_met"` / `"failed"` (`""`) | `scenario_resolved` |
| — achievement | `unlockedAchievementIds.<id>.exists` | `true` | `achievement_unlocked` |

**`build` writes one of two entity rows.** §6 lets it place a building *or* open a
construction site; which one depends on whether the definition carries required construction
work, and system 12 applies builder work to the site's `workRemaining`. Both rows are
listed so the second is not discovered later as a gap.

> **`op` is always `set`, and `value` is always the value after.** 04 §12 offers
> `increment`/`decrement`, but defines no meaning for `value` when they are used — is it the
> delta or the result? Its own worked examples only ever use `set` with `value` + `previous`,
> and 03 §5's variable write is explicit that `op` stays `set` "regardless of which
> increment/decrement/set operations actually ran". Following that: this kind emits `set`,
> `value` is the state after, `previous` is the state before, and a consumer wanting the
> delta subtracts. A `decrement` row whose `value` was the resulting balance would be read by
> half its consumers as the amount deducted.

> **Every path addresses one scalar field, and a collection is never a path.** That is
> forced rather than stylistic: 04 §12 types `StateChange.value` as
> `string | number | boolean`, so a row saying `path: "buildings"` has nothing legal to put
> in `value`, and "the array changed" is not an audit record a client could render anyway.
>
> **A path is the dotted traversal of `WorldGraphKindState` (§3.2) down to the scalar that
> changed** — which closes the valid set without a second list to maintain. Two shapes follow
> from the state's own shape, and only two:
>
> | Shape | Reaches | Examples |
> |---|---|---|
> | **Singleton** | a scalar not held in a collection | `tick`, `finances.cashCents`, `map.revision` |
> | **Member-scoped** | `<collection>.<memberId>.<field>` or `.exists` | `buildings.building:3.status`, `unlockedAchievementIds.first-sale.exists` |
>
> `<memberId>` is the entity's own id (§9), or the string value in a canonical id set such
> as `unlockedAchievementIds`; it is never an array index. An index is a property of how the
> collection is stored, and §3.4's whole point is that storage order is not addressable. A
> `null` assignment is `""` for the same reason the collection rule exists: the type has no
> null.
>
> **A dotted path is only unambiguous because no id may contain a dot.** §3.2 calls
> identifiers opaque, and opacity of *meaning* would otherwise imply freedom of *shape*.
> With a `productId` of `water.sparkling`:
>
> ```text
> buildings.building:3.pricesCents.water.sparkling
>                           └─ one segment, or two? The path resolves to a price, or to
>                              nothing, depending entirely on who parsed it.
> ```
>
> So **no path-addressable identifier may contain a `.`** — and that is all of them:
> authored content ids (building and product definitions, staff roles, objectives, zones),
> the keys of nested records like `pricesCents`, which *are* product ids, and entity ids.
> Entity ids satisfy it by construction, since §9 formats them `<prefix>:<ordinal>` and `:`
> is not a separator here; the rest are checked at Tier 1 (§15). With the rule, the same
> path is unambiguous:
>
> ```text
> buildings.building:3.pricesCents.sparkling-water   →  buildings[id=building:3].pricesCents["sparkling-water"]
> ```
>
> The alternative — a canonical escaping grammar for segments — buys nothing here: nothing
> needs a dot inside an id, and every producer and consumer would have to implement the
> unescaping identically or reintroduce the divergence this rule exists to remove.
>
> **`.exists` is the one synthetic leaf, and the only one.** Appearing and disappearing are
> not fields of any type in §3.2 — a removed entity or string-set member has no field left
> to carry the news. So `<collection>.<memberId>.exists` is a boolean assertion about
> membership: resolve an entity by its id or an id-set entry by its value, then report
> whether the collection holds it. Everything else in a path is a real field, and no second
> synthetic leaf may be added without amending this paragraph.
>
> **This is normative, and it is checkable.** 04 §12 types `path` as an unconstrained
> `string`, so nothing structural stops a producer inventing one; the rule above is what
> makes divergence a defect rather than a matter of taste. A path is valid iff it resolves
> against §3.2 — walk it segment by segment, taking `<entityId>` as a lookup by id, and it
> must land on a scalar. A path that does not resolve is a producer defect, not a consumer's
> to accommodate, and the check is cheap enough to assert in this kind's own tests. Adding a
> top-level scalar to `WorldGraphKindState` therefore extends the valid set automatically,
> which is the point of deriving it rather than listing it — a hand-maintained list of
> singleton paths would be one more thing to drift from the fields it describes.
>
> **One field is reachable by that rule and still never audited.** `nextEntityOrdinal` is
> an id source, not player-facing state — auditing it would emit a row on every creation
> saying a counter moved. Stated because "derivable from the state type" would otherwise
> imply it should appear. `map.revision` is different: build, completion, and demolition
> mutate dynamic blockage and audit that scalar when it changes.

`reason` is a descriptive code naming *why* the change happened, not a rejection code —
`simulation`'s `action_eat` and `story-graph`'s `achievement_unlocked` set that precedent,
and like those, these are `StateChange` vocabulary rather than additions to §11's
`Kind.reasonCodes`, which are what a *rejected* action returns.

`visible: true` for everything a player did deliberately and can see the result of; the
`.exists` records are `visible: false`, since the projection already carries the roster.

---
