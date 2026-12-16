/**
 * The package's three published surfaces are closed: the author-time subpath (W74.7) and, since
 * the breaking ownership release, the runtime root as well (W74c; contract §19, *Published
 * Narrative Authoring*). Both claims live here because they share one matcher and one module
 * walker, and two copies of either is a promise they will diverge.
 *
 * Two separate claims, because a boundary is only real when something fails on being crossed:
 *
 * - **Nothing enters or leaves unnoticed.** Every exported name — value *and* type — is
 *   compared against a committed sorted list, so adding one fails exactly as loudly as
 *   removing one. Values come from the runtime namespace; types cannot, since they are
 *   erased, so they come from parsing the source with the compiler the package builds with.
 *   The two are cross-checked against each other so the parser cannot quietly go blind.
 * - **No published narrative is reachable through it.** Not by name, and not through the
 *   module graph either. The walk follows exactly the edges that survive erasure — with
 *   `verbatimModuleSyntax`, every statement except `import type` / `export type` is a real
 *   runtime load — so `export type { … } from "./index.js"`, which would otherwise drag in
 *   every published campaign the root exports, correctly counts as no edge at all.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";
import * as authoring from "./authoring.js";
import * as conformance from "./conformance.js";
import * as root from "./index.js";

/** The documented author-time surface. Sorted, so the exact-match assertions below fail if
 *  either list drifts out of order. */
const AUTHORING_VALUE_EXPORTS = [
  "buildAdventureCampaign",
  "buildCampaign",
  "buildReplayOutcome",
  "buildSimulationCampaign",
  "buildStoryGraphCampaign",
  "checkCampaignReachability",
  "compareCheckpoints",
  "createAdventureSource",
  "createPlaytest",
  "createReplayContext",
  "digestManifestResolution",
  "digestPortableCampaign",
  "findDivergence",
  "migrateV1AdventureState",
  "reportHasFailures",
  "runReplayFixture",
  "toPortable",
];

const AUTHORING_TYPE_EXPORTS = [
  "AchievementDefinitionSource",
  "ActionDecision",
  "ActionSubmission",
  "AdoptionDecision",
  "AdoptionSubmission",
  "AdventureConfig",
  "AdventureEnding",
  "AdventureRoute",
  "AuthoredText",
  "AutoNodeSource",
  "BackgroundDefinitionSource",
  "BuiltCampaign",
  "Campaign",
  "CampaignCheckReport",
  "CheckpointComparison",
  "ChoiceNodeSource",
  "ChoiceRequirementCheck",
  "ChoiceSource",
  "CommandResult",
  "Condition",
  "Consequence",
  "CourseDefinitionSource",
  "Decision",
  "DifficultyDefinitionSource",
  "EmployerDefinitionSource",
  "EndingCheck",
  "EndingNodeSource",
  "EventChainDefinitionSource",
  "EventDefinitionSource",
  "GoalDefinitionSource",
  "HeadlineDefinitionSource",
  "HousingDefinitionSource",
  "ItemDefinitionSource",
  "JobDefinitionSource",
  "LocationDefinitionSource",
  "ModuleInterface",
  "NPCDefinitionSource",
  "NodeSource",
  "OpportunityDefinitionSource",
  "Outcome",
  "Playtest",
  "PlaytestRecord",
  "PortableCampaign",
  "PortableCampaignAttachment",
  "PortableCampaignBody",
  "PortableCatalog",
  "PortableManifest",
  "PortableManifestEntry",
  "PortableMigration",
  "PortableStoryGraphInclude",
  "RandomNodeSource",
  "RandomTransition",
  "ReachabilityStatus",
  "ReplayFixture",
  "ReplayResult",
  "ReplayRunnerContext",
  "ReplayVerdict",
  "ResultDecision",
  "ResultSubmission",
  "ScenarioDefinitionSource",
  "SessionCheckpoint",
  "SimulationAchievementDefinitionSource",
  "SimulationActionLabelKeysSource",
  "SimulationCampaignSource",
  "SkillDefinitionSource",
  "StoryGraphAttachment",
  "StoryGraphCampaign",
  "StoryGraphCampaignSource",
  "StoryGraphIncludeBinding",
  "StoryGraphKindState",
  "Submission",
  "TraitDefinitionSource",
  "VarValue",
  "VariableDeclSource",
  "VariableSchemaSource",
];

