import { describe, it, expect } from "vitest";
import { fromPortable, toPortable, type PortableCatalog } from "./format.js";
import { buildStableLifeCampaign } from "../campaigns/stable-life.js";
import { buildWorldGraphMvpCampaign } from "../campaigns/world-graph-mvp.js";
import { buildBulgariaBureaucracyCampaign, bulgariaBureaucracyMigration } from "../campaigns/bulgaria-bureaucracy.js";
import type { BuiltCampaign } from "../core/registry/types.js";
import type { CommandResult } from "../core/kernel/reasons.js";
import type { SimulationMigration } from "../kinds/simulation/migration.js";
import type { StoryGraphCampaign } from "../kinds/story-graph/campaign.js";

const catalog: PortableCatalog = {
  title: "Test",
  description: "Test fixture",
  duration: "1 min",
  contentNotice: "None",
  featured: false,
};

function unwrap(result: CommandResult<BuiltCampaign>): BuiltCampaign {
  expect(result.ok).toBe(true);
  if (!result.ok || result.value === undefined) throw new Error("expected a successful build");
  return result.value;
}

describe("toPortable/fromPortable — world-graph and simulation kinds", () => {
  it("round-trips a world-graph campaign's content unchanged and unhardened", () => {
    const source = unwrap(buildWorldGraphMvpCampaign());
    const portable = toPortable(source, catalog);
    expect(portable.campaign.kindId).toBe("world-graph");
    const { built } = fromPortable(portable);
    expect(built.campaign.content).toEqual(source.campaign.content);
    expect(built.campaign.migrateState).toBeUndefined();
  });

  it("round-trips a simulation campaign's content unchanged and unhardened", () => {
    const source = unwrap(buildStableLifeCampaign());
    const portable = toPortable(source, catalog);
    expect(portable.campaign.kindId).toBe("simulation");
    const { built } = fromPortable(portable);
    expect(built.campaign.content).toEqual(source.campaign.content);
    expect(built.campaign.migrateState).toBeUndefined();
  });

  it("rejects a migration passed for a world-graph campaign", () => {
    const source = unwrap(buildWorldGraphMvpCampaign());
    expect(() => toPortable(source, catalog, { fromVersion: "1.0.0" })).toThrow(/migration is not supported for world-graph/);
  });

  it("S144.1 — rejects a story-graph migration passed for a simulation campaign", () => {
    const source = unwrap(buildStableLifeCampaign());
    const id = source.campaign.id;
    expect(() => toPortable(source, catalog, { fromVersion: "1", nodeMap: { old: "new" } })).toThrow(
      new RegExp(`^toPortable: a simulation migration needs a steps array.*"${id}"`),
    );
  });

  it("S144.2 — rejects a simulation migration whose steps is not an array", () => {
    const source = unwrap(buildStableLifeCampaign());
    const migration = { fromVersion: "1", steps: "remap" } as unknown as SimulationMigration;
    expect(() => toPortable(source, catalog, migration)).toThrow(
      new RegExp(`^toPortable: a simulation migration needs a steps array.*got no steps array for "${source.campaign.id}"`),
    );
  });

  it("S144.2 — rejects a simulation migration that also carries nodeMap or endingMap", () => {
    const source = unwrap(buildStableLifeCampaign());
    const migration = { fromVersion: "1", steps: [], endingMap: { a: "b" } } as unknown as SimulationMigration;
    expect(() => toPortable(source, catalog, migration)).toThrow(
      new RegExp(`^toPortable: a simulation migration.*got endingMap for "${source.campaign.id}"`),
    );
  });

  it("S144.4 — exports a simulation { fromVersion, steps: [] } whose reattached migrateState runs", () => {
    const source = unwrap(buildStableLifeCampaign());
    const portable = JSON.parse(JSON.stringify(toPortable(source, catalog, { fromVersion: "0.9.0", steps: [] })));
    const { built } = fromPortable(portable);
    const save = { week: 3 };
    const result = built.campaign.migrateState!(save, "0.9.0");
    expect(result.ok).toBe(true);
    expect(result.value).toEqual(save);
  });

  it("carries a SimulationMigration on the simulation arm and reattaches it as migrateState (W102)", () => {
    const source = unwrap(buildStableLifeCampaign());
    const portable = toPortable(source, catalog, { fromVersion: "0.9.0", steps: [] });
    expect(portable.campaign.kindId).toBe("simulation");
    const { built } = fromPortable(portable);
    expect(built.campaign.migrateState).toBeDefined();
  });
});

describe("toPortable — story-graph migration shape (S144)", () => {
  it("S144.2 — rejects a migration with a steps member for a story-graph campaign", () => {
    const source = unwrap(buildBulgariaBureaucracyCampaign());
    const migration = { fromVersion: "1", steps: [] } as SimulationMigration;
    expect(() => toPortable(source, catalog, migration)).toThrow(
      new RegExp(`^toPortable: a story-graph migration takes nodeMap and endingMap, not steps, got steps for "${source.campaign.id}"`),
    );
  });

  it("S144.4 — exports { fromVersion } with both maps omitted, and the reattached migrateState runs", () => {
    const source = unwrap(buildBulgariaBureaucracyCampaign());
    const portable = JSON.parse(JSON.stringify(toPortable(source, catalog, { fromVersion: "0.9.0" })));
    const { built } = fromPortable(portable);
    const content = built.campaign.content as StoryGraphCampaign;
    const result = built.campaign.migrateState!({ currentNodeId: content.startNodeId, variables: {} }, "0.9.0");
    expect(result.ok).toBe(true);
    expect((result.value as { currentNodeId: string }).currentNodeId).toBe(content.startNodeId);
  });
});

describe("toPortable/fromPortable — story-graph hardening", () => {
  it("restores a null prototype on content-controlled maps after a JSON round-trip, and reattaches the migration", () => {
    const source = unwrap(buildBulgariaBureaucracyCampaign());
    const portable = toPortable(source, catalog, bulgariaBureaucracyMigration);
    const roundTripped = JSON.parse(JSON.stringify(portable));
    const { built } = fromPortable(roundTripped);
    const content = built.campaign.content as { variables: object; nodes: object };
    expect(Object.getPrototypeOf(content.variables)).toBeNull();
    expect(Object.getPrototypeOf(content.nodes)).toBeNull();
    expect(built.campaign.migrateState).toBeInstanceOf(Function);
  });
});
