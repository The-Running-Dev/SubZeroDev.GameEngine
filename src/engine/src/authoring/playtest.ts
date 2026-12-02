/**
 * One call that gives an author a text client over their own campaigns, a recorder, and a
 * replay of what it recorded.
 *
 * Contract: `design/20-contract.md` §19. Everything lives in memory: discarding the
 * `Playtest` discards everything it played. The Tier-3 reachability search is not run here —
 * an author calls `checkCampaignReachability` themselves.
 */

import { TextClient } from "../clients/text/client.js";
import { createEngine } from "../core/kernel/engine.js";
import type { CommandResult } from "../core/kernel/reasons.js";
import type { KindRegistry } from "../core/kernel/types.js";
import type { BuiltCampaign } from "../core/registry/types.js";
import { buildReplayOutcome, createReplayContext, runReplayFixture } from "../core/replay/runner.js";
import type { Outcome, ReplayFixture, ReplayVerdict } from "../core/replay/types.js";
import { createSessionLayer } from "../core/session/store.js";
import type { SessionLayer } from "../core/composition/types.js";
import type { ProfileStore } from "../core/session/types.js";
import { buildValidatedContentRegistry } from "../core/validation/tiered.js";
import { simulationKind } from "../kinds/simulation/kind.js";
import { storyGraphKind } from "../kinds/story-graph/kind.js";
import { worldGraphKind } from "../kinds/world-graph/kind.js";

export interface PlaytestRecord {
  readonly fixture: ReplayFixture;
  readonly outcome: Outcome;
}

export interface Playtest {
  readonly client: TextClient;
  readonly sessions: SessionLayer;
  record(sessionId: string, name: string): Promise<PlaytestRecord>;
  replay(record: PlaytestRecord): Promise<ReplayVerdict>;
}

const ENGINE_KINDS = {
  "story-graph": storyGraphKind,
  simulation: simulationKind,
  "world-graph": worldGraphKind,
} as unknown as KindRegistry;

export function createPlaytest(
  campaigns: readonly BuiltCampaign[],
  options?: { readonly profiles?: ProfileStore },
): CommandResult<Playtest> {
  const validated = buildValidatedContentRegistry(campaigns, ENGINE_KINDS);
  if (!validated.ok || !validated.value) {
    return { ok: false, errors: validated.errors, warnings: validated.warnings };
  }
  const registry = validated.value;
  const engine = createEngine({ kinds: ENGINE_KINDS, registry });
  const sessions = createSessionLayer({
    engine,
    registry,
    ...(options?.profiles !== undefined ? { profiles: options.profiles } : {}),
  });

  const playtest: Playtest = {
    client: new TextClient(sessions),
    sessions,

    async record(sessionId, name) {
      const fixture = await sessions.captureSession(sessionId, name);
      const replayed = await buildReplayOutcome(createReplayContext(engine, registry), fixture);
      if (replayed.kind === "unrunnable") {
        throw new Error(`createPlaytest.record: the captured fixture "${name}" is unrunnable (${replayed.reason})`);
      }
      return { fixture, outcome: replayed.outcome };
    },

    replay(record) {
      return runReplayFixture(createReplayContext(engine, registry), record.fixture, record.outcome);
    },
  };
  return { ok: true, value: playtest, errors: [], warnings: validated.warnings };
}
