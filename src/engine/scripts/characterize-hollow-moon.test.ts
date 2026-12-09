/**
 * S177.6 — the stored Hollow Moon transcript. Hollow Moon is a private repository, so CI never
 * holds the game: the first block checks the committed transcript against the values the slice
 * names and against arithmetic recomputed here, which is what CI can run. The second regenerates
 * the transcript from a local checkout and compares, and runs only where `HOLLOW_MOON_REPO`
 * names one.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { firstDifference, type Transcript } from "./characterize-hollow-moon.js";

const ENGINE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const STORED = join(ENGINE, "fixtures", "hollow-moon", "characterization.json");
const transcript = JSON.parse(readFileSync(STORED, "utf8")) as Transcript;

interface Player { hp: number; maxHp: number; gold: number; xp: number; level: number }
type State = {
  rngSeed: number; turn: number; dead: boolean; inventory: string[]; player: Player; pending: unknown; secretsWon?: string[];
  visited: string[]; defeatedEncounters: string[]; bossDefeated: boolean; discoveries?: Record<string, number>;
};

function step(id: string): { call: string; result: unknown; refused: boolean; state: State } {
  for (const path of transcript.paths) {
    const found = path.steps.find((s) => s.id === id);
    if (found) return found as unknown as { call: string; result: unknown; refused: boolean; state: State };
  }
  throw new Error(`no step ${id}`);
}

/** The state a step started from: the one before it on its path, or the path's branch point. */
function before(id: string): State {
  const [pathId, index] = id.split(".");
  const path = transcript.paths.find((p) => p.id === pathId);
  if (!path || index === undefined) throw new Error(`no path for ${id}`);
  if (Number(index) > 0) return step(`${pathId}.${Number(index) - 1}`).state;
  if (path.from === null) throw new Error(`${id} starts its path`);
  return step(path.from).state;
}

