---
title: '7.6 Events'
sidebar_label: '7.6 Events'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.6 Events

```typescript
interface EventDefinition {
  id: string;
  category: string;
  titleKey: LocKey;
  descriptionKey: LocKey;

  weight: number;
  conditions: Condition;           // §8

  cooldownWeeks?: number;
  unique?: boolean;

  choices?: EventChoice[];
  automaticOutcome?: EventOutcome;

  chainId?: string;
  chainStep?: number;

  tags: string[];
}

interface EventChoice {
  id: string;
  labelKey: LocKey;

  timeCost?: number;
  moneyCostCents?: Cents;

  requirements?: Requirement[];    // §8.1
  check?: CheckDefinition;

  outcomes: ConditionalOutcome[];
}

interface ConditionalOutcome {
  condition?: Condition;           // §8
  onDegree?: ActionOutcome["degree"][];  // §5.3
  weight?: number;
  outcome: EventOutcome;
}

interface EventOutcome {
  effects: Modifier[];             // §7.1
  rewards?: Reward[];              // §7.1
  messages: OutcomeMessage[];      // 04 §12

  generatedEvents?: string[];
  scheduledEvents?: Array<{ eventId: string; inWeeks: number }>;    // §2.3
  generatedOpportunities?: string[];                                // §2.3

  advancesChain?: boolean;
  endsChain?: boolean;             // §2.3
}

interface CheckDefinition {
  skill?: string;
  attribute?: keyof AttributeState;   // §6.6
  difficulty: number;

  modifiers?: CheckModifier[];
  criticalSuccessMargin?: number;
  criticalFailureMargin?: number;

  minimumChance?: number;         // default 5
  maximumChance?: number;         // default 95
}

interface CheckModifier {
  source: "skill" | "attribute" | "need" | "reputation" | "relationship" | "item";
  key: string;
  weight: number;
}
```

An event whose selected choice's outcome is non-empty (has choices at all) defers to the
following week via `PendingEventResponse` (§2.3); an event with only `automaticOutcome` resolves
immediately within end-of-week processing (§3's end-of-week order). `ConditionalOutcome.onDegree`
references `ActionOutcome`'s own `degree` field (§5.3).

**An event that acts and then asks (S214).** Under `corrections: "apply"` an event may have both an
`automaticOutcome` and `choices`. Without `corrections` the `automaticOutcome` beside choices is
ignored, as it always was.

1. As the event fires, its `automaticOutcome` is applied in full, before the week's goals are judged.
   The response records `takenCents`, the cash that really took: never more than was held, and 0
   where the player held none.
2. The answer applies its outcome as any answer does. A positive `money` reward in it is a recovery:
   it pays `min(value, max(0, takenCents − keepCents))`, where `parameters.keepCents` is the part of
   the loss that stays lost and defaults to 0. Several share the one `takenCents`. Nothing earned or
   spent in between moves it.
3. When the game ends with the response unanswered, the response is removed. The loss stands and the
   ending was judged on it. A response whose event only asks is left in place: nothing had happened.
4. A response saved without `takenCents` has the `automaticOutcome` applied before anything else is
   shown or done. The view of such a save already has the loss, and the first accepted action reports
   it and records `takenCents`.

So what must count whatever the player answers belongs in `automaticOutcome`, and a choice should only
soften it.
