/**
 * S183 — the package carries `hollow-moon` as a portable campaign file, so a host loads the pilot
 * the way it loads any published campaign: read the JSON, verify its digest, `fromPortable` it.
 * The file is generated from `buildHollowMoonCampaign`; these tests fail when the two drift.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fromPortable } from "../src/portable/format.js";
import { digestPortableCampaign } from "../src/portable/digest.js";
import { buildValidatedContentRegistry } from "../src/core/validation/tiered.js";
import type { KindRegistry } from "../src/core/kernel/types.js";
import { storyGraphKind } from "../src/kinds/story-graph/kind.js";
import { HOLLOW_MOON_CAMPAIGN_ID } from "../src/campaigns/hollow-moon.js";
import { HOLLOW_MOON_FILE, hollowMoonPortable, hollowMoonPortableText } from "./export-hollow-moon.js";
import packageJson from "../package.json" with { type: "json" };

const STALE = "campaigns/hollow-moon.campaign.json is stale: run `npx tsx scripts/export-hollow-moon.ts` and commit the result.";

describe("S183 — the packed hollow-moon campaign file", () => {
  const committed = readFileSync(HOLLOW_MOON_FILE, "utf8");

  it("is exactly what the campaign builds today", () => {
    expect(committed, STALE).toBe(hollowMoonPortableText());
  });

  it("digests to the value of the built campaign", () => {
    expect(digestPortableCampaign(JSON.parse(committed))).toBe(digestPortableCampaign(hollowMoonPortable()));
  });

  it("hydrates through fromPortable to a campaign a story-graph host registers", () => {
    const { built } = hydrated();
    expect(built.campaign.id).toBe(HOLLOW_MOON_CAMPAIGN_ID);
    expect(built.campaign.version).toBe("1.1.0");
    const kinds = { "story-graph": storyGraphKind } as unknown as KindRegistry;
    expect(buildValidatedContentRegistry([built], kinds).ok).toBe(true);
  });

  it("is hidden from a public grid: a text client cannot report a wave", () => {
    expect(hydrated().catalog.hidden).toBe(true);
    expect(hydrated().catalog.featured).toBe(false);
  });

  it("ships in the package, under one exported subpath", () => {
    expect(packageJson.files).toContain("campaigns");
    expect(packageJson.exports).toHaveProperty(["./campaigns/hollow-moon.campaign.json"], "./campaigns/hollow-moon.campaign.json");
  });

  function hydrated() {
    return fromPortable(JSON.parse(committed));
  }
});
