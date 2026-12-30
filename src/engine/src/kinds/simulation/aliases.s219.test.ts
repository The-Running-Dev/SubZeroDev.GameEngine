/** S219 — in the performance view and the week's messages, the engine's own lines travel under their
 *  alias where one is needed, and a campaign's own lines never do (C29, 20-contract §7). */
import { describe, expect, it } from "vitest";
import { TextClient } from "../../clients/text/client.js";
import { createCountingIds } from "../../core/determinism/counting-ids.js";
import { createEngine } from "../../core/kernel/engine.js";
import type { ActionParams, KindRegistry } from "../../core/kernel/types.js";
import { createContentArchive } from "../../core/registry/archive.js";
import { createSessionLayer } from "../../core/session/store.js";
import type { SessionPersistence, StoredSaveRecord, StoredSessionRecord } from "../../core/session/types.js";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import { createMcpTools } from "../../mcp/server.js";
import { simulationContent } from "./campaign.js";
import { simulationKind } from "./kind.js";
import type { SimulationPlanning } from "./planning.js";
import { SIMULATION_REASON_MESSAGES } from "./reasons.js";
import { base, build, type Edit, KINDS } from "./review.s212.test-support.js";
import { grantRewards, newEmployment } from "./rules.js";
import type { SimulationKindState } from "./state.js";
import type { SimulationView } from "./view.js";

const CAMPAIGN = build("1.0.0", [base]).campaign.content;
const own = (code: string) => `simulation.reason.${code}`;
const LOW = own("performance_too_low");
const WARNED = own("performance_warning");
const LEAVE = "s219.boss.leave";
const LATE = "s219.boss.late";

/** A job judged by its score and by a rule of the campaign's own, both broken by staying away. */
const judged = (dismissKey: string, warnKey: string): Edit => (s) => {
  s.performanceRules = "factors";
  s.attendanceTracking = { windowWeeks: 2 };
  s.jobs[0]!.performance = {
    ...s.jobs[0]!.performance, minimumAcceptable: 60, warningsBeforeTermination: 1,
    factors: [{ source: "attendance", key: "attendanceRatio", weight: 1 }],
  };
  s.jobs[0]!.terminationRules = [{
    code: "attendance_too_low", warningsBeforeTermination: 1,
    messageKey: dismissKey, warningMessageKey: warnKey,
    condition: { field: "player.career.currentEmployment.attendanceRatio", operator: "less_than", value: 60 },
  }];
  s.events = [];
};

type Mode = "colliding" | "all";
/** `older` was published before the engine had its performance lines, so it could write them itself. */
function table(edit: Edit, mode?: Mode, older?: Edit) {
  const result = buildValidatedContentRegistry([build("1.0.0", [base, edit])], KINDS);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  const registry = result.value!;
  const archive = createContentArchive({ kinds: KINDS, initial: registry });
  if (older) {
    const since = (code: string) => code.startsWith("performance_");
    const before = { simulation: {
      ...simulationKind, reasonCodes: simulationKind.reasonCodes.filter((code) => !since(code)),
      reasonMessages: new Map([...simulationKind.reasonMessages].filter(([key]) => !since(key.replace("simulation.reason.", "")))),
    } } as unknown as KindRegistry;
    const old = buildValidatedContentRegistry([authoring(build("0.9.0", [base, older]))], before);
    if (!old.ok) throw new Error(JSON.stringify(old.errors));
    const source = createContentArchive({ kinds: before, initial: old.value! });
    expect(archive.restore(source.stored("s212", "0.9.0")!)).toMatchObject({ outcome: "restored" });
  }
  const sessions = new Map<string, StoredSessionRecord>();
  const saves = new Map<string, StoredSaveRecord>();
  const persistence: SessionPersistence = {
    sessions: { get: async (id) => sessions.get(id), put: async (r) => { sessions.set(r.sessionId, r); }, delete: async (id) => { sessions.delete(id); } },
    saves: {
      get: async (id) => saves.get(id), put: async (r) => { saves.set(r.saveId, r); }, listByProfile: async () => [...saves.values()], delete: async (id) => { saves.delete(id); },
    },
  };
  const engine = createEngine({ kinds: KINDS, registry, archive, ids: createCountingIds(), ...(mode ? { aliasEngineKeys: mode } : {}) });
  const store = createSessionLayer({ engine, registry, persistence, ...(older ? { content: { current: () => "0.9.0" } } : {}) });
  return { engine, store, sessions, saves };
}

