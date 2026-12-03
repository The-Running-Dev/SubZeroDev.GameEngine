/**
 * The replay regression oracle's runner — builds an `Outcome` from a `ReplayFixture` and
 * compares it against a previously-recorded one.
 *
 * Contract: `07-replay.md` §3.2, §5, §6.
 *
 * Composed directly against `Engine` and `ProfileStore`, not `SessionStore`
 * (`createInMemorySessionStore`): a client's `SessionStore` surface returns a `Scene`/
 * `PlayerView` projection and never the raw `GameState`, but `Outcome.finalStatus` and
 * `Outcome.terminal` (`Kind.outcome`) both need the state itself. Achievements still go
 * through `session/store.ts`'s own `upsertAchievements` — the exact tested path
 * `createInMemorySessionStore` uses internally — rather than a second reimplementation.
 */

import type { ActionResult, Engine, GameState, KindRegistry } from "../kernel/types.js";
import type { ContentRegistry } from "../registry/types.js";
import type { ProfileStore } from "../session/types.js";
import { createInMemoryProfileStore } from "../session/profile-store.js";
import { upsertAchievements } from "../session/store.js";
import { canonicalize as canonicalStringify } from "subzerodev-data-json";
import { checkpointOf, createEventTap, type EventTap } from "../session/checkpoints.js";
import type { SessionCheckpoint } from "../session/types.js";
import { ENGINE_VERSION } from "../../version.js";
import type { CheckpointComparison, Decision, Outcome, ReplayFixture, ReplayVerdict } from "./types.js";

export interface ReplayRunnerContext {
  readonly engine: Engine;
  readonly kinds: KindRegistry;
  readonly registry: ContentRegistry;
  readonly profiles: ProfileStore;
  readonly profileId: string;
}

/**
 * A host's runner context in one call (20-contract §19, S140). `registry` is the host's
 * *current* publication — withdrawal is read from it (07 §6) — never
 * `engine.content.resolve(campaignId, fixture.campaignVersion)`, which always holds the
 * campaign and so can never report `campaign_withdrawn`. Achievements accumulate in
 * `profiles`, so the default is a fresh store per call: one context per run.
 */
export function createReplayContext(
  engine: Engine,
  registry: ContentRegistry,
  options?: { readonly profiles?: ProfileStore; readonly profileId?: string },
): ReplayRunnerContext {
  return {
    engine,
    kinds: engine.kinds,
    registry,
    profiles: options?.profiles ?? createInMemoryProfileStore(),
    profileId: options?.profileId ?? "replay",
  };
}

export type ReplayResult =
  | { readonly kind: "outcome"; readonly outcome: Outcome }
  | { readonly kind: "unrunnable"; readonly reason: "campaign_withdrawn" | "campaign_version_missing" };

/**
 * The pre-check 07 §6 names first, before ever calling `createGame`, so the two `unrunnable`
 * reasons stay distinct — a campaign that no longer exists at all versus one that exists but
 * not at every version this fixture was captured against. Both are legitimate content
 * decisions, never a failure (07 §6).
 *
 * Withdrawal is read from the registry: a `ResolutionArchive` cannot enumerate, so it cannot
 * say an id is gone. Every *named* version — the starting `campaignVersion` and each
 * adoption's — resolves through `engine.content`, requiring the resolved campaign to carry
 * that exact version, as the kernel's own epoch resolution does (16 §5.6).
 */
function resolveCampaign(
  ctx: ReplayRunnerContext,
  fixture: ReplayFixture,
): { readonly reason: "campaign_withdrawn" | "campaign_version_missing" } | undefined {
  const campaignId = fixture.config.campaignId;
  if (!ctx.registry.campaigns.has(campaignId)) return { reason: "campaign_withdrawn" };
  const named = [fixture.campaignVersion, ...fixture.submissions.flatMap((s) => ("adopt" in s ? [s.adopt] : []))];
  const held = (version: string): boolean =>
    ctx.engine.content.resolve(campaignId, version)?.campaigns.get(campaignId)?.version === version;
  if (!named.every(held)) return { reason: "campaign_version_missing" };
  return undefined;
}

/**
 * Runs every submission in order, regardless of acceptance — 07 §6 is explicit that a
 * rejected action does not stop the replay, since a later submission recovering is itself
 * the interesting signal. Achievements are upserted after each *accepted* submission
 * (mirroring `createInMemorySessionStore`'s own production behaviour exactly), and read
 * back once at the end (07 §3.2).
 */
export async function buildReplayOutcome(ctx: ReplayRunnerContext, fixture: ReplayFixture): Promise<ReplayResult> {
  const result = await replayFixture(ctx, fixture);
  return result.kind === "unrunnable" ? result : { kind: "outcome", outcome: result.outcome };
}

/** What one accepted submission committed, for `compareCheckpoints`. */
interface ReplayedEntry {
  readonly index: number;
  readonly checkpoint: SessionCheckpoint | undefined;
}

