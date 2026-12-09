/**
 * S177 — characterizes Hollow Moon's journey rules at one pinned commit, so the story-graph
 * extension S178–S183 build is checked against what the game does rather than what its
 * description says it does.
 *
 * The game's `campaign.ts` is read with `git show` at the pinned commit — never from the
 * working tree, which is the owner's and may be anywhere — written to a temporary directory
 * outside the checkout, and imported with Node's own type stripping. That is why this script
 * runs under `node` rather than `tsx`, and why it imports nothing relative: Node does not map
 * `./x.js` onto `x.ts`. Nothing is written to the checkout.
 *
 * `node scripts/characterize-hollow-moon.ts --repo <checkout> [--out <file> | --check <file>]`
 *
 * With neither `--out` nor `--check` the transcript goes to stdout. `--check` exits 1 naming
 * the first path at which the stored transcript differs from a fresh run.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

const REPOSITORY = "AbsoluteZeroDev/SubZeroDev.HollowMoon";
const COMMIT = "2dc34fa21176cb312029beaeb4e82cc6ccc2fd2d";
const SOURCE_PATH = "outputs/moonstone-mvp/src/campaign.ts";
const SOURCE_SHA256 = "88ac0e3201e0a1537e947fa97c558d8170fae0d2909fc158755db97ced3c00c4";
const FORMAT = "hollow-moon-characterization/1";

type JourneyState = { rngSeed: number } & Record<string, unknown>;
type WaveResult = { outcome: string; loot: string };

/** The slice of the game's module the journey uses — the shape S181's projection must match. */
interface Campaign {
  fresh(): JourneyState;
  random(state: JourneyState): number;
  travel(state: JourneyState, locationId: string): string;
  beginSecret(state: JourneyState, secretId: string): string;
  resolveWave(state: JourneyState, hp: number): WaveResult;
  consume(state: JourneyState, itemId: string): boolean;
  buy(state: JourneyState, itemId: string): boolean;
  equip(state: JourneyState, itemId: string): boolean;
  rest(state: JourneyState): boolean;
  explore(state: JourneyState, choice: number): string;
}

type Call = "fresh" | "travel" | "beginSecret" | "resolveWave" | "consume" | "buy" | "equip" | "rest" | "explore";

interface Step {
  /** `<path>.<index>` — stable, so a test or a later slice can name one. */
  id: string;
  call: Call;
  args: (string | number)[];
  /** What the game returned, verbatim. */
  result: string | boolean | WaveResult | null;
  /** True iff a journey call left the state exactly as it found it; never for `fresh`. */
  refused: boolean;
  /** The full journey state after the call. */
  state: JourneyState;
  note?: string;
}

interface JourneyPath {
  id: string;
  /** The step this path branches from, or null for one that starts from `fresh()`. */
  from: string | null;
  steps: Step[];
}

export interface Transcript {
  format: string;
  source: { repository: string; commit: string; path: string; sha256: string };
  lcg: { seed: number; next: number[] };
  paths: JourneyPath[];
  counts: { steps: number; refusals: number };
}

function parseArgs(argv: readonly string[]): { repo: string; out?: string; check?: string } {
  const options: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i];
    const value = argv[i + 1];
    if (name === undefined || !["--repo", "--out", "--check"].includes(name) || value === undefined) {
      throw new Error(`usage: characterize-hollow-moon --repo <checkout> [--out <file> | --check <file>] (at '${name ?? ""}')`);
    }
    options[name.slice(2)] = value;
  }
  const repo = options["repo"];
  if (repo === undefined) throw new Error("characterize-hollow-moon: --repo <checkout> is required");
  if (options["out"] !== undefined && options["check"] !== undefined) {
    throw new Error("characterize-hollow-moon: --out and --check are exclusive");
  }
  return { repo, ...(options["out"] === undefined ? {} : { out: options["out"] }), ...(options["check"] === undefined ? {} : { check: options["check"] }) };
}

