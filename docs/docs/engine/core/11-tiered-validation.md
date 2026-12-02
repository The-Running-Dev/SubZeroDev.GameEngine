---
title: '11. Tiered Validation'
sidebar_label: '11. Tiered Validation'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 11. Tiered Validation

Every campaign is validated before the registry is frozen. The core runs the
tiers; the kind supplies the checks via `validateCampaign`.

```typescript
interface ValidationResult {
  ok: boolean;                   // false iff any Tier-1 error
  errors: ValidationError[];     // Tier 1 — hard fail
  warnings: ValidationWarning[]; // Tier 2 — load but flag
}

interface ValidationError {
  code: ReasonCode;
  messageKey: LocKey;
  path?: string;                 // where in the campaign
  details?: Readonly<Record<string, string | number | boolean>>;
}
interface ValidationWarning {
  code: ReasonCode;
  messageKey: LocKey;
  path?: string;
  details?: Readonly<Record<string, string | number | boolean>>;   // e.g. restore's (§4)
}
```

- **Tier 1 — load-time, hard fail:** referential integrity, schema conformance, declared
  variables, path validity, duplicate ids, missing string keys. (Story-graph's Tier 1 is
  03 §11.)
- **Tier 2 — load-time, warning:** unreachable content, unexpected cycles, and
  `no_reachable_choice` — a campaign that settles straight to an ending with no choice
  node reachable from the start. It loads and plays (§3, `InitialStateResult.status` reports
  `"ended"` immediately); the warning tells an author their campaign is non-interactive
  without forbidding a deliberate vignette or a single-scene test fixture.
- **Tier 3 — simulation-time:** unwinnable campaigns, dead-end states — found by
  running, not reading. **Not part of load**, and not part of §14 either: the determinism
  harness compares a build against itself and cannot answer whether an ending is reachable.
  Tier 3 is an **author-facing check run out of band** — `npm run validate-campaign` in the
  engine package, tooling rather than shipped engine code (architecture §9.2).

  Its one contractual property is what a *clean* result means. The search is bounded by
  construction — an explored-state cap, a turn-depth cap, and the same settle-step cap the
  real engine enforces — so it reports `bounded` whenever any cap was reached anywhere. **A
  bounded result means "not proven", never "passed."** A caller that reads the two as the
  same thing gets a guarantee the checker never offered: it declines to credit an ending
  found exactly at a cap, precisely so it never claims to have explored more than it did.

Why tiered: "the engine validates AI-authored content" (architecture §9) is only a
safety property once you say *what validation is* and *what is decidable when*. AI output
is data; all data goes through the same tiers, whatever produced it.

#### Which string table validation checks against

Two of this section's requirements look like they need each other's output. Every campaign
must be validated *before* the registry is frozen (above), and §12 requires that a registered
reason code with no localized message fails validation — but the final merged string table on
`ContentRegistry` is a *product* of registry assembly (§10.1), which runs after validation
clears. Read literally, neither could go first.

They are not in conflict, because "a `LocKey` resolves" is scoped per campaign, not against
the merged table:

- **A campaign's own `LocKey`s** — `titleKey`, and everything `Kind.validateCampaign` reaches
  inside `content` — are checked against **that campaign's built string table**, the
  `BuiltCampaign.strings` the authoring builder lifted out of its source (§10.1). That table
  is complete for the campaign by construction: a key it authored but did not lift cannot
  exist. Merging adds other campaigns' keys, which this campaign has no business referencing
  anyway, so the merged table would not make the check stricter — only later.
- **Reason-code messages** are checked against **the declaring kind's own message table**,
  once per kind rather than once per campaign, and against the core's shipped
  `core.reason.*` set for the base codes. A kind therefore fails registry construction for a
  gap in its own vocabulary before its messages ever reach the merge.

So the ordering is: validate each campaign against its own strings and each used kind against
its own messages; only then assemble, merging core, kind and campaign strings and freezing
both maps. `buildValidatedContentRegistry`
(`src/engine/src/core/validation/tiered.ts`) is the sanctioned entry point that runs them in
that order, and it threads each used kind's messages into assembly so the frozen table
carries them.

For a pack set rather than a single campaign batch, `buildValidatedPackRegistry(packs:
readonly ContentPack[], kinds: KindRegistry): CommandResult<ContentRegistry>` (same file) is
the sanctioned entry point (11 §3, W76): it runs `resolvePacks` (§7 below) to fold the set,
then this same validate-and-assemble sequence against the folded campaigns and string table,
and reattaches the fold's `resolution` id — neither stage alone can produce a validated,
`resolution`-stamped registry. It is exported from the package root alongside
`buildValidatedContentRegistry`.

**Composition runs first, in both entry points** (§10.4). Each entry point composes every
campaign that declares an include or receives an attachment, and only then validates — so the
ordering above becomes *compose, validate, assemble*. A composition failure is a Tier 1 error
like any other: it is reported in the same `errors` list, and the registry is never built. A
composed host's own string table, for the per-campaign check above, is its built strings
**united with those of every module it composed**, transitively. A module's `LocKey`s stay
unprefixed (03 §1.1), so the host's content references them by their own keys. This is not the
silent cross-campaign dependency the note below rules out: the include declares it and pins its
version.

> **This is a clarification of scope, not a weakening.** Nothing here permits an unresolved
> key into a frozen registry. The merged table is a superset of every per-campaign table plus
> the core's and the kinds' own, so a key that resolves in the narrower table resolves in the
> wider one; checking early is strictly earlier, not looser. What it does rule out is a
> campaign silently depending on a *different* campaign's authored string — which the merged
> table would have let through, and which is a real drift surface, since pack resolution
> (11 §6) can change what else is in that table without this campaign changing at all.

---
