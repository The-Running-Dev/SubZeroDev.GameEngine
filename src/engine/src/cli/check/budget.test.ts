/** S205: one work budget covers the search of a request (04 §13.5). */

import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { searchWithBudget } from "../../authoring/reachability.js";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import { shippedKinds } from "../kinds.js";
import { checkDocuments } from "./checker.js";
import { storyDocument } from "./documents.test-support.js";
import { checkCampaignFiles } from "./files.js";
import { buildCheckReport } from "./report.js";

const PACKAGE_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const checked = (...ids: string[]) => checkDocuments(ids.map((id) => ({ input: `${id}.json`, document: storyDocument(id) })), shippedKinds());

/** Units `a`'s own search takes: its first state, the one transition and the ending's state. */
const ONE_CAMPAIGN = 3;

interface Node {
  id: string;
  kind: string;
  textKey: string;
  [field: string]: unknown;
}

/** `storyDocument("a")` with its content's variables and start node replaced. */
function search(start: Record<string, unknown>, units: number, variables: Record<string, unknown> = {}) {
  const document = storyDocument("a") as { campaign: { content: { variables: Record<string, unknown>; nodes: Record<string, Node> } } };
  document.campaign.content.variables = variables;
  Object.assign(document.campaign.content.nodes.start!, start);
  const result = checkDocuments([{ input: "a.json", document }], shippedKinds());
  expect(result.errors).toEqual([]);
  const built = result.campaigns[0]!.built;
  const budget = { remaining: units };
  const report = searchWithBudget({ campaign: buildValidatedContentRegistry([built], shippedKinds()).value!.campaigns.get("a")!, strings: built.strings }, budget);
  return { report, spent: units - budget.remaining };
}

describe("S205 — a check's search always stops", () => {
  it("S205.1 charges one unit per state taken and per transition attempted, and stops at the first it cannot pay", () => {
    expect(search({}, ONE_CAMPAIGN)).toMatchObject({ spent: 3, report: { bounded: false } });
    expect(search({}, ONE_CAMPAIGN - 1).report).toMatchObject({ bounded: true, endings: [{ status: "unknown" }] });
  });

  it("S205.1 charges condition nodes, declared parameters, assignments and consequences", () => {
    const choices = [
      {
        id: "go",
        labelKey: "a.go",
        requirements: { all: [{ not: { field: "var.n", operator: "equals", value: 9 } }] },
        params: { n: { type: "int", min: 1, max: 2 } },
        effects: [{ op: "set_param", var: "n", param: "n" }],
        goto: "end",
      },
    ];
    // state 1, condition nodes 3, declaration 1, assignments 2, transitions 2 × (1 + 1), two ending states.
    const { spent, report } = search({ choices }, 100, { n: { type: "int", initial: 0 } });
    expect(report).toMatchObject({ bounded: false, choiceRequirements: [{ status: "satisfiable" }] });
    expect(spent).toBe(13);
  });

  it("S205.2 spends the budget on choices that are all hidden or unsatisfiable", () => {
    const never = { field: "turn", operator: "greater_than", value: 1000 };
    const choices = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, labelKey: "a.go", [i % 2 === 0 ? "showWhen" : "requirements"]: never, goto: "end" }));
    expect(search({ choices }, 1000).spent).toBe(21);
    expect(search({ choices }, 10).report).toMatchObject({ bounded: true, endings: [{ status: "unknown" }] });
  });

  it("S205.3 leaves the campaign that runs out, and every later one, bounded and unproven", () => {
    const report = buildCheckReport(checked("c", "a", "b"), ONE_CAMPAIGN + 1);
    expect(report).toMatchObject({ ok: true, complete: false });
    const [a, b, c] = report.campaigns.map(({ campaignId, reachability }) => ({ campaignId, ...reachability! }));
    expect(a).toMatchObject({ campaignId: "a", bounded: false, endings: [{ status: "reachable" }] });
    for (const later of [b!, c!]) {
      expect(later).toMatchObject({ bounded: true, endings: [{ status: "unknown" }], choiceRequirements: [] });
    }
    expect(c!.exploredStates).toBe(0);
  });

  it("S205.4 gives byte-identical reports for the same files", () => {
    const run = () => JSON.stringify(buildCheckReport(checked("b", "a"), ONE_CAMPAIGN + 1));
    expect(run()).toBe(run());
  });

  it("S205.6 leaves Hollow Moon's verdicts as the library's caps leave them", () => {
    const hollowMoon = checkCampaignFiles(["campaigns/hollow-moon.campaign.json"], PACKAGE_ROOT, shippedKinds());
    const unbudgeted = buildCheckReport(hollowMoon, Number.POSITIVE_INFINITY);
    expect(buildCheckReport(hollowMoon)).toEqual(unbudgeted);
  }, 180_000);
});
