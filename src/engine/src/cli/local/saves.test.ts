/**
 * S196: saves, and the content they were made under, survive a restart. The stores' file rules
 * are driven in-process, where a restart is a fresh archive and session layer over the same
 * directory, composed as the served process composes them; the startup's refusals run through
 * `runMcp` itself; and one restart is a second served process over stdio.
 */

import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { Readable, Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterEach, describe, expect, it } from "vitest";
import { buildBulgariaBureaucracyCampaign } from "../../campaigns/bulgaria-bureaucracy.js";
import { createEngine } from "../../core/kernel/engine.js";
import type { KindRegistry } from "../../core/kernel/types.js";
import { createContentArchive, epochDigest, type ContentArchive, type RestoreResult, type StoredEpoch } from "../../core/registry/archive.js";
import { createSessionLayer } from "../../core/session/store.js";
import type { SaveRecordStore, StoredSaveRecord } from "../../core/session/types.js";
import { simulationKind } from "../../kinds/simulation/kind.js";
import { storyGraphKind } from "../../kinds/story-graph/kind.js";
import { worldGraphKind } from "../../kinds/world-graph/kind.js";
import { checkSessionPersistence } from "../../conformance.js";
import { createMcpTools, type McpTools } from "../../mcp/server.js";
import { toPortable } from "../../portable/format.js";
import { EXIT, runMcp, validateNamedInputs } from "../mcp/startup.js";
import { establishIdentity, HOLDER_FILE, LAYOUT_FILE, randomHex } from "./directory.js";
import { classifyRestore, epochBytes, epochKey, restoreEpochFiles, writeEpoch } from "./epochs.js";
import { lockScope, lockSupported } from "./lock.js";
import { checkSave, createFileSaveStore, createMemorySessionStore, saveKey, type LocalSaveFile } from "./saves.js";

const PACKAGE_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const HOLLOW_MOON = "campaigns/hollow-moon.campaign.json";
const ENTRY = ["--import", "tsx", "src/cli/main.ts"];
const SPAWN_TIMEOUT = 120_000;
const LOCKABLE = lockSupported(process.platform);
const SEED = "hollow-seed-1";

const temporary: string[] = [];
function temporaryDirectory(): string {
  const path = mkdtempSync(join(tmpdir(), "game-engine-saves-"));
  temporary.push(path);
  return path;
}
afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

const sha256 = (text: string): string => createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");

function kinds(): KindRegistry {
  return { "story-graph": storyGraphKind, simulation: simulationKind, "world-graph": worldGraphKind } as unknown as KindRegistry;
}

/** An identified data directory, as the served process sees it once it holds the lock. */
function identified(): string {
  const root = join(temporaryDirectory(), "data");
  mkdirSync(root);
  if (!establishIdentity(root).ok) throw new Error("expected an identity");
  return root;
}

/** Hollow Moon with travel-road's journey_turn increment edited from 1 to 7, the version kept. */
function editedHollowMoon(): string {
  const document = JSON.parse(readFileSync(join(PACKAGE_ROOT, HOLLOW_MOON), "utf8")) as { campaign: { content: { nodes: { start: { choices: { effects: { by?: number }[] }[] } } } } };
  const effect = document.campaign.content.nodes.start.choices[0]!.effects[2]!;
  expect(effect.by).toBe(1);
  effect.by = 7;
  const path = join(temporaryDirectory(), "hollow-moon-edited.json");
  writeFileSync(path, JSON.stringify(document));
  return path;
}

/** The Bulgarian Bureaucracy as a campaign file: another campaign to name instead. */
function bureaucracyFile(): string {
  const built = buildBulgariaBureaucracyCampaign();
  if (!built.ok || !built.value) throw new Error("expected the campaign to build");
  const path = join(temporaryDirectory(), "bureaucracy.json");
  writeFileSync(path, JSON.stringify(toPortable(built.value, { title: "B", description: "B", duration: "1", contentNotice: "None", featured: false })));
  return path;
}

