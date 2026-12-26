/** S206: `check --data` says whether a data folder would load, without changing it (04 §13.6). */

import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { Readable, Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createSessionLayer } from "../../core/session/store.js";
import { createEngine } from "../../core/kernel/engine.js";
import { createMcpTools } from "../../mcp/server.js";
import { inspectEvidence } from "../local/evidence.js";
import { lockSupported } from "../local/lock.js";
import { createFileSaveStore, createMemorySessionStore } from "../local/saves.js";
import { shippedKinds } from "../kinds.js";
import { runMcp, validateNamedInputs } from "../mcp/startup.js";
import { runCheck } from "./command.js";
import { storyDocument } from "./documents.test-support.js";
import type { CheckReport } from "./report.js";

const PACKAGE_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const HOLLOW_MOON = join(PACKAGE_ROOT, "campaigns/hollow-moon.campaign.json");
const LOCKABLE = lockSupported(process.platform);

const temporary: string[] = [];
function temporaryDirectory(): string {
  const path = mkdtempSync(join(tmpdir(), "game-engine-check-data-"));
  temporary.push(path);
  return path;
}
afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

/** A campaign file that checks quickly, in a directory of its own. */
function campaignFile(options: Parameters<typeof storyDocument>[1] = {}): string {
  const path = join(temporaryDirectory(), "a.json");
  writeFileSync(path, JSON.stringify(storyDocument("a", options)));
  return path;
}

function check(args: readonly string[], platform?: NodeJS.Platform): { code: number; report: CheckReport } {
  let out = "";
  const stdout = new Writable({
    write: (chunk, _encoding, done) => {
      out += String(chunk);
      done();
    },
  });
  const code = runCheck(args, { stdout, stderr: () => {}, cwd: PACKAGE_ROOT, ...(platform === undefined ? { platform: "linux" } : { platform }) });
  return { code, report: JSON.parse(out) as CheckReport };
}

const against = (data: string, file: string): string[] => ["--campaign", file, "--data", data];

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

/** A directory `mcp` started on and saved one game in. */
async function playedDirectory(file: string): Promise<string> {
  const root = join(temporaryDirectory(), "data");
  const stdout = new Writable({ write: (_chunk, _encoding, done) => done() });
  expect(await runMcp(["--data", root, "--campaign", file], { stdin: Readable.from([]), stdout, stderr: () => {}, cwd: PACKAGE_ROOT })).toBe(0);
  const validated = validateNamedInputs([file], PACKAGE_ROOT, shippedKinds(), () => {})!;
  const inspected = inspectEvidence(root, shippedKinds(), validated.registry, validated.inputs);
  if (!inspected.ok) throw new Error(inspected.lines.join("\n"));
  const { archive, unsupported } = inspected.evidence;
  const layer = createSessionLayer({
    engine: createEngine({ kinds: shippedKinds(), registry: validated.registry, archive }),
    registry: validated.registry,
    persistence: { sessions: createMemorySessionStore(), saves: createFileSaveStore(root, { archive, unsupported, diagnostic: () => {} }) },
  });
  const tools = createMcpTools(layer);
  const { sessionId } = await tools.start_game({ campaignId: "a", seed: "s", profileId: "local" });
  await tools.save_game({ sessionId });
  return root;
}

const onlyFinding = (report: CheckReport) => {
  expect(report.errors).toHaveLength(1);
  return report.errors[0]!;
};

