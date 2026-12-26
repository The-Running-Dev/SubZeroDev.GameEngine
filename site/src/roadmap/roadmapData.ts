import todo from "../../../docs/docs/engine/TODO.md?raw";
import { adventures } from "../shared";

export type RoadmapStatus = "done" | "now" | "next" | "later";
export type RoadmapChapter = {
  id: string;
  workUnits: string;
  ledgerAnchor?: string;
  /** A release or publication chapter. It may stay pending after its implementation units have
   * landed, because what it waits for is a publication, not code. Absent means an
   * implementation chapter, which is done once every unit in `workUnits` has landed. */
  release?: true;
  status: RoadmapStatus;
  title: string;
  summary: string;
  aside?: string;
  links: readonly {
    label: string;
    href: string;
    kind: "site" | "repository" | "external";
  }[];
};

const repo = "https://github.com/The-Running-Dev/SubZeroDev.GameEngine";
const commit = (hash: string) => `${repo}/commit/${hash}`;

// TODO.md is the machine-readable record. Every W unit is retired to one Landed row carrying an
// `<a id="w…">` anchor, and a cancelled one says so in its row; a slice planned after the
// retirement is an `## S…` section that counts once it reads `Status: done`. If a future gap
// reopens, reintroduce an explicit exception list rather than silently undercounting.
const landedRows = (
  todo.match(/^\| <a id="w\w+"><\/a>W\w+ \|.*$/gm) ?? []
).filter((row) => !row.includes("Cancelled"));
/** Every W unit with a Landed row, by its ledger id (`W109`). Cancelled rows are excluded. */
export const landedUnits: ReadonlySet<string> = new Set(
  landedRows.map(
    (row) => /^\| <a id="w\w+"><\/a>(W\w+) \|/.exec(row)?.[1] ?? "",
  ),
);
const landedWorkUnits = landedRows.length;
const doneSlices = todo
  .split(/^(?=## )/m)
  .filter(
    (section) =>
      /^## S\d+\b/.test(section) && /^Status:[ \t]*done\b/m.test(section),
  ).length;
export const completedWorkUnitCount = landedWorkUnits + doneSlices;

export const shippedChapters: readonly RoadmapChapter[] = [
  {
    id: "rules",
    workUnits: "W0–W8",
    status: "done",
    title: "The engine learns the rules",
    summary:
      "Reproducible randomness, saves, validation, sessions, and the boundary that keeps clients honest.",
    links: [
      {
        label: "W0–W8 evidence",
        href: commit("d9af5d8dbd0bc88829c8d43571aee92b874b2536"),
        kind: "repository",
      },
    ],
  },
  {
    id: "story",
    workUnits: "W9–W19",
    status: "done",
    title: "The first story survives contact with bureaucracy",
    summary:
      "Choices, consequences, endings, achievements, a text client, MCP tools, and the completed MVP.",
    aside:
      "At this point, calling it an accident became administratively difficult.",
    links: [
      {
        label: "MVP evidence",
        href: commit("dcb78038cbe8bb8e002f0651c9551b47ff874bb5"),
        kind: "repository",
      },
    ],
  },
  {
    id: "replay",
    workUnits: "W20–W26",
    status: "done",
    title: "The past becomes testable",
    summary:
      "Versions and recorded games can expose when a future release changes an old outcome.",
    links: [
      {
        label: "Replay evidence",
        href: commit("e26fa9dbc9e1a2814443bfff952a15562b608dc8"),
        kind: "repository",
      },
    ],
  },
  {
    id: "bulgaria",
    workUnits: "W27–W31",
    status: "done",
    title: "Bulgaria expands beyond one municipal office",
    summary:
      "All five story arcs exist, and old saves can migrate when the engine changes.",
    links: [
      {
        label: "Arc evidence",
        href: commit("588567d2d4ff84f7b38a904b62c586b315122f07"),
        kind: "repository",
      },
    ],
  },
  {
    id: "life",
    workUnits: "W32–W40",
    status: "done",
    title: "A week of life becomes a machine",
    summary:
      "The engine can run and replay a Stable Life win and loss. A polished player-facing game is still later work.",
    links: [
      {
        label: "Stable Life evidence",
        href: commit("9fdf77c63773ea0bc0ffc288fbba0995ee04c3ff"),
        kind: "repository",
      },
    ],
  },
  {
    id: "door",
    workUnits: "W41–W42",
    status: "done",
    title: "The engine gets a front door, then a world state",
    summary:
      "A supported package boundary, a clean-consumer test, a published v0.4.0 package, and the third kind's runtime-state contract.",
    aside: "The door exists. The resort still needs a description.",
    links: [
      {
        label: "W41 evidence",
        href: commit("db9c62aec509ed083179a73ae2ec49b1b53d3d26"),
        kind: "repository",
      },
      {
        label: "W42 evidence",
        href: commit("5f5f8f542f619e70b2a15d8952998e48d12766d1"),
        kind: "repository",
      },
    ],
  },
  {
    id: "world-contract",
    workUnits: "W43–W44",
    status: "done",
    title: "The resort gets its world-graph contract",
    summary:
      "The third kind now has its content definitions, runtime contract, deterministic resolution rules, and systems boundary.",
    links: [
      {
        label: "W43 evidence",
        href: commit("e3000745deb08fe687c11c79e31046337fe4354e"),
        kind: "repository",
      },
      {
        label: "W44 evidence",
        href: commit("5eca57b9dc50b939fe55d7ef7a06edac9f38c346"),
        kind: "repository",
      },
    ],
  },
  {
    id: "world-ticks",
    workUnits: "W45–W46",
    status: "done",
    title: "The resort gets a deterministic clock",
    summary:
      "The kind foundation and 20-system tick pipeline are merged: time advances in bounded, reproducible batches before the playable loop arrives.",
    links: [
      {
        label: "W45 evidence",
        href: commit("c6662bb6b638e70348a133f8c028b2e18f26963c"),
        kind: "repository",
      },
      {
        label: "W46 evidence",
        href: commit("6301a497cc956c4e47df584c7b0b9d3c0455b71c"),
        kind: "repository",
      },
    ],
  },
  {
    id: "world-play",
    workUnits: "W47",
    status: "done",
    title: "The resort gets a playable loop",
    summary:
      "One guest can now spawn, walk, queue, buy, litter, clean, and carry the resort to a win or loss through the real deterministic pipeline.",
    links: [
      {
        label: "W47 evidence",
        href: commit("23907505b64042b9dbc744ba4edac0c53122c673"),
        kind: "repository",
      },
    ],
  },
  {
    id: "preview",
    workUnits: "W48",
    status: "done",
    title: "Let every client preview an action",
    summary:
      "Every client can preview the authoritative action path without changing saved state or duplicating kind rules.",
    links: [
      {
        label: "W48 evidence",
        href: commit("c8bf587271f915f2022e77b06bd866ed0d9c2fc6"),
        kind: "repository",
      },
    ],
  },
  {
    id: "world-guard",
    workUnits: "W49",
    status: "done",
    title: "The resort can prove a win or collapse",
    summary:
      "The canonical scenario validates, wins and loses deterministically, survives session and preview parity checks, and is protected by the replay corpus.",
    links: [
      {
        label: "W49 evidence",
        href: commit("6e3d38e77d0e34686dc4e0956b2ff01da9b8af3d"),
        kind: "repository",
      },
    ],
  },
  {
    id: "life-economy",
    workUnits: "W50–W60",
    status: "done",
    title: "Life in the Fast Lane becomes a whole, playable economy",
    summary:
      "Employment, education, housing, debt, possessions, relationships, events, and achievements are all wired in; content packs resolve identity, features gate behind experiments, and the campaign plays end to end in a second locale.",
    links: [
      {
        label: "W50–W60 evidence",
        href: `${repo}/pull/166`,
        kind: "repository",
      },
    ],
  },
  {
    id: "public-demo",
    workUnits: "W61–W62",
    status: "done",
    title: "The demo leaves the repository",
    summary:
      "A static, public /play/ route and an immutable container image put the running engine somewhere a stranger can actually click it.",
    aside:
      "That route is retired. The adventures moved out and got their own address.",
    links: [
      {
        label: "W61 evidence (part 1)",
        href: `${repo}/pull/183`,
        kind: "repository",
      },
      {
        label: "W61 evidence (part 2)",
        href: `${repo}/pull/184`,
        kind: "repository",
      },
      {
        label: "W62 evidence",
        href: `${repo}/pull/264`,
        kind: "repository",
      },
    ],
  },
  {
    id: "casebook",
    workUnits: "W63–W64",
    ledgerAnchor: "w64",
    status: "done",
    title: "The story shelf becomes a casebook you can actually play",
    summary:
      "The public story-graph surface is rebuilt as an original adventure cabinet, and all six campaigns gain material routes, delayed consequences, seeded events, and authored endings instead of one linear pass.",
    links: [
      {
        label: "W63 — Absurd Game Interface",
        href: `${repo}/pull/188`,
        kind: "repository",
      },
      {
        label: "W64 — Replayable Story Campaign Expansion",
        href: `${repo}/pull/191`,
        kind: "repository",
      },
      {
        label: "Play the adventures",
        href: adventures,
        kind: "external",
      },
    ],
  },
  {
    id: "phone-witness",
    workUnits: "W65–W66",
    status: "done",
    title: "The play surface gets a witness, then a phone",
    summary:
      "A real-browser test harness captures the shipped cabinet as a baseline, then the whole surface is recomposed for a thumb instead of a mouse — same retro look, different reading order.",
    links: [
      {
        label: "W65 evidence",
        href: `${repo}/pull/201`,
        kind: "repository",
      },
      {
        label: "W66 evidence",
        href: `${repo}/pull/205`,
        kind: "repository",
      },
    ],
  },
  {
    id: "regression-evidence",
    workUnits: "W67",
    status: "done",
    title: "A gap in the story-graph evidence gets closed",
    summary:
      "Regression coverage lost during earlier reconciliation work is restored and re-verified.",
    links: [
      {
        label: "W67 evidence",
        href: `${repo}/pull/261`,
        kind: "repository",
      },
    ],
  },
  {
    id: "landing-package",
    workUnits: "W69",
    status: "done",
    title: "The landing page stops maintaining its own copy",
    summary:
      "site/ adopts the shared, versioned landing-page package instead of a hand-rolled one, so a platform-wide layout fix arrives here without a duplicate patch.",
    links: [
      {
        label: "W69 evidence",
        href: `${repo}/pull/272`,
        kind: "repository",
      },
    ],
  },
  {
    id: "bulgaria-pack",
    workUnits: "W71–W72",
    status: "done",
    title: "Bulgaria becomes a content pack, not a hard-coded setting",
    summary:
      "A second campaign resolution proves no engine or kind code has to change to reskin a game, then the full Bulgarian setting is written to prove the mechanism at volume.",
    links: [
      {
        label: "W71 evidence",
        href: `${repo}/pull/314`,
        kind: "repository",
      },
      {
        label: "W72 evidence",
        href: `${repo}/pull/317`,
        kind: "repository",
      },
    ],
  },
  {
    id: "author-checks",
    workUnits: "W73",
    status: "done",
    title: "Author-facing checks catch unreachable endings before players do",
    summary:
      "A Tier 3 validator reports unreachable endings and unsatisfiable choices per campaign — run by hand, not wired into the registry gate.",
    links: [
      {
        label: "W73 evidence",
        href: `${repo}/pull/319`,
        kind: "repository",
      },
    ],
  },
  {
    id: "content-ownership",
    workUnits: "W74–W76",
    status: "done",
    title: "Campaign ownership leaves the engine",
    summary:
      "Authoring moves to the content owner while this repository keeps frozen, deterministic regression fixtures and a stable package boundary.",
    links: [
      { label: "W74 evidence", href: `${repo}/pull/332`, kind: "repository" },
      { label: "W76 evidence", href: `${repo}/pull/337`, kind: "repository" },
    ],
  },
  {
    id: "authoring-toolchain",
    workUnits: "W77–W80",
    status: "done",
    title: "Content authors get real tools",
    summary:
      "Validation, localization coverage, resolution diffs, and story-graph visualization turn the authoring boundary into a usable toolchain.",
    links: [
      { label: "W77 evidence", href: `${repo}/pull/338`, kind: "repository" },
      { label: "W80 evidence", href: `${repo}/pull/343`, kind: "repository" },
    ],
  },
  {
    id: "world-correctness",
    workUnits: "W81–W85",
    status: "done",
    title: "The world graph learns to finish its work",
    summary:
      "Construction, refills, wear, incidents, and attention signals complete the resort's deterministic operational loop.",
    links: [
      { label: "W81 evidence", href: `${repo}/pull/345`, kind: "repository" },
      { label: "W85 evidence", href: `${repo}/pull/361`, kind: "repository" },
    ],
  },
  {
    id: "event-explanations",
    workUnits: "W86–W87",
    status: "done",
    title: "Kinds explain what happened",
    summary:
      "Story-graph reasons and world-graph tick events give clients a contract-level explanation rather than forcing them to infer outcomes.",
    links: [
      { label: "W86 evidence", href: `${repo}/pull/362`, kind: "repository" },
      { label: "W87 evidence", href: `${repo}/pull/363`, kind: "repository" },
    ],
  },
  {
    id: "simulation-public-proof",
    workUnits: "W88–W89",
    status: "done",
    title: "Simulation becomes public and game-length",
    summary:
      "The package now exposes the simulation authoring/runtime split, and paired 150+ week replays prove deterministic life-simulation terminal paths.",
    links: [
      { label: "W88 evidence", href: `${repo}/pull/367`, kind: "repository" },
      { label: "W89 evidence", href: `${repo}/pull/376`, kind: "repository" },
    ],
  },
  {
    id: "release-010",
    workUnits: "W90–W92",
    ledgerAnchor: "w90",
    release: true,
    status: "done",
    title: "0.10.0 becomes reproducible, then never ships",
    summary:
      "A clean build/pack path, a tarball-content assertion, a tag-checked release workflow and repaired gates made 0.10.0 releasable. The tag went up; the publish step did not, so 0.8.0 is still the latest published version.",
    aside: "Reproducible is not the same as published. Ask the v0.10.0 tag.",
    links: [
      {
        label: "Stabilization ledger",
        href: "/docs/engine/todo#w90",
        kind: "site",
      },
      {
        label: "W89 evidence",
        href: `${repo}/pull/376`,
        kind: "repository",
      },
    ],
  },
  {
    id: "gameoflife-blockers",
    workUnits: "W109–W113",
    ledgerAnchor: "w109",
    status: "done",
    title: "Five things Life in the Fast Lane can say now",
    summary:
      "Reputation-targeting modifiers, NPCs who start out already remembering you, conditions that can ask whether you own one, cars that cost money to run, and utilities on the weekly bill. Landed on main after the pinned 0.11.0 candidate, so none of them is in it; they ship in 0.12.0.",
    links: [
      {
        label: "Stabilization ledger",
        href: "/docs/engine/todo#w109",
        kind: "site",
      },
    ],
  },
  {
    id: "release-015",
    workUnits: "S141",
    ledgerAnchor: "s141--a-campaign-publishes-its-attachments",
    release: true,
    status: "done",
    title: "0.15.0: a campaign publishes its attachments",
    summary:
      "A campaign publishes its attachments, so an extension ships as content without rebuilding the game it extends, and a game that gains one gets a version of its own. The whole matrix was rerun against the exact candidate, the Adventures host was checked on its real Postgres adapter, and 0.15.0 was published on 26 November.",
    links: [
      {
        label: "Published attachments ledger",
        href: "/docs/engine/todo#s141--a-campaign-publishes-its-attachments",
        kind: "site",
      },
    ],
  },
  {
    id: "release-016",
    workUnits: "S177–S185",
    ledgerAnchor:
      "s183--the-windows-pilot-has-an-exact-hashed-engine-candidate",
    release: true,
    status: "done",
    title: "0.16.0: Hollow Moon's journey moves into the engine",
    summary:
      "Hollow Moon's route from Briarhaven to Debt-Fang is now an engine-owned story-graph campaign: choices take declared, bounded parameters, a node can branch on state, and a trusted host reports an arena wave's result that no client can submit, accepted once even when the host retries. A pre-engine save imports as a recorded baseline. 0.16.0 is the Windows pilot's exact, hashed candidate, and it was published on 4 December.",
    links: [
      {
        label: "Pilot candidate ledger",
        href: "/docs/engine/todo#s183--the-windows-pilot-has-an-exact-hashed-engine-candidate",
        kind: "site",
      },
      {
        label: "Release checklist",
        href: `${repo}/blob/main/RELEASE.md`,
        kind: "repository",
      },
    ],
  },
  {
    id: "release-017",
    workUnits: "S186–S189",
    ledgerAnchor: "s189--hollow-moons-whole-journey-is-engine-content",
    release: true,
    status: "done",
    title: "0.17.0: the whole of Hollow Moon's journey",
    summary:
      "The bundled hollow-moon campaign reaches 1.2.0: it carries the whole journey of Hollow Moon's released main, ending at the fallen king, projects its journey variables with labels, and heals a wave's draught from the arena's health. Tier 3 reachability explores named choice parameters and host results as the runtime accepts them, and a host's durable storage and capture cost are measured. The whole matrix was rerun against the exact candidate, and 0.17.0 was published on 9 December.",
    links: [
      {
        label: "Whole journey ledger",
        href: "/docs/engine/todo#s189--hollow-moons-whole-journey-is-engine-content",
        kind: "site",
      },
      {
        label: "Release checklist",
        href: `${repo}/blob/main/RELEASE.md`,
        kind: "repository",
      },
    ],
  },
  {
    id: "release-018",
    workUnits: "S190",
    ledgerAnchor: "s190--hollow-moons-wick-coast-is-engine-content",
    release: true,
    status: "done",
    title: "0.18.0: Hollow Moon's Wick Coast",
    summary:
      "The bundled hollow-moon campaign reaches 1.3.0: it carries the Wick Coast's four places, the ferry's discoveries and two relics, and the journey now ends when the Widowlight Beacon is lit after its last wave. The King's fall is kept as an achievement rather than an ending. The whole matrix was rerun against the exact candidate, and 0.18.0 was published on 10 December.",
    links: [
      {
        label: "Wick Coast ledger",
        href: "/docs/engine/todo#s190--hollow-moons-wick-coast-is-engine-content",
        kind: "site",
      },
      {
        label: "Release checklist",
        href: `${repo}/blob/main/RELEASE.md`,
        kind: "repository",
      },
    ],
  },
];

export const nextActs: readonly RoadmapChapter[] = [
  {
    id: "release-019",
    workUnits: "S192–S197",
    ledgerAnchor: "s197--the-packaged-command-runs-from-a-clean-install",
    release: true,
    status: "now",
    title: "0.21.0 serves the engine to an agent over stdio",
    summary:
      "An agent plays every kind to an ending through the MCP tools alone, and the package ships a game-engine command whose mcp subcommand serves those tools over stdio from a local data directory. One process owns the directory, and a player's profile, saves and the content they were made under survive a restart; a clean install of the packed package runs the command. 0.19.0 was published on 11 December. The 0.19.1 patch keeps a world-graph guest with no reachable exit from making advance_ticks throw, and releases the owner process on Windows when a client never reads; the whole matrix was rerun against its exact candidate, and it was published on 14 December. The 0.19.2 patch reports an unknown terrain or zone id at the world-graph placement rule that names it, and was published on 15 December. The 0.19.3 patch makes a refused simulation week name the planned action that caused the refusal, and was published on 16 December. The 0.19.4 patch makes a branch of a session start from what is committed, including a move another store instance wrote, and was published on 16 December. The 0.19.5 release adds a persistence conformance suite on a new conformance subpath, and was published on 17 December. The 0.19.6 release reports the values a scene's template was filled with, so a client can translate it, and was published on 21 December. The 0.20.0 release can delete a session, which a host implementing the persistence port has to support, and was published on 25 December. The 0.21.0 release adds campaign check commands for authors and their agents, and was published on 26 December. No milestone is scheduled after it yet.",
    links: [
      {
        label: "Local MCP server ledger",
        href: "/docs/engine/todo#s197--the-packaged-command-runs-from-a-clean-install",
        kind: "site",
      },
      {
        label: "Release checklist",
        href: `${repo}/blob/main/RELEASE.md`,
        kind: "repository",
      },
    ],
  },
];

const currentActCandidate = nextActs.find(
  (chapter) => chapter.status === "now",
);

if (currentActCandidate === undefined) {
  throw new Error("The roadmap must define one current act.");
}

export const currentAct: RoadmapChapter = currentActCandidate;

export const futureActs = nextActs.filter(
  (chapter) => chapter.status === "next",
);
