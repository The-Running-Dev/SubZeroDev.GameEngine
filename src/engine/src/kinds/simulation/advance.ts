/**
 * Simulation kind — `Kind.advance` (10-simulation-kind.md §4, §5).
 *
 * Contract: `10-simulation-kind.md` §4, §5.
 *
 * `plan.add`/`plan.remove`/`plan.clear` wrap `plan.ts`'s pure reducers; `end_week`
 * resolves every planned action through `RESOLVER_TABLE` (`resolvers.ts`, mostly still
 * stubs — §5's own callout), runs the end-of-week pipeline (`endOfWeek.ts`), then the next
 * week's start-of-week pipeline (`startOfWeek.ts`), and hands the player a fresh, empty
 * plan for the week that just started. `status` becomes `"ended"` when `outcome.ts`'s own
 * read of the resulting state resolves to a non-`null` `resolution` — real now that
 * `goals`/`failure` (`endOfWeek.ts`) are wired, where before nothing in this unit's own
 * logic could end a game.
 *
 * Two seams reconciliation (2026-08-08) wired here, both specified and neither previously
 * connected: each resolver's `ActionOutcome.messages` (§5.3) now reaches
 * `AdvanceResult.messages` instead of being dropped, and §6.2's automatic
 * `counters[change.reason]` fold now runs over every emitted `StateChange`. See
 * `foldCounters` below for the timing boundary the contract leaves open.
 *
 * Emits four of §11's eight events directly: `plan.changed` (debug) after any successful
 * `plan.*` action, `action.resolved` (debug) per planned action resolved during `end_week`,
 * and `week.ended` (info) once `end_week`'s own resolution completes — after
 * `runEndOfWeek`/`runStartOfWeek` have each emitted their own (`system.ran`/`effect.expired`
 * from both, `week.started` from `startOfWeek.ts`, `goal.achieved`/`goal.failed` from
 * `endOfWeek.ts`), so the full per-`end_week` stream is emitted in §3's own order.
 */

import type { ActionParams, AdvanceResult, KindContext } from "../../core/kernel/types.js";
import type { OutcomeMessage, StateChange } from "../../core/kernel/reasons.js";
import type { ValidationError } from "../../core/validation/types.js";
import { SIMULATION_EVENTS } from "./events.js";
import type { ActionType, GameAction } from "./plan.js";
import { addAction, removeAction, clearPlan, isActionType } from "./plan.js";
import { RESOLVER_TABLE, businessInstanceId, inventoryInstanceId, projectInstanceId } from "./resolvers.js";
import { jobCommitment, passedThresholds, runStartOfWeek } from "./startOfWeek.js";
import { resolveAction } from "./resolve.js";
import { planResult } from "./planning.js";
import { runEndOfWeek } from "./endOfWeek.js";
import { outcome as computeOutcome } from "./outcome.js";
import { simulationContent, type SimulationCampaign } from "./campaign.js";
import type { SimulationKindState } from "./state.js";
import { unaddressedPendingResponses } from "./state.js";
import { AGENT_STRATEGIES } from "./agentStrategies.js";
import { projectPublicWorldState } from "./view.js";

/** A rejection carries the player-facing message as well as the error (04 §3): `error`
 *  tells the core *that* the action failed, `messages` is what tells the player, and a
 *  client that renders only `messages` must not be handed silence. Same convention as
 *  `story-graph/advance.ts` and `world-graph/actions/common.ts`. */
function rejected(
  state: SimulationKindState,
  code: string,
  messageKey: string,
  details?: ValidationError["details"],
): AdvanceResult<SimulationKindState> {
  return {
    state,
    status: "active",
    changes: [],
    messages: [{ key: messageKey, visible: true }],
    error: { code, messageKey, ...(details !== undefined ? { details } : {}) },
  };
}

/** Structurally unreachable given this kind's own invariant (`initial.ts`: a live game
 *  always has a live plan) — thrown, the same defensive class as `mustDeserialize`'s own
 *  "can only happen via a foreign state" checks elsewhere in this engine. */
