/**
 * Interactive CLI play-test harness — `design/30-slices.md`, "Breadth: The Platform".
 *
 * Manual play-testing tooling, not a shipped client: it lives outside `src/`, so neither
 * the determinism guard nor the client-contract's "must not import a kind" rule
 * (`eslint.config.js`) applies to it. It drives the same `TextClient` + `SessionStore`
 * every automated test does — no projection or store shortcut, no contract change — and
 * exists purely so a human can play a committed campaign from a terminal. What a typed line
 * does lives in `demo-commands.ts` (S171), so a test drives it without a terminal.
 *
 * Run with `npm run demo` from `src/engine/`.
 */

import * as readline from "node:readline";
import { stdin as input, stdout as output } from "node:process";

import { BULGARIA_BUREAUCRACY_CAMPAIGN_ID } from "../src/campaigns/bulgaria-bureaucracy.js";
import { BULGARIA_STABLE_LIFE_CAMPAIGN_ID } from "../src/campaigns/bulgaria-stable-life.js";

import { buildBulgarianResolutionClient, buildDemoClient, COMMAND_HELP, handleCommand, type DemoSession } from "./demo-commands.js";

/**
 * Chained `readline/promises` `question()` calls drop lines that arrive faster than the
 * consumer awaits them — each call registers a fresh one-shot `'line'` listener, and a
 * burst of already-buffered input (a full pipe, not a human typing) can emit several
 * `'line'` events before the next `question()` is listening, silently losing them. The
 * async iterator queues internally instead, so it is correct for both a human typing and
 * piped/scripted input.
 */
function makeAsker(rl: readline.Interface): (prompt: string) => Promise<string | null> {
  const lines = rl[Symbol.asyncIterator]();
  return async (prompt: string) => {
    output.write(prompt);
    const { value, done } = await lines.next();
    return done ? null : value;
  };
}

async function main(): Promise<void> {
  const rl = readline.createInterface({ input, output });
  const ask = makeAsker(rl);

  try {
    console.log("SubZeroDev.GameEngine — interactive CLI play-test harness\n");

    // Both resolutions are built and validated unconditionally, before the prompt below
    // even runs — matching this script's fail-fast behavior for every other committed
    // campaign (`buildDemoClient`, called next). Skipping whichever one the operator declines
    // would mean a broken commit only fails when someone happens to choose that path.
    const baseClient = buildDemoClient();
    const bulgarianClient = buildBulgarianResolutionClient();

    // `stable-life` names two different games depending on which resolution is loaded (11
    // §6) — both cannot list side by side in one registry, so this picks the resolution
    // before playing a session against either, even though both were already validated above.
    const resolutionInput = (await ask("Play the Bulgarian resolution of Stable Life instead of the base? [y/N]: "))?.trim().toLowerCase();
    const playBulgaria = resolutionInput === "y" || resolutionInput === "yes";
    const client = playBulgaria ? bulgarianClient : baseClient;

    console.log();
    console.log((await client.listCampaigns()).text);
    console.log();

    const defaultCampaignId = playBulgaria ? BULGARIA_STABLE_LIFE_CAMPAIGN_ID : BULGARIA_BUREAUCRACY_CAMPAIGN_ID;
    const campaignInput = (await ask(`Campaign id to play [${defaultCampaignId}]: `))?.trim();
    const campaignId = campaignInput || defaultCampaignId;
    const seedInput = (await ask("Seed (blank for random): "))?.trim();

    const created = await client.createSession(seedInput ? { campaignId, seed: seedInput } : { campaignId });
    const session: DemoSession = { client, sessionId: created.value.sessionId };
    console.log(`\nSession ${session.sessionId}\n`);
    console.log(created.text);

    console.log(`\n${COMMAND_HELP}\n`);

    for (;;) {
      const line = await ask("> ");
      if (line === null) break;
      const outcome = await handleCommand(session, line);
      if (outcome.quit) break;
      if (outcome.text) console.log(`\n${outcome.text}\n`);
    }
  } finally {
    rl.close();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
