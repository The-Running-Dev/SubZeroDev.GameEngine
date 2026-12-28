---
title: '7.12 Projects and Businesses (W101)'
sidebar_label: '7.12 Projects and Businesses (W101)'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.12 Projects and Businesses (W101)

Two new content-definition types, the same "definition declares the shape, `Requirement[]`/
`Reward[]` reuse the existing vocabulary" pattern §7.2–§7.5 already establish — neither adds a
`RequirementType`, `RewardType`, or `Condition` operator of its own.

```typescript
interface ProjectDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;

  requirements: Requirement[];       // §8.1 — gates start_project
  requiredUnits: number;              // total progressUnits (§6.12) to complete
  weeklyTimeCost: number;              // work_on_project's own time cost (§4.2, §5.2)
  startCostCents: Cents;

  rewards: Reward[];                  // §7.1 — granted once, on completion
  tags: string[];
}

interface BusinessDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;

  requirements: Requirement[];        // §8.1 — gates start_business
  startupCostCents: Cents;

  weeklyRevenueCents: Cents;           // before modifiers (§7.1)
  weeklyExpensesCents: Cents;          // before modifiers (§7.1)
  minimumCashCents: Cents;             // breached ⇒ closedReason: "business_insolvent" (§6.12)

  tags: string[];
}
```

**`start_project`/`start_business` (§4.2) each create exactly one `ProjectRuntimeState`/
`BusinessRecord` (§6.12) instance on the acting actor, `instanceId` freshly minted the same
way `InventoryItem.instanceId` (§6.10) already is.** `work_on_project`/`operate_business`
(§4.2) both take `targetId: instanceId` — never `definitionId` — because an actor may hold
several instances of the same definition (two courses of the same `CourseDefinition` cannot
coexist per §6.7's own rule, but nothing here forbids running two identical businesses, and a
contract that assumed one instance per definition would silently break the moment a campaign
tried it).

**`weeklyTimeCost`/`startCostCents`/`startupCostCents` are the *only* costs these definitions
name — `weeklyRevenueCents`/`weeklyExpensesCents` are not client-supplied and not per-action:
they post once per week, inside the `business` end-of-week system (§3), for every
`"operating"` `BusinessRecord`.** This is the same "engine-derived cost, never a client
figure" rule §4.2 already states for time/money cost — extended here to a recurring figure
rather than a one-time action cost, because a business's whole point is the weekly cadence.

```text
revenue  = round(weeklyRevenueCents × combined `multiply` factor) + Σ `add`/`subtract` (§7.1)
expenses = round(weeklyExpensesCents × combined `multiply` factor) + Σ `add`/`subtract` (§7.1)
cashOnHandCents += revenue − expenses
```

Rounding and modifier composition follow §7.1's own `multiply` rule exactly — combine every
`multiply` factor targeting this business's revenue/expense path into one product, round once,
never per modifier. A `BusinessRecord` whose `cashOnHandCents` drops below its definition's
`minimumCashCents` after this post closes immediately (§6.12), the same week — there is no
grace period distinct from `HousingState`'s own `evictionStage` ladder (§6.9), because nothing
in this unit's `Done when` (W101.3) asks for one, and inventing a second insolvency escalation
mechanism when housing already has one is exactly the kind of unrequested design §7's own
`Reward` section (§7.1) already declines to do speculatively.
