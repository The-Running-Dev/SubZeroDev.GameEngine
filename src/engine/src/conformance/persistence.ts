/**
 * The `SessionPersistence` conformance suite (20-contract §7.5).
 *
 * It drives an adapter through the port alone and reports every rule of §7.2 and §7.4 the
 * adapter breaks. The records are genuine: their blobs and checkpoints come from playing the
 * shipped Hollow Moon campaign, so an adapter that reads the blob (the local host's file store
 * does) is checked by the same suite as one that stores it opaquely.
 */

import hollowMoon from "../../campaigns/hollow-moon.campaign.json" with { type: "json" };
import { createEngine } from "../core/kernel/engine.js";
import type { KindRegistry } from "../core/kernel/types.js";
import { createSessionLayer } from "../core/session/store.js";
import {
  SESSION_PERSISTENCE_CONFLICT,
  type SessionInitialization,
  type SessionPersistence,
  type StoredSaveRecord,
  type StoredSessionRecord,
} from "../core/session/types.js";
import { buildValidatedContentRegistry } from "../core/validation/tiered.js";
import { storyGraphKind } from "../kinds/story-graph/kind.js";
import { fromPortable, type PortableCampaign } from "../portable/format.js";

/** What a failure is about. 20-contract §7.5 says what each one requires. */
export type PersistenceCheck =
  | "session.fields"
  | "session.initialization"
  | "session.checkpoints"
  | "session.update"
  | "session.stale-write"
  | "session.unknown"
  | "session.delete"
  | "session.delete-conflict"
  | "save.fields"
  | "save.initialization"
  | "save.unknown"
  | "save.list"
  | "save.delete"
  | "save.delete-conflict";

export interface PersistenceCheckFailure {
  readonly check: PersistenceCheck;
  /** For a developer reading a test log, never for a player. */
  readonly message: string;
}

const CREATED_AT = "2026-01-02T03:04:05.006Z";
const LATER = "2026-01-02T03:04:06.007Z";

/** The three things a record can say about its initialization; §7.2 keeps all of them apart. */
const INITIALIZATIONS: readonly (readonly [label: string, value: SessionInitialization | undefined])[] = [
  ["a missing initialization", undefined],
  ["an empty initialization", {}],
  ["a filled initialization", { kindProfileData: { label: "Луна ☾", nested: { list: [1, "two", null, true], empty: {} } } }],
];

interface Fixtures {
  /** The session as created, and as its first accepted action left it. */
  readonly created: StoredSessionRecord;
  readonly played: StoredSessionRecord;
  readonly save: StoredSaveRecord;
}

type Report = (message: string) => void;

interface Context {
  readonly persistence: SessionPersistence;
  readonly fixtures: Fixtures;
  /** A session as first written: revision 0, a new id, no optional field unless given. */
  session(fields?: Partial<StoredSessionRecord>): StoredSessionRecord;
  /** A save under a new id, and a new profile unless given. */
  save(fields?: Partial<StoredSaveRecord>): StoredSaveRecord;
  /** `saves.put`, remembered so the suite can delete what it wrote. */
  putSave(record: StoredSaveRecord): Promise<void>;
}

const newProfile = (): string => `conformance-${crypto.randomUUID()}`;

/** Plays Hollow Moon one action in and saves it, keeping the records the store wrote. */
async function playFixtures(): Promise<Fixtures> {
  const kinds = { "story-graph": storyGraphKind } as unknown as KindRegistry;
  const { built } = fromPortable(hollowMoon as unknown as PortableCampaign);
  const validated = buildValidatedContentRegistry([built], kinds);
  if (validated.value === undefined) throw new Error("the conformance suite's own campaign does not validate");
  const registry = validated.value;

  const sessions: StoredSessionRecord[] = [];
  let save: StoredSaveRecord | undefined;
  const layer = createSessionLayer({
    engine: createEngine({ kinds, registry }),
    registry,
    persistence: {
      sessions: {
        get: async () => sessions.at(-1),
        put: async (record) => {
          sessions.push(structuredClone(record));
        },
        delete: async () => undefined,
      },
      saves: {
        get: async () => save,
        put: async (record) => {
          save = structuredClone(record);
        },
        listByProfile: async () => [],
        delete: async () => undefined,
      },
    },
  });
  const { sessionId } = await layer.createSession({ campaignId: hollowMoon.campaign.id, seed: "conformance-Луна-☾", profileId: "conformance" });
  const played = await layer.submitAction(sessionId, "travel-road");
  if (!played.ok) throw new Error("the conformance suite's own campaign refused its action");
  await layer.saveGame(sessionId);
  const [created, afterAction] = sessions;
  if (created === undefined || afterAction?.checkpoints === undefined || save === undefined) throw new Error("the conformance suite captured no records");
  return { created, played: afterAction, save };
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/**
 * The path of the first difference, or `undefined` when the two hold the same data. Key order is
 * ignored, because a JSON column may not keep it, and so is a property present as `undefined`.
 */
function difference(expected: unknown, actual: unknown, path = "record"): string | undefined {
  if (Object.is(expected, actual)) return undefined;
  if (!isObject(expected) || !isObject(actual) || Array.isArray(expected) !== Array.isArray(actual)) return path;
  if (Array.isArray(expected) && Array.isArray(actual) && expected.length !== actual.length) return `${path}.length`;
  for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    const found = difference(expected[key], actual[key], `${path}.${key}`);
    if (found !== undefined) return found;
  }
  return undefined;
}

