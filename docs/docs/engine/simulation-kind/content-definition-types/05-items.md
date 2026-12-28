---
title: '7.5 Items'
sidebar_label: '7.5 Items'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.5 Items

```typescript
interface ItemDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;
  category: string;

  purchasePriceCents: Cents;
  baseResaleValueCents: Cents;
  weeklyCostCents?: Cents;

  effects: Modifier[];             // §7.1
  stacking: "refresh" | "stack";

  durability?: number;
  maintenanceRules?: MaintenanceRule[];

  requirements: Requirement[];     // §8.1
  tags: string[];
}

interface MaintenanceRule {
  intervalWeeks: number;
  costCents: Cents;
  timeCost: number;
  skillCheck?: CheckDefinition;     // §7.6
  conditionLossIfSkipped: number;
  breakageChanceAtZeroCondition: number;   // deferred, not read (§6.10)
}
```

**`weeklyCostCents`, charged (W105.2; [issue #108](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife/issues/108),
second half).** Declared but unread before this amendment. Charged **per owned instance, not
per definition** — a definition is a template, `InventoryItem` (§6.10) the thing actually
owned, and a player may hold zero, one, or several instances of the same `ItemDefinition`.
The `inventory` end-of-week system (§3) — the same pass that already decays `condition` and
resyncs `activeEffects` from every owned instance — additionally sums `weeklyCostCents` (absent
= 0) across every `InventoryItem` whose `condition > 0` (mirroring the existing rule that an
unusable item's `effects` stop contributing, §6.10) and charges the total against `cashCents`,
**unconditionally**, running after `finance_income` and before `housing` — the same position
and the same "wages before costs" ordering claim §3's own W53/W55 entry already states for
rent, extended to a second cost that can also make `cashCents` go negative.

**No arrears or repossession mechanism is created.** Unlike rent, an unpaid item running cost
has no `finance_reconcile`-style follow-up: no `missedCents` is threaded out of `inventory`,
no `InventoryItem` field tracks it, and nothing repossesses or disables an item for
non-payment. This is a deliberate scope cut, not an oversight — a vehicle should cost money to
run, not gate on a second collections system this issue never asked for. Recorded as a
known-and-retained gap in `90-decisions.md`'s W105.2 entry: revisit if a scenario needs an
item's running cost to have teeth beyond draining `cashCents`.
