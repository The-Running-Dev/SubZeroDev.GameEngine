---
title: '16. Save Migration (W102)'
sidebar_label: '16. Save Migration (W102)'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 16. Save Migration (W102)

04 §10.2 owns the two-axis mechanism — `Kind.migrateState` for a kind-state shape change, then
`Campaign.migrateState` for a content-id remap, with `replayCompatible: false` sticky forward
and idempotence against its own output. This section owns only what is specific to a
**published** simulation campaign: how the campaign axis is expressed as data, so it survives
the JSON round trip a portable document makes.

**Why data and not a function.** `Campaign.migrateState` is a function, and JSON carries no
functions — the same wall `story-graph` hit and answered by splitting the migration into a
generic engine-owned walk plus a per-campaign table (`src/engine/src/portable/format.ts`,
`migrateFromContent`). A life sim needs the same answer for a stronger reason: it is the kind
whose games are measured in years, so it is the kind where "a content revision cannot reach an
existing save" is a ceiling on the product rather than an inconvenience.

```typescript
/** Sits on the simulation arm of `PortableCampaignBody` (04 §19), beside the story-graph
 *  arm's own `PortableMigration`. Reattached as `Campaign.migrateState` by `fromPortable`. */
interface SimulationMigration {
  /** The only `fromVersion` this migration accepts; anything else fails the load with
   *  `migration_failed` (04 §12). Same single-version gate `PortableMigration` uses — a chain
   *  of versions is a chain of published documents, not a list inside one. */
  readonly fromVersion: string;
  /** Applied in array order, left to right. Order is the author's and is deterministic; a
   *  domain may appear in more than one step. */
  readonly steps: readonly SimulationMigrationStep[];
}

type SimulationMigrationStep =
  /** Every reference to a key of `map`, in the named domain, becomes that key's value. */
  | { readonly op: "remap"; readonly domain: SimulationIdDomain;
      readonly map: Readonly<Record<string, string>> }
  /** Every reference to one of `ids` is dropped: removed from a collection that holds many,
   *  left absent at a site that holds one. */
  | { readonly op: "remove"; readonly domain: SimulationIdDomain;
      readonly ids: readonly string[] }
  /** A single-valued reference site left absent by the steps before it takes `id`. Never
   *  overwrites a site that still holds a resolving reference. */
  | { readonly op: "default"; readonly domain: SimulationIdDomain; readonly id: string }
  /** Every surviving reference in the domain must resolve against the new campaign's
   *  collection. One that does not fails the load with `migration_failed`. */
  | { readonly op: "require"; readonly domain: SimulationIdDomain };
```

**`SimulationIdDomain` is derived, not enumerated here.** It is a closed union with exactly one
member per `SimulationCampaign` collection whose ids `SimulationKindState` (§2, §6) actually
holds a reference to — jobs a player is employed in, courses enrolled, the housing occupied, the
items owned, the events on cooldown, the goals the game and each rival carry, and so on. Removing
a `goal` takes it out of `goals`, so it no longer holds off the all-goals ending; a goal the new
version adds is not given to an existing save. The union and the **reference-site table** that
gives each member its list of state paths are declared together in one engine-owned module, so
the two cannot disagree; a Tier 1 check (§14) rejects a `SimulationMigration` naming a domain
the table does not cover. Enumerating the members in this document instead would be the third
count in this file to outlive the units that changed it — §3's system list and §10's code table
are the first two, and both are recorded here as having drifted.

**Every step is data, and the walk is engine-owned code.** There is no host callback anywhere
on this path, and there cannot be: a migration definitionally changes `serialize()` output, and
06 §2 admits a host only where it cannot. That is the same rule 04 §10.2 already states, and it
is what makes a published campaign safe to fetch — a portable document can ask for a remap, it
cannot ship behaviour.

**What the four ops cover, and what they refuse.** Together they express the whole of a content
revision's reach into an existing save: an id was renamed (`remap`), an id was withdrawn
(`remove`), a slot the game requires must not be left empty (`default`), and nothing may survive
pointing at content that no longer exists (`require`). They cannot add state, move a week,
change a balance, or award anything — 04 §10.2's *neither may invent play* rule, made structural
here rather than merely asserted, because the vocabulary has no verb for it.

**Failure is the existing vocabulary, unchanged.** A `fromVersion` that does not match, a
`require` that finds a dangling reference, a `default` naming an id absent from the new campaign,
or a throw anywhere in the walk all produce `migration_failed`; a `campaignVersion` mismatch on a
document carrying no migration produces `save_requires_migration`. Both are 04 §12 base codes
that have existed since W31 and neither is widened. Nothing is partially written: the walk
produces a new `kindState` or it produces a rejection, and `SessionStore.loadGame` writes no
session record on a rejection.