/**
 * The published narrative families W74.7 names. Matched by whole word, case-insensitively,
 * against names split on `-`/`_` and camelCase boundaries — so `bulgaria-driving` (a campaign
 * id), `buildBulgariaDrivingCampaign` (a builder) and `BULGARIA_DRIVING_CAMPAIGN_ID` (its id
 * constant) are all one needle, but an unrelated word that merely contains a family's letters
 * (e.g. "kawasaki") is not.
 */
const PUBLISHED_NARRATIVE_FAMILIES = ["bulgaria-", "lucifer-", "saki-", "stable-life", "what-would-lucifer-do"];

const WORD_BOUNDARY = " ";

const words = (name: string): string[] =>
  name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([A-Za-z])(\d)/g, "$1 $2")
    .replace(/(\d)([A-Za-z])/g, "$1 $2")
    .split(/[-_\s]+/)
    .map((word) => word.toLowerCase())
    .filter((word) => word.length > 0);

const wordKey = (name: string): string => `${WORD_BOUNDARY}${words(name).join(WORD_BOUNDARY)}${WORD_BOUNDARY}`;

const namesPublishedNarrative = (name: string): boolean => {
  const haystack = wordKey(name);
  return PUBLISHED_NARRATIVE_FAMILIES.some((family) => haystack.includes(wordKey(family)));
};

const SOURCE_ROOT = dirname(fileURLToPath(import.meta.url));
const AUTHORING_SOURCE = resolve(SOURCE_ROOT, "authoring.ts");
const ROOT_SOURCE = resolve(SOURCE_ROOT, "index.ts");
const CONFORMANCE_SOURCE = resolve(SOURCE_ROOT, "conformance.ts");

const sourceFileCache = new Map<string, ts.SourceFile>();

const parse = (file: string): ts.SourceFile => {
  const cached = sourceFileCache.get(file);
  if (cached !== undefined) return cached;
  const sourceFile = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  sourceFileCache.set(file, sourceFile);
  return sourceFile;
};

/**
 * Names re-exported by a module, split the way erasure splits them. Every export declaration
 * must be a named-exports clause (`export { … } from "…"` / `export type { … } from "…"`) —
 * an `export * from "…"` or a locally declared export would be invisible to this walk, so it
 * fails loudly here rather than silently reporting an incomplete list.
 */
function declaredExports(file: string): { readonly values: string[]; readonly types: string[] } {
  const values: string[] = [];
  const types: string[] = [];
  for (const statement of parse(file).statements) {
    if (!ts.isExportDeclaration(statement)) continue;
    const clause = statement.exportClause;
    if (clause === undefined || !ts.isNamedExports(clause)) {
      throw new Error(
        `${file}: unsupported export declaration (expected a named-exports clause): "${statement.getText()}"`,
      );
    }
    for (const specifier of clause.elements) {
      (statement.isTypeOnly || specifier.isTypeOnly ? types : values).push(specifier.name.text);
    }
  }
  return { values: values.sort(), types: types.sort() };
}

/**
 * The specifiers of a module that still exist after type erasure. `import type` and
 * `export type` are gone; everything else — including `import { type A } from "…"`, whose
 * *statement* survives even though its binding does not — is a real load.
 */
function runtimeSpecifiers(file: string): string[] {
  const specifiers: string[] = [];
  for (const statement of parse(file).statements) {
    let moduleSpecifier: ts.Expression | undefined;
    if (ts.isImportDeclaration(statement)) {
      if (statement.importClause?.isTypeOnly === true) continue;
      moduleSpecifier = statement.moduleSpecifier;
    } else if (ts.isExportDeclaration(statement)) {
      if (statement.isTypeOnly) continue;
      moduleSpecifier = statement.moduleSpecifier;
    }
    if (moduleSpecifier !== undefined && ts.isStringLiteral(moduleSpecifier)) specifiers.push(moduleSpecifier.text);
  }
  return specifiers;
}

/**
 * Resolves a relative runtime specifier to the `.ts` source it compiles from, or `undefined`
 * for a non-source leaf (`.json`) that ends the walk without being parsed as one. Every
 * relative *module* specifier in this package is `.js`-suffixed (NodeNext-style); anything
 * else fails loudly here rather than as a confusing `ENOENT` several calls later.
 */