type ReplayRun =
  | {
      readonly kind: "outcome";
      readonly outcome: Outcome;
      /** By `seq`: the entry each accepted submission committed. Filled only with a `tap`. */
      readonly entries: ReadonlyMap<number, ReplayedEntry>;
      /** By `seq`: the first submission that tried to commit there, accepted or not. */
      readonly firstAttempts: ReadonlyMap<number, number>;
    }
  | { readonly kind: "unrunnable"; readonly reason: "campaign_withdrawn" | "campaign_version_missing" };

/**
 * `buildReplayOutcome`'s replay. With a `tap`, the engine is rebound to it and each accepted
 * submission's checkpoint is taken over exactly the events its own resolution emitted — the
 * session layer's recipe (20-contract.md §7.2) — and achievements are left out of
 * `ctx.profiles`, so a comparison never changes the context a verdict reads.
 */
async function replayFixture(ctx: ReplayRunnerContext, fixture: ReplayFixture, tap?: EventTap): Promise<ReplayRun> {
  // Runtime backstop, not just the type: a fixture built from untyped data (JSON, an `as`
  // cast) could still smuggle a missing seed past the compiler, same as
  // `core/determinism/harness.ts`'s `runFixture` — `typeof !== "string"` rather than an
  // `undefined` check alone, since `createGame`'s `config.seed ?? ids.newSeed()` treats
  // `null` as missing exactly the same way, and a narrower check would let a null seed
  // through to a non-reproducible random fallback silently.
  if (typeof fixture.config.seed !== "string") {
    throw new Error(`buildReplayOutcome "${fixture.name}": config.seed is required for a reproducible replay`);
  }

  const unrunnable = resolveCampaign(ctx, fixture);
  if (unrunnable) return { kind: "unrunnable", reason: unrunnable.reason };

  // The fixture's `campaignVersion` is the *starting* epoch (07 §2), not necessarily the
  // registry's current one.
  const engine = tap ? ctx.engine.withEmitter(tap) : ctx.engine;
  const created = engine.createGame(fixture.config, fixture.campaignVersion);
  if (!created.ok || !created.value) {
    // A fixture that passed the campaign/version check but still fails to start is a
    // broken fixture or a broken engine, not a divergence this oracle exists to report —
    // the same distinction `core/determinism/harness.ts`'s `runFixture` draws.
    throw new Error(`buildReplayOutcome "${fixture.name}": createGame rejected — ${created.errors[0]?.code ?? "unknown"}`);
  }

  let state: GameState = created.value;
  const decisions: Decision[] = [];
  const entries = new Map<number, ReplayedEntry>();
  const firstAttempts = new Map<number, number>();

  for (const [index, submission] of fixture.submissions.entries()) {
    const at = state.actionLog.length;
    if (!firstAttempts.has(at)) firstAttempts.set(at, index);
    tap?.take();
    if ("adopt" in submission) {
      // Capture records only adoptions that happened (16 §5.6). One naming the version the
      // game is already on would append no content entry — `adoptContent`'s step 0 — so it
      // has no `seq` to record: a malformed fixture, like a missing seed, not a divergence.
      if (submission.adopt === state.campaignVersion) {
        throw new Error(
          `buildReplayOutcome "${fixture.name}": submission ${index} adopts "${submission.adopt}", the version the game is already on`,
        );
      }
      const adoption = engine.adoptContent(state, submission.adopt);
      if (adoption.adopted) {
        if (tap) entries.set(at, { index, checkpoint: checkpointOf(adoption.state, tap.take()) });
        decisions.push({ index, seq: adoption.state.actionLog.length - 1, adopt: submission.adopt, accepted: true });
        state = adoption.state;
      } else {
        decisions.push({ index, seq: null, adopt: submission.adopt, accepted: false, reason: adoption.reason });
      }
      continue;
    }

    if ("result" in submission) {
      const reported: ActionResult = engine.reportResult(state, submission.result);
      if (reported.ok && reported.value) {
        const seq = reported.value.actionLog.length - 1;
        decisions.push({ index, seq, resultId: submission.result.resultId, accepted: true });
        if (tap) entries.set(seq, { index, checkpoint: checkpointOf(reported.value, tap.take()) });
        else await upsertAchievements(ctx.profiles, ctx.profileId, state.campaignId, reported.changes);
        state = reported.value;
      } else {
        decisions.push({
          index,
          seq: null,
          resultId: submission.result.resultId,
          accepted: false,
          ...(reported.errors[0]?.code !== undefined ? { reason: reported.errors[0].code } : {}),
        });
      }
      continue;
    }

    const result: ActionResult = engine.submitAction(state, submission.actionId, submission.params);

    if (result.ok && result.value) {
      const seq = result.value.actionLog.length - 1;
      decisions.push({ index, seq, actionId: submission.actionId, accepted: true });

      if (tap) entries.set(seq, { index, checkpoint: checkpointOf(result.value, tap.take()) });
      else await upsertAchievements(ctx.profiles, ctx.profileId, state.campaignId, result.changes);
      state = result.value;
    } else {
      decisions.push({
        index,
        seq: null,
        actionId: submission.actionId,
        accepted: false,
        ...(result.errors[0]?.code !== undefined ? { reason: result.errors[0].code } : {}),
      });
    }
  }

  const { profile } = await ctx.profiles.load(ctx.profileId);
  const achievements = profile.achievements
    .filter((a) => a.campaignId === state.campaignId)
    .map((a) => a.achievementId)
    .sort();

  const kind = ctx.kinds[state.kindId];
  const terminal = kind.outcome(state.kindState);

  const outcome: Outcome = {
    finalStatus: state.status,
    // Actions only: an adoption is a log entry but not an action (07 §3).
    acceptedActions: decisions.filter((d) => "actionId" in d && d.accepted).length,
    decisions,
    achievements,
    terminal,
  };
  return { kind: "outcome", outcome, entries, firstAttempts };
}

