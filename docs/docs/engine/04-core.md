---
sidebar_label: Core Specification
---

# Core Specification

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

**Document status:** Revision 1 — the platform core, as types

**Reading order:** logically the core *underlies* the kinds; the filename is `04` only to
avoid renumbering. Read after [`02-architecture.md`](02-architecture.md), before or
alongside [`03-story-graph-kind.md`](03-story-graph-kind.md) — which is the order the
sidebar presents, stated in `docs/sidebar.ts` rather than taken from the filename prefix.

> **Scope of this document**
>
> The game-agnostic core, defined as types: the `GameState` envelope, the **Kind
> interface** (the seam every kind implements), the platform engine API, the session
> store, generic scenes/actions, projection, the content registry, tiered validation,
> reason codes, randomness, serialization/save/migration, the determinism harness, and
> the MCP tool schemas.
>
> `02-architecture` made the decisions; this turns each into a type. Named ≠ defined ≠
> buildable — that lesson, from `games/`, applied
> to the platform.

**Reused, not re-derived.** The seeded RNG (`RngState`, PCG32, `deriveStream`) and
canonical serialization are already built and verified in `src/engine/src/core/`
([Engine Package](/docs/guide/engine-package)), and were
first specified in `games/04-engine-specification.md` §3, §2.1. This document references
them and does not restate the algorithms.

