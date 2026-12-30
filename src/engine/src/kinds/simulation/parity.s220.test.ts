/** S220 — the same game played through the engine, the text client and the MCP tools is one game. */
import { describe, expect, it } from "vitest";
import { TextClient } from "../../clients/text/client.js";
import { createCountingIds } from "../../core/determinism/counting-ids.js";
import { createEngine } from "../../core/kernel/engine.js";
import type { ActionParams } from "../../core/kernel/types.js";
import { createInMemorySessionStore } from "../../core/session/store.js";
import type { SessionPersistence, StoredSaveRecord, StoredSessionRecord } from "../../core/session/types.js";
import { createMcpTools } from "../../mcp/server.js";
import { type Edit, KINDS, setup } from "./review.s212.test-support.js";
import type { SimulationView } from "./view.js";

const everything: Edit = (s) => {
  s.locations[0]!.actionTypes.push("deposit_savings", "withdraw_savings", "negotiate_job_terms", "borrow_money");
  s.raises = { waitWeeks: 8, ceilingBasisPoints: 1500, charismaPercent: 50, performancePercent: 50 };
  s.performanceRules = "factors";
  s.jobs[0]!.performance = {
    ...s.jobs[0]!.performance, minimumAcceptable: 30,
    factors: [{ source: "attendance", key: "attendanceRatio", weight: 3 }, { source: "need", key: "energy", weight: 1 }, { source: "need", key: "stress", weight: -1 }],
  };
  s.borrowing = { payWeeks: 4, percentOfPay: 50 };
  s.goals = [];
  s.scenarios[0]!.goalIds = [];
};

type Step = readonly [string, ActionParams?];
const add = (actionType: string, extra: ActionParams = {}): Step => ["plan.add", { actionType, ...extra }];
const END: Step = ["end_week"];
const GAME: readonly Step[] = [
  add("deposit_savings", { amountCents: 5000 }), add("search_for_work"), add("apply_for_job", { targetId: "job-cashier" }), END, END,
  add("work"), add("negotiate_job_terms"), add("withdraw_savings", { amountCents: 1200 }), END,
  // Refused, then taken back: neither may leave a mark that differs.
  add("negotiate_job_terms"), add("withdraw_savings", { amountCents: 999_999 }), add("rest"), ["plan.remove", { index: 0 }], END,
  ...Array.from({ length: 12 }, (_, week): Step[] => (week % 3 === 2 ? [END] : [add("work"), add("negotiate_job_terms"), END])).flat(),
];

function table() {
  const { registry } = setup(everything);
  const sessions = new Map<string, StoredSessionRecord>();
  const saves = new Map<string, StoredSaveRecord>();
  const persistence: SessionPersistence = {
    sessions: { get: async (id) => sessions.get(id), put: async (r) => { sessions.set(r.sessionId, r); }, delete: async (id) => { sessions.delete(id); } },
    saves: {
      get: async (id) => saves.get(id), put: async (r) => { saves.set(r.saveId, r); }, listByProfile: async () => [...saves.values()], delete: async (id) => { saves.delete(id); },
    },
  };
  const engine = createEngine({ kinds: KINDS, registry, ids: createCountingIds() });
  return { engine, saves, store: createInMemorySessionStore({ engine, registry, persistence }) };
}

const NEW = { campaignId: "s212", seed: "parity" };
interface Played { save: string; views: unknown[]; codes: (string | undefined)[] }

async function throughText(): Promise<Played> {
  const { store, saves } = table();
  const client = new TextClient(store);
  const { sessionId } = (await client.createSession(NEW)).value;
  const played: Played = { save: "", views: [], codes: [] };
  for (const [actionId, params] of GAME) {
    const { value, text } = await client.submitAction(sessionId, actionId, params);
    expect(text).not.toBe("");
    played.codes.push(value.errors[0]?.code);
    played.views.push((await client.getView(sessionId)).value);
  }
  const { saveId } = (await client.saveGame(sessionId)).value;
  return { ...played, save: saves.get(saveId)!.blob };
}

async function throughMcp(): Promise<Played> {
  const { store, saves } = table();
  const tools = createMcpTools(store);
  const { sessionId } = await tools.start_game(NEW);
  const played: Played = { save: "", views: [], codes: [] };
  for (const [actionId, params] of GAME) {
    const value = await tools.choose({ sessionId, actionId, ...(params ? { params } : {}) });
    played.codes.push(value.errors[0]?.code);
    played.views.push(await tools.get_state({ sessionId }));
  }
  const { saveId } = await tools.save_game({ sessionId });
  return { ...played, save: saves.get(saveId)!.blob };
}

function throughEngine(): Played {
  const { engine } = table();
  let state = engine.createGame(NEW).value!;
  const played: Played = { save: "", views: [], codes: [] };
  for (const [actionId, params] of GAME) {
    const result = engine.submitAction(state, actionId, params);
    if (result.value) state = result.value;
    played.codes.push(result.errors[0]?.code);
    played.views.push(engine.view(state, "player"));
  }
  return { ...played, save: engine.serialize(state) };
}

describe("S220 — one game, whichever way it is played", () => {
  it("S220.1 engine, text client and MCP agree on every view, refusal and saved byte", async () => {
    const [text, mcp, engine] = [await throughText(), await throughMcp(), throughEngine()];
    expect(text.codes).toEqual(engine.codes);
    expect(mcp.codes).toEqual(engine.codes);
    expect(engine.codes.filter(Boolean)).toEqual(expect.arrayContaining(["raise_too_soon", "insufficient_savings"]));
    expect(text.views).toEqual(engine.views);
    expect(mcp.views).toEqual(engine.views);
    expect(text.save).toBe(mcp.save);
    // A stored save wraps the engine's own bytes.
    expect(text.save).toContain(`"state":${engine.save}`);
    // The game reached what it is meant to compare.
    const { player, planning } = (engine.views.at(-1) as { kindView: SimulationView & { player?: unknown } }).kindView as never as {
      player: { career: { raiseRequestedWeek?: number }; finances: { savingsCents: number } }; planning: SimulationView["planning"];
    };
    expect({ player, savings: planning.savingsCents, raise: planning.raise !== undefined, performance: planning.performance !== undefined })
      .toMatchObject({ savings: 3800, raise: true, performance: true });
  });

  it("S220.2 a save with the new fields loads and plays on as if never saved", () => {
    const { engine } = table();
    let state = engine.createGame(NEW).value!;
    for (const [actionId, params] of GAME) state = engine.submitAction(state, actionId, params).value ?? state;
    const loaded = engine.deserialize(engine.serialize(state));
    expect(loaded.ok).toBe(true);
    const [a, b] = [state, loaded.value!].map((from) => engine.submitAction(from, "end_week").value!);
    expect(engine.serialize(a!)).toBe(engine.serialize(b!));
  });

  it("S220.3 the scene names the place where the campaign asks it to", () => {
    const { engine, registry } = setup((s) => { s.sceneTemplate = { ...s.sceneTemplate, text: "Week {week}. {location}." }; });
    const state = engine.createGame(NEW).value!;
    const { nameKey } = (registry.campaigns.get("s212")!.content as { locations: { nameKey: string }[] }).locations[0]!;
    const name = registry.strings.get(nameKey)!;
    expect(engine.scene(state).body).toMatchObject({ text: `Week 1. ${name}.`, bindings: { location: name } });
  });
});
