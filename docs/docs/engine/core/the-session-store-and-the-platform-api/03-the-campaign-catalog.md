---
title: '7.3 The Campaign Catalog'
sidebar_label: '7.3 The Campaign Catalog'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.3 The Campaign Catalog

`listCampaigns` is the only operation a client calls **before a session exists**, and it was the
one operation written as though it could not fail and could not wait. Two consequences followed,
and this section settles both.

```typescript
listCampaigns(profileId?: string): Promise<CampaignCatalog>;
```

**It is asynchronous because a store is not required to hold its campaigns in memory.** The
synchronous signature made that a silent requirement: a `fetch`-backed `SessionStore` could not
satisfy it at all, so the first host to try prefetched every summary at composition time and
closed over them. That works and is not what the contract said — it said a store must already be
a registry before it is a store. Every other query on this interface is already `Promise`-
returning; this one was the outlier, not the norm.

**The result carries the strings, so a catalog is renderable without a session.** `titleKey`
stays a `LocKey` — it is not resolved into the summary — and `CampaignCatalog.strings` is the
table that resolves it. This is `getStrings` (§7) applied one layer earlier, for the same reason
and with the same property: no locale is baked into a returned DTO, and a client never
string-matches English.

**`strings` carries exactly the keys the summaries carry, and nothing else.** It is not the
registry's table. That bound is load-bearing rather than an optimization: the full table holds
every node's authored prose, so shipping it to a visitor choosing a campaign would hand out the
whole of every story before a session began — a spoiler leak dressed as a convenience, and
precisely the reach-past-the-boundary this section exists to close. A catalog that grows a new
`LocKey` grows its table by that key.

**The catalog is titles and progress. It is never content.** No node, no variable schema, no
choice, no achievement definition, no `Campaign.content` in any form. A client that needs those
starts a session.

**Order is the registry's own iteration order**, which registry assembly fixes when it freezes
(§10.1), and this section does not impose a sort on top of it. Two calls against one registry
return the same order; a client that wants a different one applies its own.

#### Progress, and the `profileId` that gates it

`progress` is present on a summary **iff** `listCampaigns` was given a `profileId`, and absent
otherwise — an anonymous catalog reports nothing, matching §7.1's *anonymous by default*. When
present:

- **`discovered`** is the number of distinct `TerminalRecord.terminalId`s the profile holds for
  that `campaignId` (§7.1).
- **`total`** is what `Kind.terminalCount` (§3.2) reports for that campaign. A kind that omits
  `terminalCount` yields **no `progress` object at all** for its campaigns, even with a
  `profileId` supplied — a `discovered` with no denominator is worse than silence, because it
  renders as progress toward an unknown target.

**Counts only. Never ids.** The catalog says *three of seven*, never *which three*, and never
*which seven*. Ending ids are authored content, and a list of them is a table of contents for
endings the player has not found — the projection boundary (§9) applied to a surface that sits
outside any projection. This is the whole of the "hidden ending" protection, and it is
structural: there is no field for an id to travel in.

**A profile is read here and nowhere near resolution.** This is a query on the store, which
already owns the `ProfileStore`; `advance`, `project` and `initialState` are untouched and still
cannot see a profile. That line matters more than it looks: a projection that varied by profile
would no longer be reproducible from `{ seed, actionLog }`, and the determinism harness (§14)
would be asserting something weaker than it claims to. Progress is store-assembled precisely so
that it cannot reach the kind.

**Degradation matches §7.1's.** A missing or corrupt profile yields `discovered: 0` with its
`ProfileWarning` raised through the same path, never a failed catalog. A player cannot be
stopped from browsing campaigns because a progress number could not be read.

#### Migrating callers

**This is a breaking change to the package root, and it is meant to be caught by the compiler.**
`listCampaigns(): CampaignSummary[]` and `listCampaigns(): Promise<CampaignCatalog>` share no
usable call site: an iteration over the old return value does not type-check against a
`Promise`, and awaiting it yields an object rather than an array. Every existing caller —
the text client, the MCP `list_campaigns` tool, and any host — fails to build until it is
updated, which is the intended outcome. A signature that silently accepted the old shape would
leave a caller reading `undefined` at runtime.

The migration is mechanical and is stated so no caller has to derive it:

```typescript
// before
const campaigns = store.listCampaigns();
render(campaigns);

// after
const { campaigns, strings } = await store.listCampaigns(profileId);
render(campaigns, strings);
```

**In-memory stores are unaffected in behaviour**, only in shape: a store that holds its
registry resolves the promise immediately and does no I/O. Asynchrony is what the signature
*permits*, not what it requires.

**The operation count does not change, and the API coverage checklist stays at ten rows.**
`listCampaigns` is still one operation and `list_campaigns` is still its one MCP tool
([`09-clients.md`](../../09-clients.md) §4). Resolving the catalog's strings *inside* the operation
rather than beside it is what keeps that one-to-one mapping intact — the count is checkable by
counting, and this change leaves the count alone. (§7.4 adds three operations and moves the
count to thirteen; what is stated here — that *this* change left it alone — is unaffected.)
