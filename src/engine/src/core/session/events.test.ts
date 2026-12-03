import { describe, expect, it } from "vitest";

import { elapsedMs, isoToEpochMs, SESSION_EVENTS } from "./events.js";

describe("S174.2 — durations come from two Clock readings, parsed without Date", () => {
  it.each([
    ["1970-01-01T00:00:00Z", 0],
    ["1970-01-01T00:00:00.001Z", 1],
    ["1970-01-02T00:00:00.000Z", 86_400_000],
    ["2000-02-29T12:34:56.789Z", 951_827_696_789],
    ["2026-12-03T10:00:00.000Z", 1_796_292_000_000],
    ["2026-12-03T12:00:00+02:00", 1_796_292_000_000],
    ["2026-12-03T05:30:00-0430", 1_796_292_000_000],
    ["2026-12-03T10:00Z", 1_796_292_000_000],
    ["2026-12-03T10:00:00.5Z", 1_796_292_000_500],
    ["2026-12-03T10:00:00.123456Z", 1_796_292_000_123],
    ["1969-12-31T23:59:59.000Z", -1000],
  ])("%s is %d ms after the epoch", (reading, expected) => {
    expect(isoToEpochMs(reading)).toBe(expected);
  });

  it.each([
    "",
    "tick",
    "2026-12-03",
    "2026-12-03T10:00:00",
    "2026-13-03T10:00:00Z",
    "2026-12-00T10:00:00Z",
    "2026-12-03T24:00:00Z",
    "2026-12-03T10:60:00Z",
    "2026-12-03 10:00:00Z",
    "2026-02-29T10:00:00Z",
    "2026-04-31T10:00:00Z",
    "2026-12-03T10:00:00+24:00",
    "2026-12-03T10:00:00+02:60",
    "2026-12-03T10:00:00+0200:",
  ])("%j is not a reading", (reading) => {
    expect(isoToEpochMs(reading)).toBeUndefined();
  });

  it("elapsedMs is end minus start, across zones, and undefined when either reading fails", () => {
    expect(elapsedMs("2026-12-03T10:00:00.000Z", "2026-12-03T10:00:01.250Z")).toBe(1250);
    expect(elapsedMs("2026-12-03T12:00:00+02:00", "2026-12-03T10:00:00.040Z")).toBe(40);
    expect(elapsedMs("2026-12-03T10:00:00.000Z", "tick")).toBeUndefined();
    expect(elapsedMs("tick", "2026-12-03T10:00:00.000Z")).toBeUndefined();
  });

  it("elapsedMs is undefined when the clock stepped backwards, and zero for equal readings", () => {
    expect(elapsedMs("2026-12-03T10:00:01.000Z", "2026-12-03T10:00:00.000Z")).toBeUndefined();
    expect(elapsedMs("2026-12-03T10:00:00.000Z", "2026-12-03T10:00:00.000Z")).toBe(0);
    expect(isoToEpochMs("2024-02-29T00:00:00Z")).toBe(1_709_164_800_000);
  });

  it("every session event is a session.* name with a fixed severity", () => {
    for (const { name, severity } of Object.values(SESSION_EVENTS)) {
      expect(name.startsWith("session.")).toBe(true);
      expect(["info", "warn"]).toContain(severity);
    }
  });
});
