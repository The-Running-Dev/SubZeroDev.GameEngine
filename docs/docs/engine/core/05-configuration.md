---
title: '5. Configuration'
sidebar_label: '5. Configuration'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 5. Configuration

```typescript
interface NewGameConfig {
  campaignId: string;
  seed?: string;                 // omitted → the store generates one and records it
  audience?: ProjectionAudience; // default "player"
  kindProfileData?: unknown;     // §7.1 — the resolved cross-game slice, not the profile
}
```

The kind is not named here — it is a property of the campaign (`Campaign.kindId`),
resolved from the registry. A client starts a game by campaign; whether that campaign
is a story graph or a simulation is invisible to it.

> **`kindProfileData` is an *input*, and that is the whole of why it sits here.** §7.1's
> standing rule is that nothing in resolution reads a profile, and §7's is that `profileId`
> never appears on this type or in `GameState`. Both survive: the session store reads the
> profile, extracts and migrates the slice for this campaign's kind, and writes the **resolved
> value** into the config it hands the pure engine. No identity travels, and no ambient read
> happens during resolution — by the time `advance` runs, whatever the kind kept from the slice
> is ordinary `kindState`.
>
> **Putting it anywhere else breaks the replay oracle.** `ReplayFixture.config` is a
> `NewGameConfig` (07 §2), so a value carried here is captured with the fixture and reproduces;
> a value reaching `initialState` through `KindContext` instead would not be, and a captured
> session that started from a profile would silently stop being reproducible — the oracle would
> still pass while asserting something weaker than it claims. That is the same objection
> `90-decisions.md` records against feeding a profile into `KindContext` for *projection*,
> applied to initialization, and it points the same way. `08-session-capture.md` §2's privacy
> rule is met by construction rather than by exception: what travels is kind-declared content
> ids and integers, the same category as `ActionParams`, and never `profileId`.
>
> **The type is `unknown` for the same reason `GameState.kindState` is** (§2): the core must
> not depend on a kind. It is opaque here, opaque on the profile record (§7.1), and typed only
> inside the kind that declared it.

---
