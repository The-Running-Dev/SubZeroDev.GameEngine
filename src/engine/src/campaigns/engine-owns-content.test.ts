/**
 * The engine owns the content it was built with (`20-contract.md` 04 §4, S147).
 *
 * `createEngine` plays its default epoch from a copy of `host.registry`, made the way
 * `ContentArchive.publish` stores an epoch: campaign data structurally cloned and deep-frozen,
 * `migrateState` kept by reference, and every map refusing mutation. Before S147 the engine
 * copied only the campaign map, so the campaign objects, their nested content and the strings
 * map were the host's own — a write to any of them after construction reached every running
 * session, unvalidated.
 *
 * Each S147.2 case mutates the host's registry after construction and compares the subject
 * engine's next `scene`, `availableActions` and `submitAction` against a control engine built
 * from an untouched copy of the same campaign. The mutations are chosen to be observable: with
 * the copy removed, 8 of the 12 cases fail (S147.7). Four cannot, and stay here as guards:
 * the three map deletions, which the shallow campaign-map copy C23 made already held, and the
 * world-graph strings write, because that kind's `scene`, `availableActions` and `submitAction`
 * read no campaign string and the response-alias scope is fixed at construction.
 */

import { describe, expect, it } from "vitest";
import { createEngine } from "../core/kernel/engine.js";
import { createCountingIds } from "../core/determinism/counting-ids.js";
import { nullEmitter } from "../core/observability/emitter.js";
import { buildValidatedContentRegistry } from "../core/validation/tiered.js";
import type { ActionParams, Engine, GameState, KindRegistry } from "../core/kernel/types.js";
import type { BuiltCampaign, Campaign, ContentRegistry } from "../core/registry/types.js";
import type { CommandResult } from "../core/kernel/reasons.js";
import type { LocKey } from "../core/localization/types.js";
import { storyGraphKind } from "../kinds/story-graph/kind.js";
import { simulationKind } from "../kinds/simulation/kind.js";
import { worldGraphKind } from "../kinds/world-graph/kind.js";
import { buildBulgariaBureaucracyCampaign, BULGARIA_BUREAUCRACY_CAMPAIGN_ID } from "./bulgaria-bureaucracy.js";
import { buildBulgariaBureaucracyCampaignBG } from "./bulgaria-bureaucracy.bg.js";
import { buildBulgariaStableLifeCampaign } from "./bulgaria-stable-life.js";
import { buildLongHorizonLossCampaign, buildLongHorizonWinCampaign } from "./long-horizon.js";
import { buildStableLifeCampaign, STABLE_LIFE_CAMPAIGN_ID } from "./stable-life.js";
import { buildStableLifeEffectsCampaign } from "./stable-life-effects.js";
import { buildStableLifeEventsCampaign } from "./stable-life-events.js";
import { buildStableLifeHousingCampaign } from "./stable-life-housing.js";
import { buildStableLifePossessionsCampaign } from "./stable-life-possessions.js";
import { buildWorldGraphMvpCampaign, WORLD_GRAPH_MVP_CAMPAIGN_ID } from "./world-graph-mvp.js";
import { buildHollowMoonCampaign } from "./hollow-moon.js";

const KINDS = { "story-graph": storyGraphKind, "simulation": simulationKind, "world-graph": worldGraphKind } as unknown as KindRegistry;

function unwrap(built: CommandResult<BuiltCampaign>, what: string): BuiltCampaign {
  if (!built.ok || !built.value) throw new Error(`expected ${what} to build`);
  return built.value;
}

/** The registry a host builds and keeps: the builders return the host's own objects (04 §10.1). */
function hostRegistry(built: BuiltCampaign): ContentRegistry {
  const registry = buildValidatedContentRegistry([built], KINDS);
  if (!registry.ok || !registry.value) throw new Error("expected the campaign to validate");
  return registry.value;
}

function engineOver(registry: ContentRegistry): Engine {
  return createEngine({ kinds: KINDS, registry, ids: createCountingIds() }).withEmitter(nullEmitter);
}

