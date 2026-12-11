/**
 * S193.1, S193.9–S193.11: `game-engine mcp` as a process. Each test spawns the `bin`'s source
 * through tsx — CI runs the tests before it builds — and talks to it over its real stdio.
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const PACKAGE_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const HOLLOW_MOON = "campaigns/hollow-moon.campaign.json";
const ENTRY = ["--import", "tsx", "src/cli/main.ts"];
const SPAWN_TIMEOUT = 60_000;

const temporary: string[] = [];
function temporaryDirectory(): string {
  const path = mkdtempSync(join(tmpdir(), "game-engine-mcp-"));
  temporary.push(path);
  return path;
}
afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

/** Runs the command to completion with stdin closed at once: for starts that must refuse. */
function runToExit(args: readonly string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [...ENTRY, ...args], { cwd: PACKAGE_ROOT, encoding: "utf8", input: "", timeout: SPAWN_TIMEOUT });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

interface Frame {
  readonly jsonrpc: string;
  readonly id?: number;
  readonly result?: Record<string, unknown>;
  readonly error?: unknown;
}

/**
 * A raw JSON-RPC session over the process's stdio: each request waits for its answer before the
 * next goes out, then stdin closes and the process is awaited. Returns every stdout line.
 */
type FrameSource = Record<string, unknown> | ((answers: ReadonlyMap<number, Frame>) => Record<string, unknown>);

