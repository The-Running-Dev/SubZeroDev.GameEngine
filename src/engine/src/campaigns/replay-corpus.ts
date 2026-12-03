/**
 * Shared fixture-I/O scaffolding for `*.replay.test.ts` files — one per kind, but all reading
 * from the same flat `fixtures/replay/` directory (07-replay.md §4). `CORPUS_DIR` resolution
 * (respecting `REPLAY_BASELINE_DIR` for W23's release-tag cross-version job), fixture/outcome
 * loading, existence checks, and prefix-filtered fixture-name enumeration are identical across
 * every kind's replay test file, so they live here once rather than being hand-copied per file.
 *
 * Deliberately outside `core/replay/**`: that module may not import a kind at all
 * (`eslint.config.js`'s dependency-arrow rule), but nothing here does either — this is fixture
 * I/O, not kind-specific test setup (each file's own `makeContext()` stays local for that
 * reason). Living beside the campaigns it serves keeps it on the correct side of that boundary
 * without needing the exemption.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Engine, GameState } from "../core/kernel/types.js";
import type { ActionSubmission, AdoptionSubmission, Outcome, ReplayFixture, Submission } from "../core/replay/types.js";

export const FIXTURES_DIR = fileURLToPath(new URL("../../fixtures/replay/", import.meta.url));

const rawOverride = process.env.REPLAY_BASELINE_DIR;

/** This commit's own corpus by default; the baseline tag's extracted corpus when W23's
 *  release-tag job sets `REPLAY_BASELINE_DIR`. */
export const CORPUS_DIR = rawOverride ? `${rawOverride.replace(/[/\\]+$/, "")}/` : FIXTURES_DIR;

/** True only when `REPLAY_BASELINE_DIR` points `CORPUS_DIR` somewhere other than this
 *  commit's own fixtures — i.e. the actual cross-*version* comparison 07-replay.md §1
 *  distinguishes from a within-build self-check. */
export const COMPARING_ACROSS_VERSIONS = CORPUS_DIR !== FIXTURES_DIR;

export function loadFixture(name: string, dir: string = CORPUS_DIR): ReplayFixture {
  return JSON.parse(readFileSync(`${dir}${name}.fixture.json`, "utf8")) as ReplayFixture;
}

export function loadExpectedOutcome(name: string, dir: string = CORPUS_DIR): Outcome {
  return JSON.parse(readFileSync(`${dir}${name}.outcome.json`, "utf8")) as Outcome;
}

/** In cross-version mode `dir` (default `CORPUS_DIR`) is the baseline tag's extracted
 *  fixtures, which legitimately lacks a fixture added after that tag. Callers that need a
 *  named fixture to exist only when *not* comparing across versions should gate on
 *  `COMPARING_ACROSS_VERSIONS` themselves — this only answers "is the file there." */
export function hasFixture(name: string, dir: string = CORPUS_DIR): boolean {
  return existsSync(`${dir}${name}.fixture.json`);
}

/** Every `<prefix>*.fixture.json` in `dir` (default `CORPUS_DIR`), by name, sorted — a new
 *  fixture needs no test-file edit to be picked up, only the committed pair of files (07 §4).
 *
 *  **The prefix is load-bearing, not decorative, since W40.** `fixtures/replay/` is one
 *  shared, flat directory across every kind's own corpus — filtering only by `.fixture.json`
 *  picks up every other kind's fixtures too, which then fail with `unrunnable:
 *  campaign_withdrawn` against a registry that only knows one kind. Each kind's replay test
 *  file must filter by its own fixture-name prefix so they coexist in one directory without
 *  enumerating each other's fixtures. */
export function fixtureNamesByPrefix(prefix: string, dir: string = CORPUS_DIR): string[] {
  return readdirSync(dir)
    .filter((f) => f.startsWith(prefix) && f.endsWith(".fixture.json"))
    .map((f) => f.slice(0, -".fixture.json".length))
    .sort();
}

/** The `.outcome.json` counterpart of `fixtureNamesByPrefix`, so a suite can assert the two
 *  enumerations agree (07 §4) — directory enumeration alone doesn't catch a `.fixture.json`
 *  committed with no matching `.outcome.json`, or vice versa. Callers should always pass
 *  `FIXTURES_DIR`, never `CORPUS_DIR`, for this comparison: a same-commit orphan must fail
 *  regardless of where the cross-version job has pointed `CORPUS_DIR`. */
export function outcomeNamesByPrefix(prefix: string, dir: string = CORPUS_DIR): string[] {
  return readdirSync(dir)
    .filter((f) => f.startsWith(prefix) && f.endsWith(".outcome.json"))
    .map((f) => f.slice(0, -".outcome.json".length))
    .sort();
}

/**
 * S126: plays `fixture` through `engine` and round-trips every state it reaches — the
 * initial one and each accepted submission's — through `serialize` → `deserialize`. Returns
 * the submission index of each state that failed (`-1` for the initial state), so an empty
 * array means every kind's `validateState` accepts everything its own engine produced over
 * the committed corpus. Pass `FIXTURES_DIR` fixtures: a baseline tag's corpus may name a
 * campaign version this build no longer has.
 */
export function statesThatFailToDeserialize(engine: Engine, fixture: ReplayFixture): number[] {
  const created = engine.createGame(fixture.config, fixture.campaignVersion);
  if (!created.ok || !created.value) throw new Error(`fixture "${fixture.name}": createGame rejected`);

  const failures: number[] = [];
  const check = (state: GameState, index: number): void => {
    if (!engine.deserialize(engine.serialize(state)).ok) failures.push(index);
  };

  let state = created.value;
  check(state, -1);
  for (const [index, submission] of fixture.submissions.entries()) {
    if ("result" in submission) {
      const reported = engine.reportResult(state, submission.result);
      if (reported.ok && reported.value) {
        state = reported.value;
        check(state, index);
      }
      continue;
    }
    if (isAdoption(submission)) {
      const adoption = engine.adoptContent(state, submission.adopt);
      if (adoption.adopted) {
        state = adoption.state;
        check(state, index);
      }
      continue;
    }
    const result = engine.submitAction(state, submission.actionId, submission.params);
    if (result.ok && result.value) {
      state = result.value;
      check(state, index);
    }
  }
  return failures;
}

/** S135: a recorded content adoption rather than an action (07 §2). */
export function isAdoption(submission: Submission): submission is AdoptionSubmission {
  return "adopt" in submission;
}

/** A fixture's submissions, for a suite that plays them as actions directly against an engine.
 *  Throws on a recorded adoption: such a suite builds an engine holding one epoch, so it could
 *  not replay one, and must fail rather than silently skip it. */
export function actionSubmissions(fixture: ReplayFixture): readonly ActionSubmission[] {
  return fixture.submissions.map((submission, index) => {
    if (isAdoption(submission)) throw new Error(`fixture "${fixture.name}": submission ${index} is an adoption, which this suite does not replay`);
    if ("result" in submission) throw new Error(`fixture "${fixture.name}": submission ${index} is a host's result, which this suite does not replay`);
    return submission;
  });
}
