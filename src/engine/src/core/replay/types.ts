/**
 * Replay — the regression oracle's own vocabulary.
 *
 * Contract: `07-replay.md` §2–§3, §6.
 *
 * Distinct from `core/determinism/harness.ts`'s `PlaythroughFixture`: this compares a build
 * against a *previous* build, not against itself, so it needs two fields the determinism
 * harness does not (`campaignVersion`, `capturedUnder`), and it records every submitted
 * action — accepted or not — rather than only the ones that made it into `actionLog`.
 */

import type { ActionParams, GameStatus, NewGameConfig, ResultReport } from "../kernel/types.js";
import type { ReasonCode } from "../kernel/reasons.js";
import type { SessionCheckpoint } from "../session/types.js";

/**
 * One attempted action, whether or not the engine accepted it. `04 §4`'s `actionLog` omits
 * rejections — `seq` is the log's length, so a rejected submission leaves no trace there —
 * which is exactly why the fixture carries its own list instead of reusing `actionLog`
 * (07 §2.1). The `Submission` every fixture written before content epochs carries, unchanged.
 */
export interface ActionSubmission {
  readonly actionId: string;
  readonly params?: ActionParams;
}

/** A recorded content adoption (16 §5.6) — only adoptions that happened are recorded, so its
 *  position among the submissions is where the session moved onto `adopt` (07 §2). */
export interface AdoptionSubmission {
  /** The `campaignVersion` adopted. */
  readonly adopt: string;
}

/** A host's report (S184), replayed through `Engine.reportResult` — never as an action. */
export interface ResultSubmission {
  readonly result: ResultReport;
}

export type Submission = ActionSubmission | AdoptionSubmission | ResultSubmission;

export interface ReplayFixture {
  readonly name: string;
  /**
   * `seed` narrowed from `NewGameConfig`'s own optional field to required, the same
   * reasoning `PlaythroughFixture` (`core/determinism/harness.ts`) applies: a fixture with
   * no explicit seed is not reproducible.
   */
  readonly config: NewGameConfig & { seed: string };
  /** Pinned here, not on `config` — a *runtime* input has no reason to carry it (07 §2).
   *  The *starting* epoch: an `AdoptionSubmission` moves the game off it. */
  readonly campaignVersion: string;
  /** The `ENGINE_VERSION` (`../../version.js`) current when this fixture's `.outcome.json`
   *  was captured or last regenerated. */
  readonly capturedUnder: string;
  readonly submissions: readonly Submission[];
  /**
   * The captured session's checkpoints for its retained entries, in log order, as they were
   * recorded live (20-contract.md §7.4, S176). Absent when the session recorded none; some
   * entries may lack one. Read only by `compareCheckpoints`, never by the verdict.
   */
  readonly checkpoints?: readonly SessionCheckpoint[];
}

/**
 * One submission's result. `index` — not `seq` — identifies it: two rejected submissions in
 * a row share one `seq` (rejection never advances it), so `index`, the 0-based position in
 * `submissions`, is what stays unique (07 §3.1).
 */
export interface ActionDecision {
  readonly index: number;
  /** The accepted log position, or `null` if this submission was rejected — never a
   *  repeated number left to be misread. */
  readonly seq: number | null;
  readonly actionId: string;
  readonly accepted: boolean;
  /** Set iff rejected (04 §12). */
  readonly reason?: ReasonCode;
}

/** An `AdoptionSubmission`'s result. `accepted: false` means the kind now refuses an adoption
 *  that once happened — a divergence (16 §5.6). */
export interface AdoptionDecision {
  readonly index: number;
  /** The content entry's log position, or `null` if the session stayed pinned. */
  readonly seq: number | null;
  readonly adopt: string;
  readonly accepted: boolean;
  /** Set iff refused (04 §12). */
  readonly reason?: ReasonCode;
}

export interface ResultDecision {
  readonly index: number;
  /** The result entry's log position, or `null` if the report was refused. */
  readonly seq: number | null;
  readonly resultId: string;
  readonly accepted: boolean;
  /** Set iff refused (04 §12). */
  readonly reason?: ReasonCode;
}

export type Decision = ActionDecision | AdoptionDecision | ResultDecision;

/**
 * The deliberately small, cross-version-stable projection the oracle actually compares.
 * Never variable values, never `serialize()` bytes (07 §3.4) — every field here is stable
 * across versions by an existing decree, not by hope (07 §3).
 */
export interface Outcome {
  readonly finalStatus: GameStatus;
  /** Accepted *actions* only — an adoption is a log entry but not an action, and appears
   *  only in `decisions` (07 §3). */
  readonly acceptedActions: number;
  readonly decisions: readonly Decision[];
  /** Unlocked achievement ids, sorted (07 §3.2). */
  readonly achievements: readonly string[];
  /** The kind's own terminal identity (`Kind.outcome`, `04-core.md` §3) — published ids
   *  only, never values (07 §3.3). */
  readonly terminal?: unknown;
}

export type ReplayVerdict =
  | { readonly kind: "match" }
  | {
      readonly kind: "diverged";
      readonly at: number;
      readonly capturedUnder: string;
      readonly expected: Outcome;
      readonly actual: Outcome;
    }
  | { readonly kind: "unrunnable"; readonly reason: "campaign_withdrawn" | "campaign_version_missing" };

/**
 * `compareCheckpoints`' answer (07 §6, S176): a diagnostic beside the verdict, never a second
 * oracle. `differs` names the first recorded entry, in log order, whose replayed digest is not
 * the recorded one — `state` checked before `events` — and the submission `index` that made
 * it, or that first tried to; `actual: null` when the replay committed no such entry, `index`
 * then being `submissions.length` if nothing tried. Checkpoints taken under another
 * `engineVersion` are never compared and are counted in `skipped`; `not_comparable` means none
 * was taken under this one, and nothing was replayed.
 */
export type CheckpointComparison =
  | { readonly kind: "equal"; readonly compared: number; readonly skipped: number }
  | {
      readonly kind: "differs";
      readonly index: number;
      readonly seq: number;
      readonly digest: "state" | "events";
      readonly expected: string;
      readonly actual: string | null;
    }
  | { readonly kind: "not_comparable"; readonly skipped: number }
  | { readonly kind: "unrunnable"; readonly reason: "campaign_withdrawn" | "campaign_version_missing" };
