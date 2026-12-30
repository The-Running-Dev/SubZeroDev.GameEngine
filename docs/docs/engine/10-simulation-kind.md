---
sidebar_label: Simulation Kind
---

# Simulation Kind — Contract

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

**Document status:** Revision 2 — **the contract is whole.** Every type `SimulationKindState`
(§2) names, the content definition types a real campaign will declare, and the resolution
mechanics that dispatch on them are all specified in this repository. §15 records what was
ported, in what order, and the findings each pass surfaced — no field-level detail remains
upstream as a gap in this contract's shape.

**Kind:** `simulation`

> **Scope of this document**
>
> The second engine-owned kind, expressed against the Kind seam
> ([`04-core.md`](04-core.md) §3) the way
> [`03-story-graph-kind.md`](03-story-graph-kind.md) is. It reconciles the model in
> `games/04-engine-specification.md` with the `GameState` envelope, the one-action model,
> projection, reason codes, events and terminal identity.
>
> It is **not** a port of that document. Roughly half of it is core material `04-core` now
> owns and is cited, not re-derived, from here; the kind-specific half is restated in full
> below — see §15 for what was ported, in what order, and why.

---

**Topics**

| Section | Topic |
|---|---|
| 1 | [What This Kind Is](simulation-kind/01-what-this-kind-is.md) |
| 2 | [KindState — What Belongs Here](simulation-kind/02-kindstate-what-belongs-here.md) |
| 3 | [The Turn Is a Week](simulation-kind/03-the-turn-is-a-week.md) |
| 4 | [Actions — One Model, Richer Verbs](simulation-kind/04-actions-one-model-richer-verbs.md) |
| 5 | [Resolution and StateChange](simulation-kind/05-resolution-and-statechange.md) |
| 6 | [Player State](simulation-kind/06-player-state.md) |
| 7 | [Content Definition Types](simulation-kind/07-content-definition-types.md) |
| 8 | [Conditions and Requirements](simulation-kind/08-conditions-and-requirements.md) |
| 9 | [Projection](simulation-kind/09-projection.md) |
| 10 | [Reason Codes](simulation-kind/10-reason-codes.md) |
| 11 | [Events](simulation-kind/11-events.md) |
| 12 | [Terminal Identity](simulation-kind/12-terminal-identity.md) |
| 13 | [Determinism](simulation-kind/13-determinism.md) |
| 14 | [Validation](simulation-kind/14-validation.md) |
| 15 | [What Was Ported, and What Was Found Along the Way](simulation-kind/15-what-was-ported-and-what-was-found-along-the-way.md) |
| 16 | [Save Migration (W102)](simulation-kind/16-save-migration-w102.md) |
| 17 | [Content Adoption](simulation-kind/17-content-adoption.md) |

**Headings**