function compare(report: Report, what: string, expected: unknown, actual: unknown): void {
  if (expected !== undefined && actual === undefined) return report(`${what}: nothing was returned`);
  const path = difference(expected, actual);
  if (path !== undefined) report(`${what}: ${path} is not what was stored`);
}

function describeThrown(thrown: unknown): string {
  return thrown instanceof Error ? `${thrown.name}: ${thrown.message}` : String(thrown);
}

const isConflict = (thrown: unknown): boolean => isObject(thrown) && thrown["name"] === SESSION_PERSISTENCE_CONFLICT;

/** Whether `operation` threw; a throw without the conflict brand is reported. */
async function refused(report: Report, what: string, operation: () => Promise<void>): Promise<boolean> {
  try {
    await operation();
    return false;
  } catch (thrown) {
    if (!isConflict(thrown)) report(`${what}: threw without the ${SESSION_PERSISTENCE_CONFLICT} name (${describeThrown(thrown)})`);
    return true;
  }
}

type Check = (context: Context, report: Report) => Promise<void>;

const CHECKS: Readonly<Record<PersistenceCheck, Check>> = {
  "session.fields": async ({ persistence: { sessions }, session }, report) => {
    const full = session({ profileId: newProfile(), attemptCounter: 3, replayCompatible: true });
    const minimal = session({ replayCompatible: false, updatedAt: LATER });
    await sessions.put(full);
    await sessions.put(minimal);
    compare(report, "a session with a profile", full, await sessions.get(full.sessionId));
    compare(report, "a session with no optional field", minimal, await sessions.get(minimal.sessionId));
  },

  "session.initialization": async ({ persistence: { sessions }, session }, report) => {
    for (const [label, initialization] of INITIALIZATIONS) {
      const record = session(initialization === undefined ? {} : { initialization });
      await sessions.put(record);
      compare(report, label, record, await sessions.get(record.sessionId));
    }
  },

  "session.checkpoints": async ({ persistence: { sessions }, session }, report) => {
    const digest = (digit: string): string => `sha-256:${digit.repeat(64)}`;
    const checkpoints = [0, 1, 2].map((seq) => ({ seq, engineVersion: `0.0.${seq}`, state: digest(`${seq}`), events: digest(`${seq + 3}`) }));
    const recorded = session({ checkpoints });
    const unrecorded = session();
    await sessions.put(recorded);
    await sessions.put(unrecorded);
    compare(report, "recorded checkpoints", recorded, await sessions.get(recorded.sessionId));
    compare(report, "absent checkpoints", unrecorded, await sessions.get(unrecorded.sessionId));
  },

  "session.update": async ({ persistence: { sessions }, fixtures, session }, report) => {
    const first = session();
    const next = played(first, fixtures);
    await sessions.put(first);
    await sessions.put(next);
    compare(report, "a session written at its next revision", next, await sessions.get(first.sessionId));
  },

  "session.stale-write": async ({ persistence: { sessions }, fixtures, session }, report) => {
    const first = session();
    const winner = played(first, fixtures);
    // A second writer that read revision 0 too, so it writes the revision already stored.
    const loser: StoredSessionRecord = { ...winner, attemptCounter: first.attemptCounter + 1, replayCompatible: first.replayCompatible };
    await sessions.put(first);
    await sessions.put(winner);
    const conflict = await refused(report, "a stale write", () => sessions.put(loser));
    const stored = await sessions.get(first.sessionId);
    if (conflict) compare(report, "the stored session after a refused stale write", winner, stored);
    else compare(report, "a stale write that resolved", loser, stored);
  },

  "session.unknown": async ({ persistence: { sessions } }, report) => {
    if ((await sessions.get(crypto.randomUUID())) !== undefined) report("a session id never written did not read as undefined");
  },

  "session.delete": async ({ persistence: { sessions, saves }, fixtures, session, save, putSave }, report) => {
    const profileId = newProfile();
    const first = session({ profileId });
    const removed = played(first, fixtures);
    const kept = session({ profileId });
    const saved = save({ profileId });
    await sessions.put(first);
    await sessions.put(removed);
    await sessions.put(kept);
    await putSave(saved);
    // Compared as read back, so an adapter that loses a field fails that check and not this one.
    const keptBefore = await sessions.get(kept.sessionId);
    const savedBefore = await saves.get(saved.saveId);
    await sessions.delete(removed.sessionId, removed.revision);
    if ((await sessions.get(removed.sessionId)) !== undefined) report("a session deleted at its stored revision can still be read");
    compare(report, "another session of the same profile", keptBefore, await sessions.get(kept.sessionId));
    compare(report, "a save of the same profile", savedBefore, await saves.get(saved.saveId));
    // A writer still holding the deleted record: refused, or really stored, as for a stale write.
    const late = played(removed, fixtures);
    const conflict = await refused(report, "a write after a delete", () => sessions.put(late));
    const stored = await sessions.get(late.sessionId);
    if (!conflict) {
      if (stored?.revision !== late.revision) report("a write after a delete resolved without storing it");
    } else if (stored !== undefined) report("a refused write after a delete stored the session");
  },

  "session.delete-conflict": async ({ persistence: { sessions }, fixtures, session }, report) => {
    const first = session();
    const winner = played(first, fixtures);
    await sessions.put(first);
    await sessions.put(winner);
    const before = await sessions.get(first.sessionId);
    const mustRefuse = async (what: string, sessionId: string, revision: number): Promise<void> => {
      if (!(await refused(report, what, () => sessions.delete(sessionId, revision)))) {
        report(`${what} resolved instead of throwing a ${SESSION_PERSISTENCE_CONFLICT}`);
      }
    };
    await mustRefuse("a delete at a stale revision", first.sessionId, first.revision);
    compare(report, "the session after a refused delete", before, await sessions.get(first.sessionId));
    await mustRefuse("a delete of a session never written", crypto.randomUUID(), 0);
    await sessions.delete(winner.sessionId, winner.revision);
    await mustRefuse("a delete of a session already deleted", winner.sessionId, winner.revision);
  },

  "save.fields": async ({ persistence: { saves }, save, putSave }, report) => {
    const record = save();
    await putSave(record);
    compare(report, "a save", record, await saves.get(record.saveId));
  },

  "save.initialization": async ({ persistence: { saves }, save, putSave }, report) => {
    for (const [label, initialization] of INITIALIZATIONS) {
      const record = save(initialization === undefined ? {} : { initialization });
      await putSave(record);
      compare(report, label, record, await saves.get(record.saveId));
    }
  },

  "save.unknown": async ({ persistence: { saves } }, report) => {
    if ((await saves.get(crypto.randomUUID())) !== undefined) report("a save id never written did not read as undefined");
  },

  "save.list": async ({ persistence: { saves }, save, putSave }, report) => {
    const profileId = newProfile();
    const own = [save({ profileId }), save({ profileId, savedAt: LATER })];
    const other = save();
    for (const record of [...own, other]) await putSave(record);

    const listed = await saves.listByProfile(profileId);
    for (const record of own) {
      const found = listed.filter((entry) => entry.saveId === record.saveId);
      if (found.length !== 1) report(`a profile's save was listed ${found.length} times, not once`);
      else compare(report, "a listed save", record, found[0]);
    }
    const foreign = listed.filter((entry) => !own.some((record) => record.saveId === entry.saveId)).length;
    if (foreign > 0) report(`${foreign} save(s) the profile does not own were listed for it`);
    if ((await saves.listByProfile(newProfile())).length !== 0) report("a profile with no saves did not list as empty");
  },

  "save.delete": async ({ persistence: { saves }, save, putSave }, report) => {
    const profileId = newProfile();
    const removed = save({ profileId });
    const kept = save({ profileId });
    await putSave(removed);
    await putSave(kept);
    await saves.delete(removed.saveId, removed.savedAt);
    if ((await saves.get(removed.saveId)) !== undefined) report("a save deleted with its stored savedAt can still be read");
    if ((await saves.listByProfile(profileId)).some((entry) => entry.saveId === removed.saveId)) report("a deleted save is still listed");
    compare(report, "another save of the same profile", kept, await saves.get(kept.saveId));
  },

  "save.delete-conflict": async ({ persistence: { saves }, save, putSave }, report) => {
    // §7.4's interleaving: a player lists `seen`, another writer replaces it, the delete arrives.
    const seen = save();
    const replaced: StoredSaveRecord = { ...seen, savedAt: LATER };
    await putSave(seen);
    await putSave(replaced);
    if (!(await refused(report, "a delete whose savedAt is stale", () => saves.delete(seen.saveId, seen.savedAt)))) {
      report(`a delete whose savedAt is stale resolved instead of throwing a ${SESSION_PERSISTENCE_CONFLICT}`);
    }
    compare(report, "the save after a refused delete", replaced, await saves.get(seen.saveId));
  },
};

