/**
 * Benchmark-only: an in-memory `SessionPersistence` that counts, sizes and times every call
 * (S148.1). It holds §7.2's compare-and-swap rule and copies records both ways, as a real
 * database would, so the store pays the same copies it would against one.
 */
import { performance } from "node:perf_hooks";
import {
  SESSION_PERSISTENCE_CONFLICT,
  type SessionPersistence,
  type StoredSaveRecord,
  type StoredSessionRecord,
} from "../src/core/session/types.js";

export const ADAPTER_OPERATIONS = [
  "sessions.get", "sessions.put", "saves.get", "saves.put", "saves.listByProfile", "saves.delete",
] as const;
export type AdapterOperation = (typeof ADAPTER_OPERATIONS)[number];

export interface AdapterTotals {
  readonly calls: Readonly<Record<AdapterOperation, number>>;
  readonly timeMs: Readonly<Record<AdapterOperation, number>>;
  readonly bytesWritten: { readonly sessions: number; readonly saves: number };
}

export interface InstrumentedPersistence {
  readonly persistence: SessionPersistence;
  /** A copy of the running totals; subtract two to attribute calls to one command. */
  totals(): AdapterTotals;
  /** Byte length of every session blob written, in write order. */
  readonly sessionBlobBytes: readonly number[];
  /** Byte length of every save blob written, in write order. */
  readonly saveBlobBytes: readonly number[];
  /** The most recently written blob for a session — the state the store committed. */
  lastBlob(sessionId: string): string | undefined;
}

const zero = (): Record<AdapterOperation, number> =>
  Object.fromEntries(ADAPTER_OPERATIONS.map((op) => [op, 0])) as Record<AdapterOperation, number>;

export function createInstrumentedPersistence(): InstrumentedPersistence {
  const sessions = new Map<string, StoredSessionRecord>();
  const saves = new Map<string, StoredSaveRecord>();
  const calls = zero();
  const timeMs = zero();
  const bytesWritten = { sessions: 0, saves: 0 };
  const sessionBlobBytes: number[] = [];
  const saveBlobBytes: number[] = [];

  async function timed<T>(op: AdapterOperation, body: () => T): Promise<T> {
    calls[op] += 1;
    const start = performance.now();
    try {
      return body();
    } finally {
      timeMs[op] += performance.now() - start;
    }
  }

  const persistence: SessionPersistence = {
    sessions: {
      get: (sessionId) => timed("sessions.get", () => {
        const row = sessions.get(sessionId);
        return row ? { ...row } : undefined;
      }),
      put: (record) => timed("sessions.put", () => {
        const stored = sessions.get(record.sessionId);
        if (stored && stored.revision !== record.revision - 1) throw Object.assign(new Error("revision conflict"), { name: SESSION_PERSISTENCE_CONFLICT });
        const bytes = Buffer.byteLength(record.blob, "utf8");
        bytesWritten.sessions += bytes;
        sessionBlobBytes.push(bytes);
        sessions.set(record.sessionId, { ...record });
      }),
    },
    saves: {
      get: (saveId) => timed("saves.get", () => {
        const row = saves.get(saveId);
        return row ? { ...row } : undefined;
      }),
      put: (record) => timed("saves.put", () => {
        const bytes = Buffer.byteLength(record.blob, "utf8");
        bytesWritten.saves += bytes;
        saveBlobBytes.push(bytes);
        saves.set(record.saveId, { ...record });
      }),
      listByProfile: (profileId) => timed("saves.listByProfile", () =>
        [...saves.values()].filter((row) => row.profileId === profileId).map((row) => ({ ...row }))),
      delete: (saveId, expectedSavedAt) => timed("saves.delete", () => {
        if (saves.get(saveId)?.savedAt === expectedSavedAt) saves.delete(saveId);
      }),
    },
  };

  return {
    persistence,
    totals: () => ({ calls: { ...calls }, timeMs: { ...timeMs }, bytesWritten: { ...bytesWritten } }),
    sessionBlobBytes,
    saveBlobBytes,
    lastBlob: (sessionId) => sessions.get(sessionId)?.blob,
  };
}

/** `after - before`, per operation. */
export function difference(after: AdapterTotals, before: AdapterTotals): AdapterTotals {
  const minus = (a: Readonly<Record<AdapterOperation, number>>, b: Readonly<Record<AdapterOperation, number>>) =>
    Object.fromEntries(ADAPTER_OPERATIONS.map((op) => [op, a[op] - b[op]])) as Record<AdapterOperation, number>;
  return {
    calls: minus(after.calls, before.calls),
    timeMs: minus(after.timeMs, before.timeMs),
    bytesWritten: { sessions: after.bytesWritten.sessions - before.bytesWritten.sessions, saves: after.bytesWritten.saves - before.bytesWritten.saves },
  };
}

export const totalTimeMs = (totals: AdapterTotals): number => ADAPTER_OPERATIONS.reduce((sum, op) => sum + totals.timeMs[op], 0);
