/**
 * Benchmark-only: the session benchmark's versioned workload matrix (S148.2). Nothing here is
 * a package export or a supported limit — a row bounds the harness's work, not the engine's.
 */
import type { BuiltCampaign } from "../src/core/registry/types.js";
import type { ActionParams, KindRegistry } from "../src/core/kernel/types.js";
import { buildValidatedContentRegistry } from "../src/core/validation/tiered.js";
import { actionSubmissions, loadFixture } from "../src/campaigns/replay-corpus.js";
import { buildLongHorizonWinCampaign } from "../src/campaigns/long-horizon.js";
import { buildBulgariaBureaucracyCampaign } from "../src/campaigns/bulgaria-bureaucracy.js";
import { simulationKind } from "../src/kinds/simulation/kind.js";
import { storyGraphKind } from "../src/kinds/story-graph/kind.js";
import { worldGraphKind } from "../src/kinds/world-graph/kind.js";
import { WORKLOADS, createBenchmarkCampaign } from "./world-graph-bench-fixture.js";

/** Bump when a row, a bucket or a row's workload changes: results from different matrices do not compare. */
export const SESSION_MATRIX_VERSION = 2;

export type SessionKindId = "simulation" | "world-graph" | "story-graph";

interface ScenarioBase {
  readonly id: string;
  readonly kind: SessionKindId;
  /** `history` grows one session long; `density` holds history short and varies the state's size. */
  readonly shape: "history" | "density";
  /** Ascending history lengths, the first `0`: bucket `i` holds every accepted action whose
   *  prior history is at least `buckets[i]` and below `buckets[i + 1]`. */
  readonly buckets: readonly number[];
  /** Accepted actions to stop after. `null` plays the replay fixture to its terminal. */
  readonly maxActions: number | null;
}

export interface ReplayScenario extends ScenarioBase {
  readonly source: "replay-fixture";
  readonly fixture: string;
}

export interface WorldGraphScenario extends ScenarioBase {
  readonly source: "world-graph-benchmark";
  /** A `WORKLOADS` row of the world-graph benchmark, whose campaign source this reuses. */
  readonly workload: string;
}

export type SessionScenario = ReplayScenario | WorldGraphScenario;

export const SESSION_SCENARIOS: readonly SessionScenario[] = [
  { id: "simulation-long-horizon", kind: "simulation", shape: "history", source: "replay-fixture", fixture: "long-horizon-win",
    buckets: [0, 100, 250, 500, 1000], maxActions: null },
  { id: "world-graph-history", kind: "world-graph", shape: "history", source: "world-graph-benchmark", workload: "baseline",
    buckets: [0, 100, 250, 500, 1000], maxActions: 1024 },
  { id: "story-bureaucracy", kind: "story-graph", shape: "history", source: "replay-fixture", fixture: "bureaucracy-full-arc",
    buckets: [0], maxActions: null },
  ...["map-8", "baseline", "map-32", "map-64"].map((workload): WorldGraphScenario => ({
    id: `world-graph-density-${workload === "baseline" ? "map-16" : workload}`, kind: "world-graph", shape: "density",
    source: "world-graph-benchmark", workload, buckets: [0, 50], maxActions: 100,
  })),
];

/**
 * S149's rows: many sessions on one store. Every one is a world-graph benchmark workload, each
 * session its own seed and an `advance_ticks` sequence, so sessions differ and none ends early.
 */
interface ManySessionsBase {
  readonly id: string;
  readonly kind: "world-graph";
  readonly source: "world-graph-benchmark";
  readonly workload: string;
}

/** S149.1–.2: K sessions at once, each submitting its whole sequence together. */
export interface ConcurrencyScenario extends ManySessionsBase {
  readonly shape: "concurrency";
  /** Each K, ascending. */
  readonly sessionCounts: readonly number[];
  readonly actionsPerSession: number;
}

/** S149.3, .5, .6: `sessions` sessions under a limit of `ceil(ratio * sessions)`, one command at a time. */
export interface CacheChurnScenario extends ManySessionsBase {
  readonly shape: "cache-churn";
  readonly sessions: number;
  /** Each cache limit as a share of `sessions`, ascending, each below 1. */
  readonly cacheRatios: readonly number[];
  /** Commands in all, each to a session picked by a seeded hash. */
  readonly commands: number;
}

/** S149.4: `sessions` commands in flight on as many sessions under `cacheLimit`. */
export interface PinnedExcessScenario extends ManySessionsBase {
  readonly shape: "pinned-excess";
  readonly sessions: number;
  readonly cacheLimit: number;
}