describe("S177 stored Hollow Moon transcript", () => {
  it("names the pinned source it was taken from", () => {
    expect(transcript.format).toBe("hollow-moon-characterization/1");
    expect(transcript.source).toEqual({
      repository: "AbsoluteZeroDev/SubZeroDev.HollowMoon",
      commit: "2dc34fa21176cb312029beaeb4e82cc6ccc2fd2d",
      path: "outputs/moonstone-mvp/src/campaign.ts",
      sha256: "88ac0e3201e0a1537e947fa97c558d8170fae0d2909fc158755db97ced3c00c4",
    });
  });

  it("S177.5: records the first eight LCG states from 73921, recomputed here", () => {
    let seed = 73921n;
    const expected: number[] = [];
    for (let i = 0; i < 8; i++) {
      seed = (seed * 1664525n + 1013904223n) % 4294967296n;
      expected.push(Number(seed));
    }
    expect(transcript.lcg).toEqual({ seed: 73921, next: expected });
  });

  it("S177.2: the victory route pays the road and the toll exactly once each", () => {
    const fresh = step("victory.0").state;
    expect(fresh.player).toMatchObject({ hp: 110, maxHp: 110, gold: 25, xp: 0, level: 1 });

    expect(step("victory.1").state.pending).toEqual({ location: "road", wave: 0 });
    const road = step("victory.2");
    expect(road.result).toMatchObject({ outcome: "victory" });
    expect(road.state.player.gold - fresh.player.gold).toBe(22);
    expect(road.state.player.xp - fresh.player.xp).toBe(24);
    expect(road.state.inventory).toEqual([...fresh.inventory, "potion"]);

    expect(step("victory.3").state.pending).toEqual({ location: "road", wave: 0, secret: "toll" });
    const toll = step("victory.4");
    expect(toll.result).toMatchObject({ outcome: "victory" });
    expect(toll.state.player.gold - road.state.player.gold).toBe(28);
    expect(toll.state.player.xp - road.state.player.xp).toBe(30);
    expect(toll.state.inventory).toEqual([...road.state.inventory, "arming", "debtfang", "potion"]);
    expect(toll.state.secretsWon).toEqual(["toll"]);
    expect(toll.state.pending).toBeNull();
    expect(toll.state.turn).toBe(2);
  });

  it("S177.3/S177.4: every refusal carries the game's message and leaves the state untouched", () => {
    const refusals: [string, unknown][] = [
      ["travel-while-pending.0", "Finish the current encounter first."],
      ["unconnected-destination.0", "Choose a connected destination."],
      ["toll-before-road-cleared.0", "This hidden path is not open yet."],
      ["toll-after-won.0", "This secret has already been laid to rest."],
      ["potion-at-full-health.0", false],
      ["defeat.3", "Finish the current encounter first."],
      ["defeat.4", "This hidden path is not open yet."],
      ["buy-unaffordable.0", false],
      ["search-twice.0", "You have already searched this place."],
      ["equip-charm.0", false],
      ["hunt-unsearched.0", "This hidden path is not open yet."],
      ["gate-without-seals.3", "Find the three moon seals in the lairs first."],
      ["beacon-without-wick.0", "Recover the lamp glass at Brine Kiln and the wick at Whitecap Ossuary."],
    ];
    for (const [id, message] of refusals) {
      const refused = step(id);
      expect(refused.result, id).toEqual(message);
      expect(refused.refused, id).toBe(true);
      expect(refused.state, id).toEqual(before(id));
    }
    const recorded = transcript.paths.flatMap((p) => p.steps).filter((s) => s.refused).map((s) => s.id);
    expect(recorded.sort()).toEqual(refusals.map(([id]) => id).sort());
    expect(transcript.counts).toEqual({ steps: 108, refusals: refusals.length });
  });

  it("S189/S190: the journey visits all seventeen places, wins all four secrets, refuses nothing, and ends at the beacon", () => {
    const journey = transcript.paths.find((p) => p.id === "journey");
    if (!journey) throw new Error("no journey path");
    expect(journey.from).toBeNull();
    expect(journey.steps.filter((s) => s.refused).map((s) => s.id)).toEqual([]);
    const calls = new Set(journey.steps.map((s) => s.call));
    expect([...calls].sort()).toEqual(["beginSecret", "buy", "consume", "equip", "explore", "fresh", "resolveWave", "rest", "travel"]);
    const lastStep = journey.steps.at(-1) as unknown as { args: unknown[]; result: { outcome: string }; state: State };
    const last = lastStep.state;
    const places = ["town", "road", "forest", "camp", "cross", "ruins", "quarry", "barrow", "marsh", "woods", "crypt", "spring", "gate", "ferry", "kiln", "ossuary", "beacon"];
    expect([...last.visited].sort()).toEqual([...places].sort());
    expect([...last.defeatedEncounters].sort()).toEqual(places.filter((p) => p !== "town").sort());
    expect([...(last.secretsWon ?? [])].sort()).toEqual(["bell", "hunt", "moth", "toll"]);
    expect(last.bossDefeated).toBe(true);
    expect(last.dead).toBe(false);
    expect(last.pending).toBeNull();
    expect(lastStep.result.outcome).toBe("victory");
    expect(last.discoveries).toHaveProperty("ferry", 0);
    for (const relic of ["debtfang", "hartheart", "bellmantle", "saintveil", "wyrmscale", "brokencrown", "soundiron", "wickblade"]) expect(last.inventory, relic).toContain(relic);
  });

  it("S190: past the King's fall the game no longer refuses the road back into the March", () => {
    const back = step("travel-after-king.0");
    expect(back.refused).toBe(false);
    expect(back.state).toMatchObject({ bossDefeated: true, currentLocationId: "woods" });
  });

  it("S177.3: a potion after a wave restores 45 and is spent", () => {
    const from = before("potion-after-wave.0");
    const drunk = step("potion-after-wave.0");
    expect(from.player.hp).toBeLessThan(from.player.maxHp);
    expect(drunk.result).toBe(true);
    expect(drunk.state.player.hp).toBe(Math.min(from.player.maxHp, from.player.hp + 45));
    expect(drunk.state.inventory.filter((i) => i === "potion")).toHaveLength(from.inventory.filter((i) => i === "potion").length - 1);
  });

  it("S177.4: the road wave at hp 0 kills, and a wave resolved after death is recorded as the game does it", () => {
    expect(step("defeat.2").result).toEqual({ outcome: "death", loot: "" });
    expect(step("defeat.2").state).toMatchObject({ dead: true, player: { hp: 0 } });
    const afterDeath = step("wave-after-death.0");
    expect(afterDeath.refused).toBe(false);
    expect(afterDeath.state.dead).toBe(true);
  });

  it("S177.5: no route step draws from the generator", () => {
    for (const path of transcript.paths) {
      for (const s of path.steps) expect(s.state.rngSeed, s.id).toBe(73921);
    }
  });

  it("firstDifference names the first differing path", () => {
    const edited = structuredClone(transcript);
    const target = edited.paths[0]?.steps[2]?.state as unknown as State;
    target.player.gold += 1;
    expect(firstDifference(edited, transcript)).toBe("$.paths[0].steps[2].state.player.gold");
    expect(firstDifference(transcript, structuredClone(transcript))).toBeUndefined();
  });
});

const checkout = process.env["HOLLOW_MOON_REPO"];

describe.skipIf(checkout === undefined)("S177 transcript regenerated from HOLLOW_MOON_REPO", () => {
  const script = join(ENGINE, "scripts", "characterize-hollow-moon.ts");
  const run = (file: string) => spawnSync(process.execPath, [script, "--repo", checkout ?? "", "--check", file], { encoding: "utf8" });

  it("matches the stored transcript", () => {
    const result = run(STORED);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  it("catches an edited transcript", () => {
    const dir = mkdtempSync(join(tmpdir(), "hollow-moon-check-"));
    try {
      const edited = structuredClone(transcript);
      edited.lcg.next[7] = (edited.lcg.next[7] ?? 0) + 1;
      const file = join(dir, "edited.json");
      writeFileSync(file, JSON.stringify(edited));
      const result = run(file);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("$.lcg.next[7]");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses a checkout that does not hold the pinned commit", () => {
    const dir = mkdtempSync(join(tmpdir(), "hollow-moon-empty-"));
    try {
      execFileSync("git", ["init", "-q", dir]);
      const result = spawnSync(process.execPath, [script, "--repo", dir], { encoding: "utf8" });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("does not hold commit 2dc34fa21176cb312029beaeb4e82cc6ccc2fd2d");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
