/**
 * S201: the persistence conformance suite passes an adapter that keeps the port's rules, and
 * names the rule for one that breaks it. Each broken adapter is the conforming one with a single
 * change, so a failure reported for it can only come from that change. The local host's file
 * store runs through the same suite in `cli/local/saves.test.ts`.
 */

import { describe, expect, it } from "vitest";
import { SESSION_PERSISTENCE_CONFLICT, type SessionPersistence, type StoredSaveRecord, type StoredSessionRecord } from "../core/session/types.js";
import { checkSessionPersistence } from "./persistence.js";

function conflict(): Error {
  const error = new Error("another writer got there first");
  error.name = SESSION_PERSISTENCE_CONFLICT;
  return error;
}

interface Tables {
  readonly sessions: Map<string, StoredSessionRecord>;
  readonly saves: Map<string, StoredSaveRecord>;
}

interface Parts {
  readonly sessions?: Partial<SessionPersistence["sessions"]>;
  readonly saves?: Partial<SessionPersistence["saves"]>;
}

/** Detects concurrent writers, as an adapter over a shared database must. */
function adapter(change: (tables: Tables) => Parts = () => ({})): { persistence: SessionPersistence; tables: Tables } {
  const tables: Tables = { sessions: new Map(), saves: new Map() };
  const { sessions, saves } = tables;
  const changed = change(tables);
  const persistence: SessionPersistence = {
    sessions: {
      get: async (id) => structuredClone(sessions.get(id)),
      put: async (record) => {
        const stored = sessions.get(record.sessionId);
        if (stored !== undefined && stored.revision !== record.revision - 1) throw conflict();
        sessions.set(record.sessionId, structuredClone(record));
      },
      delete: async (id, revision) => {
        if (sessions.get(id)?.revision !== revision) throw conflict();
        sessions.delete(id);
      },
      ...changed.sessions,
    },
    saves: {
      get: async (id) => structuredClone(saves.get(id)),
      put: async (record) => {
        saves.set(record.saveId, structuredClone(record));
      },
      listByProfile: async (profileId) => [...saves.values()].filter((record) => record.profileId === profileId).reverse(),
      delete: async (id, savedAt) => {
        if (saves.get(id)?.savedAt !== savedAt) throw conflict();
        saves.delete(id);
      },
      ...changed.saves,
    },
  };
  return { persistence, tables };
}

/** The distinct checks that failed, in the suite's order. */
async function failed(persistence: SessionPersistence): Promise<string[]> {
  return [...new Set((await checkSessionPersistence(persistence)).map((failure) => failure.check))];
}

const sortedKeys = (_key: string, value: unknown): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? 1 : -1)))
    : value;

describe("S201.1 — a conforming adapter passes", () => {
  it("when it detects concurrent writers, and it is left with no save", async () => {
    const { persistence, tables } = adapter();
    expect(await checkSessionPersistence(persistence)).toEqual([]);
    expect(tables.saves.size).toBe(0);
  });

  it("when it is single-writer and accepts every session write", async () => {
    const { persistence } = adapter(({ sessions }) => ({ sessions: { put: async (record) => void sessions.set(record.sessionId, structuredClone(record)) } }));
    expect(await checkSessionPersistence(persistence)).toEqual([]);
  });

  it("when deleting a save already gone resolves", async () => {
    const { persistence } = adapter(({ saves }) => ({
      saves: {
        delete: async (id, savedAt) => {
          if (saves.has(id) && saves.get(id)?.savedAt !== savedAt) throw conflict();
          saves.delete(id);
        },
      },
    }));
    expect(await checkSessionPersistence(persistence)).toEqual([]);
  });

  it("when its storage reorders keys and returns absent fields as undefined", async () => {
    const { persistence } = adapter(({ sessions }) => ({
      sessions: {
        get: async (id) => {
          const record = sessions.get(id);
          if (record === undefined) return undefined;
          const reordered = JSON.parse(JSON.stringify(record, sortedKeys)) as StoredSessionRecord;
          return { checkpoints: undefined, initialization: undefined, profileId: undefined, ...reordered } as unknown as StoredSessionRecord;
        },
      },
    }));
    expect(await checkSessionPersistence(persistence)).toEqual([]);
  });

  it("twice over one store, because every id is new to each call", async () => {
    const { persistence } = adapter();
    expect(await checkSessionPersistence(persistence)).toEqual([]);
    expect(await checkSessionPersistence(persistence)).toEqual([]);
  });
});

