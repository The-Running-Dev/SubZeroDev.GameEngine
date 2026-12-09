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
import { buildHollowMoonCampaign } from "../campaigns/hollow-moon.js";
import { createEngine } from "../core/kernel/engine.js";
import type { Engine, GameState, KindContext, KindRegistry } from "../core/kernel/types.js";
import type { BuiltCampaign, ContentRegistry } from "../core/registry/types.js";
import type { LocKey } from "../core/localization/types.js";
import type { IntBound } from "../kinds/story-graph/params.js";
import type { StoryGraphKindState } from "../kinds/story-graph/state.js";
import { storyGraphContent, type StoryGraphCampaign } from "../kinds/story-graph/campaign.js";
import { SETTLE_STEPS, initialState, settle } from "../kinds/story-graph/settle.js";
import { enter } from "../kinds/story-graph/state.js";
import type { RngHandle } from "../core/determinism/types.js";
import type { ResolutionEmitter } from "../core/observability/types.js";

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

describe("checkCampaignReachability — the settle cap matches real play (S165.2)", () => {
  /** `autos` pass-through nodes in a row, then one ending. */
  function autoChain(autos: number): BuiltCampaign {
    const nodes: StoryGraphCampaign["nodes"] = {
      end: { id: "end", kind: "ending", textKey: "x", endingId: "end" },
    };
    for (let i = 0; i < autos; i++) {
      nodes[`a${i}`] = { id: `a${i}`, kind: "auto", textKey: "x", goto: i + 1 < autos ? `a${i + 1}` : "end" };
    }
    return withContent({ descriptionKey: "x", variables: {}, startNodeId: "a0", nodes, achievements: [] });
  }

  function play(campaign: BuiltCampaign): string {
    const content = storyGraphContent(campaign.campaign.content);
    const seeded = enter({ currentNodeId: "a0", variables: {}, turn: 0, visitedCounts: {}, unlockedAchievements: [] }, "a0");
    const rng = { weightedPick: () => { throw new Error("no random node here"); } } as unknown as RngHandle;
    const emit = { emit: () => {} } as unknown as ResolutionEmitter;
    return settle(content.nodes, content.variables, seeded, rng, emit).status;
  }

  it("credits the longest chain real play settles", () => {
    const campaign = autoChain(SETTLE_STEPS - 1);

    expect(play(campaign)).toBe("ended");
    const report = checkCampaignReachability(campaign);
    expect(report.bounded).toBe(false);
    expect(report.endings).toEqual([{ endingId: "end", nodeId: "end", status: "reachable" }]);
  });

  it("does not credit a chain one longer, which throws in real play", () => {
    const campaign = autoChain(SETTLE_STEPS);

    expect(() => play(campaign)).toThrow(`SETTLE_STEPS (${SETTLE_STEPS}) exceeded`);
    const report = checkCampaignReachability(campaign);
    expect(report.bounded).toBe(true);
    expect(report.endings).toEqual([{ endingId: "end", nodeId: "end", status: "unknown" }]);
  });
});

describe("checkCampaignReachability — achievements are evaluated where the engine does (#682)", () => {
  // `arrived` holds from the moment `start` is entered, but `initialState` settles without
  // evaluating achievements: real play first offers `start`'s choices with nothing unlocked.
  function gatedAtStart(loopBack: boolean): BuiltCampaign {
    return withContent({
      descriptionKey: "x",
      variables: {},
      startNodeId: "start",
      nodes: {
        start: {
          id: "start",
          kind: "choice",
          textKey: "x",
          choices: [
            { id: "gated", labelKey: "x", requirements: { field: "achieved.arrived", operator: "equals", value: true }, goto: "won" },
            { id: "leave", labelKey: "x", goto: loopBack ? "start" : "lost" },
          ],
        },
        won: { id: "won", kind: "ending", textKey: "x", endingId: "won" },
        lost: { id: "lost", kind: "ending", textKey: "x", endingId: "lost" },
      },
      achievements: [
        { id: "arrived", nameKey: "x", descriptionKey: "x", hidden: false, condition: { field: "visited.start", operator: "greater_or_equal", value: 1 } },
      ],
    });
  }

  it("real play reaches the start node with no achievement unlocked", () => {
    const campaign = gatedAtStart(false);
    const rng = { weightedPick: () => { throw new Error("no random node here"); } } as unknown as RngHandle;
    const emit = { emit: () => {} } as unknown as ResolutionEmitter;
    const started = initialState(campaign.campaign, { rng, emit } as unknown as KindContext);

    expect(started.state.currentNodeId).toBe("start");
    expect(started.state.unlockedAchievements).toEqual([]);
  });

  it("a choice gated on an achievement at the start node is unsatisfiable when nothing leads back", () => {
    const report = checkCampaignReachability(gatedAtStart(false));

    expect(report.bounded).toBe(false);
    expect(report.choiceRequirements).toEqual([{ nodeId: "start", choiceId: "gated", status: "unsatisfiable" }]);
    expect(report.endings).toEqual(
      expect.arrayContaining([
        { endingId: "won", nodeId: "won", status: "unreachable" },
        { endingId: "lost", nodeId: "lost", status: "reachable" },
      ]),
    );
  });

  it("the same choice is satisfiable once a choice returns to it, as after advance's settle", () => {
    const report = checkCampaignReachability(gatedAtStart(true));

    expect(report.choiceRequirements).toEqual([{ nodeId: "start", choiceId: "gated", status: "satisfiable" }]);
    expect(report.endings).toEqual(expect.arrayContaining([{ endingId: "won", nodeId: "won", status: "reachable" }]));
  });
});