function specifierToSourceFile(fromFile: string, specifier: string): string | undefined {
  if (specifier.endsWith(".js")) return resolve(dirname(fromFile), specifier.replace(/\.js$/, ".ts"));
  if (specifier.endsWith(".json")) return undefined;
  throw new Error(`${fromFile}: unsupported relative specifier (expected a ".js" or ".json" extension): "${specifier}"`);
}

/** Every source file `authoring.ts` actually loads, transitively, as repository-root-relative paths. */
function runtimeModuleGraph(entry: string): string[] {
  const seen = new Set<string>();
  const pending = [entry];
  while (pending.length > 0) {
    const file = pending.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const specifier of runtimeSpecifiers(file)) {
      if (!specifier.startsWith(".")) continue;
      const sourceFile = specifierToSourceFile(file, specifier);
      if (sourceFile !== undefined) pending.push(sourceFile);
    }
  }
  return [...seen].map((file) => relative(SOURCE_ROOT, file).replaceAll("\\", "/")).sort();
}

describe("the author-time subpath is closed (W74.7)", () => {
  it("exports exactly the committed values — a name added or removed fails here", () => {
    expect(Object.keys(authoring).sort()).toEqual(AUTHORING_VALUE_EXPORTS);
  });

  it("exports exactly the committed types — a name added or removed fails here", () => {
    expect(declaredExports(AUTHORING_SOURCE).types).toEqual(AUTHORING_TYPE_EXPORTS);
  });

  it("parses the same value exports the runtime reports, so the type half is trustworthy", () => {
    expect(declaredExports(AUTHORING_SOURCE).values).toEqual(Object.keys(authoring).sort());
  });

  it("retains the shared adventure builder, which is not a published campaign", () => {
    expect(typeof authoring.buildAdventureCampaign).toBe("function");
    expect(typeof authoring.createAdventureSource).toBe("function");
  });

  it("names no published campaign builder, id constant or campaign id", () => {
    const surfaced = [...AUTHORING_VALUE_EXPORTS, ...AUTHORING_TYPE_EXPORTS].filter(namesPublishedNarrative);
    expect(surfaced).toEqual([]);
  });

  it("exports no string value that is a published campaign id", () => {
    const exported: readonly unknown[] = Object.values(authoring);
    const ids = exported.filter((value): value is string => typeof value === "string");
    expect(ids.filter(namesPublishedNarrative)).toEqual([]);
  });

  it("loads no published campaign module, transitively", () => {
    const graph = runtimeModuleGraph(AUTHORING_SOURCE);

    // Without this the walk could pass by reaching nothing at all. `campaigns/` is exactly
    // where a published campaign would appear, and the shared builder proves we get there.
    expect(graph).toContain("campaigns/adventure-builder.ts");

    const basenames = graph.map((file) => (file.split("/").pop() ?? "").replace(/\.ts$/, ""));
    expect(basenames.filter(namesPublishedNarrative)).toEqual([]);
  });
});

/**
 * The mirror claim on the runtime root (W74c). Adventures.Content owns the publication of
 * narrative campaigns; the engine keeps `bulgaria-bureaucracy` solely as frozen regression
 * evidence (W74a), which is why the frozen fixture is checked here too rather than carved out —
 * "kept as evidence" and "shipped to hosts" are exactly the two things this separates.
 */
describe("the runtime root publishes no narrative campaign (W74c)", () => {
  it("names no published campaign builder or id constant", () => {
    expect(Object.keys(root).filter(namesPublishedNarrative)).toEqual([]);
  });

  it("exports no string value that is a published campaign id", () => {
    const exported: readonly unknown[] = Object.values(root);
    const ids = exported.filter((value): value is string => typeof value === "string");
    expect(ids.filter(namesPublishedNarrative)).toEqual([]);
  });

  it("loads no published campaign module, transitively — the frozen fixture included", () => {
    const graph = runtimeModuleGraph(ROOT_SOURCE);

    // Same guard against a vacuous pass as the subpath's walk above: `campaigns/` is where a
    // published campaign would appear, and the world-graph MVP campaign — which is content the
    // engine legitimately still ships — proves the walk reaches that directory at all.
    expect(graph).toContain("campaigns/world-graph-mvp.ts");

    const basenames = graph.map((file) => (file.split("/").pop() ?? "").replace(/\.ts$/, ""));
    expect(basenames.filter(namesPublishedNarrative)).toEqual([]);
  });

  // W88.5 — the direction W74c's boundary check above does not cover: it enumerates the
  // subpath's author-time values, not which of them the root must *not* also carry.
  it("exports no simulation authoring value — the builder stays subpath-only", () => {
    expect(Object.keys(root)).not.toContain("buildSimulationCampaign");
    const rootSourceTypeNames = declaredExports(ROOT_SOURCE).types;
    for (const sourceTypeName of AUTHORING_TYPE_EXPORTS.filter((name) => name.endsWith("Source"))) {
      expect(rootSourceTypeNames).not.toContain(sourceTypeName);
    }
  });
});

