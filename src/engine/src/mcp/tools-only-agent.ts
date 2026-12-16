/**
 * S192 — a test agent that knows the thirteen MCP tools and nothing else.
 *
 * It plays a campaign to an ending the way an outside agent would: the campaign id comes from
 * `list_campaigns`, every action id from a scene's `actions`, and every parameter value from
 * the view a tool returned. Its only imports are type-only — the tool surface from this
 * module's sibling and the views from the package entry point — and `agent-journey.test.ts`
 * fails if that ever changes. The host builds the store; the agent is handed only `McpTools`.
 *
 * `AvailableAction` names a verb and never its parameters (20-contract.md §6, 12 §7), so the
 * agent reads each kind's parameter domain from its view: the simulation's offered action
 * types, the world-graph's staff options, prices and tick limit. That is the one thing it knows
 * per kind — which view field holds a verb's domain — and it is exactly the knowledge any
 * client of these tools needs.
 *
 * Test-only: excluded from the build (`tsconfig.build.json`), so nothing ships it.
 */

import type { ActionParams, PlayerView, Scene, SimulationView, StringTable, WorldGraphView } from "../index.js";
import type { McpTools } from "./server.js";

/** One tool call and its result, in call order. Two same-seed runs must produce the same list. */
export interface AgentCall {
  readonly tool: keyof McpTools;
  readonly args: unknown;
  readonly result: unknown;
}

/** A deliberate refusal and what the session looked like on either side of it. */
export interface AgentRefusal {
  readonly actionId: string;
  readonly params?: ActionParams;
  readonly ok: boolean;
  readonly errors: readonly { readonly code: string; readonly messageKey: string }[];
  readonly sceneBefore: Scene;
  readonly sceneAfter: Scene;
  readonly viewBefore: PlayerView;
  readonly viewAfter: PlayerView;
}

export interface AgentRun {
  readonly campaignId: string;
  readonly kindId: string;
  readonly sessionId: string;
  readonly finalScene: Scene;
  /** Accepted `choose` calls, in order. */
  readonly moves: readonly { readonly actionId: string; readonly params?: ActionParams }[];
  readonly refusals: readonly AgentRefusal[];
  /** Every `LocKey` the agent was shown that `get_strings` did not resolve. */
  readonly unresolvedKeys: readonly string[];
  readonly calls: readonly AgentCall[];
}

export interface AgentOptions {
  /** The kind to play; the agent finds the campaign for it in `list_campaigns`. */
  readonly kindId: string;
  /** Seeds both the game (`start_game`) and the agent's own choice rule. */
  readonly seed: string;
  /** Accepted moves before the agent gives up and throws. */
  readonly maxMoves: number;
}

/** A verb and every parameter set the agent can read for it from the view. */
type Candidates = ReadonlyMap<string, readonly (ActionParams | undefined)[]>;

// ---------------------------------------------------------------------------
// The agent's seeded choice rule — integer math only, so it is bit-stable
// ---------------------------------------------------------------------------

function hashSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

function createChooser(seed: string): <T>(items: readonly T[]) => T[] {
  let state = hashSeed(`agent:${seed}`);
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
  // A seeded Fisher–Yates order: the agent tries options in this order and takes the first
  // one `preview_action` accepts.
  return (items) => {
    const order = [...items];
    for (let i = order.length - 1; i > 0; i--) {
      const j = next() % (i + 1);
      [order[i], order[j]] = [order[j] as (typeof order)[number], order[i] as (typeof order)[number]];
    }
    return order;
  };
}

// ---------------------------------------------------------------------------
// Each kind's parameter domain, read from its view
// ---------------------------------------------------------------------------

function storyGraphCandidates(scene: Scene): Candidates {
  return new Map(scene.actions.filter((action) => action.available).map((action) => [action.id, [undefined]]));
}

function simulationCandidates(scene: Scene): Candidates {
  const view = scene.view.kindView as SimulationView;
  const offered = new Set(scene.actions.filter((action) => action.available).map((action) => action.id));
  const candidates = new Map<string, readonly (ActionParams | undefined)[]>();
  if (offered.has("plan.add")) candidates.set("plan.add", view.plan.availableActionTypes.map((actionType) => ({ actionType })));
  if (offered.has("end_week")) candidates.set("end_week", [undefined]);
  return candidates;
}

function worldGraphCandidates(scene: Scene): Candidates {
  const view = scene.view.kindView as WorldGraphView;
  const offered = new Set(scene.actions.filter((action) => action.available).map((action) => action.id));
  const candidates = new Map<string, readonly (ActionParams | undefined)[]>();
  if (offered.has("hire_staff")) {
    candidates.set("hire_staff", view.staffOptions.filter((option) => option.canHire).map((option) => ({ definitionId: option.id })));
  }
  if (offered.has("set_price")) {
    candidates.set("set_price", view.buildings.flatMap((building) => building.prices.flatMap((price) => {
      const product = view.definitions.products.find((entry) => entry.id === price.productId);
      return product ? [product.price.minimumCents, product.price.defaultCents, product.price.maximumCents].map((priceCents) => ({ buildingId: building.id, productId: price.productId, priceCents })) : [];
    })));
  }
  if (offered.has("advance_ticks")) candidates.set("advance_ticks", [{ ticks: view.scenario.maxTicksPerAction }]);
  return candidates;
}

const CANDIDATES: Readonly<Record<string, (scene: Scene) => Candidates>> = {
  "story-graph": storyGraphCandidates,
  simulation: simulationCandidates,
  "world-graph": worldGraphCandidates,
};

