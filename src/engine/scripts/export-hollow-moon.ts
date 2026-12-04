/**
 * S183 — writes `campaigns/hollow-moon.campaign.json`, the portable form of the `hollow-moon`
 * pilot the package carries. `export-hollow-moon.test.ts` fails when the committed file and the
 * built campaign differ.
 *
 *   npx tsx scripts/export-hollow-moon.ts
 */

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { toPortable, type PortableCampaign } from "../src/portable/format.js";
import { buildHollowMoonCampaign, hollowMoonCatalog } from "../src/campaigns/hollow-moon.js";
import { runIfMainModule } from "./run-if-main.js";

export const HOLLOW_MOON_FILE = fileURLToPath(new URL("../campaigns/hollow-moon.campaign.json", import.meta.url));

export function hollowMoonPortable(): PortableCampaign {
  const built = buildHollowMoonCampaign();
  if (!built.ok || !built.value) throw new Error("expected hollow-moon to build");
  return toPortable(built.value, hollowMoonCatalog);
}

export function hollowMoonPortableText(): string {
  return `${JSON.stringify(hollowMoonPortable(), null, 2)}\n`;
}

async function main(): Promise<void> {
  writeFileSync(HOLLOW_MOON_FILE, hollowMoonPortableText(), "utf8");
  console.log(`Wrote ${HOLLOW_MOON_FILE}`);
}

runIfMainModule(import.meta.url, main);