- <a id="1-what-this-kind-is"></a>[1. What This Kind Is](simulation-kind/01-what-this-kind-is.md#1-what-this-kind-is)
- <a id="2-kindstate--what-belongs-here"></a>[2. `KindState` — What Belongs Here](simulation-kind/02-kindstate-what-belongs-here.md#2-kindstate--what-belongs-here)
  - <a id="21-calendar-state"></a>[2.1 Calendar State](simulation-kind/02-kindstate-what-belongs-here.md#21-calendar-state)
  - <a id="22-world-state"></a>[2.2 World State](simulation-kind/02-kindstate-what-belongs-here.md#22-world-state)
    - <a id="contested-resource-resolution-w101"></a>[Contested-Resource Resolution (W101)](simulation-kind/02-kindstate-what-belongs-here.md#contested-resource-resolution-w101)
    - <a id="world-strangeness"></a>[World Strangeness](simulation-kind/02-kindstate-what-belongs-here.md#world-strangeness)
    - <a id="chain-scope-and-where-a-profile-chain-lives"></a>[Chain Scope, and Where a Profile Chain Lives](simulation-kind/02-kindstate-what-belongs-here.md#chain-scope-and-where-a-profile-chain-lives)
  - <a id="23-effects-opportunities-and-scheduled-events"></a>[2.3 Effects, Opportunities, and Scheduled Events](simulation-kind/02-kindstate-what-belongs-here.md#23-effects-opportunities-and-scheduled-events)
    - <a id="status-effect-lifecycle"></a>[Status Effect Lifecycle](simulation-kind/02-kindstate-what-belongs-here.md#status-effect-lifecycle)
    - <a id="opportunity-lifecycle"></a>[Opportunity Lifecycle](simulation-kind/02-kindstate-what-belongs-here.md#opportunity-lifecycle)
    - <a id="scheduled-event-lifecycle"></a>[Scheduled Event Lifecycle](simulation-kind/02-kindstate-what-belongs-here.md#scheduled-event-lifecycle)
    - <a id="pending-event-response-lifecycle"></a>[Pending Event Response Lifecycle](simulation-kind/02-kindstate-what-belongs-here.md#pending-event-response-lifecycle)
  - <a id="24-goal-state"></a>[2.4 Goal State](simulation-kind/02-kindstate-what-belongs-here.md#24-goal-state)
  - <a id="25-economy-state"></a>[2.5 Economy State](simulation-kind/02-kindstate-what-belongs-here.md#25-economy-state)
- <a id="3-the-turn-is-a-week"></a>[3. The Turn Is a Week](simulation-kind/03-the-turn-is-a-week.md#3-the-turn-is-a-week)
- <a id="4-actions--one-model-richer-verbs"></a>[4. Actions — One Model, Richer Verbs](simulation-kind/04-actions-one-model-richer-verbs.md#4-actions--one-model-richer-verbs)
  - <a id="41-the-weekly-action-plan"></a>[4.1 The Weekly Action Plan](simulation-kind/04-actions-one-model-richer-verbs.md#41-the-weekly-action-plan)
  - <a id="42-action-types"></a>[4.2 Action Types](simulation-kind/04-actions-one-model-richer-verbs.md#42-action-types)
- <a id="5-resolution-and-statechange"></a>[5. Resolution and `StateChange`](simulation-kind/05-resolution-and-statechange.md#5-resolution-and-statechange)
  - <a id="51-resolver-dispatch"></a>[5.1 Resolver Dispatch](simulation-kind/05-resolution-and-statechange.md#51-resolver-dispatch)
  - <a id="52-the-resolution-pipeline"></a>[5.2 The Resolution Pipeline](simulation-kind/05-resolution-and-statechange.md#52-the-resolution-pipeline)
  - <a id="53-per-action-outcome"></a>[5.3 Per-Action Outcome](simulation-kind/05-resolution-and-statechange.md#53-per-action-outcome)
- <a id="6-player-state"></a>[6. Player State](simulation-kind/06-player-state.md#6-player-state)
  - <a id="61-base-and-derived-values"></a>[6.1 Base and Derived Values](simulation-kind/06-player-state.md#61-base-and-derived-values)
  - <a id="62-the-shared-actor-shape"></a>[6.2 The Shared Actor Shape](simulation-kind/06-player-state.md#62-the-shared-actor-shape)
  - <a id="63-identity"></a>[6.3 Identity](simulation-kind/06-player-state.md#63-identity)
  - <a id="64-finances"></a>[6.4 Finances](simulation-kind/06-player-state.md#64-finances)
  - <a id="65-needs"></a>[6.5 Needs](simulation-kind/06-player-state.md#65-needs)
  - <a id="66-attributes"></a>[6.6 Attributes](simulation-kind/06-player-state.md#66-attributes)
  - <a id="67-education"></a>[6.7 Education](simulation-kind/06-player-state.md#67-education)
  - <a id="68-career"></a>[6.8 Career](simulation-kind/06-player-state.md#68-career)
  - <a id="69-housing"></a>[6.9 Housing](simulation-kind/06-player-state.md#69-housing)
  - <a id="610-inventory"></a>[6.10 Inventory](simulation-kind/06-player-state.md#610-inventory)
  - <a id="611-relationships"></a>[6.11 Relationships](simulation-kind/06-player-state.md#611-relationships)
  - <a id="612-projects-and-businesses--runtime-state-w101"></a>[6.12 Projects and Businesses — Runtime State (W101)](simulation-kind/06-player-state.md#612-projects-and-businesses--runtime-state-w101)
- <a id="7-content-definition-types"></a>[7. Content Definition Types](simulation-kind/07-content-definition-types.md#7-content-definition-types)
  - <a id="71-modifiers-and-rewards"></a>[7.1 Modifiers and Rewards](simulation-kind/content-definition-types/01-modifiers-and-rewards.md#71-modifiers-and-rewards)
  - <a id="72-jobs"></a>[7.2 Jobs](simulation-kind/content-definition-types/02-jobs.md#72-jobs)
  - <a id="73-courses"></a>[7.3 Courses](simulation-kind/content-definition-types/03-courses.md#73-courses)
  - <a id="74-housing"></a>[7.4 Housing](simulation-kind/content-definition-types/04-housing.md#74-housing)
  - <a id="75-items"></a>[7.5 Items](simulation-kind/content-definition-types/05-items.md#75-items)
  - <a id="76-events"></a>[7.6 Events](simulation-kind/content-definition-types/06-events.md#76-events)
  - <a id="77-npcs--definition-and-runtime-state"></a>[7.7 NPCs — Definition and Runtime State](simulation-kind/content-definition-types/07-npcs-definition-and-runtime-state.md#77-npcs--definition-and-runtime-state)
  - <a id="78-goals-scenarios-and-difficulty"></a>[7.8 Goals, Scenarios, and Difficulty](simulation-kind/content-definition-types/08-goals-scenarios-and-difficulty.md#78-goals-scenarios-and-difficulty)
  - <a id="79-supporting-definitions"></a>[7.9 Supporting Definitions](simulation-kind/content-definition-types/09-supporting-definitions.md#79-supporting-definitions)
  - <a id="710-agents--engine-owned-strategy-definition-and-runtime-state"></a>[7.10 Agents — Engine-Owned Strategy, Definition, and Runtime State](simulation-kind/content-definition-types/10-agents-engine-owned-strategy-definition-and-runtime-state.md#710-agents--engine-owned-strategy-definition-and-runtime-state)
  - <a id="711-the-campaign-envelope-and-weekly-tuning"></a>[7.11 The Campaign Envelope and Weekly Tuning](simulation-kind/content-definition-types/11-the-campaign-envelope-and-weekly-tuning.md#711-the-campaign-envelope-and-weekly-tuning)
  - <a id="712-projects-and-businesses-w101"></a>[7.12 Projects and Businesses (W101)](simulation-kind/content-definition-types/12-projects-and-businesses-w101.md#712-projects-and-businesses-w101)
  - <a id="713-event-chains-w102"></a>[7.13 Event Chains (W102)](simulation-kind/content-definition-types/13-event-chains-w102.md#713-event-chains-w102)
  - <a id="714-remaining-campaign-physics-524"></a>[7.14 Remaining Campaign Physics (#524)](simulation-kind/content-definition-types/14-remaining-campaign-physics-524.md#714-remaining-campaign-physics-524)
  - <a id="715-week-rules-employment-needs-possessions-and-rent-s212"></a>[7.15 Week Rules: Employment, Needs, Possessions and Rent (S212)](simulation-kind/content-definition-types/15-week-rules-employment-needs-possessions-and-rent-s212.md#715-week-rules-employment-needs-possessions-and-rent-s212)
  - <a id="716-week-rules-checks-rewards-planning-and-money-s212"></a>[7.16 Week Rules: Checks, Rewards, Planning and Money (S212)](simulation-kind/content-definition-types/16-week-rules-checks-rewards-planning-and-money-s212.md#716-week-rules-checks-rewards-planning-and-money-s212)
  - <a id="717-a-limit-on-borrowing-s215"></a>[7.17 A Limit on Borrowing (S215)](simulation-kind/content-definition-types/17-a-limit-on-borrowing-s215.md#717-a-limit-on-borrowing-s215)
  - <a id="718-rivals-that-live-the-week-s216"></a>[7.18 Rivals That Live the Week (S216)](simulation-kind/content-definition-types/18-rivals-that-live-the-week-s216.md#718-rivals-that-live-the-week-s216)
  - <a id="719-savings-that-come-back-out-s217"></a>[7.19 Savings That Come Back Out (S217)](simulation-kind/content-definition-types/19-savings-that-come-back-out-s217.md#719-savings-that-come-back-out-s217)
  - <a id="720-raises-with-a-wait-and-a-ceiling-s218"></a>[7.20 Raises With a Wait and a Ceiling (S218)](simulation-kind/content-definition-types/20-raises-with-a-wait-and-a-ceiling-s218.md#720-raises-with-a-wait-and-a-ceiling-s218)
  - <a id="721-work-scored-by-the-job-s219"></a>[7.21 Work Scored by the Job (S219)](simulation-kind/content-definition-types/21-work-scored-by-the-job-s219.md#721-work-scored-by-the-job-s219)
- <a id="8-conditions-and-requirements"></a>[8. Conditions and Requirements](simulation-kind/08-conditions-and-requirements.md#8-conditions-and-requirements)
  - <a id="81-requirements"></a>[8.1 Requirements](simulation-kind/08-conditions-and-requirements.md#81-requirements)
  - <a id="82-collections-for-existscount-w1055"></a>[8.2 Collections for `exists`/`count` (W105.5)](simulation-kind/08-conditions-and-requirements.md#82-collections-for-existscount-w1055)
- <a id="9-projection"></a>[9. Projection](simulation-kind/09-projection.md#9-projection)
- <a id="10-reason-codes"></a>[10. Reason Codes](simulation-kind/10-reason-codes.md#10-reason-codes)
- <a id="11-events"></a>[11. Events](simulation-kind/11-events.md#11-events)
- <a id="12-terminal-identity"></a>[12. Terminal Identity](simulation-kind/12-terminal-identity.md#12-terminal-identity)
- <a id="13-determinism"></a>[13. Determinism](simulation-kind/13-determinism.md#13-determinism)
- <a id="14-validation"></a>[14. Validation](simulation-kind/14-validation.md#14-validation)
- <a id="15-what-was-ported-and-what-was-found-along-the-way"></a>[15. What Was Ported, and What Was Found Along the Way](simulation-kind/15-what-was-ported-and-what-was-found-along-the-way.md#15-what-was-ported-and-what-was-found-along-the-way)
  - <a id="151-companion-lifecycle-mirror-w1031"></a>[15.1 Companion Lifecycle Mirror (W103.1)](simulation-kind/15-what-was-ported-and-what-was-found-along-the-way.md#151-companion-lifecycle-mirror-w1031)
- <a id="16-save-migration-w102"></a>[16. Save Migration (W102)](simulation-kind/16-save-migration-w102.md#16-save-migration-w102)
- <a id="17-content-adoption"></a>[17. Content Adoption](simulation-kind/17-content-adoption.md#17-content-adoption)
