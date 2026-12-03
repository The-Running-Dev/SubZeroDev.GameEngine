/**
 * The interactive demo's command handling (`demo-cli.ts`), with no terminal attached — S171.
 *
 * `demo-cli.ts` owns readline and the prompts; everything a line typed at `> ` does lives here,
 * so `demo-commands.test.ts` drives exactly what a player drives. Manual play-test tooling, not
 * a shipped client: it sits outside `src/`, like the CLI it serves.
 */

import { createEngine } from "../src/core/kernel/engine.js";
import { createInMemorySessionStore } from "../src/core/session/store.js";
import { buildValidatedContentRegistry } from "../src/core/validation/tiered.js";
import type { ActionParams, KindRegistry } from "../src/core/kernel/types.js";
import type { CommandResult } from "../src/core/kernel/reasons.js";
import type { SessionStore } from "../src/core/session/types.js";
import type { BuiltCampaign, ContentRegistry } from "../src/core/registry/types.js";

import { storyGraphKind } from "../src/kinds/story-graph/kind.js";
import { simulationKind } from "../src/kinds/simulation/kind.js";
import { worldGraphKind } from "../src/kinds/world-graph/kind.js";

import { buildBulgariaBureaucracyCampaign } from "../src/campaigns/bulgaria-bureaucracy.js";
import { buildStableLifeCampaign } from "../src/campaigns/stable-life.js";
import { resolveStableLifeRegistry, stableLifeBasePack, bulgariaCulturePack } from "../src/campaigns/stable-life-packs.js";
import { buildWorldGraphMvpCampaign } from "../src/campaigns/world-graph-mvp.js";

import { TextClient } from "../src/clients/text/client.js";

export const DEMO_KINDS: KindRegistry = {
  "story-graph": storyGraphKind,
  simulation: simulationKind,
  "world-graph": worldGraphKind,
} as KindRegistry;

/** What this repository can still be played against. The published narrative moved to
 *  Adventures.Content with the breaking ownership release (W74c), so this harness plays the
 *  frozen Bureaucracy fixture (W74a), the simulation kind's "Stable Life", and the world-graph
 *  kind's own reference campaign (S171) — one campaign per kind that ships here, which is what
 *  a play-test harness for *the engine* needs. */
const CAMPAIGN_BUILDERS: ReadonlyArray<() => CommandResult<BuiltCampaign>> = [
  buildBulgariaBureaucracyCampaign,
  buildStableLifeCampaign,
  buildWorldGraphMvpCampaign,
];

function clientFromRegistry(registry: ContentRegistry): TextClient {
  const engine = createEngine({ kinds: DEMO_KINDS, registry });
  const store: SessionStore = createInMemorySessionStore({ engine, registry });
  return new TextClient(store);
}

export function buildDemoClient(): TextClient {
  const campaigns: BuiltCampaign[] = CAMPAIGN_BUILDERS.map((build) => {
    const result = build();
    if (!result.ok || !result.value) {
      throw new Error(`demo-cli: a committed campaign failed to build — ${JSON.stringify(result.errors)}`);
    }
    return result.value;
  });

  const registryResult = buildValidatedContentRegistry(campaigns, DEMO_KINDS);
  if (!registryResult.ok || !registryResult.value) {
    throw new Error(`demo-cli: committed content failed validation — ${JSON.stringify(registryResult.errors)}`);
  }

  return clientFromRegistry(registryResult.value);
}

/**
 * The Bulgarian resolution of "Stable Life" (W72), built the sanctioned way — fold the
 * ordered pack set, then validate (11 §3, `stable-life-packs.ts`'s own
 * `resolveStableLifeRegistry`) — rather than the flat campaign-array path `buildDemoClient`
 * uses above. It shares `campaignId: "stable-life"` with the base pack's own campaign, so
 * it cannot sit in the same registry as `buildDemoClient`'s: `resolvePacks` replaces a campaign
 * wholesale by id, one winner per id, never two entries for the same one.
 */