function requirePlan(state: SimulationKindState): NonNullable<SimulationKindState["plan"]> {
  if (state.plan === null) {
    throw new Error("simulation advance: state.plan is null — no unit in this kind ever produces that");
  }
  return state.plan;
}

/**
 * §6.2's **automatic** half of `counters`: one increment of `counters[change.reason]` per
 * emitted `StateChange`. The reason-code vocabulary is already a taxonomy of things that
 * happen, so "times evicted" and "checks failed" come free rather than needing a bespoke
 * counter each. The explicit half — a `"counter"`-type `Reward` (§7.1) — is separate and
 * unwired.
 *
 * Folding produces **no `StateChange` of its own**, deliberately: a counter that audited
 * itself would count its own audit record, and every emitted change would then emit
 * another. The count is bookkeeping *about* the audit trail, not part of it.
 *
 * Rebuilt in sorted key order per §2's sorted-iteration rule. `canonicalStringify` already
 * sorts keys, so this cannot change `serialize()` output — it is here because §2 states the
 * rule over `counters` (§6.2 calls it "the newest and the easiest to forget"), and a reader
 * should not have to know the serializer's behaviour to see the rule being kept.
 */
function foldCounters(state: SimulationKindState, changes: readonly StateChange[]): SimulationKindState {
  if (changes.length === 0) return state;

  const tallied: Record<string, number> = { ...state.player.counters };
  for (const change of changes) {
    tallied[change.reason] = (tallied[change.reason] ?? 0) + 1;
  }

  const counters: Record<string, number> = {};
  for (const key of Object.keys(tallied).sort()) counters[key] = tallied[key]!;

  return { ...state, player: { ...state.player, counters } };
}

/** An id one pending plan entry will mint when it resolves, while that entry is in the plan. */
function mintedByPlan(state: SimulationKindState, id: string, minter: ActionType, mint: (action: GameAction) => string): boolean {
  return (state.plan?.actions ?? []).some((action) => action.type === minter && mint(action) === id);
}

type TargetDomain = (id: string, state: SimulationKindState, content: SimulationCampaign) => boolean;

const job: TargetDomain = (id, _, content) => content.jobs.some((j) => j.id === id);
const course: TargetDomain = (id, _, content) => content.courses.some((c) => c.id === id);
const inventoryInstance: TargetDomain = (id, state) =>
  state.player.inventory.some((i) => i.instanceId === id) || mintedByPlan(state, id, "shop", inventoryInstanceId);
const opportunity: TargetDomain = (id, state) => state.activeOpportunities.some((o) => o.id === id);

/**
 * §4's target domains (S138): the ids each targeted `actionType` may name — campaign content,
 * an instance in state, or one a pending `shop`/`start_project`/`start_business` will mint.
 * A type absent here targets nothing, so `targetId` is not among its declared keys.
 */
const TARGET_DOMAINS: Readonly<Partial<Record<ActionType, TargetDomain>>> = {
  apply_for_job: job,
  enroll_course: course,
  attend_class: course,
  study: course,
  withdraw_course: course,
  move_housing: (id, _, content) => content.housing.some((h) => h.id === id),
  shop: (id, _, content) => content.items.some((i) => i.id === id),
  maintain_item: inventoryInstance,
  repair_item: inventoryInstance,
  sell_item: inventoryInstance,
  travel: (id, _, content) => content.locations.some((l) => l.id === id),
  socialize: (id, _, content) => content.npcs.some((n) => n.id === id),
  accept_opportunity: opportunity,
  decline_opportunity: opportunity,
  respond_to_event: (id, state) => state.pendingEventResponses.some((r) => r.id === id),
  start_project: (id, _, content) => content.projects.some((p) => p.id === id),
  work_on_project: (id, state) =>
    state.player.projects.some((p) => p.instanceId === id) || mintedByPlan(state, id, "start_project", projectInstanceId),
  start_business: (id, _, content) => content.businesses.some((b) => b.id === id),
  operate_business: (id, state) =>
    state.player.businesses.some((b) => b.instanceId === id) || mintedByPlan(state, id, "start_business", businessInstanceId),
};