/** Plain objects the test may write into, as a host holding its own registry could. */
type Writable = Record<string, unknown> & { [key: string]: Writable };

function contentOf(registry: ContentRegistry, campaignId: string): Writable {
  return registry.campaigns.get(campaignId)!.content as unknown as Writable;
}

interface Submission {
  readonly actionId: string;
  readonly params?: ActionParams;
}

interface KindCase {
  readonly kindName: string;
  readonly campaignId: string;
  readonly build: () => BuiltCampaign;
  readonly seed: string;
  /** The action whose `submitAction` result is compared after the mutation. */
  readonly next: Submission;
  /** Replaces one top-level field of the campaign's `content`. */
  readonly replaceTopLevel: (content: Writable) => void;
  /** Writes into an object nested inside the campaign's `content`. */
  readonly mutateNested: (content: Writable) => void;
}

const HOST_WROTE = "host.wrote.this";

const KIND_CASES: readonly KindCase[] = [
  {
    kindName: "story-graph",
    campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID,
    build: () => unwrap(buildBulgariaBureaucracyCampaign(), "bulgaria-bureaucracy"),
    seed: "s147-story-graph",
    next: { actionId: "wait" },
    replaceTopLevel: (content) => {
      const nodes = content["nodes"]!;
      const start = nodes["municipality"]!;
      content["nodes"] = { ...nodes, municipality: { ...start, choices: [] } } as unknown as Writable;
    },
    mutateNested: (content) => {
      const wait = (content["nodes"]!["municipality"]!["choices"] as unknown as Writable[])[0]!;
      wait["labelKey"] = HOST_WROTE as unknown as Writable;
      wait["goto"] = "ending_miracle" as unknown as Writable;
    },
  },
  {
    kindName: "simulation",
    campaignId: STABLE_LIFE_CAMPAIGN_ID,
    build: () => unwrap(buildStableLifeCampaign(), "stable-life"),
    seed: "s147-simulation",
    next: { actionId: "plan.add", params: { actionType: "apply_for_job", targetId: "job-cashier" } },
    replaceTopLevel: (content) => {
      content["actionLabelKeys"] = { planAdd: HOST_WROTE, planRemove: HOST_WROTE, planClear: HOST_WROTE, endWeek: HOST_WROTE } as unknown as Writable;
    },
    mutateNested: (content) => {
      content["actionLabelKeys"]!["endWeek"] = HOST_WROTE as unknown as Writable;
    },
  },
  {
    kindName: "world-graph",
    campaignId: WORLD_GRAPH_MVP_CAMPAIGN_ID,
    build: () => unwrap(buildWorldGraphMvpCampaign(), "world-graph-mvp"),
    seed: "s147-world-graph",
    next: { actionId: "hire_staff", params: { definitionId: "cleaner" } },
    replaceTopLevel: (content) => {
      content["staffRoles"] = [] as unknown as Writable;
    },
    mutateNested: (content) => {
      const cleaner = (content["staffRoles"] as unknown as Writable[]).find((role) => role["id"] as unknown === "cleaner")!;
      cleaner["hireCostCents"] = 999_999_999 as unknown as Writable;
    },
  },
];

interface HostMutation {
  readonly name: string;
  readonly apply: (host: ContentRegistry, kindCase: KindCase, state: GameState, engine: Engine) => void;
}

const HOST_MUTATIONS: readonly HostMutation[] = [
  {
    name: "replacing a top-level field of the source campaign's content",
    apply: (host, kindCase) => kindCase.replaceTopLevel(contentOf(host, kindCase.campaignId)),
  },
  {
    name: "mutating an object nested inside the source campaign's content",
    apply: (host, kindCase) => kindCase.mutateNested(contentOf(host, kindCase.campaignId)),
  },
  {
    name: "deleting the campaign from the source map",
    apply: (host, kindCase) => (host.campaigns as Map<string, Campaign>).delete(kindCase.campaignId),
  },
  {
    name: "setting a key in the source strings map",
    // The key the current scene renders, so a host write to it would show in `scene`.
    apply: (host, _kindCase, state, engine) => (host.strings as Map<LocKey, string>).set(engine.scene(state).body.textKey, HOST_WROTE),
  },
];

