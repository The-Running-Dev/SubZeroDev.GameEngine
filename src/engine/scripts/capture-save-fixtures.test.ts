/**
 * W104.1 / W104.3 — the compatibility sweep's representative active/ended save per kind
 * (`fixtures/saves/*.json`, captured by `capture-save-fixtures.ts`) still `loadGame`s through
 * a real `SessionStore`, reaching the same projection an independent re-run of the same
 * fixture's own action log reaches — and does so with no migration (20-contract.md:
 * no shipped campaign has moved version yet, so every one of these loads on the no-migration
 * branch; `envelope.test.ts` already proves the migration branch itself against a synthetic
 * kind/campaign).
 *
 * The negative half — a tampered blob is rejected and never reaches the session cache —
 * is exercised once, against a real fixture rather than a synthetic one, for "no partial
 * write on failure" (W104.3).
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import { createEngine } from "../src/core/kernel/engine.js";
import { createInMemorySessionStore, createSessionLayer } from "../src/core/session/store.js";
import type { SessionLayer } from "../src/core/composition/types.js";
import { TextClient } from "../src/clients/text/client.js";
import { actionSubmissions, loadFixture } from "../src/campaigns/replay-corpus.js";
import { SessionStoreError } from "../src/core/session/types.js";
import type { SaveRecordStore, SessionRecordStore, StoredSaveRecord, StoredSessionRecord } from "../src/core/session/types.js";
import { SAVE_FIXTURES, buildRegistry, type SaveFixtureEntry } from "./capture-save-fixtures.js";

const FIXED_IDS = { newGameId: () => "fixed-game-id", newSeed: () => "fixed-seed" };

const FIXTURES_DIR = fileURLToPath(new URL("../fixtures/saves/", import.meta.url));

function loadSaveBlob(name: string): string {
  return readFileSync(`${FIXTURES_DIR}${name}.json`, "utf8").trim();
}

function saveRecordStoreWith(blob: string, campaignId: string): SaveRecordStore {
  const record: StoredSaveRecord = { saveId: "w104", campaignId, blob, savedAt: "2026-01-01T00:00:00.000Z", savedAtSeq: 0, audience: "player" };
  const map = new Map([[record.saveId, record]]);
  return {
    async get(saveId) { return map.get(saveId); },
    async put(next) { map.set(next.saveId, next); },
    async listByProfile() { return [...map.values()]; },
    async delete(saveId) { map.delete(saveId); },
  };
}

function emptySessionRecordStore(): SessionRecordStore {
  const map = new Map<string, StoredSessionRecord>();
  return {
    async get(sessionId) { return map.get(sessionId); },
    async put(record) { map.set(record.sessionId, record); },
    async delete(sessionId) { map.delete(sessionId); },
  };
}

describe("W104.3 — representative saves load through a real SessionStore", () => {
  it.each(SAVE_FIXTURES)("$name: loadGame reaches the same scene an independent re-run of its own fixture reaches", async (entry) => {
    const blob = loadSaveBlob(entry.name);
    const { kinds, registry } = buildRegistry(entry.kindId);

    // Independent re-run: same registry, a fresh engine/store, driven through the fixture's
    // own submissions from scratch — not the save at all.
    const fixture = loadFixture(entry.fixtureName);
    const independentStore = createInMemorySessionStore({
      engine: createEngine({ kinds, registry, ids: FIXED_IDS }),
      registry,
    });
    const independentClient = new TextClient(independentStore);
    const started = await independentClient.createSession(fixture.config);
    const sessionId = started.value.sessionId;
    for (const submission of actionSubmissions(fixture)) {
      await independentClient.submitAction(sessionId, submission.actionId, submission.params);
    }
    const expectedScene = (await independentClient.getScene(sessionId)).value;

    // The save path: loadGame against the committed blob, through a second, independent store.
    const parsed = JSON.parse(blob) as { campaignId: string; replayCompatible: boolean };
    const loadStore = createInMemorySessionStore({
      engine: createEngine({ kinds, registry, ids: FIXED_IDS }),
      registry,
      persistence: { sessions: emptySessionRecordStore(), saves: saveRecordStoreWith(blob, parsed.campaignId) },
    });
    const loadClient = new TextClient(loadStore);
    const loaded = await loadClient.loadGame("w104");

    // The committed simulation-active blob predates the overdue-total fix (S212): it stores 0
    // beside unpaid arrears, and a load shows what was stored until the next week ends. The
    // blob stays as captured, being the pre-change save S136.7 loads.
    const expected = structuredClone(expectedScene);
    if (entry.name === "simulation-active") {
      // Every `finances` object in the scene, wherever the projection nests it.
      const clear = (node: unknown): void => {
        if (node === null || typeof node !== "object") return;
        const record = node as Record<string, unknown>;
        if ("overdueBalanceCents" in record) record.overdueBalanceCents = 0;
        Object.values(record).forEach(clear);
      };
      clear(expected);
    }
    expect(loaded.value.scene).toEqual(expected);
    // No shipped campaign has moved version (20-contract.md), so every one of these loads
    // on the no-migration branch: the blob's own `replayCompatible` (always `true` — these
    // fixtures were captured fresh, never migrated) must survive unchanged.
    expect(parsed.replayCompatible).toBe(true);
  });

  it("a tampered checksum is rejected, and the session cache holds nothing afterward (no partial write)", async () => {
    const entry = SAVE_FIXTURES[0]!;
    const blob = loadSaveBlob(entry.name);
    const tampered = blob.replace(/"checksum":"[0-9a-f]+"/, '"checksum":"0000000000000000000000000000000000000000000000000000000000000000"');
    expect(tampered).not.toBe(blob);

    const { kinds, registry } = buildRegistry(entry.kindId);
    const parsed = JSON.parse(blob) as { campaignId: string };
    const store = createInMemorySessionStore({
      engine: createEngine({ kinds, registry, ids: FIXED_IDS }),
      registry,
      persistence: { sessions: emptySessionRecordStore(), saves: saveRecordStoreWith(tampered, parsed.campaignId) },
    });
    const client = new TextClient(store);

    await expect(client.loadGame("w104")).rejects.toBeInstanceOf(SessionStoreError);

    // No partial write: no session was ever created from the rejected load, so every
    // sessionId is still unknown.
    await expect(store.getScene("any-session-id")).rejects.toBeInstanceOf(SessionStoreError);
  });
});

/** Stores over one set of rows, loading the named committed save; `open()` is a later process
 *  reading what an earlier one wrote. */
