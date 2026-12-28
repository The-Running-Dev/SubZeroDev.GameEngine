---
title: '7. Content Definition Types'
sidebar_label: '7. Content Definition Types'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 7. Content Definition Types

Jobs, courses, housing, items, events, NPCs, goals, scenarios, agents (upstream §14.1–§14.9),
plus `Modifier` and `Reward` (upstream §13.3–§13.4) — simulation mechanics hanging off
`Condition`, not condition operators, so they belong here rather than in §8. Ported below —
the field-level port `plans/36-simulation-kind-programme.md` proposed as W29 and cut as
**W34**, sized against upstream §13.3–§13.4 and §14.1–§14.9.

These are **campaign data**, loaded through the content registry (04 §10.1) exactly as
story-graph campaigns are. A simulation campaign is `kindId: "simulation"` plus data
conforming to this kind's schema — the same core/kind/campaign split (architecture §1), with
no new loading mechanism.

**Two subsections (§7.7, §7.10) are the exception, by design, not drift.** `NPCState` is
runtime state (already forward-referenced from `WorldState`, §2.2), not campaign data — placed
beside its content-side counterpart (`NPCDefinition`) because the two are read together
constantly, the same reason `JobOpening` (§2.2, runtime) and `JobDefinition` (§7.2, content) are
described near each other in prose even though they live in different top-level sections. §7.10
has a *third* category alongside them: `AgentStrategy` is engine-owned code (a function member
cannot be campaign JSON at all) and never appears in content — though how a campaign actually
selects one is itself an open gap, not yet settled by any field this contract declares; §7.10
records it rather than assuming an answer. Every other subsection here is campaign data
throughout.

**This is about the campaign wrapper's own identity, not every individual definition's `id`.**
A campaign-level `id`/`version`/`titleKey` — the simulation-kind analogue of
`StoryGraphCampaign` — lives on the core `Campaign` envelope and would be the envelope-
duplication defect (04 §10.1) to restate here. Each *individual* content definition below
still needs its own `id`, the same way `03-story-graph-kind.md`'s own `Choice`,
`AchievementDefinition` and every node do: a campaign declares many jobs, many events, many
goals, and each needs to be addressable on its own terms. `JobDefinition.id` names one job
among many a campaign declares; it is not the campaign's own identity.

Every type below references `Requirement`/`RequirementType` (§8.1) and `GameAction`'s own
schema (§4.2) by name.