describe("checkCampaignReachability — a campaign with includes (#682)", () => {
  const moduleContent: StoryGraphCampaign = {
    descriptionKey: "errand.desc",
    variables: {},
    startNodeId: "go",
    nodes: {
      go: { id: "go", kind: "choice", textKey: "errand.go", choices: [{ id: "finish", labelKey: "errand.finish", goto: "done" }] },
      done: { id: "done", kind: "ending", textKey: "errand.done", endingId: "done" },
    },
    achievements: [],
    module: { inputs: [], outputs: [] },
  };
  const hostContent: StoryGraphCampaign = {
    descriptionKey: "town.desc",
    variables: {},
    startNodeId: "square",
    nodes: {
      square: {
        id: "square",
        kind: "choice",
        textKey: "town.square",
        choices: [
          { id: "run", labelKey: "town.run", goto: "errand" },
          { id: "stay", labelKey: "town.stay", goto: "home" },
        ],
      },
      home: { id: "home", kind: "ending", textKey: "town.home", endingId: "home" },
    },
    achievements: [],
  };
  const moduleCampaign: BuiltCampaign = {
    campaign: { id: "errand", kindId: "story-graph", version: "1.0.0", titleKey: "errand.title", content: moduleContent },
    strings: new Map([
      ["errand.title", "Errand"],
      ["errand.desc", "An errand."],
      ["errand.go", "Off you go."],
      ["errand.finish", "Finish"],
      ["errand.done", "Done."],
    ]),
  };
  const hostCampaign: BuiltCampaign = {
    campaign: {
      id: "town",
      kindId: "story-graph",
      version: "1.0.0",
      titleKey: "town.title",
      content: hostContent,
      includes: [{ alias: "errand", ref: { id: "errand", version: "1.0.0" }, binding: { exits: { done: "home" } } }],
    },
    strings: new Map([
      ["town.title", "Town"],
      ["town.desc", "A town."],
      ["town.square", "The square."],
      ["town.run", "Run the errand"],
      ["town.stay", "Stay"],
      ["town.home", "Home."],
    ]),
  };

  it("throws a named error for the uncomposed campaign, naming it and the node it cannot find", () => {
    let thrown: unknown;
    try {
      checkCampaignReachability(hostCampaign);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(Error);
    const message = (thrown as Error).message;
    expect(message.startsWith("checkCampaignReachability:")).toBe(true);
    expect(message).toContain('"town"');
    expect(message).toContain('"errand"');
    expect(message).toContain("includes");
  });

  it("checks the composed campaign a validated registry holds, includes kept as provenance", () => {
    const registry = buildValidatedContentRegistry([hostCampaign, moduleCampaign], KINDS);
    expect(registry.errors).toEqual([]);
    const composed = registry.value!.campaigns.get("town")!;
    expect(composed.includes).toHaveLength(1);

    const report = checkCampaignReachability({ campaign: composed, strings: hostCampaign.strings });
    expect(report.bounded).toBe(false);
    expect(report.endings).toEqual([{ endingId: "home", nodeId: "home", status: "reachable" }]);
  });
});

describe("checkCampaignReachability — the explored-states cap (#682)", () => {
  // Three counters, each bumped by its own choice, at one choice node: the distinct states
  // within 200 turns far exceed 50,000, so the cap — not the turn depth — stops the search.
  const fanOut: StoryGraphCampaign = {
    descriptionKey: "x",
    variables: {
      a: { type: "int", initial: 0, min: 0, max: 1000 },
      b: { type: "int", initial: 0, min: 0, max: 1000 },
      c: { type: "int", initial: 0, min: 0, max: 1000 },
    },
    startNodeId: "hub",
    nodes: {
      hub: {
        id: "hub",
        kind: "choice",
        textKey: "x",
        choices: (["a", "b", "c"] as const).map((v) => ({ id: v, labelKey: "x", effects: [{ op: "increment" as const, var: v, by: 1 }], goto: "hub" })),
      },
    },
    achievements: [],
  };

  it("never counts more than 50,000 states, and stops at the cap", () => {
    const report = checkCampaignReachability(withContent(fanOut));

    expect(report.bounded).toBe(true);
    expect(report.exploredStates).toBe(50_000);
  });
});

/** An engine over `content` alone — the runtime the checker's verdicts are held against. */
function engineOver(content: StoryGraphCampaign): Engine {
  const strings = new Map<LocKey, string>([["x", "x"]]);
  const registry: ContentRegistry = {
    campaigns: new Map([["probe", { id: "probe", kindId: "story-graph", version: "1", titleKey: "x", content }]]),
    strings,
    provenance: new Map([["probe", { strings, attachments: [] }]]),
  };
  return createEngine({ kinds: KINDS, registry, ids: { newGameId: () => "probe-game", newSeed: () => "probe-seed" } });
}

function startedOver(engine: Engine): GameState {
  const created = engine.createGame({ campaignId: "probe", seed: "1" });
  if (!created.ok || !created.value) throw new Error(`expected a game — ${JSON.stringify(created.errors)}`);
  return created.value;
}

const endingOf = (state: GameState): string | undefined => (state.kindState as StoryGraphKindState).endingId;

/** `start` offers one choice whose bounded parameter `n` is written into `n`; `gate` sends
 *  every `n` at or above `need` to `won` and the rest to `lost`. */
function intParamGate(min: IntBound, max: IntBound, need: number, extra: Partial<StoryGraphCampaign> = {}): StoryGraphCampaign {
  return {
    descriptionKey: "x",
    variables: { n: { type: "int", initial: 0, min: 0, max: 2_000_000 }, lo: { type: "int", initial: 5, visible: true, labelKey: "x" }, cap: { type: "int", initial: 2, visible: true, labelKey: "x" } },
    startNodeId: "start",
    nodes: {
      start: {
        id: "start",
        kind: "choice",
        textKey: "x",
        choices: [{ id: "pick", labelKey: "x", params: { n: { type: "int", min, max } }, effects: [{ op: "set_param", var: "n", param: "n" }], goto: "gate" }],
      },
      gate: {
        id: "gate",
        kind: "branch",
        textKey: "x",
        branches: [{ when: { field: "var.n", operator: "greater_or_equal", value: need }, goto: "won" }],
        otherwise: { goto: "lost" },
      },
      won: { id: "won", kind: "ending", textKey: "x", endingId: "won" },
      lost: { id: "lost", kind: "ending", textKey: "x", endingId: "lost" },
    },
    achievements: [],
    ...extra,
  };
}

describe("checkCampaignReachability — a choice's declared parameters (GE-01)", () => {
  const confirmChoice: StoryGraphCampaign = {
    descriptionKey: "x",
    variables: { picked: { type: "bool", initial: false } },
    startNodeId: "start",
    nodes: {
      start: {
        id: "start",
        kind: "choice",
        textKey: "x",
        choices: [{ id: "pick", labelKey: "x", params: { confirm: { type: "bool" } }, effects: [{ op: "set_param", var: "picked", param: "confirm" }], goto: "done" }],
      },
      done: { id: "done", kind: "ending", textKey: "x", endingId: "done" },
    },
    achievements: [],
  };

  it("a choice that writes its bool parameter is searched, not thrown on, and its ending is reachable", () => {
    const report = checkCampaignReachability(withContent(confirmChoice));

    expect(report.bounded).toBe(false);
    expect(report.endings).toEqual([{ endingId: "done", nodeId: "done", status: "reachable" }]);
  });

  it("real play reaches the same ending with { confirm: true }", () => {
    const engine = engineOver(confirmChoice);
    const result = engine.submitAction(startedOver(engine), "pick", { confirm: true });

    expect(result.ok).toBe(true);
    expect(endingOf(result.value!)).toBe("done");
  });

  it("every bool value is tried: a gate on the parameter's value reaches both arms", () => {
    const gated: StoryGraphCampaign = {
      ...confirmChoice,
      nodes: {
        ...confirmChoice.nodes,
        start: {
          id: "start",
          kind: "choice",
          textKey: "x",
          choices: [{ id: "pick", labelKey: "x", params: { confirm: { type: "bool" } }, effects: [{ op: "set_param", var: "picked", param: "confirm" }], goto: "gate" }],
        },
        gate: { id: "gate", kind: "branch", textKey: "x", branches: [{ when: { field: "var.picked", operator: "equals", value: true }, goto: "done" }], otherwise: { goto: "lost" } },
        lost: { id: "lost", kind: "ending", textKey: "x", endingId: "lost" },
      },
    };
    const report = checkCampaignReachability(withContent(gated));

    expect(report.bounded).toBe(false);
    expect(report.endings).toEqual(
      expect.arrayContaining([
        { endingId: "done", nodeId: "done", status: "reachable" },
        { endingId: "lost", nodeId: "lost", status: "reachable" },
      ]),
    );
  });

  it("an enum parameter tries its declared values only: a value it does not declare stays unreachable", () => {
    const colours: StoryGraphCampaign = {
      descriptionKey: "x",
      variables: { colour: { type: "enum", values: ["red", "blue", "green"], initial: "red" } },
      startNodeId: "start",
      nodes: {
        start: {
          id: "start",
          kind: "choice",
          textKey: "x",
          choices: [{ id: "paint", labelKey: "x", params: { c: { type: "enum", values: ["red", "blue"] } }, effects: [{ op: "set_param", var: "colour", param: "c" }], goto: "gate" }],
        },
        gate: {
          id: "gate",
          kind: "branch",
          textKey: "x",
          branches: [
            { when: { field: "var.colour", operator: "equals", value: "green" }, goto: "green" },
            { when: { field: "var.colour", operator: "equals", value: "blue" }, goto: "blue" },
          ],
          otherwise: { goto: "red" },
        },
        red: { id: "red", kind: "ending", textKey: "x", endingId: "red" },
        blue: { id: "blue", kind: "ending", textKey: "x", endingId: "blue" },
        green: { id: "green", kind: "ending", textKey: "x", endingId: "green" },
      },
      achievements: [],
    };
    const report = checkCampaignReachability(withContent(colours));

    expect(report.bounded).toBe(false);
    expect(report.endings).toEqual([
      { endingId: "red", nodeId: "red", status: "reachable" },
      { endingId: "blue", nodeId: "blue", status: "reachable" },
      { endingId: "green", nodeId: "green", status: "unreachable" },
    ]);
  });

  it("an int parameter tries every value in its bounds: the top of the range reaches, past it does not", () => {
    expect(checkCampaignReachability(withContent(intParamGate(0, 3, 3))).endings).toEqual(
      expect.arrayContaining([{ endingId: "won", nodeId: "won", status: "reachable" }]),
    );
    const impossible = checkCampaignReachability(withContent(intParamGate(0, 3, 4)));
    expect(impossible.bounded).toBe(false);
    expect(impossible.endings).toEqual(expect.arrayContaining([{ endingId: "won", nodeId: "won", status: "unreachable" }]));
  });

  it("a variable-backed bound is read from the state the choice is taken in", () => {
    const fixed = checkCampaignReachability(withContent(intParamGate(0, { var: "cap" }, 3)));
    expect(fixed.bounded).toBe(false);
    expect(fixed.endings).toEqual(expect.arrayContaining([{ endingId: "won", nodeId: "won", status: "unreachable" }]));

    // A second choice raises `cap` to 3 and comes back: the bound moves with its variable. The
    // loop revisits `start` without end, so the turn cap bounds the search; the hit stands.
    const base = intParamGate(0, { var: "cap" }, 3);
    const start = base.nodes["start"];
    if (start?.kind !== "choice") throw new Error("fixture");
    const raised = checkCampaignReachability(
      withContent({
        ...base,
        nodes: { ...base.nodes, start: { ...start, choices: [...start.choices, { id: "raise", labelKey: "x", effects: [{ op: "set", var: "cap", value: 3 }], goto: "start" }] } },
      }),
    );
    expect(raised.endings).toEqual(expect.arrayContaining([{ endingId: "won", nodeId: "won", status: "reachable" }]));
  });

  it("an impossible bound — min above max — offers no value, so nothing past the choice is reachable", () => {
    const report = checkCampaignReachability(withContent(intParamGate({ var: "lo" }, 3, 0)));

    expect(report.bounded).toBe(false);
    expect(report.endings).toEqual([
      { endingId: "won", nodeId: "won", status: "unreachable" },
      { endingId: "lost", nodeId: "lost", status: "unreachable" },
    ]);

    const engine = engineOver(intParamGate({ var: "lo" }, 3, 0));
    for (const n of [3, 4, 5]) expect(engine.submitAction(startedOver(engine), "pick", { n }).errors[0]?.code).toBe("invalid_param");
  });

  it("a parameter no effect reads is not enumerated: a huge unread domain costs one successor", () => {
    const base = intParamGate(0, 3, 3);
    const start = base.nodes["start"];
    if (start?.kind !== "choice") throw new Error("fixture");
    const pick = start.choices[0]!;
    const report = checkCampaignReachability(
      withContent({
        ...base,
        nodes: { ...base.nodes, start: { ...start, choices: [{ ...pick, params: { ...pick.params, note: { type: "int", min: 0, max: 1_000_000 } } }] } },
      }),
    );

    expect(report.bounded).toBe(false);
    expect(report.endings).toEqual(expect.arrayContaining([{ endingId: "won", nodeId: "won", status: "reachable" }]));
    expect(report.exploredStates).toBeLessThan(20);
  });

  it("a domain too large to enumerate is cut before the queue grows: bounded, and what it never tried is unknown", () => {
    const report = checkCampaignReachability(withContent(intParamGate(0, 1_000_000, 999_999)));

    expect(report.bounded).toBe(true);
    expect(report.endings).toEqual([
      { endingId: "won", nodeId: "won", status: "unknown" },
      { endingId: "lost", nodeId: "lost", status: "reachable" },
    ]);
    // A million values, but the explored-states cap is never reached: the cut came first.
    expect(report.exploredStates).toBeLessThan(5_000);
  });

  it("a large domain still proves what its enumerated prefix reaches", () => {
    const report = checkCampaignReachability(withContent(intParamGate(0, 1_000_000, 3)));

    expect(report.bounded).toBe(true);
    expect(report.endings).toEqual([
      { endingId: "won", nodeId: "won", status: "reachable" },
      { endingId: "lost", nodeId: "lost", status: "reachable" },
    ]);
  });
});

describe("checkCampaignReachability — results a host reports (GE-02)", () => {
  // `start` waits on `completion`; only the host's report reaches `done`. The player's own
  // choice leads to `left`.
  function awaiting(extra: { goto?: string; nodes?: StoryGraphCampaign["nodes"]; achievements?: StoryGraphCampaign["achievements"] } = {}): StoryGraphCampaign {
    return {
      descriptionKey: "x",
      variables: { picked: { type: "bool", initial: false } },
      startNodeId: "start",
      nodes: {
        start: {
          id: "start",
          kind: "choice",
          textKey: "x",
          awaits: {
            result: "completion",
            values: { confirm: { type: "bool" } },
            effects: [{ op: "set_param", var: "picked", param: "confirm" }],
            goto: extra.goto ?? "done",
          },
          choices: [{ id: "wander", labelKey: "x", goto: "left" }],
        },
        done: { id: "done", kind: "ending", textKey: "x", endingId: "done" },
        left: { id: "left", kind: "ending", textKey: "x", endingId: "left" },
        ...extra.nodes,
      },
      achievements: extra.achievements ?? [],
    };
  }

  it("an ending only a reported result leads to is reachable, not unreachable with bounded false", () => {
    const report = checkCampaignReachability(withContent(awaiting()));

    expect(report.bounded).toBe(false);
    expect(report.endings).toEqual([
      { endingId: "done", nodeId: "done", status: "reachable" },
      { endingId: "left", nodeId: "left", status: "reachable" },
    ]);
  });

  it("real play reaches the same ending through pendingResult then reportResult", () => {
    const engine = engineOver(awaiting());
    const state = startedOver(engine);
    const pending = engine.pendingResult(state);
    expect(pending).toEqual({ resultId: "completion", ticket: 1, values: { confirm: { type: "bool" } } });

    const reported = engine.reportResult(state, { resultId: "completion", ticket: pending!.ticket, values: { confirm: true } });
    expect(reported.ok).toBe(true);
    expect(endingOf(reported.value!)).toBe("done");
  });

  it("a result's values are enumerated like a choice's parameters: every arm a value reaches, none it cannot", () => {
    const report = checkCampaignReachability(
      withContent(
        awaiting({
          goto: "gate",
          nodes: {
            gate: { id: "gate", kind: "branch", textKey: "x", branches: [{ when: { field: "var.picked", operator: "equals", value: true }, goto: "done" }], otherwise: { goto: "declined" } },
            declined: { id: "declined", kind: "ending", textKey: "x", endingId: "declined" },
          },
        }),
      ),
    );
    expect(report.bounded).toBe(false);
    expect(report.endings).toEqual(
      expect.arrayContaining([
        { endingId: "done", nodeId: "done", status: "reachable" },
        { endingId: "declined", nodeId: "declined", status: "reachable" },
      ]),
    );

    const narrow = awaiting({
      goto: "gate",
      nodes: { gate: { id: "gate", kind: "branch", textKey: "x", branches: [{ when: { field: "var.score", operator: "greater_or_equal", value: 3 }, goto: "done" }], otherwise: { goto: "left" } } },
    });
    const start = narrow.nodes["start"];
    if (start?.kind !== "choice" || start.awaits === undefined) throw new Error("fixture");
    narrow.variables = { score: { type: "int", initial: 0, min: 0, max: 10 } };
    narrow.nodes["start"] = { ...start, awaits: { ...start.awaits, values: { s: { type: "int", min: 0, max: 2 } }, effects: [{ op: "set_param", var: "score", param: "s" }] } };
    const impossible = checkCampaignReachability(withContent(narrow));
    expect(impossible.bounded).toBe(false);
    expect(impossible.endings).toEqual(expect.arrayContaining([{ endingId: "done", nodeId: "done", status: "unreachable" }]));
  });

  it("achievements are evaluated after a result's settle, as acceptResult does", () => {
    const campaign = awaiting({
      goto: "hub",
      nodes: {
        hub: {
          id: "hub",
          kind: "choice",
          textKey: "x",
          choices: [
            { id: "claim", labelKey: "x", requirements: { field: "achieved.confirmed", operator: "equals", value: true }, goto: "done" },
            { id: "quit", labelKey: "x", goto: "left" },
          ],
        },
      },
      achievements: [{ id: "confirmed", nameKey: "x", descriptionKey: "x", hidden: false, condition: { field: "var.picked", operator: "equals", value: true } }],
    });
    const report = checkCampaignReachability(withContent(campaign));

    expect(report.bounded).toBe(false);
    expect(report.choiceRequirements).toEqual([{ nodeId: "hub", choiceId: "claim", status: "satisfiable" }]);
    expect(report.endings).toEqual(expect.arrayContaining([{ endingId: "done", nodeId: "done", status: "reachable" }]));

    const engine = engineOver(campaign);
    const state = startedOver(engine);
    const reported = engine.reportResult(state, { resultId: "completion", ticket: 1, values: { confirm: true } }).value!;
    expect(reported.kindState).toMatchObject({ currentNodeId: "hub", unlockedAchievements: ["confirmed"] });
    expect(endingOf(engine.submitAction(reported, "claim").value!)).toBe("done");
  });
});

describe("checkCampaignReachability — the packaged Hollow Moon campaign (GE-01, GE-02)", () => {
  // Its start node awaits an imported journey whose values no search can enumerate, and the
  // waves report any health up to the maximum: the search is bounded, so what it did not reach
  // stays unknown. S189: the King's fall lies some sixty steps past the start, beyond the
  // 50,000-state cap, so it is `unknown` here — the S177 journey transcript, replayed through
  // the session layer in S181.10, is what proves it reachable.
  it("does not throw, proves fallen reachable, and leaves the King's fall to the journey transcript", { timeout: 120_000 }, () => {
    const report = checkCampaignReachability(built(buildHollowMoonCampaign));

    expect(report.bounded).toBe(true);
    expect(report.endings).toEqual([
      { endingId: "fallen", nodeId: "fallen", status: "reachable" },
      { endingId: "king-fallen", nodeId: "king-fallen", status: "unknown" },
    ]);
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