interface Composed {
  readonly tools: McpTools;
  readonly saves: SaveRecordStore;
  readonly archive: ContentArchive;
  readonly lines: string[];
}

/** One run's composition, as `serve` builds it after steps 6 and 7 accepted the directory. */
function compose(root: string, files: readonly string[] = [HOLLOW_MOON], beforeRename?: () => void): Composed {
  const lines: string[] = [];
  const validated = validateNamedInputs(files, PACKAGE_ROOT, kinds(), (line) => lines.push(line));
  if (validated === undefined) throw new Error(`expected the inputs to validate: ${lines.join("\n")}`);
  const archive = createContentArchive({ kinds: kinds(), initial: validated.registry });
  const restored = restoreEpochFiles(root, archive, validated.inputs);
  expect(restored.refusals).toEqual([]);
  const saves = createFileSaveStore(root, { archive, unsupported: restored.unsupported, diagnostic: (line) => lines.push(line), ...(beforeRename ? { beforeRename } : {}) });
  const layer = createSessionLayer({
    engine: createEngine({ kinds: kinds(), registry: validated.registry, archive }),
    registry: validated.registry,
    persistence: { sessions: createMemorySessionStore(), saves },
  });
  return { tools: createMcpTools(layer), saves, archive, lines };
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return String((error as { code?: unknown }).code);
  }
  return "resolved";
}

const saveFile = (root: string, saveId: string): string => join(root, "saves", `${saveKey(saveId)}.json`);
const epochFile = (root: string, id = "hollow-moon", version = "1.3.0"): string => join(root, "epochs", `${epochKey(id, version)}.json`);
const readSave = (root: string, saveId: string): LocalSaveFile => JSON.parse(readFileSync(saveFile(root, saveId), "utf8")) as LocalSaveFile;

/** Hollow Moon started, travel-road taken, saved: the slice's fixture. */
async function savedRoad(tools: McpTools, profileId = "local"): Promise<{ sessionId: string; saveId: string; branched: string }> {
  const { sessionId } = await tools.start_game({ campaignId: "hollow-moon", seed: SEED, profileId });
  const chosen = await tools.choose({ sessionId, actionId: "travel-road" });
  expect(chosen.ok).toBe(true);
  const { saveId } = await tools.save_game({ sessionId });
  return { sessionId, saveId, branched: await branchedAt1(tools, sessionId) };
}

/** What a branch at action count 1 shows: its scene and its state, without the session id. */
async function branchedAt1(tools: McpTools, sessionId: string): Promise<string> {
  const branch = await tools.branch_session({ sessionId, atActionCount: 1 });
  return JSON.stringify({ scene: await tools.get_scene({ sessionId: branch.sessionId }), state: await tools.get_state({ sessionId: branch.sessionId }) });
}

function snapshot(root: string): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      const key = relative(root, path).replaceAll("\\", "/");
      if (lstatSync(path).isDirectory()) {
        files.set(key, "<dir>");
        walk(path);
      } else files.set(key, readFileSync(path, "latin1"));
    }
  };
  walk(root);
  return files;
}

/** A start run in-process to completion: refused, or served over a stdin that is already closed. */
async function startOnce(root: string, campaigns: readonly string[], profile?: string): Promise<{ code: number; stderr: string }> {
  const lines: string[] = [];
  const args = ["--data", root, ...campaigns.flatMap((file) => ["--campaign", file]), ...(profile === undefined ? [] : ["--profile", profile])];
  const stdout = new Writable({ write: (_chunk, _encoding, done) => done() });
  const code = await runMcp(args, { stdin: Readable.from([]), stdout, stderr: (line) => lines.push(line), cwd: PACKAGE_ROOT });
  return { code, stderr: lines.join("\n") };
}

// ---------------------------------------------------------------------------
// S196.1 — a save survives a restart and branches as it did before
// ---------------------------------------------------------------------------

