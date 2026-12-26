/**
 * S197.3: the installed `game-engine` command, driven the way an agent's client drives it.
 *
 * `install:engine` puts the packed tarball into this project's `node_modules`, and npm writes
 * the `bin` shim (`game-engine`, `game-engine.cmd` on Windows) into `node_modules/.bin`. This
 * puts that directory first on PATH and launches the command by name from a fresh temporary
 * directory unrelated to this checkout, with the campaign named by a path relative to it, so
 * nothing resolves through `src/`, the repository root or the engine's own `node_modules`.
 *
 * The client is the published SDK's (`@modelcontextprotocol/client`), not a hand-rolled
 * JSON-RPC exchange: what has to hold is that a real client completes the handshake.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const ENGINE = "@the-running-dev/game-engine";
const SEED = "hollow-seed-1";
const bin = fileURLToPath(new URL("../node_modules/.bin", import.meta.url));

/** The installed package's own files, reached through its exports as any consumer reaches them. */
const descriptors = JSON.parse(readFileSync(fileURLToPath(import.meta.resolve(`${ENGINE}/mcp/tools.json`)), "utf8")) as { tools: { name: string }[] };
const campaignSource = fileURLToPath(import.meta.resolve(`${ENGINE}/campaigns/hollow-moon.campaign.json`));

/** This process's environment with the consumer's `.bin` first on PATH, whatever case Windows gave the key. */
function environment(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value;
  const pathKey = Object.keys(env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";
  env[pathKey] = [bin, env[pathKey] ?? ""].join(delimiter);
  return env;
}

type Result = Record<string, unknown>;

/** S204.7: the installed command checks the packaged campaign, which the library's cap leaves unproven. */
function checked(cwd: string, extra: string[], status: number): void {
  // Windows installs the bin as a `.cmd` shim, which only a shell launches.
  const run = spawnSync("game-engine", ["check", "--campaign", "hollow-moon.campaign.json", ...extra], { cwd, env: environment(), encoding: "utf8", shell: process.platform === "win32" });
  assert.equal(run.status, status, run.stderr);
  const report = JSON.parse(run.stdout) as Result;
  assert.deepEqual([report["reportVersion"], report["ok"], report["complete"], report["errors"]], [1, true, false, []]);
}

/** One served process: connect, run `use` against its tools, and close it, which is how it exits. */
async function served<T>(cwd: string, data: string, use: (call: (name: string, args: object) => Promise<Result>, client: Client) => Promise<T>): Promise<T> {
  const transport = new StdioClientTransport({
    command: "game-engine",
    args: ["mcp", "--data", data, "--campaign", "hollow-moon.campaign.json"],
    cwd,
    env: environment(),
    stderr: "inherit",
  });
  const client = new Client({ name: "consumer-smoke", version: "1" });
  await client.connect(transport);
  const call = async (name: string, args: object): Promise<Result> => {
    const result = await client.callTool({ name, arguments: args as Record<string, unknown> });
    assert.ok(!result.isError, `${name} failed: ${JSON.stringify(result.structuredContent ?? result.content)}`);
    return result.structuredContent as Result;
  };
  try {
    return await use(call, client);
  } finally {
    await client.close();
  }
}

/** A branch at action count 1, without its session id: what has to survive the restart. */
async function branchedAt1(call: (name: string, args: object) => Promise<Result>, sessionId: string): Promise<string> {
  const branch = await call("branch_session", { sessionId, atActionCount: 1 });
  const branched = String(branch["sessionId"]);
  return JSON.stringify({ scene: await call("get_scene", { sessionId: branched }), state: await call("get_state", { sessionId: branched }) });
}

/** S207.6: the installed checker server, given the packaged campaign inline. */
async function checkedOverMcp(cwd: string): Promise<void> {
  const client = new Client({ name: "consumer-smoke", version: "1" });
  await client.connect(new StdioClientTransport({ command: "game-engine", args: ["check-mcp"], cwd, env: environment(), stderr: "inherit" }));
  try {
    const campaign = JSON.parse(readFileSync(join(cwd, "hollow-moon.campaign.json"), "utf8")) as unknown;
    const result = await client.callTool({ name: "check_campaign", arguments: { campaigns: [campaign] } });
    const report = result.structuredContent as Result;
    assert.deepEqual([result.isError ?? false, report["ok"], report["errors"]], [false, true, []]);
  } finally {
    await client.close();
  }
  console.log("check-mcp OK: the packaged campaign sent inline passes");
}

const cwd = mkdtempSync(join(tmpdir(), "game-engine-consumer-"));
try {
  copyFileSync(campaignSource, join(cwd, "hollow-moon.campaign.json"));
  const data = join(cwd, "data");
  await checkedOverMcp(cwd);
  checked(cwd, [], 0);
  checked(cwd, ["--require-complete"], 9);
  console.log("check OK: the packaged campaign passes, and --require-complete refuses its unfinished search");

  const { saveId, before } = await served(cwd, data, async (call, client) => {
    const listed = await client.listTools();
    const names = listed.tools.map((tool) => tool.name).sort();
    assert.equal(names.length, 14);
    assert.deepEqual(names, descriptors.tools.map((tool) => tool.name).sort());

    const started = await call("start_game", { campaignId: "hollow-moon", seed: SEED });
    const sessionId = String(started["sessionId"]);
    const chosen = await call("choose", { sessionId, actionId: "travel-road" });
    assert.equal(chosen["ok"], true);
    const saved = await call("save_game", { sessionId });
    return { saveId: String(saved["saveId"]), before: await branchedAt1(call, sessionId) };
  });

  await served(cwd, data, async (call) => {
    const listed = (await call("list_saves", { profileId: "local" }))["saves"] as { saveId: string; savedAt: string }[];
    assert.deepEqual(listed.map((save) => save.saveId), [saveId]);
    const loaded = await call("load_game", { saveId });
    assert.equal(await branchedAt1(call, String(loaded["sessionId"])), before);
    await call("delete_save", { profileId: "local", saveId, expectedSavedAt: listed[0]!.savedAt });
    assert.deepEqual((await call("list_saves", { profileId: "local" }))["saves"], []);
    // No profileId: the server's default owns every session it starts.
    assert.deepEqual(await call("delete_session", { sessionId: String(loaded["sessionId"]) }), {});
  });

  // S206: the folder those two runs left behind is one a check accepts.
  checked(cwd, ["--data", data], 0);

  console.log(`mcp journey OK: ${descriptors.tools.length} tools, a save kept across a restart, loaded, branched and deleted, and its session deleted`);
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
