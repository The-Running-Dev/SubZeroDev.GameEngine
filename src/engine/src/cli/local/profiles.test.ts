/**
 * S195: a player's profile survives a restart. The store's file rules are driven in-process,
 * where a restart is a second store over the same directory; the served process is driven over
 * stdio, where a restart is a second process.
 */

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterEach, describe, expect, it } from "vitest";
import { buildBulgariaBureaucracyCampaign } from "../../campaigns/bulgaria-bureaucracy.js";
import { createEngine } from "../../core/kernel/engine.js";
import type { KindRegistry } from "../../core/kernel/types.js";
import { createInMemoryProfileStore, decodePlayerProfile } from "../../core/session/profile-store.js";
import { createSessionLayer } from "../../core/session/store.js";
import type { PlayerProfile, ProfileStore } from "../../core/session/types.js";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import { storyGraphKind } from "../../kinds/story-graph/kind.js";
import { createMcpTools, type McpTools } from "../../mcp/server.js";
import { playToEnding } from "../../mcp/tools-only-agent.js";
import { toPortable } from "../../portable/format.js";
import { establishIdentity, HOLDER_FILE } from "./directory.js";
import { lockSupported } from "./lock.js";
import { createFileProfileStore, profileKey } from "./profiles.js";

const PACKAGE_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const ENTRY = ["--import", "tsx", "src/cli/main.ts"];
const SPAWN_TIMEOUT = 120_000;
const LOCKABLE = lockSupported(process.platform);
const SEED = "bureaucracy-seed-3";

const temporary: string[] = [];
function temporaryDirectory(): string {
  const path = mkdtempSync(join(tmpdir(), "game-engine-profiles-"));
  temporary.push(path);
  return path;
}
afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

function sha256(id: string): string {
  return createHash("sha256").update(Buffer.from(id, "utf8")).digest("hex");
}

function profileFile(root: string, profileId: string): string {
  return join(root, "profiles", `${sha256(profileId)}.json`);
}

function profileOf(profileId: string, campaignId = "c", terminalId = "t"): PlayerProfile {
  return { formatVersion: 3, profileId, achievements: [], terminals: [{ campaignId, terminalId }], kindData: [] };
}

/** A store over `root` whose diagnostics are kept. */
function store(root: string, beforeRename?: () => void): { store: ProfileStore; lines: string[] } {
  const lines: string[] = [];
  return { store: createFileProfileStore(root, { diagnostic: (line) => lines.push(line), ...(beforeRename ? { beforeRename } : {}) }), lines };
}

/** An identified data directory, as the served process sees it once it holds the lock. */
function identified(): string {
  const root = join(temporaryDirectory(), "data");
  mkdirSync(root);
  if (!establishIdentity(root).ok) throw new Error("expected an identity");
  return root;
}

function bureaucracyLayer(profiles: ProfileStore): McpTools {
  const kinds = { "story-graph": storyGraphKind } as unknown as KindRegistry;
  const built = buildBulgariaBureaucracyCampaign();
  if (!built.ok || !built.value) throw new Error("expected the campaign to build");
  const registry = buildValidatedContentRegistry([built.value], kinds);
  if (!registry.ok || !registry.value) throw new Error("expected the campaign to validate");
  return createMcpTools(createSessionLayer({ engine: createEngine({ kinds, registry: registry.value }), registry: registry.value, profiles }));
}

/** `tools` with every `start_game` filed under `profileId`, as the wire's `--profile` default does. */
function asProfile(tools: McpTools, profileId: string): McpTools {
  return { ...tools, start_game: (args) => tools.start_game({ ...args, profileId }) };
}

// ---------------------------------------------------------------------------
// S195.1 — the default profile and an explicit one survive a restart
// ---------------------------------------------------------------------------