/** The three results S147.2 compares, as text, so "byte-identical" means what it says. */
function observe(engine: Engine, state: GameState, next: Submission): { scene: string; actions: string; submitted: string } {
  const submitted = engine.submitAction(state, next.actionId, next.params);
  return {
    scene: JSON.stringify(engine.scene(state)),
    actions: JSON.stringify(engine.availableActions(state)),
    submitted: submitted.ok && submitted.value ? engine.serialize(submitted.value) : JSON.stringify(submitted.errors),
  };
}

describe("S147.2 a host write after createEngine does not reach a running session", () => {
  describe.each(KIND_CASES)("$kindName", (kindCase) => {
    it.each(HOST_MUTATIONS)("$name", (mutation) => {
      const host = hostRegistry(kindCase.build());
      const engine = engineOver(host);
      const control = engineOver(hostRegistry(kindCase.build()));

      const created = engine.createGame({ campaignId: kindCase.campaignId, seed: kindCase.seed });
      if (!created.ok || !created.value) throw new Error(`createGame rejected — ${created.errors[0]?.code ?? "unknown"}`);
      const state = created.value;

      const expected = observe(control, state, kindCase.next);
      // The comparison is worth something only if the action under test is accepted.
      expect(expected.submitted.startsWith("[")).toBe(false);

      mutation.apply(host, kindCase, state, engine);

      expect(observe(engine, state, kindCase.next)).toEqual(expected);
    });
  });
});

describe("S147.3 a write through engine.content is refused", () => {
  describe.each(KIND_CASES)("$kindName", (kindCase) => {
    function resolved(): { registry: ContentRegistry; campaign: Campaign } {
      const built = kindCase.build();
      const engine = engineOver(hostRegistry(built));
      const registry = engine.content.resolve(kindCase.campaignId, built.campaign.version)!;
      return { registry, campaign: registry.campaigns.get(kindCase.campaignId)! };
    }

    it("set, delete and clear on the campaign map throw", () => {
      const { registry, campaign } = resolved();
      const campaigns = registry.campaigns as Map<string, Campaign>;
      expect(() => campaigns.set("intruder", campaign)).toThrow(TypeError);
      expect(() => campaigns.delete(kindCase.campaignId)).toThrow(TypeError);
      expect(() => campaigns.clear()).toThrow(TypeError);
      expect(registry.campaigns.get(kindCase.campaignId)).toBe(campaign);
      expect(registry.campaigns.has("intruder")).toBe(false);
    });

    it("set, delete and clear on the strings map throw", () => {
      const { registry } = resolved();
      const strings = registry.strings as Map<LocKey, string>;
      const [key, text] = [...registry.strings][0]!;
      expect(() => strings.set(key, HOST_WROTE)).toThrow(TypeError);
      expect(() => strings.delete(key)).toThrow(TypeError);
      expect(() => strings.clear()).toThrow(TypeError);
      expect(registry.strings.get(key)).toBe(text);
    });

    it("set, delete and clear on the provenance map throw", () => {
      const { registry } = resolved();
      expect(registry.provenance).toBeDefined();
      const provenance = registry.provenance as Map<string, unknown>;
      expect(() => provenance.set("intruder", {})).toThrow(TypeError);
      expect(() => provenance.delete(kindCase.campaignId)).toThrow(TypeError);
      expect(() => provenance.clear()).toThrow(TypeError);
    });

    it("assigning a field of the resolved campaign's content throws, at the top level and nested", () => {
      const { campaign } = resolved();
      const content = campaign.content as unknown as Writable;
      const nestedKey = Object.keys(content).find((key) => typeof content[key] === "object" && content[key] !== null)!;
      expect(() => { content["intruder"] = HOST_WROTE as unknown as Writable; }).toThrow(TypeError);
      expect(() => { content[nestedKey]!["intruder"] = HOST_WROTE as unknown as Writable; }).toThrow(TypeError);
      expect(() => { (campaign as unknown as Writable)["version"] = HOST_WROTE as unknown as Writable; }).toThrow(TypeError);
      expect(content).not.toHaveProperty("intruder");
    });

    it("the host's own registry and campaign objects are left unfrozen", () => {
      const host = hostRegistry(kindCase.build());
      engineOver(host);
      const campaign = host.campaigns.get(kindCase.campaignId)!;
      expect(Object.isFrozen(campaign)).toBe(false);
      expect(Object.isFrozen(campaign.content)).toBe(false);
      expect(() => (host.strings as Map<LocKey, string>).set("host.key", "host text")).not.toThrow();
      expect(() => (host.campaigns as Map<string, Campaign>).delete(kindCase.campaignId)).not.toThrow();
    });
  });
});

