---
title: '17. Identifier Conventions'
sidebar_label: '17. Identifier Conventions'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 17. Identifier Conventions

One fixed shape for every id, so validation, tooling, debugging, and authoring can rely
on it. A peer-review recommendation, adopted before content scales.

| Kind of id | Shape | Example |
|---|---|---|
| Campaign | `kebab-case` | `bulgaria-bureaucracy` |
| Node | `snake_case` | `government_office` |
| Choice | `snake_case`, unique within its node | `begin_again` |
| Variable | `snake_case` | `office_visits` |
| Achievement | `snake_case` | `it_builds_character` |
| Ending | `snake_case` | `it_builds_character` |
| `LocKey` (localization) | dotted, `type.id[.field]` | `event.pipe_disaster.title`, `choice.wait`, `stat.money` |
| Reason code | `snake_case` verb/state | `requirement_unmet` |

Rules: ids are stable once published (a rename is a migration, §10.2); ids are ASCII
`[a-z0-9_-]` only; `LocKey`s namespace by content type so string tables stay navigable.
Tier-1 validation (§11) enforces the character set and uniqueness.

**Composed ids** (§10.4) are the one exception to the character set. When a host includes a
module under an alias, composition rewrites the module's kind-scoped ids — for story-graph its
node, variable and achievement ids (03 §1.1) — to `<alias>::<id>`. Nested includes chain:
a module that itself includes `b` contributes `a::b::x` to its host. `:` appears in no other
id, and no authored id may contain it: an authored id, alias or `LocKey` with a `:` fails
`invalid_identifier` (Tier 1), so a composed id can never collide with an authored one.
Each segment of a composed id still has its category's shape. Campaign ids, `LocKey`s and
reason codes are never composed.
