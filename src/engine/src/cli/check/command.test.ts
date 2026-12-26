/** S204: `game-engine check` as a process, one `CheckReport` on stdout and an exit code. */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { buildWorldGraphMvpCampaign } from "../../campaigns/world-graph-mvp.js";
import { toPortable } from "../../portable/format.js";
import { storyDocument } from "./documents.test-support.js";
import type { CheckReport } from "./report.js";

const PACKAGE_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const HOLLOW_MOON = join(PACKAGE_ROOT, "campaigns/hollow-moon.campaign.json");
const TIMEOUT = 120_000;

const temporary: string[] = [];
afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

/** Writes `files` into a fresh directory and returns it. */
function directory(files: Readonly<Record<string, unknown>>): string {
  const dir = mkdtempSync(join(tmpdir(), "game-engine-check-"));
  temporary.push(dir);
  for (const [name, value] of Object.entries(files)) writeFileSync(join(dir, name), typeof value === "string" ? value : JSON.stringify(value));
  return dir;
}

function check(cwd: string, args: readonly string[]): { status: number | null; stdout: string; stderr: string } {
  const entry = join(PACKAGE_ROOT, "src/cli/main.ts");
  const run = spawnSync(process.execPath, ["--import", import.meta.resolve("tsx"), entry, "check", ...args], { cwd, encoding: "utf8", timeout: TIMEOUT });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

function report(stdout: string): CheckReport {
  expect(stdout.endsWith("\n") && stdout.indexOf("\n") === stdout.length - 1, "one line").toBe(true);
  return JSON.parse(stdout) as CheckReport;
}

const named = (...files: string[]): string[] => files.flatMap((file) => ["--campaign", file]);

describe("S204 — game-engine check", () => {
  it("S204.1 reports a sound campaign, and S204.7 writes no file", () => {
    const dir = directory({ "a.json": storyDocument("a") });
    const run = check(dir, named("a.json"));
    expect(run.status).toBe(0);
    expect(run.stderr).toBe("");
    expect(report(run.stdout)).toMatchObject({ reportVersion: 1, ok: true, complete: true, errors: [], campaigns: [{ campaignId: "a", kindId: "story-graph", input: "a.json" }] });
    expect(readdirSync(dir)).toEqual(["a.json"]);
  }, TIMEOUT);

  it("S204.2 reports every bad file in one run", () => {
    const bad = storyDocument("c") as { campaign: { content: Record<string, unknown> } };
    delete bad.campaign.content.startNodeId;
    const dir = directory({ "not-json.json": "{ ", "schema.json": bad });
    const run = check(dir, [...named("missing.json", "not-json.json", "schema.json"), "--require-complete"]);
    expect(run.status).toBe(5);
    const body = report(run.stdout);
    expect(body).toMatchObject({ ok: false, complete: false, campaigns: [] });
    expect(body.errors.map((e) => [e.stage, e.inputs])).toEqual(expect.arrayContaining([["read", ["missing.json"]], ["json", ["not-json.json"]], ["schema", ["schema.json"]]]));
    expect(body.errors).toContainEqual(expect.objectContaining({ stage: "schema", code: "required", path: "/campaign/content" }));
  }, TIMEOUT);

  it("S204.3 exits 8 on an unreachable ending, searching includes composed", () => {
    const dir = directory({ "a.json": storyDocument("a", { includes: ["b"], orphan: true }), "b.json": storyDocument("b") });
    const run = check(dir, named("a.json", "b.json"));
    expect(run.status).toBe(8);
    const body = report(run.stdout);
    expect(body.ok).toBe(false);
    expect(body.campaigns.map((c) => c.campaignId)).toEqual(["a", "b"]);
    expect(body.campaigns[0]!.reachability!.endings).toContainEqual(expect.objectContaining({ endingId: "never", status: "unreachable" }));
  }, TIMEOUT);

  it("S204.3 gives a kind with no search `reachability: null`", () => {
    const built = buildWorldGraphMvpCampaign().value!;
    const catalog = { title: "w", description: "w", duration: "short", contentNotice: "none", featured: false };
    const dir = directory({ "w.json": toPortable(built, catalog) });
    const run = check(dir, named("w.json"));
    expect(run.status).toBe(0);
    expect(report(run.stdout)).toMatchObject({ ok: true, complete: true, campaigns: [{ kindId: "world-graph", reachability: null }] });
  }, TIMEOUT);

  it("S204.4 leaves Hollow Moon unproven: exit 0, and 9 with --require-complete", () => {
    const dir = directory({});
    const loose = check(dir, named(HOLLOW_MOON));
    expect(loose.status).toBe(0);
    expect(report(loose.stdout)).toMatchObject({ ok: true, complete: false });
    expect(check(dir, [...named(HOLLOW_MOON), "--require-complete"]).status).toBe(9);
  }, TIMEOUT);

  it("S204.5 is not complete when a bounded search reaches every ending it reports", () => {
    const dir = directory({ "loop.json": storyDocument("loop", { counter: true }) });
    const run = check(dir, named("loop.json"));
    const reachability = report(run.stdout).campaigns[0]!.reachability!;
    expect(reachability.bounded).toBe(true);
    expect(reachability.endings.every((e) => e.status === "reachable")).toBe(true);
    expect(reachability.choiceRequirements).toEqual([]);
    expect(report(run.stdout)).toMatchObject({ ok: true, complete: false });
    expect(run.status).toBe(0);
  }, TIMEOUT);

  it("S204.6 refuses a bad command line with exit 2 and nothing on stdout", () => {
    const dir = directory({ "a.json": storyDocument("a") });
    for (const args of [[], ["--campaign"], ["--campaign", "--require-complete"], [...named("a.json"), "--verbose"]]) {
      const run = check(dir, args);
      expect(run.status, args.join(" ")).toBe(2);
      expect(run.stdout).toBe("");
      expect(run.stderr).toContain("usage: game-engine check");
    }
  }, TIMEOUT);

  it("S204.6 ranks a file error above unfinished verdicts, and a failure above them", () => {
    const dir = directory({ "loop.json": storyDocument("loop", { counter: true }), "o.json": storyDocument("o", { orphan: true }) });
    expect(check(dir, [...named("loop.json", "missing.json"), "--require-complete"]).status).toBe(5);
    expect(check(dir, [...named("loop.json", "o.json"), "--require-complete"]).status).toBe(8);
  }, TIMEOUT);
});