> **What `games/04-engine-specification.md` is, and is not.** It is a 104 KB engine
> specification in the companion game project,
> [SubZeroDev.GameOfLife](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife) — the
> document **this one was derived from**. It is cited throughout these specs, and every such
> citation is **provenance, not authority**.
>
> For anything the core owns — the engine API, randomness, save and serialization, testing,
> package layout, conditions, projections — **this document supersedes it.** Where the two
> disagree, this one is correct, and the older text should be read as the draft that led
> here rather than as a second opinion.
>
> **It is no longer authoritative for anything.** It was, for one thing: the **`simulation`
> kind's own** content and resolution model (its §5, §7–§10, §12, §14), held upstream until a
> contract existed in *this* repository against the Kind seam (§3). That contract exists —
> [`10-simulation-kind.md`](10-simulation-kind.md), whole as of its Revision 2, expressed
> against §3 the way [`03-story-graph-kind.md`](03-story-graph-kind.md) is, with every type
> `SimulationKindState` names and every resolution mechanic that dispatches on them specified
> here. Its §15 records what was ported and what each pass found.
>
> What remains upstream is *provisional balance*, not contract: drift rates, scenario
> economics, `demandBand` thresholds, and the housing-quality formula, indexed in
> [`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md) §2 as needing a balancing pass. Numbers, not shape
> — and a number this repository has not yet chosen is not a rule living somewhere else.

---

**Topics**

| Section | Topic |
|---|---|
| 1 | [The Two Layers of "Engine"](core/01-the-two-layers-of-engine.md) |
| 2 | [The GameState Envelope](core/02-the-gamestate-envelope.md) |
| 3 | [The Kind Interface — The Seam](core/03-the-kind-interface-the-seam.md) |
| 4 | [Registration and the Pure Engine](core/04-registration-and-the-pure-engine.md) |
| 5 | [Configuration](core/05-configuration.md) |
| 6 | [Scenes and Actions (Generic)](core/06-scenes-and-actions-generic.md) |
| 7 | [The Session Store and the Platform API](core/07-the-session-store-and-the-platform-api.md) |
| 8 | [Randomness](core/08-randomness.md) |
| 9 | [Projection](core/09-projection.md) |
| 10 | [Content, Saves, Migration](core/10-content-saves-migration.md) |
| 11 | [Tiered Validation](core/11-tiered-validation.md) |
| 12 | [Reason Codes, State Changes, Messages](core/12-reason-codes-state-changes-messages.md) |
| 13 | [The MCP Surface](core/13-the-mcp-surface.md) |
| 14 | [Determinism Harness](core/14-determinism-harness.md) |
| 15 | [How the Story-Graph Kind Plugs In](core/15-how-the-story-graph-kind-plugs-in.md) |
| 16 | [What This Unblocks](core/16-what-this-unblocks.md) |
| 17 | [Identifier Conventions](core/17-identifier-conventions.md) |
| 18 | [Frozen Primitives](core/18-frozen-primitives.md) |
| 19 | [Published Narrative Authoring](core/19-published-narrative-authoring.md) |
| 20 | [The Ordered System Pipeline](core/20-the-ordered-system-pipeline.md) |

**Headings**

- <a id="1-the-two-layers-of-engine"></a>[1. The Two Layers of "Engine"](core/01-the-two-layers-of-engine.md#1-the-two-layers-of-engine)
  - <a id="11-internal-modules"></a>[1.1 Internal Modules](core/01-the-two-layers-of-engine.md#11-internal-modules)
- <a id="2-the-gamestate-envelope"></a>[2. The `GameState` Envelope](core/02-the-gamestate-envelope.md#2-the-gamestate-envelope)
- <a id="3-the-kind-interface--the-seam"></a>[3. The Kind Interface — The Seam](core/03-the-kind-interface-the-seam.md#3-the-kind-interface--the-seam)
  - <a id="31-kindcontext"></a>[3.1 KindContext](core/03-the-kind-interface-the-seam.md#31-kindcontext)
  - <a id="32-kindoutcome--terminal-identity-a-host-can-read"></a>[3.2 `KindOutcome` — Terminal Identity a Host Can Read](core/03-the-kind-interface-the-seam.md#32-kindoutcome--terminal-identity-a-host-can-read)
- <a id="4-registration-and-the-pure-engine"></a>[4. Registration and the Pure Engine](core/04-registration-and-the-pure-engine.md#4-registration-and-the-pure-engine)
- <a id="5-configuration"></a>[5. Configuration](core/05-configuration.md#5-configuration)
- <a id="6-scenes-and-actions-generic"></a>[6. Scenes and Actions (Generic)](core/06-scenes-and-actions-generic.md#6-scenes-and-actions-generic)
- <a id="7-the-session-store-and-the-platform-api"></a>[7. The Session Store and the Platform API](core/07-the-session-store-and-the-platform-api.md#7-the-session-store-and-the-platform-api)
  - <a id="71-the-profile-store"></a>[7.1 The Profile Store](core/the-session-store-and-the-platform-api/01-the-profile-store.md#71-the-profile-store)
    - <a id="kind-owned-cross-game-data"></a>[Kind-owned cross-game data](core/the-session-store-and-the-platform-api/01-the-profile-store.md#kind-owned-cross-game-data)
    - <a id="invariants"></a>[Invariants](core/the-session-store-and-the-platform-api/01-the-profile-store.md#invariants)
  - <a id="72-host-persistence--the-record-store-beneath-the-session-store"></a>[7.2 Host Persistence — The Record Store Beneath the Session Store](core/the-session-store-and-the-platform-api/02-host-persistence-the-record-store-beneath-the-session-store.md#72-host-persistence--the-record-store-beneath-the-session-store)
  - <a id="73-the-campaign-catalog"></a>[7.3 The Campaign Catalog](core/the-session-store-and-the-platform-api/03-the-campaign-catalog.md#73-the-campaign-catalog)
    - <a id="progress-and-the-profileid-that-gates-it"></a>[Progress, and the `profileId` that gates it](core/the-session-store-and-the-platform-api/03-the-campaign-catalog.md#progress-and-the-profileid-that-gates-it)
    - <a id="migrating-callers"></a>[Migrating callers](core/the-session-store-and-the-platform-api/03-the-campaign-catalog.md#migrating-callers)
  - <a id="74-session-lifecycle--listing-branching-deleting"></a>[7.4 Session Lifecycle — Listing, Branching, Deleting](core/the-session-store-and-the-platform-api/04-session-lifecycle-listing-branching-deleting.md#74-session-lifecycle--listing-branching-deleting)
    - <a id="listing"></a>[Listing](core/the-session-store-and-the-platform-api/04-session-lifecycle-listing-branching-deleting.md#listing)
    - <a id="deleting-a-save"></a>[Deleting a save](core/the-session-store-and-the-platform-api/04-session-lifecycle-listing-branching-deleting.md#deleting-a-save)
    - <a id="deleting-a-session"></a>[Deleting a session](core/the-session-store-and-the-platform-api/04-session-lifecycle-listing-branching-deleting.md#deleting-a-session)
    - <a id="branching"></a>[Branching](core/the-session-store-and-the-platform-api/04-session-lifecycle-listing-branching-deleting.md#branching)
    - <a id="reproducing-a-stored-session-from-its-log"></a>[Reproducing a stored session from its log](core/the-session-store-and-the-platform-api/04-session-lifecycle-listing-branching-deleting.md#reproducing-a-stored-session-from-its-log)
    - <a id="capturing-a-session"></a>[Capturing a session](core/the-session-store-and-the-platform-api/04-session-lifecycle-listing-branching-deleting.md#capturing-a-session)
    - <a id="authorization-is-host-owned-and-sessionstore-stays-caller-agnostic"></a>[Authorization is host-owned, and `SessionStore` stays caller-agnostic](core/the-session-store-and-the-platform-api/04-session-lifecycle-listing-branching-deleting.md#authorization-is-host-owned-and-sessionstore-stays-caller-agnostic)
    - <a id="error-semantics"></a>[Error semantics](core/the-session-store-and-the-platform-api/04-session-lifecycle-listing-branching-deleting.md#error-semantics)
    - <a id="invariants-1"></a>[Invariants](core/the-session-store-and-the-platform-api/04-session-lifecycle-listing-branching-deleting.md#invariants)
    - <a id="the-coverage-checklist-moves-to-fourteen"></a>[The coverage checklist moves to fourteen](core/the-session-store-and-the-platform-api/04-session-lifecycle-listing-branching-deleting.md#the-coverage-checklist-moves-to-fourteen)
  - <a id="75-the-persistence-conformance-suite"></a>[7.5 The Persistence Conformance Suite](core/the-session-store-and-the-platform-api/05-the-persistence-conformance-suite.md#75-the-persistence-conformance-suite)
- <a id="8-randomness"></a>[8. Randomness](core/08-randomness.md#8-randomness)
- <a id="9-projection"></a>[9. Projection](core/09-projection.md#9-projection)
  - <a id="91-the-copy-boundary--the-kernel-owns-it"></a>[9.1 The Copy Boundary — the Kernel Owns It](core/09-projection.md#91-the-copy-boundary--the-kernel-owns-it)
- <a id="10-content-saves-migration"></a>[10. Content, Saves, Migration](core/10-content-saves-migration.md#10-content-saves-migration)
  - <a id="101-content-registry"></a>[10.1 Content Registry](core/10-content-saves-migration.md#101-content-registry)
    - <a id="the-authoring--registry-boundary"></a>[The Authoring → Registry Boundary](core/10-content-saves-migration.md#the-authoring--registry-boundary)
  - <a id="102-save-envelope-and-migration"></a>[10.2 Save Envelope and Migration](core/10-content-saves-migration.md#102-save-envelope-and-migration)
  - <a id="103-why-not-event-sourcing"></a>[10.3 Why Not Event Sourcing](core/10-content-saves-migration.md#103-why-not-event-sourcing)
  - <a id="104-campaign-composition"></a>[10.4 Campaign Composition](core/10-content-saves-migration.md#104-campaign-composition)
- <a id="11-tiered-validation"></a>[11. Tiered Validation](core/11-tiered-validation.md#11-tiered-validation)
    - <a id="which-string-table-validation-checks-against"></a>[Which string table validation checks against](core/11-tiered-validation.md#which-string-table-validation-checks-against)
- <a id="12-reason-codes-state-changes-messages"></a>[12. Reason Codes, State Changes, Messages](core/12-reason-codes-state-changes-messages.md#12-reason-codes-state-changes-messages)
- <a id="13-the-mcp-surface"></a>[13. The MCP Surface](core/13-the-mcp-surface.md#13-the-mcp-surface)
  - <a id="131-the-command"></a>[13.1 The command](core/13-the-mcp-surface.md#131-the-command)
  - <a id="132-the-descriptors-export"></a>[13.2 The descriptors export](core/13-the-mcp-surface.md#132-the-descriptors-export)
  - <a id="133-the-wire-mapping"></a>[13.3 The wire mapping](core/13-the-mcp-surface.md#133-the-wire-mapping)
  - <a id="134-the-data-directory"></a>[13.4 The data directory](core/13-the-mcp-surface.md#134-the-data-directory)
  - <a id="135-the-checkers-report"></a>[13.5 The checker's report](core/13-the-mcp-surface.md#135-the-checkers-report)
  - <a id="136-game-engine-check"></a>[13.6 `game-engine check`](core/13-the-mcp-surface.md#136-game-engine-check)
  - <a id="137-game-engine-check-mcp"></a>[13.7 `game-engine check-mcp`](core/13-the-mcp-surface.md#137-game-engine-check-mcp)
- <a id="14-determinism-harness"></a>[14. Determinism Harness](core/14-determinism-harness.md#14-determinism-harness)
- <a id="15-how-the-story-graph-kind-plugs-in"></a>[15. How the Story-Graph Kind Plugs In](core/15-how-the-story-graph-kind-plugs-in.md#15-how-the-story-graph-kind-plugs-in)
- <a id="16-what-this-unblocks"></a>[16. What This Unblocks](core/16-what-this-unblocks.md#16-what-this-unblocks)
- <a id="17-identifier-conventions"></a>[17. Identifier Conventions](core/17-identifier-conventions.md#17-identifier-conventions)
- <a id="18-frozen-primitives"></a>[18. Frozen Primitives](core/18-frozen-primitives.md#18-frozen-primitives)
- <a id="19-published-narrative-authoring"></a>[19. Published Narrative Authoring](core/19-published-narrative-authoring.md#19-published-narrative-authoring)
- <a id="20-the-ordered-system-pipeline"></a>[20. The Ordered System Pipeline](core/20-the-ordered-system-pipeline.md#20-the-ordered-system-pipeline)
