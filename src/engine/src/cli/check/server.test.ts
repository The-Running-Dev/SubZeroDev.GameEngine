/** S207: `game-engine check-mcp`, the checker for an agent with no shell (04 §13.7). */

import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { afterEach, describe, expect, it } from "vitest";
import { shippedKinds } from "../kinds.js";
import { readDescriptors } from "../mcp/arguments.js";
import { CAMPAIGN_SCHEMA_URL } from "../mcp/campaign-schema.js";
import { storyDocument } from "./documents.test-support.js";
import { checkCampaignFiles } from "./files.js";
import { buildCheckReport, type CheckReport } from "./report.js";
import { createCheckServer } from "./server.js";

const PACKAGE_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const ENTRY = ["--import", import.meta.resolve("tsx"), join(PACKAGE_ROOT, "src/cli/main.ts"), "check-mcp"];
const TIMEOUT = 120_000;

const temporary: string[] = [];
function temporaryDirectory(): string {
  const path = mkdtempSync(join(tmpdir(), "game-engine-check-mcp-"));
  temporary.push(path);
  return path;
}
afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

async function connected(budget?: number): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createCheckServer(() => {}, budget).connect(serverSide);
  const client = new Client({ name: "check-server-test", version: "1" });
  await client.connect(clientSide);
  return client;
}

async function call(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  return { isError: result.isError === true, content: result.structuredContent as Record<string, unknown> };
}

/** What `check` reports for the same documents written to files, with the server's input labels. */
function asCheck(documents: readonly unknown[], budget?: number): CheckReport {
  const dir = temporaryDirectory();
  const files = documents.map((document, i) => {
    writeFileSync(join(dir, `${i}.json`), JSON.stringify(document));
    return `${i}.json`;
  });
  const report = buildCheckReport(checkCampaignFiles(files, dir, shippedKinds()), budget);
  const relabelled = JSON.stringify(report).replace(/\b(\d+)\.json\b/g, "campaigns[$1]");
  return JSON.parse(relabelled) as CheckReport;
}

describe("S207 — an agent with no shell checks its campaign", () => {
  it("S207.1 lists exactly the two tools, and leaves the gameplay descriptors alone", async () => {
    const client = await connected();
    expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual(["check_campaign", "get_campaign_schema"]);
    expect(readDescriptors().tools.map((tool) => tool.name)).not.toEqual(expect.arrayContaining(["check_campaign"]));
    expect(readDescriptors().tools).toHaveLength(14);
  });

  it("S207.2 returns check's report for a sound set, a failing set and an exhausted budget", async () => {
    const sound = [storyDocument("a"), storyDocument("b")];
    const failing = [storyDocument("a", { includes: ["b"], orphan: true }), storyDocument("b"), storyDocument("b")];
    for (const [documents, budget] of [[sound, undefined], [failing, undefined], [[storyDocument("a", { orphan: true })], undefined], [sound, 4]] as const) {
      const { isError, content } = await call(await connected(budget), "check_campaign", { campaigns: documents });
      expect(isError).toBe(false);
      expect(content).toEqual(asCheck(documents, budget));
    }
    const exhausted = await call(await connected(4), "check_campaign", { campaigns: sound });
    expect(exhausted.content).toMatchObject({ complete: false });
  });

  it("S207.3 reports a null, an array and a string as schema findings, and refuses no campaigns", async () => {
    const client = await connected();
    const { isError, content } = await call(client, "check_campaign", { campaigns: [null, [], "campaign"] });
    expect(isError).toBe(false);
    const findings = (content as unknown as CheckReport).errors;
    expect(new Set(findings.map((finding) => `${finding.stage} ${finding.inputs.join()}`))).toEqual(new Set(["schema campaigns[0]", "schema campaigns[1]", "schema campaigns[2]"]));
    for (const args of [{}, { campaigns: [] }]) {
      expect(await call(client, "check_campaign", args)).toEqual({ isError: true, content: { code: "invalid_arguments", paths: ["/campaigns"] } });
    }
  });

  it("S207.4 returns the pinned schema", async () => {
    const { content } = await call(await connected(), "get_campaign_schema", {});
    expect(content).toEqual({ schema: JSON.parse(readFileSync(CAMPAIGN_SCHEMA_URL, "utf8")) });
  });

  it("S207.1 exits 2 on any argument", () => {
    const run = spawnSync(process.execPath, [...ENTRY, "--data"], { encoding: "utf8", timeout: TIMEOUT });
    expect(run.status).toBe(2);
    expect(run.stdout).toBe("");
    expect(run.stderr).toContain("usage: game-engine check-mcp");
  }, TIMEOUT);

  it("S207.5 writes JSON-RPC frames only, answers 2025-06-18, writes no file and exits 0", async () => {
    const cwd = temporaryDirectory();
    const frames = [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "check_campaign", arguments: { campaigns: [storyDocument("a")] } } },
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "start_game", arguments: {} } },
    ];
    const child = spawn(process.execPath, ENTRY, { cwd });
    let stdout = "";
    const answered = new Promise<void>((resolveAnswered) => {
      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf8");
        if (stdout.split("\n").length > 3) resolveAnswered();
      });
    });
    child.stdin.write(`${frames.map((frame) => JSON.stringify(frame)).join("\n")}\nnot json\n`);
    await answered;
    const exited = new Promise<number | null>((resolveExit) => child.on("close", resolveExit));
    child.stdin.end();
    expect(await exited).toBe(0);
    const replies = stdout.trim().split("\n").map((line) => JSON.parse(line) as { jsonrpc: string; id: number | null; result?: { protocolVersion?: string } });
    expect(replies.every((reply) => reply.jsonrpc === "2.0")).toBe(true);
    expect(replies.find((reply) => reply.id === 1)!.result!.protocolVersion).toBe("2025-06-18");
    expect(readdirSync(cwd)).toEqual([]);
  }, TIMEOUT);
});
