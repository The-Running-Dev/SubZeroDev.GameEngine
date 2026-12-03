/**
 * Per-entry checkpoints (20-contract.md §7.2, S176): the fingerprint of one committed log entry,
 * taken where it was committed, so a replay of a captured session can name the first step at
 * which it stopped matching rather than only the step whose output differed.
 *
 * The session layer and the replay runner both build checkpoints through `checkpointOf` over
 * the events a `createEventTap` collected around exactly one engine call, which is what keeps a
 * live digest and a replayed one comparable.
 */

import { canonicalize, sha256Hex } from "subzerodev-data-json";
import type { GameState } from "../kernel/types.js";
import type { Emitter, EngineEvent } from "../observability/types.js";
import { ENGINE_VERSION } from "../../version.js";
import type { SessionCheckpoint } from "./types.js";

/** `gameId` is opaque and differs between a session and its replay (§7.4), so both digests are
 *  taken with it replaced by this. */
const NORMALIZED_GAME_ID = "";

function digest(value: unknown): string {
  return `sha-256:${sha256Hex(canonicalize(value))}`;
}

function normalizedEvent(event: EngineEvent): EngineEvent {
  return event.scope === "game" ? { ...event, gameId: NORMALIZED_GAME_ID } : event;
}

/**
 * The checkpoint for the entry `state` just committed — the last of its `actionLog` — over the
 * `events` that entry's resolution emitted. Undefined when the events cannot be digested (a
 * non-finite number in a kind's event data): the entry then has no checkpoint, live and in a
 * replay alike, and the commit it rides on is never refused for it.
 */
export function checkpointOf(state: GameState, events: readonly EngineEvent[]): SessionCheckpoint | undefined {
  try {
    return {
      seq: state.actionLog.length - 1,
      engineVersion: ENGINE_VERSION,
      state: digest({ ...state, gameId: NORMALIZED_GAME_ID }),
      events: digest(events.map(normalizedEvent)),
    };
  } catch {
    return undefined;
  }
}

/** An emitter that records every event, in order, before forwarding it to `forward`. */
export interface EventTap extends Emitter {
  /** The events recorded since the last `take`, which are then forgotten. */
  take(): EngineEvent[];
}

export function createEventTap(forward?: Emitter): EventTap {
  let buffer: EngineEvent[] = [];
  return {
    emit(event) {
      buffer.push(event);
      forward?.emit(event);
    },
    take() {
      const taken = buffer;
      buffer = [];
      return taken;
    },
  };
}