describe("S195.1 — a profile is a file named by its id's hash, embedding the id", () => {
  it("round-trips a profile through a second store over the same directory", async () => {
    const root = identified();
    expect(await store(root).store.save(profileOf("p1"))).toEqual({ ok: true, warnings: [] });

    const bytes = readFileSync(profileFile(root, "p1"), "utf8");
    expect(bytes).toBe(`${JSON.stringify(profileOf("p1"))}\n`);
    expect(profileKey("p1")).toBe(sha256("p1"));
    expect(await store(root).store.load("p1")).toEqual({ profile: profileOf("p1"), warnings: [] });
  });

  it("a session layer's terminal reaches the next layer over the same directory", async () => {
    const root = identified();
    const run = await playToEnding(asProfile(bureaucracyLayer(store(root).store), "p1"), { kindId: "story-graph", seed: SEED, maxMoves: 200 });
    expect(run.finalScene.status).toBe("ended");

    const catalog = await bureaucracyLayer(store(root).store).list_campaigns({ profileId: "p1" });
    expect(catalog.campaigns[0]?.progress?.discovered).toBe(1);
    const fresh = await bureaucracyLayer(store(root).store).list_campaigns({ profileId: "p2" });
    expect(fresh.campaigns[0]?.progress?.discovered).toBe(0);
  });
});

/** The fourteen tools over an SDK client: every result is its `structuredContent`. */
function overClient(client: Client): McpTools {
  const tool =
    (name: string) =>
    async (args: object): Promise<never> => {
      const result = await client.callTool({ name, arguments: args as Record<string, unknown> });
      if (result.isError) throw new Error(`${name} failed: ${JSON.stringify(result.structuredContent)}`);
      const content = result.structuredContent as Record<string, unknown>;
      return (name === "list_saves" ? content["saves"] : content) as never;
    };
  const names = ["list_campaigns", "start_game", "continue_game", "get_scene", "get_state", "get_strings", "choose", "preview_action", "save_game", "load_game", "list_saves", "branch_session", "delete_save", "delete_session"] as const;
  return Object.fromEntries(names.map((name) => [name, tool(name)])) as unknown as McpTools;
}

async function served<T>(args: readonly string[], use: (tools: McpTools) => Promise<T>): Promise<T> {
  const transport = new StdioClientTransport({ command: process.execPath, args: [...ENTRY, ...args], cwd: PACKAGE_ROOT, stderr: "pipe" });
  const client = new Client({ name: "profiles-test", version: "1" });
  await client.connect(transport);
  try {
    return await use(overClient(client));
  } finally {
    await client.close();
  }
}

describe.runIf(LOCKABLE)("S195.1 — the served process keeps its profiles across a restart", () => {
  it(
    "the default profile and an explicit one each carry their ending to the next process",
    async () => {
      const dir = temporaryDirectory();
      const campaign = join(dir, "bureaucracy.json");
      const built = buildBulgariaBureaucracyCampaign();
      if (!built.ok || !built.value) throw new Error("expected the campaign to build");
      writeFileSync(campaign, JSON.stringify(toPortable(built.value, { title: "B", description: "B", duration: "1", contentNotice: "None", featured: false })));
      const data = join(dir, "data");
      const args = ["mcp", "--data", data, "--campaign", campaign];

      await served(args, async (tools) => {
        expect((await playToEnding(tools, { kindId: "story-graph", seed: SEED, maxMoves: 200 })).finalScene.status).toBe("ended");
        expect((await playToEnding(asProfile(tools, "chosen"), { kindId: "story-graph", seed: SEED, maxMoves: 200 })).finalScene.status).toBe("ended");
      });

      for (const id of ["local", "chosen"]) expect((JSON.parse(readFileSync(profileFile(data, id), "utf8")) as PlayerProfile).profileId).toBe(id);
      await served(args, async (tools) => {
        expect((await tools.list_campaigns({})).campaigns[0]?.progress?.discovered).toBe(1);
        expect((await tools.list_campaigns({ profileId: "chosen" })).campaigns[0]?.progress?.discovered).toBe(1);
        expect((await tools.list_campaigns({ profileId: "nobody" })).campaigns[0]?.progress?.discovered).toBe(0);
      });
    },
    SPAWN_TIMEOUT,
  );
});

// ---------------------------------------------------------------------------
// S195.2 — a missing or damaged profile loads empty; a damaged file is set aside
// ---------------------------------------------------------------------------

