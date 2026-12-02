import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";

import { checkCampaignReachability, reportHasFailures } from "./reachability.js";
import { buildTier3UnreachableEndingFixtureCampaign } from "../campaigns/tier3-unreachable-ending-fixture.js";
import { buildBulgariaBureaucracyCampaign } from "../campaigns/bulgaria-bureaucracy.js";
import { buildBulgariaStableLifeCampaign } from "../campaigns/bulgaria-stable-life.js";
import { buildValidatedContentRegistry } from "../core/validation/tiered.js";
import { storyGraphKind } from "../kinds/story-graph/kind.js";
import type { KindRegistry } from "../core/kernel/types.js";
import type { BuiltCampaign } from "../core/registry/types.js";
import type { StoryGraphCampaign } from "../kinds/story-graph/campaign.js";

const KINDS: KindRegistry = { "story-graph": storyGraphKind } as KindRegistry;

function built(make: () => { ok: boolean; value?: BuiltCampaign }): BuiltCampaign {
  const result = make();
  if (!result.ok || !result.value) throw new Error("campaign failed to build");
  return result.value;
}

/** A story-graph campaign whose content is `content`, wrapped the way the builder wraps it. */
function withContent(content: StoryGraphCampaign): BuiltCampaign {
  const base = built(buildTier3UnreachableEndingFixtureCampaign);
  return { ...base, campaign: { ...base.campaign, content } };
}

describe("checkCampaignReachability — the tier-3-unreachable-ending fixture", () => {
  it("passes Tier 1 and Tier 2 clean — only Tier 3 can tell victory apart from defeat (W73.2)", () => {
    const registry = buildValidatedContentRegistry([built(buildTier3UnreachableEndingFixtureCampaign)], KINDS);
    expect(registry.errors).toEqual([]);
    expect(registry.warnings).toEqual([]);
    expect(registry.ok).toBe(true);
  });

  it("S165.4 — names the one unreachable ending and reportHasFailures is true", () => {
    const report = checkCampaignReachability(built(buildTier3UnreachableEndingFixtureCampaign));

    expect(report.bounded).toBe(false);
    expect(report.endings).toEqual(
      expect.arrayContaining([
        { endingId: "victory", nodeId: "victory", status: "unreachable" },
        { endingId: "defeat", nodeId: "defeat", status: "reachable" },
      ]),
    );
    expect(report.endings).toHaveLength(2);
    expect(reportHasFailures(report)).toBe(true);
  });

  it("S165.4 — reports the unsatisfiable choice requirement by node id and choice id", () => {
    const report = checkCampaignReachability(built(buildTier3UnreachableEndingFixtureCampaign));

    expect(report.choiceRequirements).toEqual([{ nodeId: "start", choiceId: "overpower", status: "unsatisfiable" }]);
  });

  it("S165.4 — checking one campaign twice gives deep-equal reports in the same order", () => {
    const campaign = built(buildTier3UnreachableEndingFixtureCampaign);
    const first = checkCampaignReachability(campaign);
    const second = checkCampaignReachability(campaign);

    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});

describe("checkCampaignReachability — a committed real campaign (W73.1)", () => {
  it("reports every ending of bulgaria-bureaucracy reachable, and does not fail", () => {
    const report = checkCampaignReachability(built(buildBulgariaBureaucracyCampaign));

    expect(report.bounded).toBe(false);
    expect(report.endings.length).toBeGreaterThan(0);
    for (const ending of report.endings) expect(ending.status).toBe("reachable");
    for (const choice of report.choiceRequirements) expect(choice.status).toBe("satisfiable");
    expect(reportHasFailures(report)).toBe(false);
  });
});

describe("checkCampaignReachability — bounded search honesty (W73.5)", () => {
  // A single infinite auto-loop with no exit: the only ending is topologically connected but
  // never entered because the loop never breaks. The turn-depth cap must stop this path rather
  // than spin forever, and the ending must come back "unknown" — the search never reached it,
  // so it must not be reported as proven unreachable.
  const loop: StoryGraphCampaign = {
    descriptionKey: "x",
    variables: {},
    startNodeId: "loop",
    nodes: {
      loop: { id: "loop", kind: "auto", textKey: "x", goto: "loop" },
      never: { id: "never", kind: "ending", textKey: "x", endingId: "never" },
    },
    achievements: [],
  };

  it("S165.4 — a capped search reports bounded, its verdicts unknown, and no failure", () => {
    const report = checkCampaignReachability(withContent(loop));

    expect(report.bounded).toBe(true);
    expect(report.endings).toEqual([{ endingId: "never", nodeId: "never", status: "unknown" }]);
    expect(reportHasFailures(report)).toBe(false);
  });
});

describe("checkCampaignReachability — another kind (S165.4)", () => {
  it("throws an Error whose message starts `checkCampaignReachability:` and names the kindId", () => {
    const simulation = built(buildBulgariaStableLifeCampaign);

    let thrown: unknown;
    try {
      checkCampaignReachability(simulation);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(Error);
    const message = (thrown as Error).message;
    expect(message.startsWith("checkCampaignReachability:")).toBe(true);
    expect(message).toContain(simulation.campaign.kindId);
    expect(simulation.campaign.kindId).toBe("simulation");
  });
});

describe("the reachability module stays out of the registry build (S165.5)", () => {
  const SOURCE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

  /** Specifiers that survive type erasure: everything except `import type` / `export type`. */
  function runtimeSpecifiers(file: string): string[] {
    const sourceFile = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
    const specifiers: string[] = [];
    for (const statement of sourceFile.statements) {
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

  function runtimeModuleGraph(entry: string): string[] {
    const seen = new Set<string>();
    const pending = [entry];
    while (pending.length > 0) {
      const file = pending.pop() as string;
      if (seen.has(file)) continue;
      seen.add(file);
      for (const specifier of runtimeSpecifiers(file)) {
        if (!specifier.startsWith(".") || specifier.endsWith(".json")) continue;
        if (!specifier.endsWith(".js")) throw new Error(`${file}: unsupported relative specifier "${specifier}"`);
        pending.push(resolve(dirname(file), specifier.replace(/\.js$/, ".ts")));
      }
    }
    return [...seen].map((file) => relative(SOURCE_ROOT, file).replaceAll("\\", "/")).sort();
  }

  it("no module buildValidatedContentRegistry imports, transitively, imports reachability.ts", () => {
    const graph = runtimeModuleGraph(resolve(SOURCE_ROOT, "core/validation/tiered.ts"));

    expect(graph).toContain("core/validation/tiered.ts");
    expect(graph.length).toBeGreaterThan(1);
    expect(graph).not.toContain("authoring/reachability.ts");
  });

  it("the walk can see reachability.ts when it is loaded — it starts from authoring.ts", () => {
    const graph = runtimeModuleGraph(resolve(SOURCE_ROOT, "authoring.ts"));

    expect(graph).toContain("authoring/reachability.ts");
  });
});
