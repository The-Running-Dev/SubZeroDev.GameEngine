---
title: '15. What Was Ported, and What Was Found Along the Way'
sidebar_label: '15. What Was Ported, and What Was Found Along the Way'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 15. What Was Ported, and What Was Found Along the Way

**Nothing remains upstream as a gap in this contract's *shape*.** This section used to be
"What Remains Upstream" — a table of sections still to bring over.

> **"The shape is whole" is not "the systems are built" — read this claim narrowly.** What
> closed is the *specification*: every field `SimulationKindState` names has a type, every
> content definition a campaign needs is declared, and the dispatch mechanics that run
> against both are written down. What is emphatically **not** claimed is that the code
> behind them exists. Some of §3's end-of-week systems ship as deliberate, individually
> documented no-op stubs — real functions in the pipeline, running in the normative order and
> emitting `system.ran`, doing nothing else — because the "Stable Life" vertical slice needed
> only enough logic to prove a goal can be won and lost. §10's resolution table says the same
> thing from the other side, marking each code registered or not-yet-dispatched.
>
> **The count that used to sit in that sentence is gone, and its removal is the point.** It
> read "fourteen" and had been wrong since W57 inserted `week_limit` into §3's order — the
> third time a count in this section outlived the units that changed it. §3's list is the one
> place the systems are enumerated; count them there or not at all.
>
> **How many, and which, is not stated here — deliberately.** `90-decisions.md` carries the
> current list of which systems are stubs and what each still owes; §10's own table carries
> the per-code status. Neither is restated here, because a second copy drifts and the version
> that drifts is always the one in the document nobody updates when the code lands. This
> paragraph used to give both as counts, and both counts were wrong within two units of being
> written. Consult those two for "is this built?"; consult this section for "what is it
> supposed to do?" `plans/36-simulation-kind-
programme.md`'s four contract units (proposed there as W27–W30, assigned real numbers as each
was cut: **W32, W33, W34, and this one**) closed it a piece at a time:

| Unit | Upstream | Ported as |
|---|---|---|
| W32 | §5.1, §5.3–§5.6, §9.1 | §2.1–§2.5 (`CalendarState`, `WorldState`, effects/opportunities/scheduled events, `GoalState`, `EconomyState`), §4.1 (`WeeklyActionPlan`'s own shape) |
| W33 | §7, §8.1–§8.9 | §6.1–§6.11 (base/derived values, `ActorState` and its nine areas) |
| W34 | §13.3–§13.4, §14.1–§14.9 | §7.1–§7.10 (`Modifier`/`Reward`, every content definition type) |
| This unit | §9, §10, §12.2–§12.3, §13.2 | §4.2 (`ActionType`, `GameAction`), §5.1–§5.3 (resolver dispatch, the pipeline, per-action outcome), §3 (end-of-week order, goal/failure precedence), §8.1 (`Requirement`) |

Every field `SimulationKindState` (§2) names has a full shape. Every content definition type a
real campaign will need to declare is specified (§7). The mechanics that dispatch actions
against both are specified (§5). What remains genuinely upstream — §1–§4, §6, §11, §13.1,
§16–§18, §20 — is core material `04-core` already owns, cited here rather than re-derived,
exactly as it was before this programme started.

**Findings this pass surfaced, not merely transcription:**

- `ActorState` comes over whole, shared verbatim by the player and every rival (§6.2) — porting
  "player state" alone and adding rival support later was considered and rejected
  (`plans/36-simulation-kind-programme.md` Finding 1).
- `plans/36`'s own Finding 2 needed correcting, not just applying: it claimed upstream specifies
  no rounding rule for `Modifier.operation: "multiply"` against this kind's integer-cents money,
  and upstream in fact does — checked directly against the primary source while drafting §7.1,
  and the correction is recorded in `plans/32` and `plans/36` themselves, not only here.
- `AgentStrategy` (§7.10) is engine-owned code, not campaign data, despite upstream listing it
  alongside the content-definition types — a function member cannot be campaign JSON. How a
  campaign actually selects a rival's strategy is a genuine open gap, upstream included, not
  settled here.
- This kind's own runtime-validation result needed a name distinct from 04-core's
  `ValidationResult` (§5.3) — the two are different concepts upstream never had to
  disambiguate, having no load-time campaign-validation concept of its own.
- `ResolutionDebugInfo` (upstream §3.3) is superseded, not ported: this platform's
  `trace`-severity observability channel (05-observability.md) already serves the purpose it
  existed for, and `metadata.transparency` — the field it would gate on — lives outside
  `SimulationKindState` entirely (§2).
- `ChainScope`'s `"profile"` value (§2.2) had nowhere to persist — **closed by W102**, which
  gave the core `PlayerProfile.kindData` (04 §7.1) and this kind the `SimulationProfileData`
  slice that sits in it. The finding was right about the gap and right to refuse to invent the
  answer: what closed it is a core-side seam, not a simulation-side workaround. `Reward`'s own
  payload (§7.1) stays untyped exactly as upstream leaves it — still recorded as open rather
  than resolved, the same as `history`'s own status throughout this document.

**Nothing above changes what the seam looked like before this programme** — every finding is
detail hanging off it, or a genuine gap named rather than guessed at. What has changed is that
the upstream document is no longer where a reader has to go to find the shape of this kind's
own state and content; it is here, and upstream stays cited as provenance, exactly as
`04-core`'s own *Reused, not re-derived* note describes.

### 15.1 Companion Lifecycle Mirror (W103.1)

`SubZeroDev.GameOfLife` S6/S7 gave twelve upstream concepts an explicit `lifecycle-` region —
a creation paragraph and a retirement paragraph each. This mirrors all twelve against this
kind's own shape, concept by concept, rather than transcribing upstream prose: four map onto
core-owned envelope fields (§2's own table above) and are cited there rather than duplicated,
one is a still-open decision, and the remaining seven get the explicit creation/retirement
statement upstream's lifecycle region gives them, filling in where an existing section only
implied it.

**Mapped to the envelope, not restated here — duplicating them would be the envelope-
duplication defect §2 already names:**

- **`RngState`** — has no counterpart at all, deliberately (§2's table: "Nowhere"). A stream
  derives from `(seed, streamId)` (04-core §8); there is no persisted generator to create or
  retire.
- **`GameStatus`** — the envelope's own `status` (04-core §2), narrowed to
  `"active" | "ended" | "abandoned"` (§2's table). Its creation and mutation are the envelope's;
  this kind's own win/loss/week-limit distinction is `outcome()` (§12), not a second status.
- **`GameMetadata`** — the session-store record (04-core §7), outside replayable state
  entirely. Its lifecycle is 04-core's own contract.
- **`LoggedAction`** — the envelope's `actionLog`, the replay spine (04-core §2, §10.3;
  07-replay.md). Its append-only, never-pruned lifecycle is stated there, not per-kind.

`CalendarState` is *not* in this group despite upstream's naming: `04-core`'s envelope carries
no week or turn concept of its own, so there is nothing there for this kind to duplicate. It is
kind-owned (§2.1) and its lifecycle is stated below with the rest.

**Still an open decision, not a gap in this mirror:** **`HistoryEntry`** is not adopted into
`SimulationKindState`. §2 above states why — it overlaps `StateChange` and the event stream
closely enough that a third copy would be the same duplication defect, and adopting it needs
that overlap resolved first. Recorded as open in `90-decisions.md` §2; nothing here
contradicts shipped code, because the concept does not exist in this kind's state to have a
lifecycle.

**Kind-owned; creation and retirement stated explicitly:**

- **`CalendarState`** (§2.1). **Creation.** Constructed once by `initialState`, per-scenario:
  `currentWeek` begins at 1, `totalTimeUnits`/`committedTimeUnits`/`spentTimeUnits` at their
  starting values, satisfying §2.1's invariant from the first week. **Retirement.** No removal
  path — `end_week` (§3) mutates it every week, but the field itself is never replaced; it
  persists for the life of `SimulationKindState`.
- **`WorldState`** (§2.2), as a whole. **Creation.** Constructed once by `initialState`:
  `npcs` from content definitions (§7.7), `locations` as exactly one entry — the scenario's
  `startingLocationId`, `discovered` and `accessible` both `true` (§7.9, #425); no other
  authored location is added, and nothing adds one later — `jobMarket` empty, since only
  `search_for_work` writes it (§5.2), `chainStates` seeded per the Chain Scope rules already
  stated above — `"game"`-scoped empty, `"profile"`-scoped from `PlayerProfile.kindData`
  (W102) — `agents` from `ScenarioDefinition.rivals` (§7.8, W101), empty otherwise.
  **Retirement.** No removal path for the struct itself; it persists for the life of
  `SimulationKindState`. Each member's own removal is that member's lifecycle, already stated
  where it is declared — `StatusEffect` and `PendingEventResponse` immediately below,
  `Opportunity`/`ScheduledEvent` in §2.3, and a contested `JobOpening` slot's removal in the
  Contested-Resource Resolution note above.
- **`StatusEffect`** (§2.3) — already carries its own *Status Effect Lifecycle* subsection
  above; cited, not repeated.
- **`PendingEventResponse`** (§2.3) — already carries its own *Pending Event Response
  Lifecycle* subsection above; cited, not repeated.
- **`GoalState`** (§2.4). **Creation.** One `GoalState` per id in `ScenarioDefinition.goalIds`
  (§7.8), instantiated once by `initialState`; no other creation path, so a game's goal set is
  fixed at the start, matching upstream. **Retirement.** Already stated in §2.4: a `GoalState`
  is never removed once created — `status` transitions to `"completed"`/`"failed"`, and the
  entry stands afterward as a permanent record.
- **`EconomyState`** (§2.5). **Creation.** Constructed once by `initialState`, from a fixed
  baseline modified by `DifficultyDefinition.economyModifiers` (§7.8, §7.1). **Retirement.**
  No removal path, and — matching upstream's own finding, not diverging from it — §3's
  end-of-week system order names no dedicated economy system today, so nothing currently
  mutates `EconomyState` after creation; it persists unchanged for the life of the game.
- **`PlayerState`** (§6), as a whole. **Creation.** Constructed once by `initialState` as
  `SimulationKindState.player`, from the scenario's starting background, finances, location
  and inventory declarations (§7.8, §7.9) through the shared actor shape (§6.2) every rival
  also uses. **Retirement.** No removal path — it persists for the life of the game; at game
  end its `counters` fold into `PlayerProfile.lifetimeCounters`-equivalent profile data (§7.13,
  W102) through the same profile mirror `SimulationProfileData` already uses, which copies
  into a separate save artifact rather than retiring the field itself.

No contradiction with shipped simulation code surfaced while writing this mirror; where a
concept's mechanism turned out to need a decision rather than a citation (`HistoryEntry`,
`Reward`'s untyped payload), §2 and `90-decisions.md` already carried it before this pass.

---