describe("S147.4 every shipped campaign survives the copy", () => {
  const SHIPPED: readonly (readonly [string, () => CommandResult<BuiltCampaign>])[] = [
    ["bulgaria-bureaucracy", () => buildBulgariaBureaucracyCampaign()],
    ["bulgaria-bureaucracy (bg)", () => buildBulgariaBureaucracyCampaignBG()],
    ["stable-life", buildStableLifeCampaign],
    ["bulgaria-stable-life", buildBulgariaStableLifeCampaign],
    ["stable-life-effects", buildStableLifeEffectsCampaign],
    ["stable-life-events", buildStableLifeEventsCampaign],
    ["stable-life-housing", buildStableLifeHousingCampaign],
    ["stable-life-possessions", buildStableLifePossessionsCampaign],
    ["long-horizon-win", buildLongHorizonWinCampaign],
    ["long-horizon-loss", buildLongHorizonLossCampaign],
    ["world-graph-mvp", buildWorldGraphMvpCampaign],
    ["hollow-moon", buildHollowMoonCampaign],
  ];

  it.each(SHIPPED)("%s: the copy equals the source, keeps migrateState by reference, and plays", (name, build) => {
    const built = unwrap(build(), name);
    const host = hostRegistry(built);
    const source = host.campaigns.get(built.campaign.id)!;
    const engine = engineOver(host);

    const copy = engine.content.resolve(source.id, source.version)!.campaigns.get(source.id)!;
    expect(copy).not.toBe(source);
    expect(Object.isFrozen(copy)).toBe(true);
    expect(copy).toEqual(source);
    expect(copy.migrateState).toBe(source.migrateState);

    const created = engine.createGame({ campaignId: source.id, seed: `s147-${name}` });
    expect(created.ok).toBe(true);
    const actions = engine.availableActions(created.value!);
    expect(actions.length).toBeGreaterThan(0);
  });

  it("bulgaria-bureaucracy ships a migrateState, so the identity check above is not vacuous", () => {
    expect(typeof unwrap(buildBulgariaBureaucracyCampaign(), "bulgaria-bureaucracy").campaign.migrateState).toBe("function");
  });
});

describe("S147.5 a host that never mutates sees nothing change", () => {
  it("withEmitter reuses the engine's copy rather than copying again", () => {
    const host = hostRegistry(unwrap(buildWorldGraphMvpCampaign(), "world-graph-mvp"));
    const engine = createEngine({ kinds: KINDS, registry: host, ids: createCountingIds() });
    const version = host.campaigns.get(WORLD_GRAPH_MVP_CAMPAIGN_ID)!.version;
    expect(engine.withEmitter(nullEmitter).content.resolve(WORLD_GRAPH_MVP_CAMPAIGN_ID, version))
      .toBe(engine.content.resolve(WORLD_GRAPH_MVP_CAMPAIGN_ID, version));
  });

  it("an engine built from another engine's resolved registry plays it without copying again", () => {
    const host = hostRegistry(unwrap(buildStableLifeCampaign(), "stable-life"));
    const version = host.campaigns.get(STABLE_LIFE_CAMPAIGN_ID)!.version;
    const owned = engineOver(host).content.resolve(STABLE_LIFE_CAMPAIGN_ID, version)!;
    expect(engineOver(owned).content.resolve(STABLE_LIFE_CAMPAIGN_ID, version)).toBe(owned);
  });
});