/** The older campaign writes its own words under keys the engine has since taken. */
const authoring = (built: ReturnType<typeof build>): ReturnType<typeof build> => ({
  ...built, strings: new Map([...built.strings, [LOW, "The boss: you are out."], [WARNED, "The boss: last chance."]]),
});

const add = (actionType: string, extra: ActionParams = {}) => ["plan.add", { actionType, ...extra }] as const;
const GAME: readonly (readonly [string, ActionParams?])[] = [
  add("search_for_work"), add("apply_for_job", { targetId: "job-cashier" }), ["end_week"], ["end_week"], ["end_week"], ["end_week"], ["end_week"], ["end_week"],
];
interface Seen { shown: SimulationPlanning["performance"][]; said: string[][]; strings: Readonly<Record<string, string>>; blob: string; logged: string }

async function played(edit: Edit, mode?: Mode, older?: Edit, client: "text" | "mcp" = "text"): Promise<Seen> {
  const { store, sessions, saves } = table(edit, mode, older);
  const text = new TextClient(store);
  const tools = createMcpTools(store);
  const start = { campaignId: "s212", seed: "alias" };
  const { sessionId } = client === "text" ? (await text.createSession(start)).value : await tools.start_game(start);
  const seen: Seen = { shown: [], said: [], strings: {}, blob: "", logged: "" };
  const look = async () => {
    const view = client === "text" ? (await text.getView(sessionId)).value : await tools.get_state({ sessionId });
    seen.shown.push((view as unknown as { kindView: SimulationView }).kindView.planning.performance);
  };
  await look();
  for (const [actionId, params] of GAME) {
    const result = client === "text" ? (await text.submitAction(sessionId, actionId, params)).value
      : await tools.choose({ sessionId, actionId, ...(params ? { params } : {}) });
    seen.said.push(result.messages.map((m) => m.key));
    await look();
  }
  await store.saveGame(sessionId);
  return {
    ...seen, strings: await store.getStrings(sessionId),
    blob: [...saves.values()].map((s) => s.blob).join(), logged: JSON.stringify([...sessions.values()]),
  };
}

const limits = ({ shown }: Seen) => shown.find((s) => s)!.limits.map((l) => [l.code, l.messageKey]);
const causes = ({ shown }: Seen) => shown.find((s) => s && s.causes.length === 2)!.causes.map((c) => [c.code, c.messageKey]);
const said = (seen: Seen) => seen.said.flat();
const text = (key: string) => SIMULATION_REASON_MESSAGES.get(key)!;
const words: Edit = (s) => {
  // The campaign's own lines need strings of their own; any authored text will carry them.
  s.items = [{
    id: "item-words", name: { key: LEAVE, text: "Leave your badge." }, description: { key: LATE, text: "Late again." },
    category: "misc", purchasePriceCents: 1, baseResaleValueCents: 0, weeklyCostCents: 0, effects: [], stacking: "stack", requirements: [], tags: [],
  }];
};
const both: Edit = (s) => { judged(LEAVE, LATE)(s); words(s); };