/**
 * `first` after one accepted action. `attemptCounter` jumps by more than one, because a rejected
 * submission advances it without a write, so an adapter that compares it refuses a valid write.
 */
function played(first: StoredSessionRecord, fixtures: Fixtures): StoredSessionRecord {
  const { blob, checkpoints } = fixtures.played;
  return {
    ...first,
    blob,
    attemptCounter: first.attemptCounter + 5,
    revision: first.revision + 1,
    replayCompatible: !first.replayCompatible,
    updatedAt: LATER,
    ...(checkpoints === undefined ? {} : { checkpoints }),
  };
}

/**
 * Checks `persistence` against every rule of 20-contract §7.5. An empty result is a pass; each
 * failure is one broken expectation, so one check can report more than one.
 *
 * Every id and profile is new to each call, and the suite deletes the sessions and saves it
 * wrote through the adapter's own `delete` methods. An adapter whose `delete` fails leaves
 * records behind, so still run it against a store you can discard.
 */
export async function checkSessionPersistence(persistence: SessionPersistence): Promise<readonly PersistenceCheckFailure[]> {
  const fixtures = await playFixtures();
  const session = { ...fixtures.created };
  for (const field of ["checkpoints", "initialization", "profileId"] as const) delete session[field];
  const save = { ...fixtures.save };
  delete save.initialization;
  const written: StoredSaveRecord[] = [];
  const sessionIds = new Set<string>();
  const context: Context = {
    persistence: {
      sessions: {
        get: (sessionId) => persistence.sessions.get(sessionId),
        put: (record) => {
          sessionIds.add(record.sessionId);
          return persistence.sessions.put(record);
        },
        delete: (sessionId, revision) => persistence.sessions.delete(sessionId, revision),
      },
      saves: persistence.saves,
    },
    fixtures,
    session: (fields) => ({ ...session, sessionId: crypto.randomUUID(), createdAt: CREATED_AT, updatedAt: CREATED_AT, ...fields }),
    save: (fields) => ({ ...save, saveId: crypto.randomUUID(), profileId: newProfile(), savedAt: CREATED_AT, ...fields }),
    putSave: async (record) => {
      written.push(record);
      await persistence.saves.put(record);
    },
  };

  const failures: PersistenceCheckFailure[] = [];
  for (const [check, run] of Object.entries(CHECKS) as [PersistenceCheck, Check][]) {
    const report: Report = (message) => failures.push({ check, message });
    try {
      await run(context, report);
    } catch (thrown) {
      report(`the adapter threw (${describeThrown(thrown)})`);
    }
  }

  for (const { saveId, savedAt } of written) {
    // Cleanup only: a save already gone, or written twice, refuses one of these.
    try {
      await persistence.saves.delete(saveId, savedAt);
    } catch {
      continue;
    }
  }
  for (const sessionId of sessionIds) {
    // Cleanup only: what an adapter refuses or cannot read stays behind.
    try {
      const stored = await persistence.sessions.get(sessionId);
      if (stored) await persistence.sessions.delete(sessionId, stored.revision);
    } catch {
      continue;
    }
  }
  return failures;
}
