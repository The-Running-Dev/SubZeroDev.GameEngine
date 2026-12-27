---
sidebar_label: World-Graph Kind
---

# World-Graph Kind — Contract

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

**Document status:** Revision 5 — **authoritative runtime-state, campaign-content, and
resolution contract.** Concrete content and balance live with the game; §17 says exactly
what and why.

**Kind:** `world-graph`

**Reading order:** after [`04-core.md`](04-core.md) §3 (the seam) and
[`10-simulation-kind.md`](10-simulation-kind.md), which this most closely resembles.

> **Scope of this document**
>
> The third engine-owned kind, expressed against the Kind seam. It reconciles a spatial,
> many-agent, tick-driven world with the `GameState` envelope, the
> one-action model, projection, reason codes, events and terminal identity.
>
> It is **not** a game design. The flagship game built on this kind — **Sun Trap** — lives
> in [SubZeroDev.SunTrap](https://github.com/The-Running-Dev/SubZeroDev.SunTrap), the way
> Life in the Fast Lane lives in
> [SubZeroDev.GameOfLife](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife) — §17.

---

**Topics**

| Section | Topic |
|---|---|
| 1 | [What This Kind Is](world-graph-kind/01-what-this-kind-is.md) |
| 2 | [Why It Is a Kind](world-graph-kind/02-why-it-is-a-kind.md) |
| 3 | [KindState — What Belongs Here](world-graph-kind/03-kindstate-what-belongs-here.md) |
| 4 | [The Turn Is a Tick Batch](world-graph-kind/04-the-turn-is-a-tick-batch.md) |
| 5 | [Batch Invariance — and the Two Seam Changes It Forced](world-graph-kind/05-batch-invariance-and-the-two-seam-changes-it-forced.md) |
| 6 | [Actions — One Model, Spatial Verbs](world-graph-kind/06-actions-one-model-spatial-verbs.md) |
| 7 | [Scene, Available Actions, and the Parameter Problem](world-graph-kind/07-scene-available-actions-and-the-parameter-problem.md) |
| 8 | [Status, Win, Loss, and Terminal Identity](world-graph-kind/08-status-win-loss-and-terminal-identity.md) |
| 9 | [Determinism Beyond the Seed](world-graph-kind/09-determinism-beyond-the-seed.md) |
| 10 | [Projection](world-graph-kind/10-projection.md) |
| 11 | [Reason Codes](world-graph-kind/11-reason-codes.md) |
| 12 | [Events](world-graph-kind/12-events.md) |
| 13 | [StateChange at Batch Grain](world-graph-kind/13-statechange-at-batch-grain.md) |
| 14 | [Content, Definitions, and Packs](world-graph-kind/14-content-definitions-and-packs.md) |
| 15 | [Validation](world-graph-kind/15-validation.md) |
| 16 | [Replay](world-graph-kind/16-replay.md) |
| 17 | [What Remains in the Game Repository](world-graph-kind/17-what-remains-in-the-game-repository.md) |
| 18 | [Content Adoption](world-graph-kind/18-content-adoption.md) |

**Headings**

- <a id="1-what-this-kind-is"></a>[1. What This Kind Is](world-graph-kind/01-what-this-kind-is.md#1-what-this-kind-is)
- <a id="2-why-it-is-a-kind"></a>[2. Why It Is a Kind](world-graph-kind/02-why-it-is-a-kind.md#2-why-it-is-a-kind)
- <a id="3-kindstate--what-belongs-here"></a>[3. `KindState` — What Belongs Here](world-graph-kind/03-kindstate-what-belongs-here.md#3-kindstate--what-belongs-here)
  - <a id="31-initialstate"></a>[3.1 `initialState`](world-graph-kind/03-kindstate-what-belongs-here.md#31-initialstate)
  - <a id="32-runtime-state-type-contract-engine-owned"></a>[3.2 Runtime-State Type Contract (engine-owned)](world-graph-kind/03-kindstate-what-belongs-here.md#32-runtime-state-type-contract-engine-owned)
  - <a id="33-structural-answers-and-what-remains-the-games"></a>[3.3 Structural Answers, and What Remains the Game's](world-graph-kind/03-kindstate-what-belongs-here.md#33-structural-answers-and-what-remains-the-games)
  - <a id="34-canonical-collection-order"></a>[3.4 Canonical collection order](world-graph-kind/03-kindstate-what-belongs-here.md#34-canonical-collection-order)
- <a id="4-the-turn-is-a-tick-batch"></a>[4. The Turn Is a Tick Batch](world-graph-kind/04-the-turn-is-a-tick-batch.md#4-the-turn-is-a-tick-batch)
  - <a id="41-one-atomic-tick"></a>[4.1 One atomic tick](world-graph-kind/04-the-turn-is-a-tick-batch.md#41-one-atomic-tick)
  - <a id="42-tick-scratch-and-complete-comparators"></a>[4.2 Tick scratch and complete comparators](world-graph-kind/04-the-turn-is-a-tick-batch.md#42-tick-scratch-and-complete-comparators)
  - <a id="43-system-1--scenario"></a>[4.3 System 1 — `scenario`](world-graph-kind/04-the-turn-is-a-tick-batch.md#43-system-1--scenario)
  - <a id="44-system-2--guest-spawn"></a>[4.4 System 2 — `guest-spawn`](world-graph-kind/04-the-turn-is-a-tick-batch.md#44-system-2--guest-spawn)
  - <a id="45-system-3--guest-needs"></a>[4.5 System 3 — `guest-needs`](world-graph-kind/04-the-turn-is-a-tick-batch.md#45-system-3--guest-needs)
  - <a id="46-system-4--guest-service"></a>[4.6 System 4 — `guest-service`](world-graph-kind/04-the-turn-is-a-tick-batch.md#46-system-4--guest-service)
  - <a id="47-system-5--queues"></a>[4.7 System 5 — `queues`](world-graph-kind/04-the-turn-is-a-tick-batch.md#47-system-5--queues)
  - <a id="48-system-6--guest-intent"></a>[4.8 System 6 — `guest-intent`](world-graph-kind/04-the-turn-is-a-tick-batch.md#48-system-6--guest-intent)
  - <a id="49-system-7--guest-path"></a>[4.9 System 7 — `guest-path`](world-graph-kind/04-the-turn-is-a-tick-batch.md#49-system-7--guest-path)
  - <a id="410-system-8--guest-move"></a>[4.10 System 8 — `guest-move`](world-graph-kind/04-the-turn-is-a-tick-batch.md#410-system-8--guest-move)
  - <a id="411-system-9--task-generate"></a>[4.11 System 9 — `task-generate`](world-graph-kind/04-the-turn-is-a-tick-batch.md#411-system-9--task-generate)
  - <a id="412-system-10--task-assign"></a>[4.12 System 10 — `task-assign`](world-graph-kind/04-the-turn-is-a-tick-batch.md#412-system-10--task-assign)
  - <a id="413-system-11--staff-work"></a>[4.13 System 11 — `staff-work`](world-graph-kind/04-the-turn-is-a-tick-batch.md#413-system-11--staff-work)
  - <a id="414-system-12--construction"></a>[4.14 System 12 — `construction`](world-graph-kind/04-the-turn-is-a-tick-batch.md#414-system-12--construction)
  - <a id="415-system-13--buildings"></a>[4.15 System 13 — `buildings`](world-graph-kind/04-the-turn-is-a-tick-batch.md#415-system-13--buildings)
  - <a id="416-system-14--cleanliness-wear"></a>[4.16 System 14 — `cleanliness-wear`](world-graph-kind/04-the-turn-is-a-tick-batch.md#416-system-14--cleanliness-wear)
  - <a id="417-system-15--finance"></a>[4.17 System 15 — `finance`](world-graph-kind/04-the-turn-is-a-tick-batch.md#417-system-15--finance)
  - <a id="418-system-16--incidents"></a>[4.18 System 16 — `incidents`](world-graph-kind/04-the-turn-is-a-tick-batch.md#418-system-16--incidents)
  - <a id="419-system-17--objectives"></a>[4.19 System 17 — `objectives`](world-graph-kind/04-the-turn-is-a-tick-batch.md#419-system-17--objectives)
  - <a id="420-system-18--failure"></a>[4.20 System 18 — `failure`](world-graph-kind/04-the-turn-is-a-tick-batch.md#420-system-18--failure)
  - <a id="421-system-19--alerts"></a>[4.21 System 19 — `alerts`](world-graph-kind/04-the-turn-is-a-tick-batch.md#421-system-19--alerts)
  - <a id="422-system-20--tick-finalize"></a>[4.22 System 20 — `tick-finalize`](world-graph-kind/04-the-turn-is-a-tick-batch.md#422-system-20--tick-finalize)
  - <a id="423-worked-causal-trace"></a>[4.23 Worked causal trace](world-graph-kind/04-the-turn-is-a-tick-batch.md#423-worked-causal-trace)
- <a id="5-batch-invariance--and-the-two-seam-changes-it-forced"></a>[5. Batch Invariance — and the Two Seam Changes It Forced](world-graph-kind/05-batch-invariance-and-the-two-seam-changes-it-forced.md#5-batch-invariance--and-the-two-seam-changes-it-forced)
- <a id="6-actions--one-model-spatial-verbs"></a>[6. Actions — One Model, Spatial Verbs](world-graph-kind/06-actions-one-model-spatial-verbs.md#6-actions--one-model-spatial-verbs)
- <a id="7-scene-available-actions-and-the-parameter-problem"></a>[7. Scene, Available Actions, and the Parameter Problem](world-graph-kind/07-scene-available-actions-and-the-parameter-problem.md#7-scene-available-actions-and-the-parameter-problem)
- <a id="8-status-win-loss-and-terminal-identity"></a>[8. Status, Win, Loss, and Terminal Identity](world-graph-kind/08-status-win-loss-and-terminal-identity.md#8-status-win-loss-and-terminal-identity)
- <a id="9-determinism-beyond-the-seed"></a>[9. Determinism Beyond the Seed](world-graph-kind/09-determinism-beyond-the-seed.md#9-determinism-beyond-the-seed)
  - <a id="91-utility-eligibility-and-score"></a>[9.1 Utility eligibility and score](world-graph-kind/09-determinism-beyond-the-seed.md#91-utility-eligibility-and-score)
  - <a id="92-curves-multiplication-and-rounding"></a>[9.2 Curves, multiplication, and rounding](world-graph-kind/09-determinism-beyond-the-seed.md#92-curves-multiplication-and-rounding)
  - <a id="93-canonical-shortest-path"></a>[9.3 Canonical shortest path](world-graph-kind/09-determinism-beyond-the-seed.md#93-canonical-shortest-path)
  - <a id="94-exact-passive-rate-proration"></a>[9.4 Exact passive-rate proration](world-graph-kind/09-determinism-beyond-the-seed.md#94-exact-passive-rate-proration)
- <a id="10-projection"></a>[10. Projection](world-graph-kind/10-projection.md#10-projection)
- <a id="11-reason-codes"></a>[11. Reason Codes](world-graph-kind/11-reason-codes.md#11-reason-codes)
- <a id="12-events"></a>[12. Events](world-graph-kind/12-events.md#12-events)
- <a id="13-statechange-at-batch-grain"></a>[13. `StateChange` at Batch Grain](world-graph-kind/13-statechange-at-batch-grain.md#13-statechange-at-batch-grain)
- <a id="14-content-definitions-and-packs"></a>[14. Content, Definitions, and Packs](world-graph-kind/14-content-definitions-and-packs.md#14-content-definitions-and-packs)
  - <a id="141-source-and-runtime-campaign-roots"></a>[14.1 Source and runtime campaign roots](world-graph-kind/14-content-definitions-and-packs.md#141-source-and-runtime-campaign-roots)
  - <a id="142-shared-integer-reference-condition-and-effect-language"></a>[14.2 Shared integer, reference, condition, and effect language](world-graph-kind/14-content-definitions-and-packs.md#142-shared-integer-reference-condition-and-effect-language)
  - <a id="143-maps-terrain-scenery-placement-and-adjacency"></a>[14.3 Maps, terrain, scenery, placement, and adjacency](world-graph-kind/14-content-definitions-and-packs.md#143-maps-terrain-scenery-placement-and-adjacency)
  - <a id="144-products-buildings-queues-service-and-litter"></a>[14.4 Products, buildings, queues, service, and litter](world-graph-kind/14-content-definitions-and-packs.md#144-products-buildings-queues-service-and-litter)
  - <a id="145-guest-vocabularies-archetypes-and-staff-roles"></a>[14.5 Guest vocabularies, archetypes, and staff roles](world-graph-kind/14-content-definitions-and-packs.md#145-guest-vocabularies-archetypes-and-staff-roles)
  - <a id="146-scenarios-objectives-failures-incidents-policies-and-achievements"></a>[14.6 Scenarios, objectives, failures, incidents, policies, and achievements](world-graph-kind/14-content-definitions-and-packs.md#146-scenarios-objectives-failures-incidents-policies-and-achievements)
  - <a id="147-sourceruntime-aliases"></a>[14.7 Source/runtime aliases](world-graph-kind/14-content-definitions-and-packs.md#147-sourceruntime-aliases)
  - <a id="148-build-defaults-and-canonical-order"></a>[14.8 Build defaults and canonical order](world-graph-kind/14-content-definitions-and-packs.md#148-build-defaults-and-canonical-order)
  - <a id="149-w42-reconciliation"></a>[14.9 W42 reconciliation](world-graph-kind/14-content-definitions-and-packs.md#149-w42-reconciliation)
  - <a id="1410-w44-reconciliation"></a>[14.10 W44 reconciliation](world-graph-kind/14-content-definitions-and-packs.md#1410-w44-reconciliation)
- <a id="15-validation"></a>[15. Validation](world-graph-kind/15-validation.md#15-validation)
  - <a id="151-smallest-valid-sun-trap-shaped-source"></a>[15.1 Smallest valid Sun Trap-shaped source](world-graph-kind/15-validation.md#151-smallest-valid-sun-trap-shaped-source)
  - <a id="152-representative-invalid-source"></a>[15.2 Representative invalid source](world-graph-kind/15-validation.md#152-representative-invalid-source)
  - <a id="153-resolution-verification-matrix-for-w46w47"></a>[15.3 Resolution verification matrix for W46/W47](world-graph-kind/15-validation.md#153-resolution-verification-matrix-for-w46w47)
- <a id="16-replay"></a>[16. Replay](world-graph-kind/16-replay.md#16-replay)
- <a id="17-what-remains-in-the-game-repository"></a>[17. What Remains in the Game Repository](world-graph-kind/17-what-remains-in-the-game-repository.md#17-what-remains-in-the-game-repository)
- <a id="18-content-adoption"></a>[18. Content Adoption](world-graph-kind/18-content-adoption.md#18-content-adoption)