export function buildBulgarianResolutionClient(): TextClient {
  const resolved = resolveStableLifeRegistry([stableLifeBasePack, bulgariaCulturePack], DEMO_KINDS);
  if (!resolved.ok || !resolved.value) {
    throw new Error(`demo-cli: the Bulgarian resolution failed to build — ${JSON.stringify(resolved.errors)}`);
  }
  if (resolved.warnings.length > 0) {
    console.warn(`demo-cli: Bulgarian resolution fold reported ${resolved.warnings.length} warning(s) — ${JSON.stringify(resolved.warnings)}`);
  }

  return clientFromRegistry(resolved.value);
}

export interface ParsedParams {
  /** Absent when no well-formed token was given. */
  params?: ActionParams;
  /** Every token that is not `key=value` with a non-empty key, verbatim, in order. */
  malformed: string[];
}

const FINITE_DECIMAL = /^-?\d+(\.\d+)?$/;

/** One `value` → the `ActionParams` value it names (S171.2): a finite decimal is a number,
 *  `true`/`false` a boolean, anything else the string as typed. */
export function parseParamValue(raw: string): string | number | boolean {
  if (FINITE_DECIMAL.test(raw)) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (raw === "true") return true;
  if (raw === "false") return false;
  return raw;
}

/** `["key=value", "key2=value2"]` → `ActionParams` — a manual-play convenience, not a parser
 *  the engine ever sees. A token with no `=`, or an empty key, is returned as malformed rather
 *  than dropped, so the caller can tell the player (S171.2). */
export function parseParams(tokens: readonly string[]): ParsedParams {
  const params: Record<string, string | number | boolean> = {};
  const malformed: string[] = [];
  for (const token of tokens) {
    const eq = token.indexOf("=");
    if (eq <= 0) {
      malformed.push(token);
      continue;
    }
    params[token.slice(0, eq)] = parseParamValue(token.slice(eq + 1));
  }
  return Object.keys(params).length > 0 ? { params, malformed } : { malformed };
}

export interface DemoSession {
  readonly client: TextClient;
  sessionId: string;
}

export interface CommandOutcome {
  /** What the player sees; empty for a blank line. */
  text: string;
  /** The player asked to leave. */
  quit: boolean;
  /** For a `load`: the save id loaded. For a `save`: the save id written. */
  saveId?: string;
  /** For an action line: whether the engine accepted it. Absent when nothing was submitted. */
  accepted?: boolean;
}

export const COMMAND_HELP = 'Type an action id (optionally "id key=value ..."), or: view | save | load <id> | quit';

/**
 * One line typed at the demo's `> ` prompt. `load` moves `session` to the loaded session, the
 * same as the CLI always has. A line carrying a malformed parameter token is not submitted: the
 * player is told which token, and nothing is sent to the engine.
 */
export async function handleCommand(session: DemoSession, line: string): Promise<CommandOutcome> {
  const raw = line.trim();
  if (!raw) return { text: "", quit: false };
  if (raw === "quit" || raw === "exit") return { text: "", quit: true };

  const { client } = session;

  if (raw === "view") return { text: (await client.getView(session.sessionId)).text, quit: false };

  if (raw === "save") {
    const saved = await client.saveGame(session.sessionId);
    return { text: saved.text, quit: false, saveId: saved.value.saveId };
  }

  if (raw.startsWith("load ")) {
    const saveId = raw.slice("load ".length).trim();
    const loaded = await client.loadGame(saveId);
    session.sessionId = loaded.value.sessionId;
    return { text: loaded.text, quit: false, saveId };
  }

  const [actionId, ...paramTokens] = raw.split(/\s+/);
  const { params, malformed } = parseParams(paramTokens);
  if (malformed.length > 0) {
    return {
      text: `Not submitted — malformed parameter${malformed.length === 1 ? "" : "s"} ${malformed.map((t) => `"${t}"`).join(", ")}; expected key=value.`,
      quit: false,
    };
  }
  const result = await client.submitAction(session.sessionId, actionId!, params);
  return { text: result.text, quit: false, accepted: result.value.ok };
}