function rowsOverSave(name: string, kindId: SaveFixtureEntry["kindId"] = SAVE_FIXTURES.find((candidate) => candidate.name === name)!.kindId): { open: () => ReturnType<typeof createInMemorySessionStore>; layer: () => SessionLayer; rows: Map<string, StoredSessionRecord>; puts: () => number; engine: ReturnType<typeof createEngine> } {
  const blob = loadSaveBlob(name);
  const { kinds, registry } = buildRegistry(kindId);
  const rows = new Map<string, StoredSessionRecord>();
  const saves = saveRecordStoreWith(blob, (JSON.parse(blob) as { campaignId: string }).campaignId);
  let puts = 0;
  const engine = createEngine({ kinds, registry, ids: FIXED_IDS });
  const persistence = {
    sessions: {
      async get(sessionId: string) { return rows.get(sessionId); },
      async put(record: StoredSessionRecord) { puts += 1; rows.set(record.sessionId, record); },
      async delete(sessionId: string) { rows.delete(sessionId); },
    },
    saves,
  };
  const open = () => createInMemorySessionStore({ engine, registry, persistence });
  const layer = () => createSessionLayer({ engine, registry, persistence });
  return { open, layer, rows, puts: () => puts, engine };
}

/**
 * S136 — simulation's `advance` now refuses a `params` key 10 §4 does not declare. That narrows
 * what the kind accepts without touching state shape, so `kindVersion` stays `1.1.0` and a save
 * written before the change must still load, stay `replayCompatible`, re-run, and play on
 * (S136.7). The one log it cannot re-run is one that already carries an undeclared key, and
 * `branchSession` must say so with a typed refusal, writing nothing (S136.8). S170 names that
 * refusal `history_not_replayable`; it was `invalid_state` until then.
 */
