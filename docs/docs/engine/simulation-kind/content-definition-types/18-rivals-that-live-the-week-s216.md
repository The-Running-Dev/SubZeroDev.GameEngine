---
title: '7.18 Rivals That Live the Week (S216)'
sidebar_label: '7.18 Rivals That Live the Week (S216)'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.18 Rivals That Live the Week (S216)

`SimulationCampaign.rivalRules?: "full"`. Absent is the earlier behaviour (§7.10, §7.11), with no
change to state or view.

Under `"full"`:

- **Own week.** `AgentState.life?: RivalLife` holds the rival's time used, effects, offers,
  events, openings, cooldowns, chains, strangeness and resolution. A rival starts from the
  scenario's cash, inventory, traits and goals and the campaign's `startingEffects`, plus the
  difficulty's `rivalStartingAdvantages`. A saved `life` is checked field by field, as the
  player's own state is.
- **Same rules.** A rival's actions pass the player's `canExecute` and resolve through the
  player's resolvers and week systems. It reads only what its own client would be offered
  (`RivalTurn`) and draws from streams named for it, so it moves none of the player's draws.
- **Turn.** At `end_week` each rival is asked for one action at a time, at most
  `RivalConfig.planningDepth` (a positive integer, absent is 14). `AgentStrategy.selectActions`
  takes the turn as an optional third argument.
- **No hindsight.** The rival chooses on the preview the player plans with (§7.16), where nothing
  left to chance has happened. The finished plan is then resolved with its draws, in order, and an
  entry they have made impossible is skipped.
- **Answers first.** While a response is pending the rival does nothing else, as the player cannot.
  Where its strategy offers no legal answer it is given the cheapest in money, then time, then the
  last listed. Answers count towards `planningDepth` and are never cut off by it. A rival with no
  legal answer takes no further action that week; the response stays pending, the week ends, and
  it is asked again the next.
- **A held week withholds gains and applies losses.** For a rival whose week ends with such a
  response still pending: a goal's run does not count up, and resets where its condition is false,
  as in any week; no goal completes; no wage is paid; it is not hired or promoted (so it takes no
  limited post, and an application stays pending); no course is passed (it waits to be judged);
  job tenure, in the job and in all, does not grow (`startedWeek` moves with the week) and
  performance does not rise. It clears no warning, and the wait for the next raise (§7.20) does
  not run. Rent, needs, missed classes, warnings, dismissal and failure
  conditions apply. A response that arrives as the week ends holds nothing.
- **Scarcity.** A job, course seat or home a rival holds is refused to the player with
  `position_filled`. Where one week's hires or contested promotions exceed a job's positions,
  the larger success margin keeps the post, ties go to a roll seeded per job, and each loser's
  week is run again without it, drawing from the start of the same streams. Posts are judged again
  until none is overfull, since a loser may fall back to one already judged. The player resolves
  first for seats and homes.
- **Saying so.** A promotion kept back only because the post is taken is reported as
  `player.career.promotion.<jobId>.outcome = position_filled`, once per occupation: the player flag
  `post_taken:<jobId>` holds it until the post is free. `SimulationView.planning.taken` lists each
  limited job, home and course seat others hold all of, as `{ kind, targetId, by, reasonCode,
  messageKey }`, before anything is planned, and such a job is not `open` in `planning.jobs`.
  Absent where nothing is taken.
- **Contested promotions** are evaluated. Without `rivalRules` a contested path is skipped.
- **Winning.** In a classic scenario a rival that meets its goals ends the game with
  `rival_won` and `winnerId`, unless the player met or failed theirs that week.
- **Projection.** `SimulationView.rivals` carries `id`, `displayNameKey`, `status`, `jobId`,
  `highestTierAchieved`, `credentialLevels`, `milestonesMet`, `milestonesTotal`, `milestones`
  (`{ goalId, index, met }` per condition in the goal's top-level `all`) and `advantages` (the
  difficulty's `rivalStartingAdvantages` as `{ target, operation, value }`), and nothing else of
  the rival. A milestone is judged on the rival as its own week judged it. Once the game ends it also carries `resolution` (`{ resolution, winnerId? }`), the
  player's own outcome.

`difficultyId?: string` selects the difficulty that applies (`dangling_reference` when it does
not resolve). Under `"full"` an advantage's `value` is from −1,000,000 to 1,000,000. `planningDepth`
is a positive safe integer. `locationUnlocks?: "enforced"` makes `travel` enforce `unlockedBy`.

The `steady` and `climber` strategies name no campaign id. They read targets from goal
conditions and what a thing does from its definition. Both also move to a home whose
`happinessModifier` is at least 10 higher, once they hold the goals' credential, are not studying,
happiness is under the goals' floor plus 40, what the job pays them, raises included, is at least
1.2 times the home's weekly charge and money is left after the move: $1,000 for `steady`, $400 for
`climber`. A post of the same tier draws them only when it pays more than that. They sign from home before the shift when both fit in the week, and set out for home only when the move still fits
after the journey. `RivalTurn.content` carries `housing` for that, and `RivalTurn.takenHomes` the
homes with no unit left.
Where the campaign has `raises`, both ask for one once they hold the credential and are not
studying; `RivalTurn.content` carries `raises` for that. Where savings can be withdrawn and no goal
counts only the cash in hand, both keep their reserve and put by the rest, once that is over $600 and
they hold the credential. They take it all out when cash is under half the reserve.
`rivalInformationAccess` is not consumed.
No `kindVersion` moves: `life` is optional and a game without rivals keeps its shape.

---
