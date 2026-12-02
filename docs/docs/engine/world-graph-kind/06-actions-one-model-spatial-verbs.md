---
title: '6. Actions — One Model, Spatial Verbs'
sidebar_label: '6. Actions — One Model, Spatial Verbs'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 6. Actions — One Model, Spatial Verbs

04 §3's action is a string `actionId` plus optional `params`. The mapping:

| `actionId` | `params` | Effect |
|---|---|---|
| `build` | `{ definitionId, x, y, rotation }` | Place a building or open a construction site |
| `demolish` | `{ buildingId }` | Remove a building |
| `hire_staff` | `{ definitionId }` | Add a staff member |
| `fire_staff` | `{ staffId }` | Remove a staff member |
| `assign_staff` | `{ staffId, zoneId? , buildingId? }` | Change an assignment |
| `set_price` | `{ buildingId, productId, priceCents }` | Set one price |
| `open_building` / `close_building` | `{ buildingId }` | Toggle operation |
| `dismiss_alert` | `{ alertId }` | Clear a persisted alert (§3) |
| `advance_ticks` | `{ ticks }` | Run the pipeline (§4) |

Every one is a `submitAction` appending one `LoggedAction`. All parameters are **declared
ids, integers, or enumerated rotations** — none is free text, which keeps
[`08-session-capture.md`](../08-session-capture.md) §3.2's refusal rule cheap to satisfy. The
table is the declaration: a key it does not name for that `actionId` is `unexpected_params`
(§11, 04 §3), checked before any value is read. Every id is checked against content or state
before the action is accepted, so a logged id is one the campaign or the session minted.

Allocation is part of action semantics. Immediate build reserves building then queue id;
timed build reserves site, future building, then future queue id in that order. Both build
paths increment `map.revision` when the footprint becomes blocked. Hiring creates one staff
entity at the row-major first exit with an empty committed path, zero movement progress, and
no task. Demolition/fire cancel dangling queue/task/assignment references in the same
reducer; they never wait for a tick to restore referential integrity.

**`ticks` is bounded.** `submitAction` is synchronous and pure, so an unbounded tick count
is an unbounded pure computation inside one call. The cap is campaign data, Tier 1
validated, and exceeding it is `tick_limit_reached` (§11) — a rejection, not a truncation,
because a silently shortened batch would break §5.

---