/** The pinned file's bytes, or a refusal naming why they are not the ones characterized. */
function readPinnedSource(repo: string): Buffer {
  try {
    execFileSync("git", ["-C", repo, "cat-file", "-e", `${COMMIT}^{commit}`], { stdio: "ignore" });
  } catch {
    throw new Error(`characterize-hollow-moon: ${repo} does not hold commit ${COMMIT} — fetch ${REPOSITORY} first`);
  }
  const bytes = execFileSync("git", ["-C", repo, "show", `${COMMIT}:${SOURCE_PATH}`], { maxBuffer: 16 * 1024 * 1024 });
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (sha256 !== SOURCE_SHA256) {
    throw new Error(`characterize-hollow-moon: ${SOURCE_PATH} at ${COMMIT} hashes to ${sha256}, not the characterized ${SOURCE_SHA256}`);
  }
  return bytes;
}

async function loadCampaign(source: Buffer): Promise<Campaign> {
  const dir = mkdtempSync(join(tmpdir(), "hollow-moon-"));
  try {
    writeFileSync(join(dir, "package.json"), '{"type":"module"}\n');
    writeFileSync(join(dir, "campaign.ts"), source);
    return (await import(pathToFileURL(join(dir, "campaign.ts")).href)) as Campaign;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

class Recorder {
  readonly paths: JourneyPath[] = [];

  /** A new path's step list, starting from `fresh()` when `from` is null. */
  path(id: string, from: Step | null): Step[] {
    const path: JourneyPath = { id, from: from?.id ?? null, steps: [] };
    this.paths.push(path);
    return path.steps;
  }
}

function step(
  steps: Step[],
  pathId: string,
  state: JourneyState,
  call: Call,
  args: (string | number)[],
  run: () => Step["result"],
  note?: string,
): Step {
  const before = structuredClone(state);
  const result = run();
  const recorded: Step = {
    id: `${pathId}.${steps.length}`,
    call,
    args,
    result,
    refused: call !== "fresh" && isDeepStrictEqual(before, state),
    state: structuredClone(state),
    ...(note === undefined ? {} : { note }),
  };
  steps.push(recorded);
  return recorded;
}

export function characterize(game: Campaign): Transcript {
  const recorder = new Recorder();

  // S177.2 — the victory route from fresh: the road, its wave, the toll secret, its wave.
  const victory = recorder.path("victory", null);
  const state = game.fresh();
  const started = step(victory, "victory", state, "fresh", [], () => null);
  const onRoad = step(victory, "victory", state, "travel", ["road"], () => game.travel(state, "road"));
  const roadWon = step(victory, "victory", state, "resolveWave", [50], () => game.resolveWave(state, 50));
  step(victory, "victory", state, "beginSecret", ["toll"], () => game.beginSecret(state, "toll"));
  const tollWon = step(victory, "victory", state, "resolveWave", [80], () => game.resolveWave(state, 80));

  // S177.3 — each refusal branches from the route step where the game would be asked it.
  const branch = (id: string, from: Step, call: Call, args: (string | number)[], run: (s: JourneyState) => Step["result"]): Step => {
    const steps = recorder.path(id, from);
    const branched = structuredClone(from.state);
    return step(steps, id, branched, call, args, () => run(branched));
  };
  branch("travel-while-pending", onRoad, "travel", ["town"], (s) => game.travel(s, "town"));
  branch("unconnected-destination", started, "travel", ["forest"], (s) => game.travel(s, "forest"));
  branch("toll-before-road-cleared", onRoad, "beginSecret", ["toll"], (s) => game.beginSecret(s, "toll"));
  branch("toll-after-won", tollWon, "beginSecret", ["toll"], (s) => game.beginSecret(s, "toll"));
  branch("potion-at-full-health", started, "consume", ["potion"], (s) => game.consume(s, "potion"));
  branch("potion-after-wave", roadWon, "consume", ["potion"], (s) => game.consume(s, "potion"));

  // S177.4 — the road wave lost at hp 0, then every journey call the game might still take.
  const defeat = recorder.path("defeat", null);
  const lost = game.fresh();
  step(defeat, "defeat", lost, "fresh", [], () => null);
  step(defeat, "defeat", lost, "travel", ["road"], () => game.travel(lost, "road"));
  step(defeat, "defeat", lost, "resolveWave", [0], () => game.resolveWave(lost, 0));
  step(defeat, "defeat", lost, "travel", ["town"], () => game.travel(lost, "town"));
  step(defeat, "defeat", lost, "beginSecret", ["toll"], () => game.beginSecret(lost, "toll"));
  const dead = defeat[defeat.length - 1];
  if (dead === undefined) throw new Error("characterize-hollow-moon: the defeat path recorded nothing");
  branch("wave-after-death", dead, "resolveWave", [50], (s) => game.resolveWave(s, 50)).note =
    "resolveWave does not check dead; the game's own client never calls it after a death, because loading a dead save shows the death screen";

  // S189 — the whole journey on the game's main: every place, every secret, a search wherever
  // the journey offers one, the smith, rest and equipment, to the Hollow King's fall. The health
  // reported after each wave is the arena's; each is within the maximum the journey has reached.
  const journey = recorder.path("journey", null);
  const knight = game.fresh();
  const at: Record<string, Step> = {};
  const play = (call: Call, args: (string | number)[], run: () => Step["result"], mark?: string): Step => {
    const taken = step(journey, "journey", knight, call, args, run);
    if (mark !== undefined) at[mark] = taken;
    return taken;
  };
  const go = (to: string, mark?: string) => play("travel", [to], () => game.travel(knight, to), mark);
  const wave = (hp: number, mark?: string) => play("resolveWave", [hp], () => game.resolveWave(knight, hp), mark);
  const secret = (id: string) => play("beginSecret", [id], () => game.beginSecret(knight, id));
  const search = (choice: number, mark?: string) => play("explore", [choice], () => game.explore(knight, choice), mark);
  const buy = (id: string, mark?: string) => play("buy", [id], () => game.buy(knight, id), mark);
  const wear = (id: string) => play("equip", [id], () => game.equip(knight, id));
  const drink = (id: string) => play("consume", [id], () => game.consume(knight, id));

  play("fresh", [], () => null, "fresh");
  search(1, "town-searched");
  buy("potion");
  go("road");
  wave(70);
  secret("toll");
  wave(60);
  wear("debtfang");
  drink("potion");
  go("quarry");
  wave(80);
  wave(70);
  wave(65);
  wear("mail");
  go("road");
  go("town");
  play("rest", [], () => game.rest(knight));
  buy("charm", "charm-bought");
  go("barrow");
  wave(90);
  wave(80);
  wear("moonsteel");
  wear("wyrmscale");
  go("marsh");
  wave(100);
  wave(90, "marsh-cleared");
  search(0);
  secret("moth");
  wave(100);
  wave(95);
  go("cross");
  wave(90);
  go("forest");
  wave(100);
  wave(110, "forest-cleared");
  search(0);
  secret("hunt");
  wave(120);
  go("camp");
  wave(120);
  wave(110);
  wave(100);
  go("ruins");
  wave(110);
  wave(100);
  search(1);
  secret("bell");
  wave(120);
  wave(110);
  wear("bellmantle");
  go("spring");
  search(1);
  go("crypt");
  wave(150);
  wave(140);
  wave(130);
  drink("elixir");
  go("woods");
  wave(150);
  wave(140);
  go("gate");
  wave(150);
  wave(140, "king");
  // S190 — past the King, on the game's Wick Coast: the ferry and its search, the kiln and the
  // ossuary in either order, then the beacon, whose last wave is where the game stops its clock.
  go("ferry");
  wave(140);
  wave(130);
  search(0);
  go("kiln");
  wave(150);
  wave(140);
  wave(130, "kiln-cleared");
  wear("soundiron");
  go("ferry");
  go("ossuary");
  wave(150);
  wave(140);
  wave(130);
  go("beacon");
  wave(150);
  wave(140);
  wave(130, "beacon-lit");

  const mark = (name: string): Step => {
    const found = at[name];
    if (found === undefined) throw new Error(`characterize-hollow-moon: the journey never reached ${name}`);
    return found;
  };
  // Refusals the journey makes possible, each from the step where the game would be asked it.
  branch("buy-unaffordable", mark("fresh"), "buy", ["plate"], (s) => game.buy(s, "plate"));
  branch("search-twice", mark("town-searched"), "explore", [0], (s) => game.explore(s, 0));
  branch("equip-charm", mark("charm-bought"), "equip", ["charm"], (s) => game.equip(s, "charm"));
  branch("hunt-unsearched", mark("forest-cleared"), "beginSecret", ["hunt"], (s) => game.beginSecret(s, "hunt"));
  const unsealed = recorder.path("gate-without-seals", mark("marsh-cleared"));
  const early = structuredClone(mark("marsh-cleared").state);
  step(unsealed, "gate-without-seals", early, "travel", ["woods"], () => game.travel(early, "woods"));
  step(unsealed, "gate-without-seals", early, "resolveWave", [90], () => game.resolveWave(early, 90));
  step(unsealed, "gate-without-seals", early, "resolveWave", [80], () => game.resolveWave(early, 80));
  step(unsealed, "gate-without-seals", early, "travel", ["gate"], () => game.travel(early, "gate"));
  // The King's fall no longer closes the March: the road back is open (S190).
  branch("travel-after-king", mark("king"), "travel", ["woods"], (s) => game.travel(s, "woods"));
  branch("beacon-without-wick", mark("kiln-cleared"), "travel", ["beacon"], (s) => game.travel(s, "beacon"));

  // S177.5 — the generator the route never draws from, so S181 can carry it without a draw.
  const seeded = game.fresh();
  const seed = seeded.rngSeed;
  const next: number[] = [];
  for (let i = 0; i < 8; i++) {
    game.random(seeded);
    next.push(seeded.rngSeed);
  }

  const steps = recorder.paths.flatMap((path) => path.steps);
  return {
    format: FORMAT,
    source: { repository: REPOSITORY, commit: COMMIT, path: SOURCE_PATH, sha256: SOURCE_SHA256 },
    lcg: { seed, next },
    paths: recorder.paths,
    counts: { steps: steps.length, refusals: steps.filter((s) => s.refused).length },
  };
}

export function serialize(transcript: Transcript): string {
  return `${JSON.stringify(transcript, null, 2)}\n`;
}

/** The first JSON path at which `actual` and `expected` differ, or undefined when equal. */
export function firstDifference(actual: unknown, expected: unknown, at = "$"): string | undefined {
  if (isDeepStrictEqual(actual, expected)) return undefined;
  if (typeof actual !== "object" || typeof expected !== "object" || actual === null || expected === null || Array.isArray(actual) !== Array.isArray(expected)) {
    return at;
  }
  const a = actual as Record<string, unknown>;
  const e = expected as Record<string, unknown>;
  for (const key of new Set([...Object.keys(a), ...Object.keys(e)])) {
    const found = firstDifference(a[key], e[key], Array.isArray(actual) ? `${at}[${key}]` : `${at}.${key}`);
    if (found !== undefined) return found;
  }
  return at;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const transcript = characterize(await loadCampaign(readPinnedSource(args.repo)));
  const text = serialize(transcript);
  if (args.check !== undefined) {
    const stored: unknown = JSON.parse(readFileSync(args.check, "utf8"));
    const differs = firstDifference(JSON.parse(text), stored);
    if (differs !== undefined) {
      console.error(`characterize-hollow-moon: ${args.check} differs from a fresh run at ${differs}`);
      process.exitCode = 1;
      return;
    }
    console.log(`characterize-hollow-moon: ${args.check} matches (${transcript.counts.steps} steps, ${transcript.counts.refusals} refusals)`);
    return;
  }
  if (args.out !== undefined) writeFileSync(args.out, text);
  else process.stdout.write(text);
}

if (process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