/** The fourteen tools over an SDK client; a failed call throws with its `code`. */
function overClient(client: Client): McpTools {
  const tool =
    (name: string) =>
    async (args: object): Promise<never> => {
      const result = await client.callTool({ name, arguments: args as Record<string, unknown> });
      const content = result.structuredContent as Record<string, unknown>;
      if (result.isError) throw Object.assign(new Error(`${name} failed: ${JSON.stringify(content)}`), { code: (content["error"] as { code?: string } | undefined)?.code ?? content["code"] });
      return (name === "list_saves" ? content["saves"] : content) as never;
    };
  const names = ["list_campaigns", "start_game", "continue_game", "get_scene", "get_state", "get_strings", "choose", "preview_action", "save_game", "load_game", "list_saves", "branch_session", "delete_save", "delete_session"] as const;
  return Object.fromEntries(names.map((name) => [name, tool(name)])) as unknown as McpTools;
}

async function served<T>(args: readonly string[], use: (tools: McpTools) => Promise<T>): Promise<T> {
  const transport = new StdioClientTransport({ command: process.execPath, args: [...ENTRY, ...args], cwd: PACKAGE_ROOT, stderr: "pipe" });
  const client = new Client({ name: "saves-test", version: "1" });
  await client.connect(transport);
  try {
    return await use(overClient(client));
  } finally {
    await client.close();
  }
}

describe.runIf(LOCKABLE)("S196.1 — the served process keeps its saves across a restart", () => {
  it(
    "lists and loads the save under its profile, branches byte-identically, and forgets every session",
    async () => {
      const data = join(temporaryDirectory(), "data");
      const args = ["mcp", "--data", data, "--campaign", HOLLOW_MOON];
      const before = await served(args, async (tools) => savedRoad(tools));

      await served(args, async (tools) => {
        const listed = await tools.list_saves({ profileId: "local" });
        expect(listed.map((save) => save.saveId)).toEqual([before.saveId]);
        expect(listed[0]?.campaignId).toBe("hollow-moon");
        const loaded = await tools.load_game({ saveId: before.saveId });
        expect(await branchedAt1(tools, loaded.sessionId)).toBe(before.branched);
        expect(await codeOf(tools.continue_game({ sessionId: before.sessionId }))).toBe("unknown_session");
      });
    },
    SPAWN_TIMEOUT,
  );
});

describe("S196.1 — in-process, a fresh composition over the same directory", () => {
  it("loads the save and branches byte-identically", async () => {
    const root = identified();
    const before = await savedRoad(compose(root).tools);
    const after = compose(root).tools;
    expect((await after.list_saves({ profileId: "local" })).map((save) => save.saveId)).toEqual([before.saveId]);
    expect(await branchedAt1(after, (await after.load_game({ saveId: before.saveId })).sessionId)).toBe(before.branched);
    expect(await codeOf(after.get_scene({ sessionId: before.sessionId }))).toBe("unknown_session");
  });
});

// ---------------------------------------------------------------------------
// S196.2 — epochs written once, on disk before the save; the save file's shape
// ---------------------------------------------------------------------------

describe("S196.2 — epoch and save files", () => {
  it("writes each epoch once, before the save that references it, and the save as {localFormat, record, epochs}", async () => {
    const root = identified();
    const seen: boolean[] = [];
    const { tools, archive } = compose(root, [HOLLOW_MOON], () => seen.push(existsSync(epochFile(root))));
    const { saveId } = await savedRoad(tools);
    expect(seen).toEqual([true]);

    const stored = archive.stored("hollow-moon", "1.3.0")!;
    const bytes = readFileSync(epochFile(root), "utf8");
    expect(bytes).toBe(epochBytes(stored));
    expect(readdirSync(join(root, "epochs"))).toEqual([`${sha256("hollow-moon\u00001.3.0")}.json`]);

    // A second save, and a direct second write with equal bytes, change nothing.
    await tools.save_game({ sessionId: (await tools.load_game({ saveId })).sessionId });
    expect(writeEpoch(root, stored)).toBe("present");
    expect(readFileSync(epochFile(root), "utf8")).toBe(bytes);

    const file = readSave(root, saveId);
    expect(Object.keys(file)).toEqual(["localFormat", "record", "epochs"]);
    expect(file.localFormat).toBe(1);
    expect(file.record.saveId).toBe(saveId);
    expect(file.epochs).toEqual([{ campaignId: "hollow-moon", campaignVersion: "1.3.0", epochDigest: stored.digest }]);
  });

  it("an existing epoch file with other content is never replaced", () => {
    const root = identified();
    const { archive } = compose(root);
    const stored = archive.stored("hollow-moon", "1.3.0")!;
    mkdirSync(join(root, "epochs"));
    writeFileSync(epochFile(root), "{}");
    expect(() => writeEpoch(root, stored)).toThrow(/never replaced/);
    expect(readFileSync(epochFile(root), "utf8")).toBe("{}");
  });
});