describe.runIf(LOCKABLE)("S206 — a check says whether a data folder would load", () => {
  it("S206.1 accepts a directory mcp accepts, and leaves every file as it was", async () => {
    const file = campaignFile();
    const data = await playedDirectory(file);
    expect([...snapshot(data).keys()].some((key) => key.startsWith("saves/"))).toBe(true);
    const before = snapshot(data);
    const { code, report } = check(against(data, file));
    expect(code).toBe(0);
    expect(report).toMatchObject({ ok: true, complete: true, errors: [] });
    expect(snapshot(data)).toEqual(before);
  });

  it("S206.3 refuses the evidence of an edited campaign that kept its version with exit 6", async () => {
    const file = campaignFile();
    const data = await playedDirectory(file);
    const edited = campaignFile({ orphan: true });
    const before = snapshot(data);
    const { code, report } = check(against(data, edited));
    expect(code).toBe(6);
    expect(report).toMatchObject({ ok: false });
    expect(report.errors[0]).toMatchObject({ stage: "evidence", inputs: [data] });
    expect(report.campaigns).toHaveLength(1);
    expect(snapshot(data)).toEqual(before);
  });

  it("S206.5 checks a directory a running server holds, testing neither lock nor holder.json", async () => {
    const file = campaignFile();
    const data = await playedDirectory(file);
    writeFileSync(join(data, "holder.json"), "not even JSON");
    expect(check(against(data, file)).code).toBe(0);
  });

  it("S206.3 refuses a link below the root with exit 3", async () => {
    const file = campaignFile();
    const data = await playedDirectory(file);
    rmSync(join(data, "saves"), { recursive: true });
    symlinkSync(temporaryDirectory(), join(data, "saves"), "junction");
    const { code, report } = check(against(data, file));
    expect(code).toBe(3);
    expect(onlyFinding(report)).toMatchObject({ stage: "directory", inputs: [data] });
  });
});

describe("S206 — check --data", () => {
  it("S206.2 passes a directory that does not exist, and does not create it", () => {
    const parent = temporaryDirectory();
    const { code, report } = check(against(join(parent, "absent"), campaignFile()));
    expect(code).toBe(0);
    expect(report.errors).toEqual([]);
    expect(readdirSync(parent)).toEqual([]);
  });

  it("S206.3 refuses an unknown layoutVersion and a missing layout.json over data with exit 3", () => {
    const file = campaignFile();
    for (const prepare of [
      (root: string) => writeFileSync(join(root, "layout.json"), JSON.stringify({ layoutVersion: 2, directoryId: "0".repeat(32) })),
      (root: string) => writeFileSync(join(root, "layout.json"), "{"),
      (root: string) => mkdirSync(join(root, "saves")),
    ]) {
      const root = temporaryDirectory();
      prepare(root);
      const before = snapshot(root);
      const { code, report } = check(against(root, file));
      expect(code).toBe(3);
      expect(onlyFinding(report)).toMatchObject({ stage: "directory", inputs: [root] });
      expect(report).toMatchObject({ ok: false, complete: true });
      expect(snapshot(root)).toEqual(before);
    }
  });

  it("S206.3 refuses an unsupported platform with exit 7", () => {
    const data = temporaryDirectory();
    const { code, report } = check(against(data, campaignFile()), "darwin");
    expect(code).toBe(7);
    expect(onlyFinding(report)).toMatchObject({ stage: "platform", inputs: [data] });
  });

  it("S206.4 exits 5 on a file error and runs no epoch or save check", () => {
    const root = temporaryDirectory();
    writeFileSync(join(root, "layout.json"), JSON.stringify({ layoutVersion: 1, directoryId: "0".repeat(32) }));
    mkdirSync(join(root, "epochs"));
    writeFileSync(join(root, "epochs", `${"0".repeat(64)}.json`), "corrupt");
    expect(check(against(root, HOLLOW_MOON + ".missing")).report.errors.map((e) => e.stage)).toEqual(["read"]);
    expect(check(against(root, HOLLOW_MOON + ".missing")).code).toBe(5);
    expect(check(against(root, campaignFile())).code).toBe(6);
  });

  it("refuses a repeated --data or a missing value as a usage error", () => {
    const usage = (args: readonly string[]) => runCheck(args, { stdout: new Writable(), stderr: () => {}, cwd: PACKAGE_ROOT });
    expect(usage(["--campaign", "a.json", "--data"])).toBe(2);
    expect(usage(["--campaign", "a.json", "--data", "x", "--data", "y"])).toBe(2);
  });
});
