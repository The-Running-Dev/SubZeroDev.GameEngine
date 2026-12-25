/**
 * A test host adapter for S150.5: not the benchmark's own. Records live as JSON text, as a
 * row in a database would, and come back as fresh objects; session writes hold §7.2's
 * compare-and-swap rule. The default export is an asynchronous factory, as a host's
 * connection-backed one would be.
 */
import { SESSION_PERSISTENCE_CONFLICT, type SessionPersistence, type StoredSaveRecord, type StoredSessionRecord } from "../../../src/core/session/types.js";

export default async function createTestAdapter(): Promise<SessionPersistence> {
  const sessions = new Map<string, string>();
  const saves = new Map<string, string>();
  const read = <T>(text: string | undefined): T | undefined => (text === undefined ? undefined : (JSON.parse(text) as T));
  return {
    sessions: {
      get: async (sessionId) => read<StoredSessionRecord>(sessions.get(sessionId)),
      put: async (record) => {
        const stored = read<StoredSessionRecord>(sessions.get(record.sessionId));
        if (stored && stored.revision !== record.revision - 1) throw Object.assign(new Error("revision conflict"), { name: SESSION_PERSISTENCE_CONFLICT });
        sessions.set(record.sessionId, JSON.stringify(record));
      },
      delete: async (sessionId, expectedRevision) => {
        if (read<StoredSessionRecord>(sessions.get(sessionId))?.revision !== expectedRevision) throw Object.assign(new Error("revision conflict"), { name: SESSION_PERSISTENCE_CONFLICT });
        sessions.delete(sessionId);
      },
    },
    saves: {
      get: async (saveId) => read<StoredSaveRecord>(saves.get(saveId)),
      put: async (record) => { saves.set(record.saveId, JSON.stringify(record)); },
      listByProfile: async (profileId) => [...saves.values()].map((text) => JSON.parse(text) as StoredSaveRecord).filter((row) => row.profileId === profileId),
      delete: async (saveId, expectedSavedAt) => { if (read<StoredSaveRecord>(saves.get(saveId))?.savedAt === expectedSavedAt) saves.delete(saveId); },
    },
  };
}