describe("S136 — simulation saves under acceptance-is-declaration", () => {
  const entry = SAVE_FIXTURES.find((candidate) => candidate.name === "simulation-active")!;
  const rowsOverSimulationSave = () => rowsOverSave(entry.name);

  it("S136.7 — a 1.1.0 save from before the change loads replayCompatible, re-runs whole, and plays on", async () => {
    const parsed = JSON.parse(loadSaveBlob(entry.name)) as { kindVersion: string; state: { actionLog: unknown[] } };
    expect(parsed.kindVersion).toBe("1.1.0");
    const { open, rows } = rowsOverSimulationSave();
    const store = open();

    const loaded = await store.loadGame("w104");
    expect(rows.get(loaded.sessionId)!.replayCompatible).toBe(true);
    await expect(store.branchSession(loaded.sessionId, parsed.state.actionLog.length)).resolves.toBeDefined();
    expect((await store.submitAction(loaded.sessionId, "plan.add", { actionType: "rest" })).ok).toBe(true);
  });

  it("S136.8 — branchSession over a retained action the kind now refuses throws history_not_replayable, writing nothing", async () => {
    const { open, rows, puts, engine } = rowsOverSimulationSave();
    const loaded = await open().loadGame("w104");

    // Hand-build the log a pre-S136 client could have left: the first planned action carries a
    // key `enroll_course` never declared. Written straight into the row, as an older build would have.
    const row = rows.get(loaded.sessionId)!;
    const state = engine.deserialize(row.blob);
    if (!state.ok || !state.value) throw new Error("expected the loaded row to deserialize");
    const tampered = structuredClone(state.value);
    const first = tampered.actionLog[0] as { params?: Record<string, unknown> };
    first.params = { ...first.params, amountCents: 5000 };
    rows.set(loaded.sessionId, { ...row, blob: engine.serialize(tampered) });
    const before = puts();
    const store = open();

    await expect(store.branchSession(loaded.sessionId, 2)).rejects.toMatchObject({ operation: "branchSession", code: "history_not_replayable" });
    expect(puts()).toBe(before);
    // A fork before the refused entry retains none of it, and still branches.
    await expect(store.branchSession(loaded.sessionId, 0)).resolves.toBeDefined();
  });

  // S138 narrows `plan.add` again, to ids the game issued, still without touching state shape.
  // S136.7 above is S138.10's first half unchanged: the same 1.1.0 save re-runs whole.
  it("S138.10 — branchSession over a retained targetId the game never issued throws history_not_replayable, writing nothing", async () => {
    const { open, rows, puts, engine } = rowsOverSimulationSave();
    const loaded = await open().loadGame("w104");

    const row = rows.get(loaded.sessionId)!;
    const state = engine.deserialize(row.blob);
    if (!state.ok || !state.value) throw new Error("expected the loaded row to deserialize");
    const tampered = structuredClone(state.value);
    const first = tampered.actionLog[0] as { params?: Record<string, unknown> };
    expect(first.params?.["targetId"]).toBeTypeOf("string");
    first.params = { ...first.params, targetId: "never-issued" };
    rows.set(loaded.sessionId, { ...row, blob: engine.serialize(tampered) });
    const before = puts();
    const store = open();

    await expect(store.branchSession(loaded.sessionId, 2)).rejects.toMatchObject({ operation: "branchSession", code: "history_not_replayable" });
    expect(puts()).toBe(before);
    await expect(store.branchSession(loaded.sessionId, 0)).resolves.toBeDefined();
  });

  // S139 captures through the same gates and replay as branchSession: a log the kind now
  // refuses cannot become a fixture, and saying so writes nothing.
  const refusedLogs: readonly [string, (params: Record<string, unknown> | undefined) => Record<string, unknown>][] = [
    ["a `rest` holding a `targetId`", (params) => ({ actionType: "rest", targetId: params?.["targetId"] })],
    ["a `targetId` the game never issued", (params) => ({ ...params, targetId: "never-issued" })],
  ];

  it.each(refusedLogs)("S139.6 — captureSession over %s throws history_not_replayable, writing nothing", async (_label, tamper) => {
    const { open, rows, puts, engine, layer } = rowsOverSimulationSave();
    const loaded = await open().loadGame("w104");

    const row = rows.get(loaded.sessionId)!;
    const state = engine.deserialize(row.blob);
    if (!state.ok || !state.value) throw new Error("expected the loaded row to deserialize");
    const tampered = structuredClone(state.value);
    const first = tampered.actionLog[0] as { params?: Record<string, unknown> };
    expect(first.params?.["targetId"]).toBeTypeOf("string");
    first.params = tamper(first.params);
    rows.set(loaded.sessionId, { ...row, blob: engine.serialize(tampered) });
    const before = puts();

    await expect(layer().captureSession(loaded.sessionId, "tampered")).rejects.toMatchObject({ operation: "captureSession", code: "history_not_replayable" });
    expect(puts()).toBe(before);
  });
});