describe("S219 — whose words the performance view gives", () => {
  it("S219.27 leaves every key as it is where nothing collides", async () => {
    const seen = await played(both);
    expect(limits(seen)).toEqual([["attendance_too_low", LEAVE], ["performance_too_low", LOW]]);
    expect(causes(seen)).toEqual([["attendance_too_low", LATE], ["performance_too_low", WARNED]]);
    expect(said(seen)).toEqual(expect.arrayContaining([LATE, WARNED, LEAVE]));
    expect(seen.strings[LOW]).toBe(text(LOW));
  });

  it("S219.28 aliases the engine's warning and dismissal lines, and only those, when every one is", async () => {
    const seen = await played(both, "all");
    expect(limits(seen)).toEqual([["attendance_too_low", LEAVE], ["performance_too_low", `~${LOW}`]]);
    expect(causes(seen)).toEqual([["attendance_too_low", LATE], ["performance_too_low", `~${WARNED}`]]);
    expect(said(seen)).toEqual(expect.arrayContaining([LATE, `~${WARNED}`, LEAVE]));
    expect(seen.strings[`~${LOW}`]).toBe(text(LOW));
    expect(seen.strings[LEAVE]).toBe("Leave your badge.");
  });

  it("S219.29 keeps a campaign's own words under a key the engine has since taken, beside the engine's", async () => {
    const seen = await played(both, undefined, judged(LOW, WARNED));
    expect(limits(seen)).toEqual([["attendance_too_low", LOW], ["performance_too_low", `~${LOW}`]]);
    expect(causes(seen)).toEqual([["attendance_too_low", WARNED], ["performance_too_low", `~${WARNED}`]]);
    expect(seen.strings[LOW]).toBe("The boss: you are out.");
    expect(seen.strings[`~${LOW}`]).toBe(text(LOW));
    // Both lines are said in the week that warns for both, each in its owner's words.
    expect(seen.said.find((week) => week.includes(WARNED))).toContain(`~${WARNED}`);
    // The dismissal is the campaign's rule's, listed first.
    expect(said(seen)).toContain(LOW);
    expect(said(seen)).not.toContain(`~${LOW}`);
  });

  it("S219.30 says the same through the text client and the MCP tools, and saves and logs no alias", async () => {
    for (const [mode, older] of [[undefined, undefined], ["all", undefined], [undefined, judged(LOW, WARNED)]] as const) {
      const a = await played(both, mode, older, "text");
      const b = await played(both, mode, older, "mcp");
      expect(b.shown).toEqual(a.shown);
      expect(b.said).toEqual(a.said);
      expect(a.blob).not.toBe("");
      expect(a.blob).not.toContain("~simulation.");
      expect(a.logged).not.toContain("~simulation.");
      expect(b.blob).toBe(a.blob);
    }
    // The engine's own view carries the same keys, and its bytes do not depend on the mode.
    const bytes = ([undefined, "all"] as const).map((mode) => {
      const { engine } = table(both, mode);
      let state = engine.createGame({ campaignId: "s212", seed: "alias" }).value!;
      for (const [actionId, params] of GAME.slice(0, 4)) state = engine.submitAction(state, actionId, params).value!;
      const { performance } = (engine.view(state, "player").kindView as SimulationView).planning;
      expect(performance!.limits.map((l) => l.messageKey)).toEqual([LEAVE, mode ? `~${LOW}` : LOW]);
      return engine.serialize(state);
    });
    expect(bytes[1]).toBe(bytes[0]);
  });

  it("S219.31 aliases the engine's words for a place taken and for a reward's lasting effect", () => {
    const seen = (mode?: Mode) => {
      const { engine } = table((s) => {
        s.rivalRules = "full";
        s.jobs[1]!.positionsAvailable = 1;
        s.scenarios[0]!.rivals = [{ agentId: "rival-1", displayNameKey: "s212.title", strategyId: "steady", startingBackgroundId: s.backgrounds[0]!.id }];
        s.startingEffects = [{
          id: "own-effect", sourceId: "own", sourceKind: "system", modifiers: [], appliedWeek: 0, stacking: "stack", descriptionKey: "s212.title", visible: true,
        }];
      }, mode);
      const state = structuredClone(engine.createGame({ campaignId: "s212", seed: "alias" }).value!);
      const kind = state.kindState as SimulationKindState;
      kind.world.agents[0]!.actor.career.currentEmployment = newEmployment(simulationContent(CAMPAIGN).jobs[1]!, 1);
      const campaign = simulationContent(CAMPAIGN);
      const granted = grantRewards(kind, campaign, [{ type: "modifier", value: { target: "player.needs.energy", operation: "add", value: 1 } }], { sourceId: "gift", reason: "reward_granted" });
      state.kindState = granted.state;
      const view = engine.view(state, "player").kindView as SimulationView;
      return { taken: view.planning.taken!.map((t) => t.messageKey), effects: view.activeEffects.map((e) => e.descriptionKey), stored: JSON.stringify(state) };
    };
    const [bare, all] = [seen(), seen("all")];
    expect(bare).toMatchObject({ taken: [own("position_filled")], effects: ["s212.title", own("reward_granted")] });
    expect(all).toMatchObject({ taken: [`~${own("position_filled")}`], effects: ["s212.title", `~${own("reward_granted")}`] });
    expect(all.stored).toBe(bare.stored);
  });
});