describe("S201.2 — an adapter that breaks one rule is told which", () => {
  const BROKEN: readonly (readonly [defect: string, change: (tables: Tables) => Parts, checks: readonly string[]])[] = [
    [
      "drops checkpoints, as the first Postgres adapter did",
      ({ sessions }) => ({
        sessions: {
          get: async (id) => {
            const record = structuredClone(sessions.get(id));
            delete record?.checkpoints;
            return record;
          },
        },
      }),
      ["session.checkpoints", "session.update", "session.stale-write"],
    ],
    [
      "reads a missing session initialization as an empty one",
      ({ sessions }) => ({
        sessions: {
          get: async (id) => {
            const record = structuredClone(sessions.get(id));
            return record && { ...record, initialization: record.initialization ?? {} };
          },
        },
      }),
      ["session.fields", "session.initialization", "session.checkpoints", "session.update", "session.stale-write"],
    ],
    [
      "drops an empty save initialization",
      ({ saves }) => ({
        saves: {
          get: async (id) => {
            const record = structuredClone(saves.get(id));
            if (record?.initialization !== undefined && Object.keys(record.initialization).length === 0) delete record.initialization;
            return record;
          },
        },
      }),
      ["save.initialization"],
    ],
    [
      "drops the session's profile",
      ({ sessions }) => ({
        sessions: {
          get: async (id) => {
            const record = structuredClone(sessions.get(id));
            delete record?.profileId;
            return record;
          },
        },
      }),
      ["session.fields"],
    ],
    [
      "compares attemptCounter instead of revision",
      ({ sessions }) => ({
        sessions: {
          put: async (record) => {
            const stored = sessions.get(record.sessionId);
            if (stored !== undefined && stored.attemptCounter !== record.attemptCounter - 1) throw conflict();
            sessions.set(record.sessionId, structuredClone(record));
          },
        },
      }),
      ["session.update", "session.stale-write", "session.delete", "session.delete-conflict"],
    ],
    [
      "ignores a stale write without saying so",
      ({ sessions }) => ({
        sessions: {
          put: async (record) => {
            const stored = sessions.get(record.sessionId);
            if (stored === undefined || stored.revision === record.revision - 1) sessions.set(record.sessionId, structuredClone(record));
          },
        },
      }),
      ["session.stale-write"],
    ],
    [
      "refuses a stale write without the brand",
      ({ sessions }) => ({
        sessions: {
          put: async (record) => {
            const stored = sessions.get(record.sessionId);
            if (stored !== undefined && stored.revision !== record.revision - 1) throw new Error("serialization failure");
            sessions.set(record.sessionId, structuredClone(record));
          },
        },
      }),
      ["session.stale-write"],
    ],
    [
      "refuses a stale write after storing it",
      ({ sessions }) => ({
        sessions: {
          put: async (record) => {
            const stored = sessions.get(record.sessionId);
            sessions.set(record.sessionId, structuredClone(record));
            if (stored !== undefined && stored.revision !== record.revision - 1) throw conflict();
          },
        },
      }),
      ["session.stale-write"],
    ],
    ["throws for an unknown session", ({ sessions }) => ({
      sessions: {
        get: async (id) => {
          if (!sessions.has(id)) throw new Error("no row");
          return structuredClone(sessions.get(id));
        },
      },
    }), ["session.unknown", "session.delete"]],
    [
      "stores a save under its campaign and profile rather than its saveId",
      ({ saves }) => ({ saves: { put: async (record) => void saves.set(`${record.campaignId}/${record.profileId}`, structuredClone(record)) } }),
      ["save.fields", "save.initialization", "save.list", "save.delete", "save.delete-conflict"],
    ],
    ["answers an unknown save with another", ({ saves }) => ({
      saves: { get: async (id) => structuredClone(saves.get(id) ?? [...saves.values()][0]) },
    }), ["save.unknown", "save.delete"]],
    ["lists every profile's saves", ({ saves }) => ({ saves: { listByProfile: async () => [...saves.values()] } }), ["save.list"]],
    [
      "lists only the newest save",
      ({ saves }) => ({
        saves: { listByProfile: async (profileId) => [...saves.values()].filter((record) => record.profileId === profileId).slice(-1) },
      }),
      ["save.list"],
    ],
    ["never deletes", () => ({ saves: { delete: async () => undefined } }), ["save.delete", "save.delete-conflict"]],
    ["deletes whatever the stamp says", ({ saves }) => ({ saves: { delete: async (id) => void saves.delete(id) } }), ["save.delete-conflict"]],
    [
      "ignores a stale delete without saying so",
      ({ saves }) => ({
        saves: {
          delete: async (id, savedAt) => {
            if (saves.get(id)?.savedAt === savedAt) saves.delete(id);
          },
        },
      }),
      ["save.delete-conflict"],
    ],
    [
      "removes the save, then finds the stamp is stale",
      ({ saves }) => ({
        saves: {
          delete: async (id, savedAt) => {
            const stored = saves.get(id);
            saves.delete(id);
            if (stored?.savedAt !== savedAt) throw conflict();
          },
        },
      }),
      ["save.delete-conflict"],
    ],
    ["never deletes a session", () => ({ sessions: { delete: async () => undefined } }), ["session.delete", "session.delete-conflict"]],
    [
      "deletes another session than the one named",
      ({ sessions }) => ({
        sessions: {
          delete: async (id, revision) => {
            if (sessions.get(id)?.revision !== revision) throw conflict();
            sessions.delete([...sessions.keys()].find((other) => other !== id)!);
          },
        },
      }),
      ["session.delete", "session.delete-conflict"],
    ],
    [
      "deletes a profile's saves with its session",
      ({ sessions, saves }) => ({
        sessions: {
          delete: async (id, revision) => {
            const stored = sessions.get(id);
            if (stored?.revision !== revision) throw conflict();
            sessions.delete(id);
            for (const [saveId, record] of saves) if (record.profileId === stored.profileId) saves.delete(saveId);
          },
        },
      }),
      ["session.delete"],
    ],
    [
      "deletes whatever the revision says",
      ({ sessions }) => ({
        sessions: {
          delete: async (id) => {
            if (!sessions.delete(id)) throw conflict();
          },
        },
      }),
      ["session.delete-conflict"],
    ],
    [
      "ignores a stale session delete without saying so",
      ({ sessions }) => ({
        sessions: {
          delete: async (id, revision) => {
            if (sessions.get(id)?.revision === revision) sessions.delete(id);
          },
        },
      }),
      ["session.delete-conflict"],
    ],
    [
      "removes the session, then finds the revision is stale",
      ({ sessions }) => ({
        sessions: {
          delete: async (id, revision) => {
            const stored = sessions.get(id);
            sessions.delete(id);
            if (stored?.revision !== revision) throw conflict();
          },
        },
      }),
      ["session.delete-conflict"],
    ],
    [
      "drops a write after a delete without saying so",
      ({ sessions }) => ({
        sessions: {
          put: async (record) => {
            const stored = sessions.get(record.sessionId);
            if (stored === undefined && record.revision > 0) return;
            if (stored !== undefined && stored.revision !== record.revision - 1) throw conflict();
            sessions.set(record.sessionId, structuredClone(record));
          },
        },
      }),
      ["session.delete"],
    ],
  ];

  it.each(BROKEN)("%s", async (_defect, change, checks) => {
    expect(await failed(adapter(change).persistence)).toEqual(checks);
  });

  it("every check has rejected something", () => {
    expect(new Set(BROKEN.flatMap(([, , checks]) => checks)).size).toBe(14);
  });
});

describe("S201.3 — a failure is reported, never thrown", () => {
  it("a store that always throws fails every check, and each message carries the error", async () => {
    const down = async (): Promise<never> => {
      throw new Error("connection refused");
    };
    const failures = await checkSessionPersistence({ sessions: { get: down, put: down, delete: down }, saves: { get: down, put: down, listByProfile: down, delete: down } });
    expect(new Set(failures.map((failure) => failure.check)).size).toBe(14);
    for (const failure of failures) expect(failure.message).toContain("connection refused");
  });

  it("names the field that came back changed", async () => {
    const { persistence } = adapter(({ saves }) => ({
      saves: {
        get: async (id) => {
          const record = structuredClone(saves.get(id));
          return record && { ...record, savedAt: "2026-01-02 03:04:05" };
        },
      },
    }));
    expect(await checkSessionPersistence(persistence)).toContainEqual({ check: "save.fields", message: "a save: record.savedAt is not what was stored" });
  });
});