/**
 * S137 — world-graph's `advance` now refuses a `params` key 12 §6 does not declare. No state
 * shape moves, so `kindVersion` stays `1.0.0`, and a save written before the change must load,
 * stay `replayCompatible`, re-run whole, and play on (S137.6).
 */
describe("S137 — world-graph saves under acceptance-is-declaration", () => {
  it("S137.6 — a 1.0.0 save from before the change loads replayCompatible, re-runs whole, and plays on", async () => {
    const parsed = JSON.parse(loadSaveBlob("world-graph-active")) as { kindVersion: string; state: { actionLog: unknown[] } };
    expect(parsed.kindVersion).toBe("1.0.0");
    const { open, rows } = rowsOverSave("world-graph-active");
    const store = open();

    const loaded = await store.loadGame("w104");
    expect(rows.get(loaded.sessionId)!.replayCompatible).toBe(true);
    await expect(store.branchSession(loaded.sessionId, parsed.state.actionLog.length)).resolves.toBeDefined();
    expect((await store.submitAction(loaded.sessionId, "advance_ticks", { ticks: 1 })).ok).toBe(true);
  });
});

/**
 * S170 — a save written by the published 0.13.0 package, before S137, whose log carries a
 * `hire_staff` key world-graph does not declare (`shift`). Produced once by that package, not by
 * `capture-save-fixtures.ts`, so it is not in `SAVE_FIXTURES`; the producer command is in the
 * pull request that committed it. The save loads and plays on, because loading re-runs nothing.
 * Branching and capturing re-run the log, and refuse with `history_not_replayable`.
 */
describe("S170 — a 0.13.0 world-graph save carrying an undeclared key", () => {
  const name = "world-graph-0.13.0-undeclared-key";
  const overSave = () => rowsOverSave(name, "world-graph");

  it("is the published package's save, and its log holds the undeclared key", () => {
    const parsed = JSON.parse(loadSaveBlob(name)) as { engineVersion: string; state: { actionLog: { actionId?: string; params?: Record<string, unknown> }[] } };
    expect(parsed.engineVersion).toBe("0.13.0");
    expect(parsed.state.actionLog.find((entry) => entry.actionId === "hire_staff")?.params).toMatchObject({ shift: "night" });
  });

  it("S170.3 — loads replayCompatible and accepts a further action", async () => {
    const { open, rows } = overSave();
    const store = open();

    const loaded = await store.loadGame("w104");
    expect(rows.get(loaded.sessionId)!.replayCompatible).toBe(true);
    expect((await store.submitAction(loaded.sessionId, "advance_ticks", { ticks: 1 })).ok).toBe(true);
    expect(rows.get(loaded.sessionId)!.replayCompatible).toBe(true);
  });

  it("S170.4 — branchSession and captureSession over it throw history_not_replayable, writing nothing", async () => {
    const { open, layer, rows, puts } = overSave();
    const loaded = await open().loadGame("w104");
    const length = (JSON.parse(rows.get(loaded.sessionId)!.blob) as { actionLog: unknown[] }).actionLog.length;
    const before = puts();

    await expect(open().branchSession(loaded.sessionId, length)).rejects.toMatchObject({ operation: "branchSession", code: "history_not_replayable" });
    await expect(layer().captureSession(loaded.sessionId, "s170")).rejects.toMatchObject({ operation: "captureSession", code: "history_not_replayable" });
    expect(puts()).toBe(before);
  });
});