/**
 * Whether `plan.add`'s raw `targetId` and `choiceId` name only what the game issued (S138).
 * Read from the params as logged, not from `buildAction`'s copy, which drops a non-string
 * `targetId`. An absent `targetId` is `end_week`'s to refuse, as before; a `choiceId` must be
 * offered by the pending response `targetId` names, so one with no such response is refused.
 */
function namesOnlyIssued(actionType: ActionType, params: ActionParams | undefined, state: SimulationKindState, content: SimulationCampaign): boolean {
  const targetId = params?.["targetId"];
  if (targetId !== undefined) {
    const domain = TARGET_DOMAINS[actionType];
    if (typeof targetId !== "string" || domain === undefined || !domain(targetId, state, content)) return false;
  }
  const choiceId = params?.["choiceId"];
  if (choiceId === undefined) return true;
  const response = state.pendingEventResponses.find((r) => r.id === targetId);
  return typeof choiceId === "string" && response !== undefined && response.availableChoiceIds.includes(choiceId);
}

/**
 * §4's params declaration, as data: the keys each `actionId` accepts, and for `plan.add` the
 * one extra key each `actionType` adds to `actionType` — with `targetId` only for a type that
 * has a target domain (S138). Acceptance is declaration (04 §3, S136) — a key outside this
 * table, including one valid for a different `actionType`, is `unexpected_params`, checked
 * before any value is read, so a rejected action never reaches the plan or the log.
 */
const PLAN_ADD_EXTRA_KEYS: Readonly<Partial<Record<ActionType, string>>> = {
  borrow_money: "amountCents",
  repay_debt: "amountCents",
  deposit_savings: "amountCents",
  invest: "amountCents",
  respond_to_event: "choiceId",
  operate_business: "close",
};
const DECLARED_KEYS: Readonly<Record<string, readonly string[]>> = {
  "plan.remove": ["index"],
  "plan.clear": [],
  "end_week": [],
};

function hasUndeclaredKey(params: ActionParams | undefined, declared: readonly string[]): boolean {
  return Object.keys(params ?? {}).some((key) => !declared.includes(key));
}

function planAddKeys(actionType: ActionType): readonly string[] {
  const extra = PLAN_ADD_EXTRA_KEYS[actionType];
  return [
    "actionType",
    ...(TARGET_DOMAINS[actionType] === undefined ? [] : ["targetId"]),
    ...(extra === undefined ? [] : [extra]),
  ];
}

function buildAction(id: string, params: ActionParams | undefined): GameAction | undefined {
  const actionType = params?.["actionType"];
  if (typeof actionType !== "string" || !isActionType(actionType)) return undefined;

  const targetId = params?.["targetId"];
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params ?? {})) {
    if (key === "actionType" || key === "targetId") continue;
    rest[key] = value;
  }

  return {
    id,
    type: actionType,
    actorId: "player",
    ...(typeof targetId === "string" ? { targetId } : {}),
    parameters: rest,
  };
}

/** What `end_week` would say about `action` added at the end of the plan (§7.16). Chance is
 *  taken as lost, so no draw is spent and none is revealed. */
function refusedAfterPlan(state: SimulationKindState, action: GameAction, ctx: KindContext): ValidationError | undefined {
  if (action.type === "custom") return { code: "action_not_available", messageKey: "core.reason.action_not_available" };
  const after = planResult(state, "player", ctx).state;
  return RESOLVER_TABLE[action.type].canExecute(after, action, ctx).errors[0];
}

/** §7.15 — the week's commitments the player did not choose, as changes. `time_commit` has
 *  already applied them. */
