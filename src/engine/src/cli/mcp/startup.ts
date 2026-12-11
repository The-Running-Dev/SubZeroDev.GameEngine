/**
 * `game-engine mcp` — design 18 §5's startup sequence, then the stdio wire.
 *
 * Contract: 04 §13.1 (the command, its exit codes) and §13.4 (the files). Steps 1–9: parse the
 * command line, validate every named input touching no directory, create and canonicalize the data
 * directory, establish its identity, take its lock, restore every epoch file, verify every save's
 * references, then — the last refusal check passed — sweep `tmp/`, write each missing active epoch,
 * and compose and serve. Profiles, saves and epochs are files; sessions live in memory and end with
 * the run.
 *
 * Every diagnostic goes to the `stderr` sink. Stdout carries JSON-RPC frames and nothing else
 * (C32): the engine writes nothing to the console, and this module writes only through the
 * transport.
 */

import { mkdirSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import type { Readable, Writable } from "node:stream";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createEngine } from "../../core/kernel/engine.js";
import type { KindRegistry } from "../../core/kernel/types.js";
import type { BuiltCampaign, ContentRegistry } from "../../core/registry/types.js";
import { createContentArchive, type ContentArchive } from "../../core/registry/archive.js";
import { defaultClock } from "../../core/composition/defaults.js";
import { createSessionLayer } from "../../core/session/store.js";
import type { ValidationError } from "../../core/validation/types.js";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import { simulationKind } from "../../kinds/simulation/kind.js";
import { storyGraphKind } from "../../kinds/story-graph/kind.js";
import { worldGraphKind } from "../../kinds/world-graph/kind.js";
import { createMcpTools } from "../../mcp/server.js";
import { fromPortable, type PortableCampaign } from "../../portable/format.js";
import { establishIdentity, randomHex, sweepTmp } from "../local/directory.js";
import { epochKey, epochPath, restoreEpochFiles, writeEpoch, type NamedInput } from "../local/epochs.js";
import { acquireEndpoint, claimHolder, describeNotice, endpointName, lockScope, lockSupported, releaseEndpoint, releaseHolder, type LocalHolder } from "../local/lock.js";
import { createFileProfileStore } from "../local/profiles.js";
import { createFileSaveStore, createMemorySessionStore, verifySaves } from "../local/saves.js";
import { readDescriptors } from "./arguments.js";
import { compileCampaignSchema } from "./campaign-schema.js";
import { createWireServer, screenFrames } from "./wire.js";

/** 04 §13.1's exit codes. */
export const EXIT = { ok: 0, fault: 1, usage: 2, directory: 3, held: 4, input: 5, evidence: 6, platform: 7 } as const;

export interface HostIo {
  readonly stdin: Readable;
  readonly stdout: Writable;
  /** One diagnostic line, without its newline. */
  readonly stderr: (line: string) => void;
  /** What `--data` and every `--campaign` resolve against. */
  readonly cwd: string;
  /** The platform the lock is chosen for; `process.platform` when absent. */
  readonly platform?: NodeJS.Platform;
}

export interface McpArguments {
  readonly data: string;
  readonly campaigns: readonly string[];
  readonly profile: string;
}

export const MCP_USAGE = "usage: game-engine mcp --data <dir> --campaign <file> [--campaign <file> ...] [--profile <id>]";

/**
 * Step 1 (04 §13.1). `--data` once, `--campaign` at least once, `--profile` at most once, each
 * followed by its value; anything else is a usage error. A value is the next argument unless that
 * begins with `--`, which is read as a forgotten value rather than a directory or file named like
 * a flag. `--profile ""` is a value: the empty profile id is legal.
 */
export function parseMcpArguments(argv: readonly string[]): { ok: true; value: McpArguments } | { ok: false; error: string } {
  let data: string | undefined;
  let profile: string | undefined;
  const campaigns: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i] as string;
    if (flag !== "--data" && flag !== "--campaign" && flag !== "--profile") return { ok: false, error: `unknown argument ${JSON.stringify(flag)}` };
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) return { ok: false, error: `${flag} needs a value` };
    i++;
    if (flag === "--campaign") campaigns.push(value);
    else if (flag === "--data") {
      if (data !== undefined) return { ok: false, error: "--data is given more than once" };
      data = value;
    } else {
      if (profile !== undefined) return { ok: false, error: "--profile is given more than once" };
      profile = value;
    }
  }
  if (data === undefined) return { ok: false, error: "--data is required" };
  if (campaigns.length === 0) return { ok: false, error: "at least one --campaign is required" };
  return { ok: true, value: { data, campaigns, profile: profile ?? "local" } };
}

