---
title: '8. Conditions and Requirements'
sidebar_label: '8. Conditions and Requirements'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 8. Conditions and Requirements

Reused verbatim from the core's frozen operator set (04 §18), which originated here
(upstream §13.1). This kind adds no operators. `between`, arithmetic, and helper functions
are out unless a concrete campaign need justifies each individually — the bar 04 §18 sets
deliberately high, and this kind is the one most likely to test it.

`Modifier` and `Reward` (upstream §13.3–§13.4) are simulation mechanics, not condition
operators, and are ported in **§7.1**, not here.

### 8.1 Requirements

```typescript
interface Requirement {
  type: RequirementType;
  condition: Condition;         // 04 §18
  failureCode: ReasonCode;
  messageKey: LocKey;
}

type RequirementType =
  | "skill" | "attribute" | "credential" | "item" | "money"
  | "relationship" | "location" | "event_completed" | "need"
  | "job_tier" | "age" | "flag";
```

Every content type §7 references `Requirement[]` from (`JobDefinition`, `CourseDefinition`,
`HousingDefinition`, `ItemDefinition`, `EventChoice`, `PromotionPath`, `OpportunityDefinition`)
was forward-referencing this exact shape. `RequirementType` names *what kind* of check a
requirement is — the condition tree itself (`04 §18`) already expresses the comparison; this
enum is what lets a validator or a client render "you need Attribute: Discipline 60" as a
labeled category rather than a bare expression.

### 8.2 Collections for `exists`/`count` (W105.5)

**No new operator.** `04 §18`'s `Condition` already carries `ExistsCondition`/`CountCondition`
and a `ConditionResolver.collection(name): readonly ConditionResolver[]` seam for them — frozen,
kind-agnostic, and unused here only because nothing wired `collection` to a real answer.
`kinds/simulation/conditions.ts` documented this honestly as "not yet" rather than "never," the
gap this section closes ([issue #107](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife/issues/107)):
a goal or event `Condition` still could not test "does a pending application exist" or "how
many owned items match X" without it.

**`collection` names one of a closed set of array-typed state paths** — the same closed-set
discipline §7.1's natural-key addressing table already applies to `Modifier`, extended here to
whole-collection tests rather than single-member addressing:

| `collection` | Array | Item type |
|---|---|---|
| `player.inventory` | `InventoryItem[]` | §6.10 |
| `player.relationships` | `RelationshipState[]` | §6.11 |
| `player.career.pendingApplications` | `JobApplication[]` | §6.8 |
| `player.education.enrollments` | `CourseEnrollment[]` | §6.7 |
| `player.education.credentials` | `Credential[]` | §6.7 |
| `player.projects` | `ProjectRuntimeState[]` | §6.12 |
| `player.businesses` | `BusinessRecord[]` | §6.12 |
| `world.npcs` | `NPCState[]` | §7.7 |

Naming anything else — a scalar path, an unlisted array, a typo — is Tier 1 `unknown_collection`
(§14), the same load-time rather than run-time failure `read_only_field` and
`numeric_natural_key` already give a malformed `Modifier`/id.

**Each item resolves only its own declared fields — never a joined content definition.** The
resolver `collection` returns is, per item, the same generic dotted-path walk `resolveField`
(above) already does over `SimulationKindState` — `where`'s `field` paths are relative to one
array element, so `{ field: "condition", operator: "greater_than", value: 0 }` inside an
`exists.where` against `player.inventory` reads `InventoryItem.condition` directly. **This is
a real, stated limitation, not an oversight:** an `InventoryItem` carries `definitionId` but
not the `ItemDefinition.category` it names, so "any owned car" is authorable as
`{ exists: { collection: "player.inventory", where: { field: "definitionId", operator: "in",
value: ["item-sedan", "item-hatchback"] } } }` — enumerating the matching definition ids — but
not as a `category` test, exactly as `resolveField`'s own generic walk never resolves anything
`SimulationKindState` doesn't literally store. Joining a collection member against its content
definition would need the resolver to carry campaign content alongside state, which
`ConditionResolver` (04 §18) has no seam for; widening that seam is out of scope here and is
recorded as an open item in `90-decisions.md`'s W105.5 entry rather than invented on the spot.

**Nesting.** A nested `exists`/`count` inside a `where` resolves its own `collection` against
this same table, rooted at state, never at the enclosing item: every collection name has one
meaning at every depth. Its own `where` is relative to *its* collection's item, not the
enclosing one.

**A `where` field must be declared by its collection's item type.** Every `field` leaf inside a
`where` — at any depth under `all`/`any`/`not`, up to the next nested `exists`/`count`, which
re-roots it — is checked at load time against the item type the table above names for that
collection:

- **The legal fields are the item type's own properties whose declared type is a scalar** —
  `number` (including `Cents`), `string` (including `LocKey` and string-literal unions), or
  `boolean`. A path is exactly one segment. A dotted path into an array- or object-typed
  property is not legal, even where the property itself is declared: `NPCState.memories`,
  `.availability` and `.flags` are the three such properties among the eight item types today,
  so `{ field: "flags.met", … }` against `world.npcs` is rejected. Anything else — a field the
  type does not declare, such as `category` against `player.inventory` — fails with
  `unknown_collection_field` (§10, §14).
- **An optional property (declared `?`) is legal, but only under `equals`, `not_equals`, `in`
  and `not_in`.** Any other operator on an optional field fails with `optional_field_operator`.
  The reason is the frozen evaluator (04 §18), not this kind: a present field compares
  normally, but an absent one reaches `compare` as `undefined`, where `equals`/`in` do not match,
  `not_equals`/`not_in` do — which is §18's own idiom for authoring "field is absent" — and
  every other operator throws during play. The Tier 1 rule is what keeps a load-valid campaign
  from reaching that throw. It covers optionality only: an operator mismatched with a
  *present* field's type (`has_tag` against a `number`) is not checked here.

The runtime walk stays non-throwing; once this check holds, an undeclared field can no longer
reach it. Neither check depends on content — the eight item types are closed — so the legal
set is engine-owned and fixed per engine version, like the collection table itself.

`count`'s own comparison (04 §18's `CountCondition`) is always a match total against a number —
"a pending application exists" is `exists`, "at least two owned cars" is `count`. Neither needs
a per-kind extension beyond the table above; both are the frozen core mechanism, finally given
somewhere real to point.

---