describe("S195.2 — missing and corrupt profiles", () => {
  const empty = (profileId: string): PlayerProfile => ({ formatVersion: 3, profileId, achievements: [], terminals: [], kindData: [] });

  it("a missing profile loads empty with profile_missing and writes nothing", async () => {
    const root = identified();
    const { store: s, lines } = store(root);
    expect(await s.load("nobody")).toEqual({ profile: empty("nobody"), warnings: [{ code: "profile_missing", profileId: "nobody" }] });
    expect(existsSync(join(root, "profiles"))).toBe(false);
    expect(lines).toEqual([]);
  });

  it.each([
    ["malformed JSON", () => '{ "formatVersion": 3, '],
    ["a shape no formatVersion decodes", (id: string) => JSON.stringify({ formatVersion: 3, profileId: id, achievements: "none" })],
    ["another embedded profileId", () => JSON.stringify(profileOf("someone-else"))],
  ])("%s loads empty with profile_corrupt and a diagnostic, and is kept before it is replaced", async (_name, bytes) => {
    const root = identified();
    mkdirSync(join(root, "profiles"));
    const bad = bytes("p1");
    writeFileSync(profileFile(root, "p1"), bad);
    const { store: s, lines } = store(root);

    expect(await s.load("p1")).toEqual({ profile: empty("p1"), warnings: [{ code: "profile_corrupt", profileId: "p1" }] });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('profile "p1"');
    expect(readFileSync(profileFile(root, "p1"), "utf8")).toBe(bad);

    expect(await s.save(profileOf("p1"))).toEqual({ ok: true, warnings: [] });
    expect(readFileSync(join(root, "profiles", `${sha256("p1")}.corrupt-1.json`), "utf8")).toBe(bad);
    expect(await s.load("p1")).toEqual({ profile: profileOf("p1"), warnings: [] });

    // A second damaged file takes the next free number; the first is never overwritten.
    writeFileSync(profileFile(root, "p1"), "second");
    expect(await s.save(profileOf("p1"))).toEqual({ ok: true, warnings: [] });
    expect(readFileSync(join(root, "profiles", `${sha256("p1")}.corrupt-1.json`), "utf8")).toBe(bad);
    expect(readFileSync(join(root, "profiles", `${sha256("p1")}.corrupt-2.json`), "utf8")).toBe("second");
  });

  it("a file whose embedded id is not well-formed UTF-16 is corrupt, though its bytes hash alike", async () => {
    const root = identified();
    mkdirSync(join(root, "profiles"));
    // "\ud800" and "�" encode to the same UTF-8 bytes, so this file sits at h("�").
    const bad = JSON.stringify(profileOf("\ud800"));
    writeFileSync(profileFile(root, "�"), bad);
    const { store: s, lines } = store(root);

    expect((await s.load("�")).warnings).toEqual([{ code: "profile_corrupt", profileId: "�" }]);
    expect(lines.join("\n")).toContain("not well-formed");
    expect(await s.save(profileOf("�"))).toEqual({ ok: true, warnings: [] });
    expect(readFileSync(join(root, "profiles", `${sha256("�")}.corrupt-1.json`), "utf8")).toBe(bad);
  });

  it("a set-aside that cannot be made writes nothing and fails the save", async () => {
    const root = identified();
    // A directory in the profile's place reads as corrupt and cannot be hard-linked aside.
    mkdirSync(profileFile(root, "p1"), { recursive: true });
    const { store: s, lines } = store(root);

    expect(await s.save(profileOf("p1"))).toEqual({ ok: false, warnings: [{ code: "profile_write_failed", profileId: "p1" }] });
    expect(lines.some((line) => line.includes("was not written"))).toBe(true);
    expect(readdirSync(join(root, "profiles"))).toEqual([`${sha256("p1")}.json`]);
  });

  it("a profiles/ that is a link is followed by neither load nor save", async () => {
    const root = identified();
    const elsewhere = temporaryDirectory();
    writeFileSync(join(elsewhere, `${sha256("p1")}.json`), `${JSON.stringify(profileOf("p1"))}\n`);
    // A junction needs no privilege on Windows; elsewhere the type is ignored and it is a symlink.
    symlinkSync(elsewhere, join(root, "profiles"), "junction");
    const { store: s, lines } = store(root);

    expect((await s.load("p1")).warnings).toEqual([{ code: "profile_corrupt", profileId: "p1" }]);
    expect(lines.some((line) => line.includes("symbolic link or junction"))).toBe(true);
    expect(await s.save(profileOf("p1", "other"))).toEqual({ ok: false, warnings: [{ code: "profile_write_failed", profileId: "p1" }] });
    expect(readdirSync(elsewhere)).toEqual([`${sha256("p1")}.json`]);
    expect(JSON.parse(readFileSync(join(elsewhere, `${sha256("p1")}.json`), "utf8"))).toEqual(profileOf("p1"));
  });
});