/** The kinds this package ships — every campaign a named input can be is one of these. */
function shippedKinds(): KindRegistry {
  return { "story-graph": storyGraphKind, simulation: simulationKind, "world-graph": worldGraphKind } as unknown as KindRegistry;
}

function describeValidationError(error: ValidationError): string {
  const where = error.path === undefined ? "" : ` at ${error.path}`;
  const details = error.details === undefined ? "" : ` ${JSON.stringify(error.details)}`;
  return `${error.code}${where}${details}`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Step 2 (18 §5): read, parse, schema-check the document as parsed, convert, then build one
 * registry over every converted campaign. Touches no directory. Every error is reported against
 * the file it came from; a duplicate id against every file that contributed it. Any error, or no
 * input at all, refuses.
 *
 * Accepted, it gives the registry and, by campaign id, the file that named each campaign and its
 * `migrateState` — what step 6 restores an epoch of the same id with, and names in a conflict.
 */
export function validateNamedInputs(
  files: readonly string[],
  cwd: string,
  kinds: KindRegistry,
  report: (line: string) => void,
): { readonly registry: ContentRegistry; readonly inputs: ReadonlyMap<string, NamedInput> } | undefined {
  const checkSchema = compileCampaignSchema();
  let refused = files.length === 0;
  if (refused) report("no campaign file was named");
  const converted: { readonly file: string; readonly built: BuiltCampaign }[] = [];

  for (const file of files) {
    const path = resolve(cwd, file);
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch (error) {
      report(`${file}: cannot be read: ${messageOf(error)}`);
      refused = true;
      continue;
    }
    let document: unknown;
    try {
      // A UTF-8 byte-order mark is an editor's artifact, not part of the document.
      document = JSON.parse(text.startsWith("\uFEFF") ? text.slice(1) : text);
    } catch (error) {
      report(`${file}: is not JSON: ${messageOf(error)}`);
      refused = true;
      continue;
    }
    const schema = checkSchema(document);
    if (!schema.ok) {
      report(`${file}: does not match the pinned campaign schema:`);
      for (const line of schema.errors) report(`  ${line}`);
      refused = true;
      continue;
    }
    try {
      converted.push({ file, built: fromPortable(document as PortableCampaign).built });
    } catch (error) {
      report(`${file}: cannot be converted: ${messageOf(error)}`);
      refused = true;
    }
  }

  // A duplicate id refuses every file that contributed it; the registry build would report the
  // id once, with no file to name.
  const byId = new Map<string, string[]>();
  for (const { file, built } of converted) byId.set(built.campaign.id, [...(byId.get(built.campaign.id) ?? []), file]);
  const unique = converted.filter(({ built }) => (byId.get(built.campaign.id) ?? []).length === 1);
  for (const [id, contributors] of byId) {
    if (contributors.length < 2) continue;
    refused = true;
    for (const file of contributors) report(`${file}: campaign id ${JSON.stringify(id)} is also named by ${contributors.filter((other) => other !== file).join(", ")}`);
  }

  const combined = buildValidatedContentRegistry(
    unique.map(({ built }) => built),
    kinds,
  );
  if (!combined.ok || combined.value === undefined) {
    refused = true;
    // Attribute each error to the file whose own build reproduces it. An error no single file
    // reproduces (one campaign's include naming another, say) belongs to the set, so every file
    // is named with it.
    let attributed = false;
    for (const { file, built } of unique) {
      const alone = buildValidatedContentRegistry([built], kinds);
      if (alone.ok) continue;
      attributed = true;
      for (const error of alone.errors) report(`${file}: ${describeValidationError(error)}`);
    }
    if (!attributed) for (const error of combined.errors) report(`${unique.map(({ file }) => file).join(", ")}: ${describeValidationError(error)}`);
  }
  if (refused || combined.value === undefined) return undefined;
  const inputs = new Map<string, NamedInput>();
  for (const { file, built } of unique) {
    inputs.set(built.campaign.id, built.campaign.migrateState === undefined ? { file } : { file, migrateState: built.campaign.migrateState });
  }
  return { registry: combined.value, inputs };
}

/** Step 3 (18 §5): resolve against the working directory, create when absent, take the real path. */
function canonicalizeDirectory(data: string, cwd: string): string {
  const path = resolve(cwd, data);
  mkdirSync(path, { recursive: true });
  return realpathSync.native(path);
}

/** The package's own version, for `serverInfo`. Three levels up from `src/cli/mcp/` and `dist/cli/mcp/`. */
function packageVersion(): string {
  return (JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")) as { version: string }).version;
}

/**
 * Runs `game-engine mcp` to completion: the exit code once stdin closes or the process is asked
 * to stop, or the refusal's code before anything is served.
 */
export async function runMcp(argv: readonly string[], io: HostIo): Promise<number> {
  const parsed = parseMcpArguments(argv);
  if (!parsed.ok) {
    io.stderr(`game-engine mcp: ${parsed.error}`);
    io.stderr(MCP_USAGE);
    return EXIT.usage;
  }
  const { data, campaigns, profile } = parsed.value;
  const platform = io.platform ?? process.platform;
  if (!lockSupported(platform)) {
    io.stderr(`game-engine mcp: refused: this revision has no data-directory lock on ${platform}; it runs on Windows and Linux`);
    return EXIT.platform;
  }

  const kinds = shippedKinds();
  const validated = validateNamedInputs(campaigns, io.cwd, kinds, (line) => io.stderr(`game-engine mcp: ${line}`));
  if (validated === undefined) {
    io.stderr("game-engine mcp: refused: a named campaign file was refused; nothing was served");
    return EXIT.input;
  }

  let root: string;
  try {
    root = canonicalizeDirectory(data, io.cwd);
  } catch (error) {
    io.stderr(`game-engine mcp: the data directory ${JSON.stringify(data)} cannot be created or resolved: ${messageOf(error)}`);
    return EXIT.directory;
  }

  const identity = establishIdentity(root);
  if (!identity.ok) {
    io.stderr(`game-engine mcp: refused: the data directory ${root}: ${identity.reason}`);
    return EXIT.directory;
  }

  const scope = lockScope(platform);
  if (!scope.ok) {
    io.stderr(`game-engine mcp: refused: the data directory ${root}: ${scope.reason}`);
    return EXIT.directory;
  }
  const holder: LocalHolder = {
    pid: process.pid,
    host: scope.value,
    directoryId: identity.value.directoryId,
    startedAt: defaultClock.now(),
    engineVersion: packageVersion(),
    ownerToken: randomHex(),
  };
  const endpoint = await acquireEndpoint(endpointName(holder.directoryId, platform), {
    pid: holder.pid,
    host: holder.host,
    startedAt: holder.startedAt,
    engineVersion: holder.engineVersion,
  });
  if (!endpoint.held) {
    io.stderr(`game-engine mcp: refused: the data directory ${root} is held by a live process (${describeNotice(endpoint.notice, endpoint.code)}); there is no override`);
    return EXIT.held;
  }
  try {
    const claimed = claimHolder(root, holder);
    if (!claimed.ok) {
      io.stderr(`game-engine mcp: refused: the data directory ${root}: ${claimed.reason}`);
      return EXIT.directory;
    }
    const archive = verifyEvidence(io, root, kinds, validated.registry, validated.inputs);
    if (typeof archive === "number") return archive;
    // Step 8: the last refusal check has passed, so the leftovers of a stopped writer go, and
    // every active epoch is on disk before anything is served.
    const unswept = sweepTmp(root);
    if (unswept !== undefined) io.stderr(`game-engine mcp: ${unswept}`);
    publishActiveEpochs(io, root, validated.registry, archive.archive, archive.referenced);
    return await serve(io, validated.registry, kinds, profile, root, archive);
  } finally {
    releaseHolder(root, holder.ownerToken);
    await releaseEndpoint(endpoint.server);
  }
}

interface Evidence {
  readonly archive: ContentArchive;
  /** Keys (`epochKey`) whose epoch is unsupported by this build, with the sentence saying so. */
  readonly unsupported: ReadonlyMap<string, string>;
  /** Keys (`epochKey`) a loadable save references. */
  readonly referenced: ReadonlySet<string>;
}

/**
 * Steps 6 and 7 (18 §5): restore every epoch file into an archive over the active registry, then
 * check every save's references against it. Writes nothing. Every outcome of a step is collected
 * before any is acted on; a link below the root refuses with 3, refused evidence with 6.
 */
function verifyEvidence(io: HostIo, root: string, kinds: KindRegistry, registry: ContentRegistry, inputs: ReadonlyMap<string, NamedInput>): Evidence | number {
  const say = (line: string): void => io.stderr(`game-engine mcp: ${line}`);
  const archive = createContentArchive({ kinds, initial: registry });

  const restored = restoreEpochFiles(root, archive, inputs);
  for (const line of restored.notes) say(line);
  if (restored.links.length > 0) {
    for (const line of restored.links) say(line);
    say(`refused: the data directory ${root} holds a link; nothing was served`);
    return EXIT.directory;
  }
  if (restored.refusals.length > 0) {
    for (const line of restored.refusals) say(line);
    say(`refused: the data directory ${root} holds epoch evidence this start cannot accept; nothing was served, and no file was changed`);
    return EXIT.evidence;
  }

  const saves = verifySaves(root, { archive, unsupported: restored.unsupported });
  for (const line of saves.notes) say(line);
  if (saves.links.length > 0) {
    for (const line of saves.links) say(line);
    say(`refused: the data directory ${root} holds a link; nothing was served`);
    return EXIT.directory;
  }
  if (saves.refusals.length > 0) {
    for (const line of saves.refusals) say(line);
    say(`refused: the data directory ${root} holds saves this start cannot accept; nothing was served, and no file was changed`);
    return EXIT.evidence;
  }
  return { archive, unsupported: restored.unsupported, referenced: saves.referenced };
}

/**
 * Step 8 (18 §5): each active epoch, written once. An epoch file a save depends on that was
 * missing, and that a named input still matches, is written back, and stderr says so.
 */
function publishActiveEpochs(io: HostIo, root: string, registry: ContentRegistry, archive: ContentArchive, referenced: ReadonlySet<string>): void {
  for (const campaign of registry.campaigns.values()) {
    const stored = archive.stored(campaign.id, campaign.version);
    if (stored === undefined) continue;
    if (writeEpoch(root, stored) === "published" && referenced.has(epochKey(campaign.id, campaign.version))) {
      io.stderr(`game-engine mcp: ${epochPath(campaign.id, campaign.version).replaceAll("\\", "/")} was missing; a save depends on it and the named input still matches it, so it was written back`);
    }
  }
}

/** Step 9 (18 §5): compose the engine and the session layer, then answer stdio until it closes. */
async function serve(io: HostIo, registry: ContentRegistry, kinds: KindRegistry, profile: string, root: string, evidence: Evidence): Promise<number> {
  const diagnostic = (line: string): void => io.stderr(`game-engine mcp: ${line}`);
  const { archive, unsupported } = evidence;
  // No content channel: the archive is fixed once startup has restored and published.
  const layer = createSessionLayer({
    engine: createEngine({ kinds, registry, archive }),
    registry,
    persistence: { sessions: createMemorySessionStore(), saves: createFileSaveStore(root, { archive, unsupported, diagnostic }) },
    profiles: createFileProfileStore(root, { diagnostic }),
  });
  const server = createWireServer(createMcpTools(layer), readDescriptors(), {
    name: "game-engine",
    version: packageVersion(),
    defaultProfileId: profile,
    diagnostic: (line) => io.stderr(`game-engine mcp: ${line}`),
  });

  const closed = new Promise<void>((resolveClosed) => {
    server.onclose = () => resolveClosed();
  });
  server.onerror = (error) => io.stderr(`game-engine mcp: transport: ${messageOf(error)}`);
  const stop = (): void => {
    server.close().catch((error: unknown) => io.stderr(`game-engine mcp: close: ${messageOf(error)}`));
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    const screened = io.stdin.pipe(screenFrames(io.stdout, (line) => io.stderr(`game-engine mcp: ${line}`)));
    await server.connect(new StdioServerTransport(screened, io.stdout));
    await closed;
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    // A stop by signal closes the transport while stdin is still open, and an open stdin keeps
    // the process alive: it is let go here, so the lock is released and the process ends.
    io.stdin.unpipe();
    io.stdin.destroy();
  }
  return EXIT.ok;
}