/** A value that cannot be in `taken`, built from `taken` itself. */
function absentFrom(taken: readonly string[], stem: string): string {
  let candidate = stem;
  while (taken.includes(candidate)) candidate = `${candidate}_`;
  return candidate;
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

/** Plays `options.kindId`'s campaign to an ended scene through `tools` alone. Throws if it
 *  cannot: no campaign of that kind, no legal move, or `maxMoves` reached while active. */
export async function playToEnding(tools: McpTools, options: AgentOptions): Promise<AgentRun> {
  const calls: AgentCall[] = [];
  const call = async <K extends keyof McpTools>(tool: K, args: Parameters<McpTools[K]>[0]): Promise<Awaited<ReturnType<McpTools[K]>>> => {
    const result = await (tools[tool] as (a: typeof args) => ReturnType<McpTools[K]>)(args);
    calls.push({ tool, args, result });
    return result;
  };

  const candidatesFor = CANDIDATES[options.kindId];
  if (!candidatesFor) throw new Error(`the agent cannot read a parameter domain for kind "${options.kindId}"`);
  const order = createChooser(options.seed);

  const catalog = await call("list_campaigns", {});
  const summary = catalog.campaigns.find((entry) => entry.kindId === options.kindId);
  if (!summary) throw new Error(`list_campaigns offered no campaign of kind "${options.kindId}"`);
  const { sessionId, scene: opening } = await call("start_game", { campaignId: summary.campaignId, seed: options.seed });

  let strings: StringTable = await call("get_strings", { sessionId });
  const unresolved = new Set<string>();
  const resolve = async (key: string): Promise<void> => {
    if (key in strings) return;
    strings = await call("get_strings", { sessionId });
    if (!(key in strings)) unresolved.add(key);
  };
  // Every string under a property named `…Key` (`textKey`, `labelKey`, `reasonKey`,
  // `nameKey`, …) anywhere in a scene and its view is a `LocKey` by the core's naming rule.
  const keysIn = (value: unknown, found: string[]): string[] => {
    if (Array.isArray(value)) for (const entry of value) keysIn(entry, found);
    else if (value !== null && typeof value === "object") {
      for (const [property, entry] of Object.entries(value)) {
        if (property.endsWith("Key") && typeof entry === "string") found.push(entry);
        else keysIn(entry, found);
      }
    }
    return found;
  };
  const read = async (scene: Scene): Promise<void> => {
    for (const key of keysIn(scene, [])) await resolve(key);
  };

  const refusals: AgentRefusal[] = [];
  const refuse = async (actionId: string, params?: ActionParams): Promise<void> => {
    const sceneBefore = await call("get_scene", { sessionId });
    const viewBefore = await call("get_state", { sessionId });
    const result = await call("choose", { sessionId, actionId, ...(params !== undefined ? { params } : {}) });
    for (const error of result.errors) await resolve(error.messageKey);
    const sceneAfter = await call("get_scene", { sessionId });
    const viewAfter = await call("get_state", { sessionId });
    refusals.push({ actionId, ...(params !== undefined ? { params } : {}), ok: result.ok, errors: result.errors, sceneBefore, sceneAfter, viewBefore, viewAfter });
  };

  const moves: { actionId: string; params?: ActionParams }[] = [];
  let scene = opening;
  await read(scene);
  while (scene.status === "active") {
    if (moves.length >= options.maxMoves) throw new Error(`still active after ${options.maxMoves} moves`);

    // After the first accepted move, mid-game: an action id no scene offered, and in the
    // simulation a plan type the view did not offer.
    if (moves.length > 0 && refusals.length === 0) {
      await refuse(absentFrom(scene.actions.map((action) => action.id), "not_offered"));
      if (options.kindId === "simulation") {
        const view = scene.view.kindView as SimulationView;
        await refuse("plan.add", { actionType: absentFrom(view.plan.availableActionTypes, "not_offered") });
      }
    }

    const candidates = candidatesFor(scene);
    let chosen: { actionId: string; params?: ActionParams } | undefined;
    for (const actionId of order([...candidates.keys()])) {
      for (const params of order(candidates.get(actionId) ?? [])) {
        const args = { sessionId, actionId, ...(params !== undefined ? { params } : {}) };
        if ((await call("preview_action", args)).ok) {
          chosen = { actionId, ...(params !== undefined ? { params } : {}) };
          break;
        }
      }
      if (chosen) break;
    }
    if (!chosen) throw new Error(`no offered move was accepted at move ${moves.length}`);

    const result = await call("choose", { sessionId, ...chosen });
    if (!result.ok || !result.scene) throw new Error(`a previewed move was refused: ${JSON.stringify(result.errors)}`);
    moves.push(chosen);
    scene = result.scene;
    await read(scene);

    // A simulation plan takes an action type the view offers even when that type cannot
    // resolve without values only a richer plan supplies; the refusal arrives at `end_week`,
    // whose `details.planIndex` names the planned action (10 §10), so the agent takes that one
    // back. A refusal no single action caused names none, and there is nothing to take back.
    if (options.kindId === "simulation" && chosen.actionId === "plan.add" && scene.status === "active") {
      const preview = await call("preview_action", { sessionId, actionId: "end_week" });
      const index = preview.errors.find((error) => error.details?.["planIndex"] !== undefined)?.details?.["planIndex"];
      if (!preview.ok && index !== undefined) {
        const undo = { actionId: "plan.remove", params: { index } };
        const undone = await call("choose", { sessionId, ...undo });
        if (!undone.ok || !undone.scene) throw new Error(`could not take back a plan action: ${JSON.stringify(undone.errors)}`);
        moves.push(undo);
        scene = undone.scene;
        await read(scene);
      }
    }
  }

  return { campaignId: summary.campaignId, kindId: options.kindId, sessionId, finalScene: scene, moves, refusals, unresolvedKeys: [...unresolved].sort(), calls };
}
