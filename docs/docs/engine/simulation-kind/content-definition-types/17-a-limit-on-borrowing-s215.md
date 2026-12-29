---
title: '7.17 A Limit on Borrowing (S215)'
sidebar_label: '7.17 A Limit on Borrowing (S215)'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.17 A Limit on Borrowing (S215)

```typescript
interface SimulationCampaign { borrowing?: BorrowingRules }
interface BorrowingRules {
  payWeeks: number;       // a positive integer
  percentOfPay: number;   // a non-negative integer
  baseCents?: number;     // a non-negative integer; absent is 0
}
```

The player may owe up to `baseCents` plus `percentOfPay` percent, rounded down, of the wages paid
over the last `payWeeks` weeks. `borrow_money` for more than that limit less `debtCents` is refused
with `credit_limit_reached`.

- Wages are what `finance_income` paid, overtime included. Severance, rewards and business income are
  not. A week that paid nothing counts as 0, so a new job gives no credit until it pays, and the
  limit falls away within `payWeeks` of the last wage.
- The record is `player.finances.recentPayCents`. A save made before the field was set starts
  without one.
- Interest, running costs left owing, or falling pay may take the debt past the limit. Nothing is
  called in and no cost is refused; nothing more is lent until the debt is under it.
- Overdue rent does not count against the limit.
- Without the field, borrowing is unlimited, and nothing is recorded or shown.

---
