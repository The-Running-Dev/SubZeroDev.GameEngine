---
title: '7.19 Savings That Come Back Out (S217)'
sidebar_label: '7.19 Savings That Come Back Out (S217)'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.19 Savings That Come Back Out (S217)

`withdraw_savings` moves `amountCents` from `savingsCents` to `cashCents`, where the location lists
it, for its time cost. More than is saved is `insufficient_savings`. A campaign opts in by listing
it at a location; where none does, the view gains nothing and offers nothing new.

- **Only the player moves savings.** Rent, running costs, late fees, interest, thefts and every
  other event reach `cashCents` and debt alone. Savings earn no interest.
- **`player.finances.cashAndSavingsCents`** is a condition field: cash plus savings, computed when
  read and never stored. A goal that should not count borrowed money names `debtCents` itself.
- `planning.savingsCents` is what the plan leaves saved.
- **`forecast.cashWarning`** is set where the week's housing charge and running costs find too little
  cash. `shortCents` is what it takes to meet them after the week's wage, an overdrawn balance
  included, and `savingsCover` whether savings hold that. Withdrawing `shortCents` within the plan
  clears it. What the forecast cannot anticipate
  (`uncertain`) can still leave cash short.
- A week whose bills find too little cash while there are savings puts `savings_not_used` among its
  messages, whether what is missing is owed or overdraws.
