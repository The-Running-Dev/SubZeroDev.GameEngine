/**
 * The session events (05 §8.1, S174): what the session layer records about the work it does
 * above the pure engine — replay, persistence and capture — for an operator who must not read
 * game state to see it. Every one is `scope: "system"`, carries no seed, profile id or player
 * text (§3.2), and leaves the store only through its boundary sink, stamped like any other
 * record (§6). None enters `GameState`, a save or a fixture.
 *
 * Severity is fixed per name (§7), so it is paired with the name here, as `CORE_EVENTS` does.
 */

import type { EventName, Severity } from "../observability/types.js";

interface SessionEventDef {
  readonly name: EventName;
  readonly severity: Severity;
}

export const SESSION_EVENTS = {
  replayCompleted: { name: "session.replay.completed", severity: "info" },
  replayRefused: { name: "session.replay.refused", severity: "warn" },
  saveWritten: { name: "session.save.written", severity: "info" },
  loadCompleted: { name: "session.load.completed", severity: "info" },
  captureCompleted: { name: "session.capture.completed", severity: "info" },
} as const satisfies Record<string, SessionEventDef>;

const ISO_8601 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:?\d{2})$/;

/** Days from 1970-01-01 to a proleptic Gregorian date — integer arithmetic only. */
function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/**
 * One `Clock.now()` reading (06 §5.4: ISO-8601) as milliseconds since the epoch, or `undefined`
 * when it is not ISO-8601 with a date, a time and a zone. Parsed by hand: the determinism guard
 * keeps `Date` out of `src/`, and the clock's own module is its one sanctioned reader.
 */
export function isoToEpochMs(reading: string): number | undefined {
  const match = ISO_8601.exec(reading);
  if (!match) return undefined;
  const [, y, mo, d, h, mi, s, fraction, zone] = match;
  const month = Number(mo);
  const day = Number(d);
  const hour = Number(h);
  const minute = Number(mi);
  const second = s === undefined ? 0 : Number(s);
  const year = Number(y);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return undefined;
  if (hour > 23 || minute > 59 || second > 60) return undefined;
  const millis = fraction === undefined ? 0 : Number(fraction.slice(0, 3).padEnd(3, "0"));
  let offsetMinutes = 0;
  if (zone !== "Z") {
    const digits = zone!.slice(1).replace(":", "");
    const offsetHours = Number(digits.slice(0, 2));
    const offsetMins = Number(digits.slice(2));
    if (digits.length !== 4 || offsetHours > 23 || offsetMins > 59) return undefined;
    offsetMinutes = (offsetHours * 60 + offsetMins) * (zone!.startsWith("-") ? -1 : 1);
  }
  const days = daysFromCivil(year, month, day);
  return ((days * 24 + hour) * 60 + minute - offsetMinutes) * 60_000 + second * 1000 + millis;
}

/** `end - start` in milliseconds, for two readings of the same `Clock`; `undefined` when
 *  either is not ISO-8601, or the clock stepped backwards, so a malformed or adjusted host clock
 *  yields no duration rather than a wrong one. */
export function elapsedMs(start: string, end: string): number | undefined {
  const from = isoToEpochMs(start);
  const to = isoToEpochMs(end);
  return from === undefined || to === undefined || to < from ? undefined : to - from;
}
