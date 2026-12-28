---
title: '7.4 Housing'
sidebar_label: '7.4 Housing'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.4 Housing

```typescript
interface HousingDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;

  upfrontCostCents: Cents;
  weeklyCostCents: Cents;          // rent
  utilitiesCents?: Cents;          // W105.3 — absent = 0, folded into the same weekly charge as rent
  transportCents?: Cents;          // W105.3 — absent = 0, folded into the same weekly charge as rent
  depositCents?: Cents;

  capacity: number;
  comfort: number;
  safety: number;
  prestige: number;
  storage: number;

  commuteModifier: number;
  energyRecoveryModifier: number;
  happinessModifier: number;
  healthModifier: number;

  maintenanceRisk: number;
  unitsAvailable?: number;        // absent = uncapped

  requirements: Requirement[];    // §8.1
  tags: string[];
}
```

`comfort`/`safety`/`damage` feed `player.housing.quality` (§6.1, §6.9) — the derived, read-only
value this kind computes rather than stores.

**`utilitiesCents`/`transportCents` (W105.3; [issue #109](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife/issues/109)).**
Charged separately from rent means itemized as distinct cost lines a player can see, not a
separate consequence track: the `housing` end-of-week system (§3) charges
`weeklyCostCents + utilitiesCents + effectiveTransportCents` as one combined levy against
`cashCents`, unconditionally, in the same pass and by the same rule §3's own W53/W55 decision
already gives rent alone (`90-decisions.md`, 2026-08-08 entry) — `cashCents` may go negative,
proving the same "wages before costs" ordering claim. `missedCents` is computed from that
combined total, so a shortfall against any of the three components alike advances the same
`HousingState.overdueRentCents`/`missedPayments`/`evictionStage` ladder via `finance_reconcile`
(§3) — one arrears mechanism, not three. Both fields are optional; absent means 0, so existing
content that declares neither is unaffected. `HousingState` (§6.9) gains matching
`utilitiesCents`/`transportCents` fields, stamped from the definition at move-in exactly as
`weeklyCostCents` already is — a `kindVersion` bump and `Kind.migrateState` default both to `0`
for a save with no such fields (§10.2).

**`transportCents` is waived when the player owns a vehicle; `utilitiesCents` is not.** The
companion game design (`games/03-game-design.md` §16.4, mirrored from GameOfLife) states this
asymmetry directly for its own baseline scenario: "Transport ... waived if the player owns a
vehicle," with no equivalent stated for utilities. `effectiveTransportCents` (above) is
`0` for a week in which `player.inventory` (§6.10) contains at least one `InventoryItem` with
`condition > 0` whose `ItemDefinition.tags` (§7.5) includes the reserved literal `"vehicle"`,
and `HousingState.transportCents` otherwise. **`"vehicle"` is this kind's first
engine-recognized tag value** — every other `tags: string[]` field in this kind (§7.2, §7.5,
§7.6, §7.9) is free-text content-author metadata nothing in `src/engine` branches on; this is
the first tag the `housing` system itself reads, the same kind of reserved-namespace
precedent `core.reason.*` (04 §12) already sets for reason codes. `housing` (§3) is threaded
`items: readonly ItemDefinition[]` to evaluate this, the same parameter shape `jobs`/`goalDefs`
already use for their own end-of-week systems.

**What "a player can see" means for the waiver.** The distinct cost lines are
`HousingState`'s stamped `weeklyCostCents`/`utilitiesCents`/`transportCents`, which §9 projects
as stored. The vehicle waiver is applied when `housing` charges the levy, and nothing projects
it: a player who owns a vehicle still sees the stamped, non-zero `transportCents`, and the
week's actual `cashCents` change is smaller by that amount. A client that wants to show the
effective bill applies the same `"vehicle"`-tag test to `player.inventory` itself. No view
field carries `effectiveTransportCents` (`90-decisions.md`, 2026-09-15).
