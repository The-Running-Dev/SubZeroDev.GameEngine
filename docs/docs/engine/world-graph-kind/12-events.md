---
title: '12. Events'
sidebar_label: '12. Events'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 12. Events

Namespaced `kind.world-graph.*` (05 §9), declared as `Kind.eventNames`:

| Name (after the namespace) | Severity | Emitted at | Status |
|---|---|---|---|
| `batch.started` / `batch.ended` | `debug` | Around `advance_ticks`, with requested and actually processed ticks | delivered |
| `building.placed` / `building.demolished` | `info` / `debug` | The `build` and `demolish` reducers | delivered |
| `building.status.changed` | `debug` | The immediate reducers (and system 13, once built) | delivered |
| `staff.hired` / `staff.fired` / `staff.assigned` | `info` / `debug` / `trace` | The staff reducers | delivered |
| `alert.dismissed` | `trace` | The `dismiss_alert` reducer | delivered |
| `scenario.effect.applied` | `debug` | System 1 applied one scheduled/policy effect | delivered |
| `guest.spawned` | `trace` | System 2 | delivered |
| `guest.served` | `trace` | System 4 | delivered |
| `incident.resolved` | `info` | Systems 11 and 16 own the transition today | delivered |
| `tick.finalized` | `trace` | System 20, after cleanup and increment | delivered |
| `guest.meter.changed` | `trace` | System 3, per need that actually drifted | delivered |
| `service.started` | `trace` | System 5, once the head guest becomes servable | delivered |
| `queue.joined` / `queue.abandoned` | `trace` | FIFO membership changes in system 5 | delivered |
| `guest.intent.selected` | `trace` | System 6, with optional ordered component trace | delivered |
| `guest.path.committed` / `guest.path.failed` | `trace` / `debug` | System 7 attempted a commitment | delivered |
| `guest.moved` / `guest.departed` | `trace` / `debug` | System 8 | delivered |
| `task.candidate.generated` | `trace` | Optional system-9 diagnostic; never state | delivered |
| `staff.task.assigned` | `trace` | System 10, when a candidate is matched to staff | delivered |
| `staff.task.completed` / `staff.task.cancelled` | `trace` | Wherever the owning system actually finishes the task — system 11 for `clean` and `service`, system 12 for `build`, system 13 for `restock` | delivered |
| `staff.moved` | `trace` | System 11 traversed one edge | delivered |
| `construction.progressed` / `construction.completed` | `trace` / `info` | System 12 | delivered |
| `building.meter.changed` | `trace` | Systems 13–14 | delivered |
| `finance.charged` | `debug` | System 15, one row per coalesced charge family (wages, operating) | delivered |
| `incident.raised` | `info` | Systems 4, 11, 14, or 16 own the transition | delivered |
| `objective.progressed` / `objective.met` | `debug` / `info` | System 17 | delivered |
| `failure.progressed` / `failure.triggered` | `debug` / `info` | System 18 | delivered |
| `scenario.resolved` | `info` | System 18, win or failure, with the `outcome` ids (§8) | delivered |
| `achievement.unlocked` | `info` | System 19, before alert derivation | delivered |
| `alert.raised` / `alert.cleared` | `debug` / `trace` | System 19 active-set transition | delivered |

> **The status column tracks emit sites, not decisions.** `Kind.eventNames` on the shipped
> `worldGraphKind` declares every row below; there is no longer a row this kind names but does
> not emit. As of W85, every tick system this table names was already real —
> `90-decisions.md`'s tick-system register closed with no rows remaining — and W87 closed the
> remaining gap between that and the event stream: the pipeline stages left unwired (queue
> membership, guest movement, per-system diagnostics, coalesced finance and
> objective/failure reporting, and the terminal `scenario.resolved`) were never blocked on a
> stub, only not yet built, and are now. Same treatment as `story-graph` §8.4, and safe the same
> way it always was: 05 §2 guarantees dropping every event changes nothing, so none of this was
> ever load-bearing while it waited.
>
> **Every row's severity is checked against the shipped emit site, not remembered.** Four of
> them had disagreed with the source since W46/W47 and survived four reconciliations, because
> the kind wrote its severity as a literal at each `emit` call rather than in one table the way
> `core/observability/events.ts` does (05 §7). W96 closed that gap: this kind now owns its own
> name-to-severity table (`src/engine/src/kinds/world-graph/events.ts`), every call site reads
> both the name and the severity off one entry there, and a mechanical gate
> (`src/engine/src/campaigns/eventSeverityGuard.test.ts`) compares the table against this row
> set, `Kind.eventNames`, and a live call site on every run. Re-derive this column from
> `events.ts`, not from memory, if it is ever edited by hand.

**`guest.path.failed` earns its place.** A resort where guests silently cannot reach a
building looks identical to one where they do not want to — the failure is invisible in the
projection and obvious in the stream.

Events emit in system order, then the owning comparator order. World draws use only the
stable system ids in §4. A system derives at most one tick handle per tick and threads that
handle through all its draws in declared order; deriving the same id twice would restart the
stream and is forbidden. Agent draws increment their stored counter immediately. A no-op or
rejected candidate consumes no draw unless its content type explicitly declares a trial. No
event feeds a later system.

> **Volume is real here and severity is how it is managed.** A 360-tick batch with 500
> guests emits on the order of 10⁵ `trace` events. That is acceptable only because 05 §2
> guarantees dropping every event changes nothing: a host runs `nullEmitter` normally and
> raises the level to diagnose. No event may be load-bearing.

---