// ---------------------------------------------------------------------------
// S195.3 — a failed write warns and the action stands
// ---------------------------------------------------------------------------

describe("S195.3 — an injected write failure", () => {
  it("returns profile_write_failed and leaves the old file", async () => {
    const root = identified();
    await store(root).store.save(profileOf("p1", "c", "old"));
    const before = readFileSync(profileFile(root, "p1"), "utf8");
    const { store: s, lines } = store(root, () => {
      throw new Error("injected");
    });

    expect(await s.save(profileOf("p1", "c", "new"))).toEqual({ ok: false, warnings: [{ code: "profile_write_failed", profileId: "p1" }] });
    expect(lines.join("\n")).toContain("injected");
    expect(readFileSync(profileFile(root, "p1"), "utf8")).toBe(before);
  });

  it("the action that earned the ending stands", async () => {
    const root = identified();
    const failing = store(root, () => {
      throw new Error("injected");
    }).store;
    const run = await playToEnding(asProfile(bureaucracyLayer(failing), "p1"), { kindId: "story-graph", seed: SEED, maxMoves: 200 });

    expect(run.finalScene.status).toBe("ended");
    const last = run.calls.filter((call) => call.tool === "choose").at(-1)?.result as { ok: boolean; warnings: { code: string }[] };
    expect(last.ok).toBe(true);
    expect(last.warnings.map((warning) => warning.code)).toContain("profile_write_failed");
    expect(existsSync(profileFile(root, "p1"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// S195.4 — every id gets its own file of one length
// ---------------------------------------------------------------------------

describe("S195.4 — opaque ids", () => {
  const IDS = ["�", "", "a/b", "CON", "Case", "case", "local"];

  it("each id round-trips its own profile across a restart, every filename the same length", async () => {
    const root = identified();
    const first = store(root).store;
    for (const [index, id] of IDS.entries()) expect(await first.save(profileOf(id, "c", `t${index}`))).toEqual({ ok: true, warnings: [] });

    const names = readdirSync(join(root, "profiles"));
    expect(names).toHaveLength(IDS.length);
    expect(new Set(names.map((name) => name.length))).toEqual(new Set([`${"0".repeat(64)}.json`.length]));
    const second = store(root).store;
    for (const [index, id] of IDS.entries()) expect(await second.load(id)).toEqual({ profile: profileOf(id, "c", `t${index}`), warnings: [] });
  });

  it("an ill-formed id never names a file: it loads corrupt and its save fails, leaving \\ufffd's profile alone", async () => {
    const root = identified();
    const { store: s, lines } = store(root);
    await s.save(profileOf("�"));
    const before = readFileSync(profileFile(root, "�"), "utf8");

    expect((await s.load("\ud800")).warnings).toEqual([{ code: "profile_corrupt", profileId: "\ud800" }]);
    expect(await s.save(profileOf("\ud800"))).toEqual({ ok: false, warnings: [{ code: "profile_write_failed", profileId: "\ud800" }] });
    expect(lines).toHaveLength(2);
    expect(readFileSync(profileFile(root, "�"), "utf8")).toBe(before);
    expect(readdirSync(join(root, "profiles"))).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// S195.5 — older formatVersions decode through the shared decoder
// ---------------------------------------------------------------------------

describe("S195.5 — formatVersion 1 and 2 profile files", () => {
  const v1 = { formatVersion: 1, profileId: "p1", achievements: [{ campaignId: "c", achievementId: "a" }] };
  const v2 = { formatVersion: 2, profileId: "p1", achievements: [{ campaignId: "c", achievementId: "a" }], terminals: [{ campaignId: "c", terminalId: "t" }] };

  it.each([
    ["1", v1, { formatVersion: 3, profileId: "p1", achievements: v1.achievements, terminals: [], kindData: [] }],
    ["2", v2, { formatVersion: 3, profileId: "p1", achievements: v2.achievements, terminals: v2.terminals, kindData: [] }],
  ])("version %s loads migrated, as decodePlayerProfile and the in-memory store read it", async (_version, raw, migrated) => {
    const root = identified();
    mkdirSync(join(root, "profiles"));
    writeFileSync(profileFile(root, "p1"), JSON.stringify(raw));

    expect(await store(root).store.load("p1")).toEqual({ profile: migrated, warnings: [] });
    expect(decodePlayerProfile(raw, "p1")).toEqual(migrated);
    expect(await createInMemoryProfileStore({ raw: new Map([["p1", raw]]) }).load("p1")).toEqual({ profile: migrated, warnings: [] });
  });

  it("decodePlayerProfile refuses a profile filed under another id", () => {
    expect(decodePlayerProfile(v2, "p2")).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// S195.6 — an interrupted write leaves the old profile; the next start sweeps tmp/
// ---------------------------------------------------------------------------

describe.runIf(LOCKABLE)("S195.6 — a write interrupted between the temp file and the rename", () => {
  it(
    "leaves the old profile intact, and only a start that serves sweeps the leftover",
    async () => {
      const root = identified();
      await store(root).store.save(profileOf("p1", "c", "old"));
      const before = readFileSync(profileFile(root, "p1"), "utf8");

      const script = [
        `const { createFileProfileStore } = await import(${JSON.stringify(pathToFileURL(join(PACKAGE_ROOT, "src/cli/local/profiles.ts")).href)});`,
        "const store = createFileProfileStore(process.argv[1], { diagnostic: () => {}, beforeRename: () => process.exit(9) });",
        `await store.save(${JSON.stringify(profileOf("p1", "c", "new"))});`,
      ].join("\n");
      const child = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script, root], { cwd: PACKAGE_ROOT, encoding: "utf8", timeout: SPAWN_TIMEOUT });
      expect(child.status, child.stderr).toBe(9);

      expect(readFileSync(profileFile(root, "p1"), "utf8")).toBe(before);
      const leftovers = readdirSync(join(root, "tmp"));
      expect(leftovers).toHaveLength(1);
      expect(readFileSync(join(root, "tmp", leftovers[0] ?? ""), "utf8")).toBe(`${JSON.stringify(profileOf("p1", "c", "new"))}\n`);

      // A start refused at its last check, the holder record, touches no leftover.
      const foreign = { pid: 1, host: "another-host", directoryId: "0".repeat(32), startedAt: "2026-01-01T00:00:00.000Z", engineVersion: "0.0.0", ownerToken: "x" };
      writeFileSync(join(root, HOLDER_FILE), JSON.stringify(foreign));
      const refused = spawnSync(process.execPath, [...ENTRY, "mcp", "--data", root, "--campaign", "campaigns/hollow-moon.campaign.json"], { cwd: PACKAGE_ROOT, encoding: "utf8", input: "", timeout: SPAWN_TIMEOUT });
      expect(refused.status, refused.stderr).toBe(3);
      expect(readdirSync(join(root, "tmp"))).toEqual(leftovers);

      rmSync(join(root, HOLDER_FILE));
      const servedStart = spawn(process.execPath, [...ENTRY, "mcp", "--data", root, "--campaign", "campaigns/hollow-moon.campaign.json"], { cwd: PACKAGE_ROOT, stdio: ["pipe", "pipe", "pipe"] });
      const exited = new Promise<number | null>((resolve) => servedStart.on("close", (code) => resolve(code)));
      let stdout = "";
      await new Promise<void>((resolve) => {
        servedStart.stdout.setEncoding("utf8").on("data", (chunk: string) => {
          stdout += chunk;
          if (stdout.includes('"id":1')) resolve();
        });
        servedStart.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } } })}\n`);
      });
      expect(existsSync(join(root, "tmp", leftovers[0] ?? ""))).toBe(false);
      servedStart.stdin.end();
      expect(await exited).toBe(0);
      expect(readFileSync(profileFile(root, "p1"), "utf8")).toBe(before);
    },
    SPAWN_TIMEOUT,
  );
});