export type ManySessionsScenario = ConcurrencyScenario | CacheChurnScenario | PinnedExcessScenario;

export const MANY_SESSION_SCENARIOS: readonly ManySessionsScenario[] = [
  { id: "concurrency", shape: "concurrency", kind: "world-graph", source: "world-graph-benchmark", workload: "map-8",
    sessionCounts: [1, 4, 16, 64], actionsPerSession: 8 },
  { id: "cache-churn", shape: "cache-churn", kind: "world-graph", source: "world-graph-benchmark", workload: "map-8",
    sessions: 32, cacheRatios: [0.25, 0.5, 0.75], commands: 256 },
  { id: "pinned-excess", shape: "pinned-excess", kind: "world-graph", source: "world-graph-benchmark", workload: "map-8",
    sessions: 32, cacheLimit: 8 },
];

export const cacheLimitFor = (sessions: number, ratio: number): number => Math.ceil(ratio * sessions);

export function validateManySessions(s: ManySessionsScenario): void {
  if (!/^[a-z0-9-]+$/.test(s.id)) throw new Error("Invalid scenario id");
  if (s.kind !== "world-graph" || s.source !== "world-graph-benchmark") throw new Error(`${s.id}: many-session rows are world-graph benchmark workloads`);
  if (!WORKLOADS.some((w) => w.id === s.workload)) throw new Error(`${s.id}: unknown workload ${s.workload}`);
  if (s.shape === "concurrency") {
    if (s.sessionCounts.length === 0) throw new Error(`${s.id}: no session counts`);
    s.sessionCounts.forEach((k, i) => {
      integer(k, 1, 256, `${s.id}: session count`);
      if (i > 0 && k <= s.sessionCounts[i - 1]!) throw new Error(`${s.id}: session counts must ascend`);
    });
    integer(s.actionsPerSession, 2, 64, `${s.id}: actionsPerSession`);
  } else if (s.shape === "cache-churn") {
    integer(s.sessions, 2, 256, `${s.id}: sessions`);
    integer(s.commands, s.sessions, 4096, `${s.id}: commands`);
    if (s.cacheRatios.length === 0) throw new Error(`${s.id}: no cache ratios`);
    s.cacheRatios.forEach((r, i) => {
      if (!Number.isFinite(r) || r <= 0 || r >= 1) throw new Error(`${s.id}: a cache ratio must be above 0 and below 1`);
      if (i > 0 && r <= s.cacheRatios[i - 1]!) throw new Error(`${s.id}: cache ratios must ascend`);
      if (cacheLimitFor(s.sessions, r) >= s.sessions) throw new Error(`${s.id}: a cache limit must be below the sessions`);
      if (i > 0 && cacheLimitFor(s.sessions, r) === cacheLimitFor(s.sessions, s.cacheRatios[i - 1]!)) throw new Error(`${s.id}: two ratios name one cache limit`);
    });
  } else if (s.shape === "pinned-excess") {
    integer(s.sessions, 2, 256, `${s.id}: sessions`);
    integer(s.cacheLimit, 1, s.sessions - 1, `${s.id}: cacheLimit`);
  } else {
    throw new Error(`${(s as { id: string }).id}: invalid shape`);
  }
}

export interface PreparedManySessions {
  readonly scenario: ManySessionsScenario;
  readonly built: BuiltCampaign;
  readonly campaignId: string;
  /** Session `i` is created with `${seed}-${i}`, so no two sessions share a state. */
  readonly seed: string;
  readonly submission: Submission;
  readonly validationWarnings: readonly unknown[];
}

/** Builds and validates a many-session row's campaign. Nothing here is timed. */
export function prepareManySessions(s: ManySessionsScenario, seed: string): PreparedManySessions {
  validateManySessions(s);
  const { envelope } = createBenchmarkCampaign(WORKLOADS.find((w) => w.id === s.workload)!, seed);
  const registry = buildValidatedContentRegistry([envelope], SESSION_KINDS);
  if (!registry.ok) throw new Error(`${s.id}: campaign failed validation`);
  return { scenario: s, built: envelope, campaignId: envelope.campaign.id, seed,
    submission: { actionId: "advance_ticks", params: { ticks: 1 } }, validationWarnings: registry.warnings };
}

export const SESSION_KINDS = {
  simulation: simulationKind,
  "story-graph": storyGraphKind,
  "world-graph": worldGraphKind,
} as unknown as KindRegistry;

