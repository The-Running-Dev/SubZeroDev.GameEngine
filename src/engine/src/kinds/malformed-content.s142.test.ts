/**
 * S142 — malformed story-graph and simulation content is refused with a Tier 1 validation error
 * naming where it is wrong, never a crash. Covers S142.1–S142.5 and S142.7; S142.6's cast count
 * and export lists are held by `malformed-content` below and the existing export-list tests.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildBulgariaBureaucracyCampaign } from "../campaigns/bulgaria-bureaucracy.js";
import { buildStableLifeCampaign } from "../campaigns/stable-life.js";
import type { CommandResult } from "../core/kernel/reasons.js";
import type { KindRegistry } from "../core/kernel/types.js";
import type { BuiltCampaign, Campaign, ComposedModule } from "../core/registry/types.js";
import type { ValidationError } from "../core/validation/types.js";
import { buildValidatedContentRegistry } from "../core/validation/tiered.js";
import { fromPortable, toPortable, type PortableCampaign, type PortableCatalog } from "../portable/format.js";
import { simulationKind } from "./simulation/kind.js";
import { storyGraphKind } from "./story-graph/kind.js";
import { worldGraphKind } from "./world-graph/kind.js";

const kinds = {
  "story-graph": storyGraphKind,
  simulation: simulationKind,
  "world-graph": worldGraphKind,
} as unknown as KindRegistry;

const STORY_FIELDS = ["variables", "nodes", "achievements", "startNodeId"] as const;
const SIMULATION_FIELDS = [
  "jobs", "courses", "housing", "items", "events", "npcs", "goals", "scenarios", "difficulties",
  "opportunities", "achievements", "headlines", "employers", "locations", "backgrounds", "traits",
  "skills", "projects", "businesses",
] as const;

function unwrap(result: CommandResult<BuiltCampaign>): BuiltCampaign {
  if (!result.ok || result.value === undefined) throw new Error("expected a successful build");
  return result.value;
}

const story = (): BuiltCampaign => unwrap(buildBulgariaBureaucracyCampaign());
const simulation = (): BuiltCampaign => unwrap(buildStableLifeCampaign());

function withContent(built: BuiltCampaign, content: unknown): BuiltCampaign {
  return { ...built, campaign: { ...built.campaign, content } };
}

function withField(built: BuiltCampaign, field: string, value: unknown): BuiltCampaign {
  const content = { ...(built.campaign.content as Record<string, unknown>) };
  if (value === undefined) delete content[field];
  else content[field] = value;
  return withContent(built, content);
}

/** Builds the registry and returns its errors; a throw fails the test as a throw. */
function registryErrors(built: BuiltCampaign): readonly ValidationError[] {
  const result = buildValidatedContentRegistry([built], kinds);
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.errors;
}

const codeAndPath = (errors: readonly ValidationError[]) => errors.map(({ code, path }) => ({ code, path }));

const MALFORMED_ROOTS: [string, unknown][] = [["null", null], ["{}", {}], ['"x"', "x"], ["[]", []]];

describe("S142.1 — a malformed content root is one Tier 1 error at `content`", () => {
  it.each(MALFORMED_ROOTS)("story-graph content %s → invalid_story_graph_content at content", (_label, content) => {
    expect(codeAndPath(registryErrors(withContent(story(), content)))).toEqual([
      { code: "invalid_story_graph_content", path: "content" },
    ]);
  });

  it.each(MALFORMED_ROOTS)("simulation content %s → invalid_simulation_content at content", (_label, content) => {
    expect(codeAndPath(registryErrors(withContent(simulation(), content)))).toEqual([
      { code: "invalid_simulation_content", path: "content" },
    ]);
  });
});

describe("S142.2 — a missing or mistyped top-level container names its field, and nothing else runs", () => {
  const storyCases: [string, string, unknown][] = [];
  for (const field of STORY_FIELDS) {
    storyCases.push([field, "missing", undefined]);
    storyCases.push([field, "wrong type", field === "startNodeId" ? 7 : field === "achievements" ? {} : []]);
  }

  it.each(storyCases)("story-graph %s %s → content.%s", (field, _label, value) => {
    expect(codeAndPath(registryErrors(withField(story(), field, value)))).toEqual([
      { code: "invalid_story_graph_content", path: `content.${field}` },
    ]);
  });

  const simulationCases: [string, string, unknown][] = [];
  for (const field of SIMULATION_FIELDS) {
    simulationCases.push([field, "missing", undefined]);
    simulationCases.push([field, "wrong type", {}]);
  }

  it.each(simulationCases)("simulation %s %s → content.%s", (field, _label, value) => {
    expect(codeAndPath(registryErrors(withField(simulation(), field, value)))).toEqual([
      { code: "invalid_simulation_content", path: `content.${field}` },
    ]);
  });

  it("names 23 fields across the two kinds", () => {
    expect(STORY_FIELDS.length + SIMULATION_FIELDS.length).toBe(23);
  });
});