/**
 * Replays `fixture` and checks each checkpoint it carries from this `ENGINE_VERSION` against
 * the replayed entry at the same `seq` (07 §6, S176). A diagnostic beside the verdict, never a
 * second oracle: it names where the run stopped matching, while `runReplayFixture` alone says
 * whether it diverged. Runs on `ctx.engine` rebound to an emitter of its own, so the replay's
 * events reach no host sink, and writes nothing to `ctx.profiles`.
 */
export async function compareCheckpoints(ctx: ReplayRunnerContext, fixture: ReplayFixture): Promise<CheckpointComparison> {
  const recorded = fixture.checkpoints ?? [];
  const current = recorded.filter((checkpoint) => checkpoint.engineVersion === ENGINE_VERSION).sort((a, b) => a.seq - b.seq);
  const skipped = recorded.length - current.length;
  if (current.length === 0) return { kind: "not_comparable", skipped };

  const run = await replayFixture(ctx, fixture, createEventTap());
  if (run.kind === "unrunnable") return run;

  for (const expected of current) {
    const replayed = run.entries.get(expected.seq);
    const actual = replayed?.checkpoint;
    const index = replayed?.index ?? run.firstAttempts.get(expected.seq) ?? fixture.submissions.length;
    if (!actual) {
      return { kind: "differs", index, seq: expected.seq, digest: "state", expected: expected.state, actual: null };
    }
    if (actual.state !== expected.state) {
      return { kind: "differs", index, seq: expected.seq, digest: "state", expected: expected.state, actual: actual.state };
    }
    if (actual.events !== expected.events) {
      return { kind: "differs", index, seq: expected.seq, digest: "events", expected: expected.events, actual: actual.events };
    }
  }
  return { kind: "equal", compared: current.length, skipped };
}

/**
 * `at` is the `index` of the first differing `Decision` (07 §3.1, §6) — never a `seq`,
 * which is not unique across rejections. When every `Decision` matches but `finalStatus`,
 * `achievements`, or `terminal` still differ, the divergence is real but does not belong to
 * any one submission — reported at `submissions.length`, one past the last index, since
 * that is where the game's fate diverged even though no single action can be blamed.
 */
function decisionId(decision: Decision): string {
  if ("adopt" in decision) return `adopt:${decision.adopt}`;
  if ("resultId" in decision) return `result:${decision.resultId}`;
  return `action:${decision.actionId}`;
}

export function findDivergence(expected: Outcome, actual: Outcome): number | undefined {
  const length = Math.max(expected.decisions.length, actual.decisions.length);
  for (let i = 0; i < length; i++) {
    const e = expected.decisions[i];
    const a = actual.decisions[i];
    if (!e || !a || e.index !== a.index || e.seq !== a.seq || e.accepted !== a.accepted || e.reason !== a.reason) {
      return i;
    }
    // An adoption or a host's result where an action was recorded, or any other swap,
    // diverges as surely as a different action id does.
    const expectedId = decisionId(e);
    const actualId = decisionId(a);
    if (expectedId !== actualId) return i;
  }

  const tail = {
    finalStatus: expected.finalStatus,
    acceptedActions: expected.acceptedActions,
    achievements: expected.achievements,
    terminal: expected.terminal,
  };
  const actualTail = {
    finalStatus: actual.finalStatus,
    acceptedActions: actual.acceptedActions,
    achievements: actual.achievements,
    terminal: actual.terminal,
  };
  if (canonicalStringify(tail) !== canonicalStringify(actualTail)) {
    return expected.decisions.length;
  }

  return undefined;
}

/** Builds the `Outcome` and compares it to `expected` in one call — the shape 07 §6
 *  describes end to end. `buildReplayOutcome`/`findDivergence` stay separately exported and
 *  separately testable underneath it. */
export async function runReplayFixture(
  ctx: ReplayRunnerContext,
  fixture: ReplayFixture,
  expected: Outcome,
): Promise<ReplayVerdict> {
  const result = await buildReplayOutcome(ctx, fixture);
  if (result.kind === "unrunnable") return { kind: "unrunnable", reason: result.reason };

  const at = findDivergence(expected, result.outcome);
  if (at === undefined) return { kind: "match" };

  return { kind: "diverged", at, capturedUnder: fixture.capturedUnder, expected, actual: result.outcome };
}
