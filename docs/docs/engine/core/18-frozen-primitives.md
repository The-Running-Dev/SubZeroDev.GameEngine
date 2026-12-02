---
title: '18. Frozen Primitives'
sidebar_label: '18. Frozen Primitives'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 18. Frozen Primitives

Two shared primitives are held **deliberately small**, because these are the surfaces
that grow without bound if left open (a peer-review caution taken up-front).

**The Condition operator set is closed.** The comparison operators
(`equals`, `not_equals`, `less_than`, `less_or_equal`, `greater_than`, `greater_or_equal`,
`in`, `not_in`, `contains`, `has_tag`, `has_flag`) plus the tree combinators
(`all`/`any`/`not`) and quantifiers (`exists`/`count`) are the whole surface — shared with
the simulation kind (games/04-engine-specification.md §13.1). Tempting additions — `between`, `matches`,
arithmetic, `inventory()` / `relationship()` / `distance()` helpers, nested expressions —
are **out** unless a concrete campaign need justifies each one individually. Every
operator is permanent maintenance: a new one must be validated, evaluated, projected,
migrated, and taught to every tool. The bar to add is high on purpose.

The shape itself, as ported into this repository (`core/condition/types.ts`):

```typescript
type ComparisonOperator =
  "equals" | "not_equals" | "less_than" | "less_or_equal" |
  "greater_than" | "greater_or_equal" | "in" | "not_in" | "contains" |
  "has_tag" | "has_flag";

// `value` is optional: `not_equals` against an absent field is authored as `value: undefined`,
// and `JSON.stringify` drops an undefined-valued key, so the wire document never carries it.
interface ComparisonCondition { field: string; operator: ComparisonOperator; value?: unknown; }
interface AllCondition { all: Condition[]; }
interface AnyCondition { any: Condition[]; }
interface NotCondition { not: Condition; }
interface ExistsCondition { exists: { collection: string; where: Condition }; }

// count's own comparison is always two numbers (a match total against `value`) — only
// the six ordering/equality operators, never the array/string-shaped ones, which would
// type-check but always throw at evaluation.
type CountComparisonOperator =
  "equals" | "not_equals" | "less_than" | "less_or_equal" | "greater_than" | "greater_or_equal";
interface CountCondition {
  count: { collection: string; where: Condition };
  operator: CountComparisonOperator;
  value: number;
}

type Condition =
  ComparisonCondition | AllCondition | AnyCondition | NotCondition |
  ExistsCondition | CountCondition;

// What a caller supplies to the evaluator, which knows nothing itself about `var.*`,
// story nodes, or any other kind's field vocabulary.
interface ConditionResolver {
  field(path: string): unknown;
  collection(name: string): readonly ConditionResolver[];
}
```

**One field of the ancestor's shape did not port.** `games/04-engine-specification.md`
§13.1's `Condition` also carries a `CollectionSelector` — a closed union of
simulation-kind paths (`player.inventory`, `world.npcs`, …). None of those are
kind-agnostic, so `collection` here is a plain `string`, and which strings are legal is
entirely up to whichever kind resolves them (`kinds/story-graph/conditions.ts` for the one
kind that exists today). The ancestor citation above stays as provenance — per
`CLAUDE.md`, every `games/…` citation is provenance, not a second authority — but this
section, not that document, is now where the shape itself lives.

**Reason codes are additive, never renamed** (§12) — saves and replay logs reference
them, so a rename breaks old data.