describe("S142.3 — entries that would make a validator throw are one root error", () => {
  it("story-graph nodes: { a: null } → invalid_story_graph_content at content", () => {
    expect(codeAndPath(registryErrors(withField(story(), "nodes", { a: null })))).toEqual([
      { code: "invalid_story_graph_content", path: "content" },
    ]);
  });

  it("simulation jobs: [null] → invalid_simulation_content at content", () => {
    expect(codeAndPath(registryErrors(withField(simulation(), "jobs", [null])))).toEqual([
      { code: "invalid_simulation_content", path: "content" },
    ]);
  });
});

describe("S142.4 — a kind refuses a campaign of another kind", () => {
  it("story-graph validateCampaign on a simulation campaign → invalid_kind at kindId", () => {
    const { campaign, strings } = simulation();
    const result = storyGraphKind.validateCampaign(campaign, strings);
    expect(result.ok ? [] : codeAndPath(result.errors)).toEqual([{ code: "invalid_kind", path: "kindId" }]);
  });

  it("simulation validateCampaign on a story-graph campaign → invalid_kind at kindId", () => {
    const { campaign, strings } = story();
    const result = simulationKind.validateCampaign(campaign, strings);
    expect(result.ok ? [] : codeAndPath(result.errors)).toEqual([{ code: "invalid_kind", path: "kindId" }]);
  });
});

describe("S142.5 — story-graph composition refuses a malformed host or module", () => {
  const compose = storyGraphKind.composeContent!;

  function hostWithInclude(hostContent: unknown, moduleContent: unknown): { host: Campaign; modules: ComposedModule[] } {
    const base = story().campaign;
    const include = { alias: "haggle", ref: { id: "haggle", version: "1.0.0" }, binding: { exits: {} } };
    const host: Campaign = { ...base, content: hostContent, includes: [include] };
    const module: Campaign = { ...base, id: "haggle", content: moduleContent };
    return { host, modules: [{ include, campaign: module }] };
  }

  it("a host whose content is null → invalid_story_graph_content at content", () => {
    const { host, modules } = hostWithInclude(null, story().campaign.content);
    const result = compose(host, modules, []);
    expect(result.ok ? [] : codeAndPath(result.errors)).toEqual([{ code: "invalid_story_graph_content", path: "content" }]);
  });

  it("a module whose content is null → invalid_story_graph_content at a path naming the alias", () => {
    const { host, modules } = hostWithInclude(story().campaign.content, null);
    const result = compose(host, modules, []);
    const errors = result.ok ? [] : result.errors;
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe("invalid_story_graph_content");
    expect(errors[0]?.path?.split(".")).toContain("haggle");
  });

  it("a module whose nodes entry is null does not throw", () => {
    const module = { ...(story().campaign.content as Record<string, unknown>), nodes: { a: null } };
    const { host, modules } = hostWithInclude(story().campaign.content, module);
    expect(() => compose(host, modules, [])).not.toThrow();
    expect(compose(host, modules, []).ok).toBe(false);
  });
});

describe("S142.7 — fromPortable passes malformed story-graph content through for validation", () => {
  const catalog: PortableCatalog = { title: "T", description: "D", duration: "1 min", contentNotice: "None", featured: false };

  function portableWith(content: unknown): PortableCampaign {
    const portable = toPortable(story(), catalog);
    return { ...portable, campaign: { ...portable.campaign, content } as PortableCampaign["campaign"] };
  }

  const cases: [string, () => unknown][] = [
    ["null", () => null],
    ["{}", () => ({})],
    ['nodes "x"', () => ({ ...(story().campaign.content as Record<string, unknown>), nodes: "x" })],
  ];

  it.each(cases)("content %s → no throw, then invalid_story_graph_content", (_label, content) => {
    let built: BuiltCampaign | undefined;
    expect(() => {
      built = fromPortable(portableWith(content())).built;
    }).not.toThrow();
    const codes = registryErrors(built!).map((e) => e.code);
    expect(codes).toContain("invalid_story_graph_content");
  });

  it("well-formed content still comes back with null-prototype nodes and variables", () => {
    const { built } = fromPortable(toPortable(story(), catalog));
    const content = built.campaign.content as { nodes: object; variables: object };
    expect(Object.getPrototypeOf(content.nodes)).toBeNull();
    expect(Object.getPrototypeOf(content.variables)).toBeNull();
  });
});

describe("S142.6 — no unguarded content cast is left in either kind's source", () => {
  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sources(path);
      return path.endsWith(".ts") && !path.endsWith(".test.ts") ? [path] : [];
    });
  }

  it("`content as StoryGraphCampaign` and `content as SimulationCampaign` have 0 matches outside tests", () => {
    const root = join(import.meta.dirname, "..");
    const matches = sources(root).filter((path) =>
      /content as (StoryGraphCampaign|SimulationCampaign)\b/.test(readFileSync(path, "utf8")),
    );
    expect(matches).toEqual([]);
  });
});