// ---------------------------------------------------------------------------
// S196.3 — an edited input that reuses the version refuses the start
// ---------------------------------------------------------------------------

describe.runIf(LOCKABLE)("S196.3 — a named input that reuses a held version for other content", () => {
  it("exits 6 naming the input, the key and both digests, with the epoch file present and untouched", async () => {
    const root = identified();
    const { archive } = compose(root);
    await savedRoad(compose(root).tools);
    const held = archive.stored("hollow-moon", "1.3.0")!.digest;
    const before = readFileSync(epochFile(root), "utf8");
    const edited = editedHollowMoon();
    const editedDigest = compose(identified(), [edited]).archive.stored("hollow-moon", "1.3.0")!.digest;
    expect(editedDigest).not.toBe(held);

    const { code, stderr } = await startOnce(root, [edited]);
    expect(code, stderr).toBe(EXIT.evidence);
    expect(stderr).toContain(edited);
    expect(stderr).toContain('("hollow-moon", "1.3.0")');
    expect(stderr).toContain(held);
    expect(stderr).toContain(editedDigest);
    expect(readFileSync(epochFile(root), "utf8")).toBe(before);
  });

  it("exits 6 at the save check when the epoch file is gone", async () => {
    const root = identified();
    await savedRoad(compose(root).tools);
    rmSync(epochFile(root));
    const { code, stderr } = await startOnce(root, [editedHollowMoon()]);
    expect(code, stderr).toBe(EXIT.evidence);
    expect(stderr).toContain("saves/");
    expect(stderr).toContain("holds saves this start cannot accept");
    expect(existsSync(epochFile(root))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// S196.4 — a campaign no longer named still loads its saves
// ---------------------------------------------------------------------------

describe("S196.4 — a restart naming only another campaign", () => {
  it("drops the old id from the catalog and from start_game, and its save still loads and branches", async () => {
    const root = identified();
    const before = await savedRoad(compose(root).tools);
    const { tools } = compose(root, [bureaucracyFile()]);

    expect((await tools.list_campaigns({})).campaigns.map((campaign) => campaign.campaignId)).not.toContain("hollow-moon");
    expect(await codeOf(tools.start_game({ campaignId: "hollow-moon", seed: SEED }))).toBe("unknown_campaign");
    const loaded = await tools.load_game({ saveId: before.saveId });
    expect(await branchedAt1(tools, loaded.sessionId)).toBe(before.branched);
  });
});

// ---------------------------------------------------------------------------
// S196.5 — references that are not exactly the log's make the save corrupt
// ---------------------------------------------------------------------------

describe("S196.5 — a save whose references are not its log's", () => {
  async function tampered(edit: (file: { -readonly [K in keyof LocalSaveFile]: LocalSaveFile[K] }, other: StoredEpoch) => void): Promise<void> {
    const root = identified();
    const { saveId } = await savedRoad(compose(root).tools);
    const other = compose(identified(), [bureaucracyFile()]).archive;
    const otherEpoch = [...other.latest().campaigns.values()].map((campaign) => other.stored(campaign.id, campaign.version)!)[0]!;
    const file = readSave(root, saveId) as { -readonly [K in keyof LocalSaveFile]: LocalSaveFile[K] };
    edit(file, otherEpoch);
    writeFileSync(saveFile(root, saveId), JSON.stringify(file));
    rmSync(epochFile(root));

    const { tools, lines } = compose(root, [editedHollowMoon()]);
    expect(await tools.list_saves({ profileId: "local" })).toEqual([]);
    expect(lines.join("\n")).toContain("is refused: it is corrupt");
    // load_game is the only way a save becomes a session, so with it refused no branch can replay
    // the save under the edited content.
    expect(await codeOf(tools.load_game({ saveId }))).toBe("storage_failure");
  }

  it("a reference not held does not hide a later one held with another digest: the conflict wins", async () => {
    const root = identified();
    const { saveId } = await savedRoad(compose(root).tools);
    const { archive } = compose(root);
    const held = archive.stored("hollow-moon", "1.3.0")!;
    const file = readSave(root, saveId);
    const envelope = JSON.parse(file.record.blob) as { state: { actionLog: unknown[] } };
    envelope.state.actionLog.unshift({ system: "content", from: "1.0.0", to: "1.3.0" });
    const twoEpochs: LocalSaveFile = {
      ...file,
      record: { ...file.record, blob: JSON.stringify(envelope) },
      epochs: [
        { campaignId: "hollow-moon", campaignVersion: "1.0.0", epochDigest: "0".repeat(64) },
        { campaignId: "hollow-moon", campaignVersion: "1.3.0", epochDigest: "f".repeat(64) },
      ],
    };
    writeFileSync(saveFile(root, saveId), JSON.stringify(twoEpochs));
    expect(held.digest).not.toBe("f".repeat(64));
    const check = checkSave(root, saveKey(saveId), { archive, unsupported: new Map() });
    expect(check.kind).toBe("conflict");
  });

  it("epochs replaced with []", () => tampered((file) => void (file.epochs = [])));
  it("epochs replaced with another campaign's genuine reference", () =>
    tampered((file, other) => void (file.epochs = [{ campaignId: other.form.campaign.id, campaignVersion: other.form.campaign.version, epochDigest: other.digest }])));
  it("only the outer campaignId edited", () => tampered((file) => void (file.record = { ...file.record, campaignId: "bulgaria-bureaucracy" })));
});

// ---------------------------------------------------------------------------
// S196.6 — an archived campaign under another kind version
// ---------------------------------------------------------------------------

describe("S196.6 — a save made under another kind version of an archived campaign", () => {
  it("refuses with unknown_campaign", async () => {
    const root = identified();
    const { saveId } = await savedRoad(compose(root).tools);
    const file = readSave(root, saveId);
    const envelope = JSON.parse(file.record.blob) as { kindVersion: string };
    envelope.kindVersion = `${envelope.kindVersion}-older`;
    writeFileSync(saveFile(root, saveId), JSON.stringify({ ...file, record: { ...file.record, blob: JSON.stringify(envelope) } }));

    const { tools } = compose(root, [bureaucracyFile()]);
    expect(await codeOf(tools.load_game({ saveId }))).toBe("unknown_campaign");
  });
});

// ---------------------------------------------------------------------------
// S196.7 — the closed restore table
// ---------------------------------------------------------------------------

describe("S196.7 — every restore outcome is classified", () => {
  const ref = { campaignId: "c", campaignVersion: "1" };

  it("an integrity reason the table does not list refuses, naming it", () => {
    const outcome: RestoreResult = { outcome: "integrity_failure", ref, errors: [{ code: "made_up_reason" as never, messageKey: "core.reason.invalid_state", details: { reason: "who-knows" } }] };
    const classified = classifyRestore(outcome, { fileDigest: "d" });
    expect(classified.action).toBe("refuse");
    expect(classified.action === "refuse" && classified.reason).toContain("made_up_reason (who-knows)");
  });

  async function epochOnDisk(mutate: (stored: { -readonly [K in keyof StoredEpoch]: StoredEpoch[K] }) => void): Promise<string> {
    const root = identified();
    await savedRoad(compose(root).tools);
    const stored = JSON.parse(readFileSync(epochFile(root), "utf8")) as { -readonly [K in keyof StoredEpoch]: StoredEpoch[K] };
    mutate(stored);
    writeFileSync(epochFile(root), JSON.stringify(stored));
    return root;
  }

  it.runIf(LOCKABLE)("a digest mismatch exits 6 naming it", async () => {
    const root = await epochOnDisk((stored) => void (stored.digest = "0".repeat(64)));
    const { code, stderr } = await startOnce(root, [HOLLOW_MOON]);
    expect(code, stderr).toBe(EXIT.evidence);
    expect(stderr).toContain("does not match its form");
  });

  it.runIf(LOCKABLE)("an authored key the engine reserved exits 6 naming protected_string_key", async () => {
    const root = await epochOnDisk((stored) => {
      stored.form = { ...stored.form, strings: { ...stored.form.strings, "core.reason.planted": "x" } };
      stored.digest = epochDigest(stored.form);
    });
    const { code, stderr } = await startOnce(root, [bureaucracyFile()]);
    expect(code, stderr).toBe(EXIT.evidence);
    expect(stderr).toContain("protected_string_key");
  });

  it.runIf(LOCKABLE)("a link inside epochs/ exits 3 and is not followed", async () => {
    const root = identified();
    await savedRoad(compose(root).tools);
    const elsewhere = temporaryDirectory();
    symlinkSync(elsewhere, join(root, "epochs", `${"a".repeat(64)}.json`), process.platform === "win32" ? "junction" : "dir");
    const { code, stderr } = await startOnce(root, [HOLLOW_MOON]);
    expect(code, stderr).toBe(EXIT.directory);
    expect(stderr).toContain("symbolic link or junction");
  });

  it("unsupported continues, and its saves refuse as unsupported by this build", async () => {
    const root = await epochOnDisk((stored) => {
      stored.form = { ...stored.form, campaign: { ...stored.form.campaign, kindId: "no-such-kind" as never } };
      stored.digest = epochDigest(stored.form);
    });
    const saveId = readdirSync(join(root, "saves"))[0]!;
    const embedded = (JSON.parse(readFileSync(join(root, "saves", saveId), "utf8")) as LocalSaveFile).record.saveId;
    const { tools, lines } = compose(root, [bureaucracyFile()]);
    expect(await tools.list_saves({ profileId: "local" })).toEqual([]);
    expect(await codeOf(tools.load_game({ saveId: embedded }))).toBe("storage_failure");
    expect(lines.join("\n")).toContain("unsupported by this build");
  });

  it.runIf(LOCKABLE)("unsupported lets the start serve", async () => {
    const root = await epochOnDisk((stored) => {
      stored.form = { ...stored.form, campaign: { ...stored.form.campaign, kindId: "no-such-kind" as never } };
      stored.digest = epochDigest(stored.form);
    });
    const { code, stderr } = await startOnce(root, [bureaucracyFile()]);
    expect(code, stderr).toBe(EXIT.ok);
    expect(stderr).toContain("unsupported by this build");
  });
});

// ---------------------------------------------------------------------------
// S196.8 — a missing epoch file an input still matches is written back
// ---------------------------------------------------------------------------

describe.runIf(LOCKABLE)("S196.8 — a missing epoch file is written back", () => {
  it("after the last refusal check, and stderr says so", async () => {
    const root = identified();
    const { saveId } = await savedRoad(compose(root).tools);
    const bytes = readFileSync(epochFile(root), "utf8");
    rmSync(epochFile(root));

    const { code, stderr } = await startOnce(root, [HOLLOW_MOON]);
    expect(code, stderr).toBe(EXIT.ok);
    expect(stderr).toContain("written back");
    expect(readFileSync(epochFile(root), "utf8")).toBe(bytes);
    expect((await compose(root).tools.list_saves({ profileId: "local" })).map((save) => save.saveId)).toEqual([saveId]);
  });

  it("and not on a start refused at step 7", async () => {
    const root = identified();
    await savedRoad(compose(root).tools);
    rmSync(epochFile(root));

    const { code, stderr } = await startOnce(root, [editedHollowMoon()]);
    expect(code, stderr).toBe(EXIT.evidence);
    expect(stderr).not.toContain("written back");
    expect(existsSync(epochFile(root))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// S196.9 — a record is never relabelled; saves stay under their own profile
// ---------------------------------------------------------------------------

describe("S196.9 — what a save file says is what it is", () => {
  it.each([
    ["no profileId", (file: LocalSaveFile) => ({ ...file, record: Object.fromEntries(Object.entries(file.record).filter(([key]) => key !== "profileId")) })],
    ["an ai audience", (file: LocalSaveFile) => ({ ...file, record: { ...file.record, audience: "ai" } })],
    ["an unknown localFormat", (file: LocalSaveFile) => ({ ...file, localFormat: 2 })],
  ])("%s gives storage_failure and the file is left as it is", async (_name, edit) => {
    const root = identified();
    const { saveId } = await savedRoad(compose(root).tools);
    const bytes = JSON.stringify(edit(readSave(root, saveId)));
    writeFileSync(saveFile(root, saveId), bytes);

    const { tools, lines } = compose(root);
    expect(await codeOf(tools.load_game({ saveId }))).toBe("storage_failure");
    expect(await tools.list_saves({ profileId: "local" })).toEqual([]);
    expect(lines.length).toBeGreaterThan(0);
    expect(readFileSync(saveFile(root, saveId), "utf8")).toBe(bytes);
  });

  it("the store refuses to write a record it would have to relabel", async () => {
    const root = identified();
    const { saves } = compose(root);
    const record: StoredSaveRecord = { saveId: "s", campaignId: "hollow-moon", blob: "{}", savedAt: "t", savedAtSeq: 0, audience: "player" };
    await expect(saves.put(record)).rejects.toThrow(/no profileId/);
    await expect(saves.put({ ...record, profileId: "p", audience: "ai" })).rejects.toThrow(/audience/);
    expect(existsSync(join(root, "saves"))).toBe(false);
  });

  it("after the profile changes, the old saves stay listed under their own profile", async () => {
    const root = identified();
    const first = await savedRoad(compose(root).tools, "local");
    const second = await savedRoad(compose(root).tools, "other");
    const { tools } = compose(root);
    expect((await tools.list_saves({ profileId: "local" })).map((save) => save.saveId)).toEqual([first.saveId]);
    expect((await tools.list_saves({ profileId: "other" })).map((save) => save.saveId)).toEqual([second.saveId]);
  });
});

// ---------------------------------------------------------------------------
// S196.10 — deletion is conditional and per profile
// ---------------------------------------------------------------------------

describe("S196.10 — delete_save", () => {
  it("refuses another profile and a stale savedAt, and of two racing deletes at most one succeeds", async () => {
    const root = identified();
    const { saveId } = await savedRoad(compose(root).tools);
    const { tools } = compose(root);
    const [summary] = await tools.list_saves({ profileId: "local" });
    const savedAt = summary!.savedAt;

    expect(await codeOf(tools.delete_save({ profileId: "other", saveId, expectedSavedAt: savedAt }))).toBe("unknown_save");
    expect(await codeOf(tools.delete_save({ profileId: "local", saveId, expectedSavedAt: `${savedAt}x` }))).toBe("concurrent_modification");
    expect(existsSync(saveFile(root, saveId))).toBe(true);

    const rival = compose(root).tools;
    const outcomes = await Promise.all([
      codeOf(tools.delete_save({ profileId: "local", saveId, expectedSavedAt: savedAt })),
      codeOf(rival.delete_save({ profileId: "local", saveId, expectedSavedAt: savedAt })),
    ]);
    expect(outcomes.filter((outcome) => outcome === "resolved")).toHaveLength(1);
    expect(existsSync(saveFile(root, saveId))).toBe(false);
  });

  it("the store's own compare: a second store's delete of a save already gone, or resaved, is a conflict", async () => {
    const root = identified();
    const { saveId } = await savedRoad(compose(root).tools);
    const savedAt = readSave(root, saveId).record.savedAt;
    const first = compose(root).saves;
    const second = compose(root).saves;

    await expect(second.delete(saveId, `${savedAt}x`)).rejects.toMatchObject({ name: "SessionPersistenceConflict" });
    expect(existsSync(saveFile(root, saveId))).toBe(true);
    await first.delete(saveId, savedAt);
    await expect(second.delete(saveId, savedAt)).rejects.toMatchObject({ name: "SessionPersistenceConflict", message: expect.stringContaining("already gone") });
  });
});

// ---------------------------------------------------------------------------
// S196.11 — a start refused at step 6 or 7 changes nothing it found
// ---------------------------------------------------------------------------

describe.runIf(LOCKABLE)("S196.11 — refused starts over a stale holder and leftover tmp/", () => {
  function scope(): string {
    const found = lockScope(process.platform);
    if (!found.ok) throw new Error(found.reason);
    return found.value;
  }

  async function prepared(): Promise<string> {
    const root = identified();
    await savedRoad(compose(root).tools);
    const directoryId = (JSON.parse(readFileSync(join(root, LAYOUT_FILE), "utf8")) as { directoryId: string }).directoryId;
    writeFileSync(join(root, HOLDER_FILE), JSON.stringify({ pid: 1, host: scope(), directoryId, startedAt: "x", engineVersion: "0", ownerToken: randomHex() }));
    mkdirSync(join(root, "tmp"), { recursive: true });
    writeFileSync(join(root, "tmp", `${randomHex()}.tmp`), "leftover");
    return root;
  }

  function withoutHolder(files: Map<string, string>): Map<string, string> {
    return new Map([...files].filter(([key]) => key !== HOLDER_FILE));
  }

  it("refused at step 6", async () => {
    const root = await prepared();
    writeFileSync(epochFile(root), "not json");
    const before = withoutHolder(snapshot(root));
    const { code, stderr } = await startOnce(root, [HOLLOW_MOON]);
    expect(code, stderr).toBe(EXIT.evidence);
    expect(withoutHolder(snapshot(root))).toEqual(before);
  });

  it("refused at step 7", async () => {
    const root = await prepared();
    rmSync(epochFile(root));
    const before = withoutHolder(snapshot(root));
    const { code, stderr } = await startOnce(root, [editedHollowMoon()]);
    expect(code, stderr).toBe(EXIT.evidence);
    expect(withoutHolder(snapshot(root))).toEqual(before);
  });
});

// ---------------------------------------------------------------------------
// S196.12 — an interrupted save write leaves the previous save
// ---------------------------------------------------------------------------

describe("S196.12 — a save write interrupted before its rename", () => {
  it("leaves the previous save file intact", async () => {
    const root = identified();
    const { saveId } = await savedRoad(compose(root).tools);
    const before = readFileSync(saveFile(root, saveId), "utf8");
    const record = readSave(root, saveId).record;

    const { saves } = compose(root, [HOLLOW_MOON], () => {
      throw new Error("interrupted");
    });
    await expect(saves.put({ ...record, savedAt: "later", savedAtSeq: record.savedAtSeq + 1 })).rejects.toThrow("interrupted");
    expect(readFileSync(saveFile(root, saveId), "utf8")).toBe(before);
  });
});

describe("S201 — the file store passes the persistence conformance suite", () => {
  it("returns no failed check", async () => {
    const root = identified();
    expect(await checkSessionPersistence({ sessions: createMemorySessionStore(), saves: compose(root).saves })).toEqual([]);
  });
});