export interface Submission { readonly actionId: string; readonly params?: ActionParams }

export interface PreparedScenario {
  readonly scenario: SessionScenario;
  readonly built: BuiltCampaign;
  readonly campaignId: string;
  readonly seed: string;
  /** Every submission, accepted or not, in order. A world-graph row's are generated. */
  readonly submissions: readonly Submission[];
  readonly validationWarnings: readonly unknown[];
}

function integer(value: number, minimum: number, maximum: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw new Error(`${label} must be ${minimum}..${maximum}`);
}

export function validateScenario(s: SessionScenario): void {
  if (!/^[a-z0-9-]+$/.test(s.id)) throw new Error("Invalid scenario id");
  if (!(s.kind in SESSION_KINDS)) throw new Error(`${s.id}: unknown kind`);
  if (s.shape !== "history" && s.shape !== "density") throw new Error(`${s.id}: invalid shape`);
  if (s.maxActions !== null) integer(s.maxActions, 1, 4096, `${s.id}: maxActions`);
  if (s.buckets.length === 0 || s.buckets[0] !== 0) throw new Error(`${s.id}: buckets must start at 0`);
  s.buckets.forEach((b, i) => {
    integer(b, 0, 4096, `${s.id}: bucket`);
    if (i > 0 && b <= s.buckets[i - 1]!) throw new Error(`${s.id}: buckets must ascend`);
  });
  if (s.maxActions !== null && s.buckets.at(-1)! >= s.maxActions) throw new Error(`${s.id}: last bucket is unreachable`);
  if (s.source === "replay-fixture") {
    if (!/^[a-z0-9-]+$/.test(s.fixture)) throw new Error(`${s.id}: invalid fixture name`);
  } else if (s.source === "world-graph-benchmark") {
    if (s.kind !== "world-graph") throw new Error(`${s.id}: a world-graph benchmark source needs the world-graph kind`);
    if (s.maxActions === null) throw new Error(`${s.id}: a generated session needs maxActions`);
    if (!WORKLOADS.some((w) => w.id === s.workload)) throw new Error(`${s.id}: unknown workload ${s.workload}`);
  } else {
    throw new Error("Invalid scenario source");
  }
}

const REPLAY_BUILDERS: Readonly<Record<string, () => ReturnType<typeof buildLongHorizonWinCampaign>>> = {
  "long-horizon-win": buildLongHorizonWinCampaign,
  "bureaucracy-full-arc": buildBulgariaBureaucracyCampaign,
};

/** Builds and validates a row's campaign and action sequence. Nothing here is timed. */
export function prepareScenario(s: SessionScenario, seed: string): PreparedScenario {
  validateScenario(s);
  if (s.source === "replay-fixture") {
    const build = REPLAY_BUILDERS[s.fixture];
    if (!build) throw new Error(`${s.id}: no campaign builder for fixture ${s.fixture}`);
    const fixture = loadFixture(s.fixture);
    const built = build();
    if (!built.ok || !built.value) throw new Error(`${s.id}: campaign failed to build`);
    if (built.value.campaign.id !== fixture.config.campaignId) throw new Error(`${s.id}: fixture names another campaign`);
    if (built.value.campaign.version !== fixture.campaignVersion) throw new Error(`${s.id}: fixture was captured under ${fixture.campaignVersion}, campaign is ${built.value.campaign.version}`);
    if (fixture.config.seed === undefined) throw new Error(`${s.id}: fixture carries no seed`);
    if (fixture.config.kindProfileData !== undefined) throw new Error(`${s.id}: an anonymous session cannot carry profile data`);
    const registry = buildValidatedContentRegistry([built.value], SESSION_KINDS);
    if (!registry.ok) throw new Error(`${s.id}: campaign failed validation`);
    return { scenario: s, built: built.value, campaignId: fixture.config.campaignId, seed: fixture.config.seed,
      submissions: actionSubmissions(fixture), validationWarnings: registry.warnings };
  }
  const workload = WORKLOADS.find((w) => w.id === s.workload)!;
  const { envelope } = createBenchmarkCampaign(workload, seed);
  const registry = buildValidatedContentRegistry([envelope], SESSION_KINDS);
  if (!registry.ok) throw new Error(`${s.id}: campaign failed validation`);
  return { scenario: s, built: envelope, campaignId: envelope.campaign.id, seed,
    submissions: Array.from({ length: s.maxActions! }, () => ({ actionId: "advance_ticks", params: { ticks: 1 } })),
    validationWarnings: registry.warnings };
}