async function rawSession(args: readonly string[], frames: readonly FrameSource[]): Promise<{ lines: string[]; answers: Map<number, Frame>; code: number | null; stderr: string }> {
  const child = spawn(process.execPath, [...ENTRY, ...args], { cwd: PACKAGE_ROOT, stdio: ["pipe", "pipe", "pipe"] });
  const lines: string[] = [];
  const answers = new Map<number, Frame>();
  const waiting = new Map<number, () => void>();
  let buffered = "";
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    buffered += chunk;
    let newline: number;
    while ((newline = buffered.indexOf("\n")) >= 0) {
      const line = buffered.slice(0, newline);
      buffered = buffered.slice(newline + 1);
      lines.push(line);
      try {
        const frame = JSON.parse(line) as Frame;
        if (typeof frame.id === "number") {
          answers.set(frame.id, frame);
          waiting.get(frame.id)?.();
        }
      } catch {
        // Recorded in `lines`; the caller's assertion reports it.
      }
    }
  });
  const exited = new Promise<number | null>((resolve) => child.on("close", (code) => resolve(code)));
  for (const source of frames) {
    const frame = typeof source === "function" ? source(answers) : source;
    const id = frame.id;
    const answered = typeof id === "number" ? new Promise<void>((resolve) => waiting.set(id, resolve)) : Promise.resolve();
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...frame })}\n`);
    await answered;
  }
  child.stdin.end();
  const code = await exited;
  if (buffered.length > 0) lines.push(buffered);
  return { lines, answers, code, stderr };
}

function initialize(id: number, protocolVersion: string): Record<string, unknown> {
  return { id, method: "initialize", params: { protocolVersion, capabilities: {}, clientInfo: { name: "raw", version: "1" } } };
}

describe("S193.1 — a real SDK client over stdio", () => {
  it.each(["2025-11-25", "2025-06-18"])(
    "completes a handshake on %s and lists the tools",
    async (version) => {
      const data = join(temporaryDirectory(), "data");
      const transport = new StdioClientTransport({ command: process.execPath, args: [...ENTRY, "mcp", "--data", data, "--campaign", HOLLOW_MOON], cwd: PACKAGE_ROOT, stderr: "pipe" });
      const client = new Client({ name: "cli-test", version: "1" }, { supportedProtocolVersions: [version] });
      await client.connect(transport);
      try {
        expect(client.getNegotiatedProtocolVersion()).toBe(version);
        expect(client.getServerVersion()?.name).toBe("game-engine");
        expect((await client.listTools()).tools).toHaveLength(13);
      } finally {
        await client.close();
      }
      expect(existsSync(data)).toBe(true);
    },
    SPAWN_TIMEOUT,
  );

  it(
    "answers offers of 2025-03-26 and 2024-11-05 with 2025-11-25",
    async () => {
      const data = join(temporaryDirectory(), "data");
      for (const offer of ["2025-03-26", "2024-11-05"]) {
        const { answers, code } = await rawSession(["mcp", "--data", data, "--campaign", HOLLOW_MOON], [initialize(1, offer)]);
        expect(answers.get(1)?.result?.protocolVersion).toBe("2025-11-25");
        expect(code).toBe(0);
      }
    },
    SPAWN_TIMEOUT,
  );
});

describe("S193.9 — every named input is checked before anything is served", () => {
  it(
    "refuses Hollow Moon plus four bad files with exit 5 and a diagnostic per bad file",
    () => {
      const dir = temporaryDirectory();
      const hollowMoon = JSON.parse(readFileSync(join(PACKAGE_ROOT, HOLLOW_MOON), "utf8")) as { formatVersion: number; campaign: { id: string; content: { startNodeId: string } } };
      const variant = (mutate: (doc: typeof hollowMoon) => void): string => {
        const doc = structuredClone(hollowMoon);
        mutate(doc);
        return JSON.stringify(doc);
      };
      const files: Record<string, string> = {
        "future-format.json": variant((doc) => {
          doc.formatVersion = 999;
          doc.campaign.id = "future-format";
        }),
        "missing-start.json": variant((doc) => {
          doc.campaign.id = "missing-start";
          doc.campaign.content.startNodeId = "no-such-node";
        }),
        "twin-one.json": variant((doc) => (doc.campaign.id = "twin")),
        "twin-two.json": variant((doc) => (doc.campaign.id = "twin")),
        "malformed.json": '{ "formatVersion": 2, ',
      };
      for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
      const data = join(dir, "data");

      const { status, stdout, stderr } = runToExit(["mcp", "--data", data, "--campaign", HOLLOW_MOON, ...Object.keys(files).flatMap((name) => ["--campaign", join(dir, name)])]);

      expect(status).toBe(5);
      expect(stdout).toBe("");
      const lines = stderr.split("\n");
      for (const name of Object.keys(files)) expect(lines.some((line) => line.includes(join(dir, name))), `a diagnostic names ${name}`).toBe(true);
      expect(lines.some((line) => line.includes(`${HOLLOW_MOON}:`))).toBe(false);
      expect(existsSync(data)).toBe(false);
    },
    SPAWN_TIMEOUT,
  );
});

describe("S193.10 — usage errors", () => {
  const cases: [string, string[]][] = [
    ["a missing --data", ["mcp", "--campaign", HOLLOW_MOON]],
    ["no --campaign", ["mcp", "--data", "DATA"]],
    ["a repeated --data", ["mcp", "--data", "DATA", "--data", "DATA", "--campaign", HOLLOW_MOON]],
    ["a repeated --profile", ["mcp", "--data", "DATA", "--campaign", HOLLOW_MOON, "--profile", "a", "--profile", "b"]],
    ["an unknown flag", ["mcp", "--data", "DATA", "--campaign", HOLLOW_MOON, "--verbose"]],
    ["a flag missing its value", ["mcp", "--campaign", HOLLOW_MOON, "--data"]],
    ["a flag followed by another flag", ["mcp", "--data", "--campaign", HOLLOW_MOON]],
    ["no command", []],
    ["an unknown command", ["serve"]],
  ];
  it.each(cases)(
    "%s exits 2 and leaves an absent --data absent",
    (_, args) => {
      const data = join(temporaryDirectory(), "data");
      const { status, stdout, stderr } = runToExit(args.map((arg) => (arg === "DATA" ? data : arg)));
      expect(status).toBe(2);
      expect(stdout).toBe("");
      expect(stderr).toContain("usage: game-engine mcp");
      expect(existsSync(data)).toBe(false);
    },
    SPAWN_TIMEOUT,
  );

  it(
    "accepts --profile \"\" as a value",
    async () => {
      const data = join(temporaryDirectory(), "data");
      const { answers, code } = await rawSession(["mcp", "--data", data, "--campaign", HOLLOW_MOON, "--profile", ""], [initialize(1, "2025-11-25")]);
      expect(answers.get(1)?.result?.protocolVersion).toBe("2025-11-25");
      expect(code).toBe(0);
    },
    SPAWN_TIMEOUT,
  );
});

describe("S193.5 — a malformed frame on stdin is answered, not dropped", () => {
  it(
    "answers a line that is not JSON with -32700, and JSON that is not JSON-RPC with -32600, naming nothing it held",
    async () => {
      const SECRET = "SECRET-FRAME-VALUE";
      const data = join(temporaryDirectory(), "data");
      const child = spawn(process.execPath, [...ENTRY, "mcp", "--data", data, "--campaign", HOLLOW_MOON], { cwd: PACKAGE_ROOT, stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
      const pinged = new Promise<void>((resolve) =>
        child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
          stdout += chunk;
          if (stdout.split("\n").some((line) => line.includes('"id":9'))) resolve();
        }),
      );
      const exited = new Promise<number | null>((resolve) => child.on("close", (code) => resolve(code)));
      child.stdin.write(
        [
          `not json ${SECRET}`,
          "",
          JSON.stringify({ id: 1, method: 5, params: { x: SECRET } }),
          JSON.stringify({ id: "two", method: "ping", params: { x: SECRET } }),
          JSON.stringify([1, SECRET]),
          JSON.stringify({ jsonrpc: "2.0", ...initialize(8, "2025-11-25") }),
          JSON.stringify({ jsonrpc: "2.0", id: 9, method: "ping" }),
          "",
        ].join("\r\n"),
      );
      await pinged;
      child.stdin.end();
      expect(await exited, stderr).toBe(0);

      const frames = stdout.trim().split("\n").map((line) => JSON.parse(line) as { jsonrpc: string; id: unknown; error?: { code: number }; result?: unknown });
      expect(frames.map((frame) => [frame.id, frame.error?.code ?? "result"])).toEqual([
        [null, -32700],
        [1, -32600],
        ["two", -32600],
        [null, -32600],
        [8, "result"],
        [9, "result"],
      ]);
      for (const frame of frames) expect(frame.jsonrpc).toBe("2.0");
      expect(stdout).not.toContain(SECRET);
      expect(stderr).toContain("not JSON");
    },
    SPAWN_TIMEOUT,
  );
});

describe("S193.9 — a byte-order mark is not part of the document", () => {
  it(
    "serves a campaign file that starts with a UTF-8 BOM",
    async () => {
      const dir = temporaryDirectory();
      const withMark = join(dir, "hollow-moon-bom.json");
      writeFileSync(withMark, `\uFEFF${readFileSync(join(PACKAGE_ROOT, HOLLOW_MOON), "utf8")}`);
      const { answers, code, stderr } = await rawSession(["mcp", "--data", join(dir, "data"), "--campaign", withMark], [initialize(1, "2025-11-25")]);
      expect(code, stderr).toBe(0);
      expect(answers.get(1)?.result?.protocolVersion).toBe("2025-11-25");
    },
    SPAWN_TIMEOUT,
  );
});

describe("S193.11 — stdout carries JSON-RPC frames and nothing else (C32)", () => {
  it(
    "over a whole session: handshake, tool list, a refused move, play to a save",
    async () => {
      const data = join(temporaryDirectory(), "data");
      const sessionOf = (answers: ReadonlyMap<number, Frame>): string => (answers.get(3)?.result?.structuredContent as { sessionId: string }).sessionId;
      const { lines, answers, code, stderr } = await rawSession(
        ["mcp", "--data", data, "--campaign", HOLLOW_MOON],
        [
          initialize(1, "2025-11-25"),
          { method: "notifications/initialized" },
          { id: 2, method: "tools/list" },
          { id: 3, method: "tools/call", params: { name: "start_game", arguments: { campaignId: "hollow-moon", seed: "s" } } },
          (sent) => ({ id: 4, method: "tools/call", params: { name: "choose", arguments: { sessionId: sessionOf(sent), actionId: "use-potion" } } }),
          (sent) => ({ id: 5, method: "tools/call", params: { name: "choose", arguments: { sessionId: sessionOf(sent), actionId: "travel-road" } } }),
          (sent) => ({ id: 6, method: "tools/call", params: { name: "save_game", arguments: { sessionId: sessionOf(sent) } } }),
          { id: 7, method: "tools/call", params: { name: "list_saves", arguments: { profileId: "local" } } },
        ],
      );

      expect(code, stderr).toBe(0);
      expect((answers.get(4)?.result?.structuredContent as { ok: boolean }).ok).toBe(false);
      expect((answers.get(5)?.result?.structuredContent as { ok: boolean }).ok).toBe(true);
      const { saveId } = answers.get(6)?.result?.structuredContent as { saveId: string };
      expect((answers.get(7)?.result?.structuredContent as { saves: { saveId: string }[] }).saves.map((save) => save.saveId)).toEqual([saveId]);
      expect(lines).toHaveLength(7);
      for (const line of lines) {
        const frame = JSON.parse(line) as Frame;
        expect(frame.jsonrpc).toBe("2.0");
        expect(typeof frame.id).toBe("number");
      }
    },
    SPAWN_TIMEOUT,
  );
});
