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
export const SESSION_MATRIX_VERSION = 1;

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
