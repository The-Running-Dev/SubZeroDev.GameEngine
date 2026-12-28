---
title: '7.13 Event Chains (W102)'
sidebar_label: '7.13 Event Chains (W102)'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.13 Event Chains (W102)

The content half of §2.2's `EventChainState`. One entry per chain a campaign declares, and the
only place `ChainScope` is authored.

```typescript
interface EventChainDefinition {
  id: string;              // what an EventDefinition's `chainId` (§7.6) names
  scope: ChainScope;       // §2.2 — "game" or "profile"
  labelKey?: LocKey;       // for a client listing chains in progress; nothing requires it
}
```

Added to the campaign envelope (§7.11) as one more optional collection:

```typescript
interface SimulationCampaign {
  // … §7.2–§7.12's collections and flat fields, unchanged …

  /** Absent means `[]`, which is every campaign shipped before this field: no chain is
   *  declared, so none is `"profile"`-scoped and none is seeded (§2.2). */
  eventChains?: readonly EventChainDefinition[];
}
```

**Authoring boundary (#472).** `SimulationCampaignSource` carries the optional
`eventChains` collection too. Its entries follow the core's source/runtime mirror rule
(04 §10.1): player-facing text is authored as `AuthoredText`, not as a raw `LocKey`.
The implemented `EventChainDefinitionSource` and `SimulationCampaignSource` declarations
live in `src/engine/src/kinds/simulation/source.ts`. The former mirrors
`EventChainDefinition` with `label?: AuthoredText` in place of `labelKey`; the latter carries
`eventChains?: readonly EventChainDefinitionSource[]`.

`EventChainDefinitionSource` is a public type export from `/authoring`, alongside
`EventDefinitionSource`; it is not added to the package root. `buildSimulationCampaign`
preserves each entry's `id` and `scope`, converts a present `label` through its existing
`take()` collector into `labelKey`, and includes that text in `authoredText` for registry
assembly. An omitted label produces no `labelKey` and registers no text. The core's existing
duplicate-key/text rules apply unchanged.

An omitted `eventChains` means no declared chains, exactly as on the runtime campaign.
The builder must omit the output key when the source omits it: existing source campaigns
produce byte-identical content and authored text. An explicitly supplied empty array remains
an empty array; declarations are mapped in source order. Event membership, chain progression,
validation, persistence and replay semantics are unchanged. Authors must not need to append
chain declarations after building a source campaign to satisfy Tier 1.

**It carries no step list, and that is the envelope-duplication rule applied one level down.**
A chain's membership and order are already fully determined by the events that declare
`chainId`/`chainStep` (§7.6). Restating them here would create a second source that can
disagree with the first, and the disagreement would be silent — the ledger in `CLAUDE.md`
records five instances of exactly this, and none of them was noticed by a gate.

**Tier 1 (§14) checks three things**, all of them the `dangling_reference`/`duplicate_id`
vocabulary already in §10:

- Two `EventChainDefinition`s sharing an `id` — `duplicate_id`.
- An `EventDefinition.chainId` naming no declared chain — `dangling_reference`. This is the
  check that makes `scope` reliably present for every chain that can actually fire, which is
  what §2.2's seeding rule depends on.
- A `"profile"`-scoped chain declared by a kind whose build has no `Kind.profileData` support —
  impossible by construction, since the member is declared alongside this section, and named
  here only so a reader does not go looking for a check that would have to exist if it were not.

A declared chain no `EventDefinition` ever references is `unreachable_content` at Tier 2, the
same as any other unreferenced definition.

---