describe("a capturing host compiles against the root alone; the runner stays on /authoring (S140)", () => {
  const CAPTURE_TYPES = ["ActionSubmission", "AdoptionSubmission", "ReplayFixture", "ResultSubmission", "SessionCheckpoint", "Submission"];
  const RECORD_TYPES = ["EmittedRecord", "EmittedRecordSink"];
  const RUNNER_VALUES = ["buildReplayOutcome", "compareCheckpoints", "createReplayContext", "findDivergence", "runReplayFixture"];
  const RUNNER_TYPES = [
    "ActionDecision",
    "AdoptionDecision",
    "CheckpointComparison",
    "Decision",
    "Outcome",
    "ReplayResult",
    "ReplayRunnerContext",
    "ReplayVerdict",
    "ResultDecision",
  ];

  it("S140.1 — the root exports the fixture, submission and record-sink types", () => {
    const rootTypes = declaredExports(ROOT_SOURCE).types;
    for (const name of [...CAPTURE_TYPES, ...RECORD_TYPES]) expect(rootTypes).toContain(name);
  });

  it("S140.2 — the root exports neither the runner nor its vocabulary", () => {
    const { values, types } = declaredExports(ROOT_SOURCE);
    for (const name of RUNNER_VALUES) {
      expect(Object.keys(root)).not.toContain(name);
      expect(values).not.toContain(name);
    }
    for (const name of RUNNER_TYPES) expect(types).not.toContain(name);
  });

  it("S140.3 — /authoring keeps every replay type and the runner", () => {
    for (const name of [...CAPTURE_TYPES, ...RUNNER_TYPES]) expect(AUTHORING_TYPE_EXPORTS).toContain(name);
    for (const name of RUNNER_VALUES) expect(AUTHORING_VALUE_EXPORTS).toContain(name);
  });
});

describe("published composition's wire types reach both surfaces (S141)", () => {
  const COMPOSITION_TYPES = ["PortableCampaignAttachment", "PortableStoryGraphInclude"];

  it("S141.10 — the root and /authoring each export both types, as types only", () => {
    const rootExports = declaredExports(ROOT_SOURCE);
    const authoringExports = declaredExports(AUTHORING_SOURCE);
    for (const name of COMPOSITION_TYPES) {
      expect(rootExports.types).toContain(name);
      expect(authoringExports.types).toContain(name);
      expect(rootExports.values).not.toContain(name);
      expect(authoringExports.values).not.toContain(name);
    }
  });

  it("S141.10 — /authoring's committed value list is unchanged by them", () => {
    expect(Object.keys(authoring).sort()).toEqual(AUTHORING_VALUE_EXPORTS);
    for (const name of COMPOSITION_TYPES) expect(AUTHORING_VALUE_EXPORTS).not.toContain(name);
  });
});

describe("the conformance subpath is closed (S201)", () => {
  it("exports exactly the persistence suite and its two result types", () => {
    expect(Object.keys(conformance).sort()).toEqual(["checkSessionPersistence"]);
    expect(declaredExports(CONFORMANCE_SOURCE).values).toEqual(["checkSessionPersistence"]);
    expect(declaredExports(CONFORMANCE_SOURCE).types).toEqual(["PersistenceCheck", "PersistenceCheckFailure"]);
  });

  it("is not reachable from the root or /authoring", () => {
    expect(Object.keys(root)).not.toContain("checkSessionPersistence");
    expect(Object.keys(authoring)).not.toContain("checkSessionPersistence");
    expect(declaredExports(ROOT_SOURCE).types).not.toContain("PersistenceCheck");
    expect(declaredExports(AUTHORING_SOURCE).types).not.toContain("PersistenceCheck");
  });
});