function commitmentChanges(state: SimulationKindState, content: SimulationCampaign): { changes: StateChange[]; messages: OutcomeMessage[] } {
  const job = jobCommitment(state, content);
  const need = passedThresholds(state, content).reduce((sum, t) => sum + (t.committedTimeUnits ?? 0), 0);
  const change = (reason: string): StateChange => ({
    path: "calendar.committedTimeUnits", op: "set", value: state.calendar.committedTimeUnits, reason, visible: true,
  });
  return {
    changes: [...(job > 0 ? [change("job_time_committed")] : []), ...(need > 0 ? [change("need_time_committed")] : [])],
    messages: need > 0 ? [{ key: "simulation.reason.need_time_committed", visible: true }] : [],
  };
}

export function advance(
  state: SimulationKindState,
  actionId: string,
  params: ActionParams | undefined,
  ctx: KindContext,
): AdvanceResult<SimulationKindState> {
  const declared = DECLARED_KEYS[actionId];
  if (declared !== undefined && hasUndeclaredKey(params, declared)) {
    return rejected(state, "unexpected_params", "simulation.reason.unexpected_params");
  }

  switch (actionId) {
    case "plan.add": {
      // `actionType` is the one value read before the key check: it picks which keys are
      // declared. An unrecognised type stays `unknown_action`, as before.
      const actionType = params?.["actionType"];
      if (typeof actionType !== "string" || !isActionType(actionType)) {
        return rejected(state, "unknown_action", "core.reason.unknown_action");
      }
      if (hasUndeclaredKey(params, planAddKeys(actionType))) {
        return rejected(state, "unexpected_params", "simulation.reason.unexpected_params");
      }
      const action = buildAction(`action-${ctx.seq}`, params);
      if (!action) {
        return rejected(state, "unknown_action", "core.reason.unknown_action");
      }
      if (action.type !== "respond_to_event" && unaddressedPendingResponses(state).length > 0) {
        return rejected(state, "event_response_pending", "simulation.reason.event_response_pending");
      }
      if (!namesOnlyIssued(actionType, params, state, simulationContent(ctx.campaign.content))) {
        return rejected(state, "unknown_target", "simulation.reason.unknown_target");
      }
      const content = simulationContent(ctx.campaign.content);
      if (content.planValidation === "strict") {
        const refusal = refusedAfterPlan(state, action, ctx);
        if (refusal) return rejected(state, refusal.code, refusal.messageKey);
      }
      const plan = addAction(requirePlan(state), action);
      ctx.emit.emit(SIMULATION_EVENTS.planChanged.name, SIMULATION_EVENTS.planChanged.severity, { data: { actionId: "plan.add" } });
      return { state: { ...state, plan }, status: "active", changes: [], messages: [] };
    }

    case "plan.remove": {
      const index = params?.["index"];
      const result = removeAction(requirePlan(state), typeof index === "number" ? index : NaN);
      if (!result.ok || !result.value) {
        const err = result.errors[0]!;
        return rejected(state, err.code, err.messageKey);
      }
      ctx.emit.emit(SIMULATION_EVENTS.planChanged.name, SIMULATION_EVENTS.planChanged.severity, { data: { actionId: "plan.remove" } });
      return { state: { ...state, plan: result.value }, status: "active", changes: [], messages: [] };
    }

    case "plan.clear": {
      const plan = clearPlan(requirePlan(state));
      ctx.emit.emit(SIMULATION_EVENTS.planChanged.name, SIMULATION_EVENTS.planChanged.severity, { data: { actionId: "plan.clear" } });
      return { state: { ...state, plan }, status: "active", changes: [], messages: [] };
    }

    case "end_week": {
      if (unaddressedPendingResponses(state).length > 0) {
        return rejected(state, "event_response_pending", "simulation.reason.event_response_pending");
      }
      const plan = requirePlan(state);
      const content = simulationContent(ctx.campaign.content);
      if (plan.actions.length === 0 && content.emptyPlanPolicy === "forbid") {
        return rejected(state, "plan_empty", "simulation.reason.plan_empty");
      }
      // §7.16 — whether a week is refused never depends on a roll: the whole plan is checked
      // on the preview, where every draw fails, before any draw is made.
      const strict = content.planValidation === "strict";
      if (strict) {
        const bad = planResult(state, "player", ctx).entries.find((e) => !e.ok);
        if (bad) return rejected(state, bad.reasonCode!, bad.messageKey!, { planIndex: bad.index, actionType: bad.actionType });
      }
      const weekStartEmployment = state.player.career.currentEmployment ?? null;
      const acceptedOffers: Record<string, string> = {};
      let working = state;
      const changes: StateChange[] = [];
      const messages: OutcomeMessage[] = [];
      const resolvedEvents: { actionId: string; actionType: string; degree: string }[] = [];

      for (const [planIndex, action] of plan.actions.entries()) {
        // §10: a week one planned action refuses names that action, by the index `plan.remove` takes.
        const culprit = { planIndex, actionType: action.type };
        if (action.type === "custom") {
          return rejected(state, "action_not_available", "core.reason.action_not_available", culprit);
        }
        const validation = RESOLVER_TABLE[action.type].canExecute(working, action, ctx);
        if (!validation.valid) {
          const err = validation.errors[0]!;
          if (!strict) return rejected(state, err.code, err.messageKey, culprit);
          // Only a draw that differed from the preview gets here: the entry costs nothing.
          changes.push({ path: `plan.actions.${planIndex}`, op: "set", value: err.code, reason: "action_skipped", visible: true });
          messages.push({ key: "simulation.reason.action_skipped", visible: true }, { key: err.messageKey, visible: true });
          continue;
        }
        const resolved = resolveAction(working, action, ctx);
        working = resolved.state;
        if (resolved.acceptedJobId !== undefined) acceptedOffers[action.actorId] = resolved.acceptedJobId;
        changes.push(...resolved.changes);
        // §5.3 declares `ActionOutcome.messages` and 04 §12 makes it the player-facing
        // channel.
        messages.push(...resolved.messages);
        resolvedEvents.push({ actionId: action.id, actionType: action.type, degree: resolved.outcome.degree });
      }

      // Rivals resolve after the player's own plan, in `WorldState.agents` order — never
      // interleaved with it (§7.10, W101; `90-decisions.md`'s W101 gate 4). Each rival's
      // `AgentStrategy.selectActions` decides from the same public view a client would see
      // (`projectPublicWorldState`) plus its own, private `AgentState`, and its chosen
      // actions resolve through the identical `RESOLVER_TABLE` the player's plan just used —
      // actor-addressed by `agent.id`, not `"player"`. Unlike the player, a rival action that
      // fails `canExecute` is simply skipped, not a whole-week rejection: nothing about a
      // scripted rival's own decision should block the player's `end_week`.
      for (const agent of working.world.agents) {
        const strategy = AGENT_STRATEGIES[agent.strategyId];
        if (!strategy) continue;
        const rivalActions = strategy.selectActions(projectPublicWorldState(working), agent);
        for (const action of rivalActions) {
          if (action.type === "custom") continue;
          const resolver = RESOLVER_TABLE[action.type];
          const validation = resolver.canExecute(working, action, ctx);
          if (!validation.valid) continue;
          const resolved = resolveAction(working, action, ctx);
          working = resolved.state;
          changes.push(...resolved.changes);
          messages.push(...resolved.messages);
          resolvedEvents.push({ actionId: action.id, actionType: action.type, degree: resolved.outcome.degree });
        }
      }

      for (const data of resolvedEvents) {
        ctx.emit.emit(SIMULATION_EVENTS.actionResolved.name, SIMULATION_EVENTS.actionResolved.severity, { data });
      }

      // Folded before the end-of-week pass, not after it, so a `goals`/`failure`/
      // `achievements` condition reading `player.counters.<reason>` sees what the player
      // actually did *this* week. §6.2 fixes the rule and not its timing; the boundary this
      // draws is that an end-of-week system's own changes are counted after the pass
      // (below) and so are not readable within it. Recorded in `90-decisions.md`.
      working = foldCounters(working, changes);

      // `content.items` joins `jobs`/`courses` as a plain parameter (W56) — `endOfWeek.ts`'s
      // `inventory` system needs `ItemDefinition` for decay and effect sync, the same way
      // `employment` needed `jobs` and `education` needed `courses`.
      //
      // W57's four systems need four more collections, the scenario's own `weekLimit`, and —
      // uniquely among the end-of-week systems — randomness. They arrive in one `world`
      // object rather than six more positional parameters. The stream is
      // `{ kind: "system", system: "end_of_week", seq }` via `ctx.derive` (04 §3.1): the
      // week's draws must not share `ctx.rng`, which is the *action* stream this same
      // `end_week` already spent on resolvers, or adding a planned action would silently
      // reroll the week's events. `seq` keeps successive weeks on different streams.
      const scenario = content.scenarios.find((s) => s.id === content.scenarioId);
      const endOfWeekResult = runEndOfWeek(
        working, ctx.emit, content.goals, content.goalFailurePrecedence,
        content.jobs, content.courses, content.items,
        {
          events: content.events,
          opportunities: content.opportunities,
          headlines: content.headlines,
          achievements: content.achievements,
          businesses: content.businesses,
          ...(scenario?.weekLimit !== undefined ? { weekLimit: scenario.weekLimit } : {}),
          ...(content.relationshipDrift !== undefined ? { relationshipDrift: content.relationshipDrift } : {}),
          ...(content.attendanceTracking !== undefined ? { attendanceTracking: content.attendanceTracking } : {}),
          ...(content.needDriftPerWeek !== undefined ? { needDriftPerWeek: content.needDriftPerWeek } : {}),
          ...(content.lateFeeBasisPoints !== undefined ? { lateFeeBasisPoints: content.lateFeeBasisPoints } : {}),
          ...(content.evictionStages !== undefined ? { evictionStages: content.evictionStages } : {}),
          ...(content.performanceDriftRate !== undefined ? { performanceDriftRate: content.performanceDriftRate } : {}),
          ...(content.performanceWorkBonus !== undefined ? { performanceWorkBonus: content.performanceWorkBonus } : {}),
          ...(content.strangenessPerEvent !== undefined ? { strangenessPerEvent: content.strangenessPerEvent } : {}),
          ...(content.eventChains !== undefined ? { eventChains: content.eventChains } : {}),
          rng: ctx.derive({ kind: "system", system: "end_of_week", seq: ctx.seq }),
          campaign: content,
          weekStartEmployment,
          acceptedOffers,
          checkRng: (key) => ctx.derive({ kind: "system", system: `simulation.check.${key}`, seq: ctx.seq }),
        },
      );
      // An `EventOutcome`'s authored `messages` (§7.6) join the resolvers' own on the one
      // player-facing channel (04 §12) — the end-of-week pass is the only place they can
      // enter, and dropping them meant authored event text reached nobody.
      messages.push(...endOfWeekResult.messages);
      ctx.emit.emit(SIMULATION_EVENTS.weekEnded.name, SIMULATION_EVENTS.weekEnded.severity, { data: { week: working.calendar.currentWeek } });

      const counted = foldCounters(endOfWeekResult.state, endOfWeekResult.changes);
      const started = runStartOfWeek(counted, ctx.emit, content.courses, content.weeklyTimeUnits, content);
      const commitment = commitmentChanges(started, content);
      const nextWeek = foldCounters(started, commitment.changes);
      messages.push(...commitment.messages);
      const finalState: SimulationKindState = {
        ...nextWeek,
        plan: { week: nextWeek.calendar.currentWeek, actions: [] },
      };

      const result = computeOutcome(finalState);

      return {
        state: finalState,
        status: result.resolution === null ? "active" : "ended",
        changes: [...changes, ...endOfWeekResult.changes, ...commitment.changes],
        messages,
      };
    }

    default:
      return rejected(state, "unknown_action", "core.reason.unknown_action");
  }
}
