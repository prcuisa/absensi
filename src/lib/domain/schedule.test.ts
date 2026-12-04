import { describe, expect, it } from "vitest";
import {
  earlyLeaveMinutes,
  formatDuration,
  lateMinutes,
  localDateString,
  resolveShiftWindow,
  workedSeconds,
  zonedInstant,
  type ShiftLike,
} from "./schedule";

const JKT = "Asia/Jakarta"; // UTC+7, no DST

const regular: ShiftLike = {
  id: "s1",
  name: "Reguler",
  startTime: "08:00",
  endTime: "17:00",
  breakMinutes: 60,
  graceMinutes: 10,
  earlyLeaveGraceMinutes: 0,
  workingDays: [1, 2, 3, 4, 5],
};

const night: ShiftLike = { ...regular, id: "s2", name: "Malam", startTime: "22:00", endTime: "06:00" };

describe("localDateString", () => {
  it("uses the organization timezone, not UTC", () => {
    // 2026-12-03 20:00 UTC = 2026-12-04 03:00 WIB
    expect(localDateString(new Date("2026-12-03T20:00:00Z"), JKT)).toBe("2026-12-04");
    expect(localDateString(new Date("2026-12-03T20:00:00Z"), "UTC")).toBe("2026-12-03");
  });
});

describe("resolveShiftWindow", () => {
  it("resolves a day shift to today", () => {
    const now = new Date("2026-12-04T01:05:00Z"); // Fri 08:05 WIB
    const w = resolveShiftWindow(now, regular, JKT);
    expect(w.workDate).toBe("2026-12-04");
    expect(w.scheduledStart.toISOString()).toBe("2026-12-04T01:00:00.000Z");
    expect(w.scheduledEnd.toISOString()).toBe("2026-12-04T10:00:00.000Z");
    expect(w.isWorkingDay).toBe(true);
    expect(w.isOvernight).toBe(false);
  });

  it("marks weekends as non-working days", () => {
    const sat = new Date("2026-12-05T02:00:00Z");
    expect(resolveShiftWindow(sat, regular, JKT).isWorkingDay).toBe(false);
  });

  it("assigns an overnight check-in after midnight to the previous day's shift", () => {
    // Thu 22:00 WIB shift, employee arrives late at Fri 00:30 WIB
    const now = new Date("2026-12-03T17:30:00Z");
    const w = resolveShiftWindow(now, night, JKT);
    expect(w.workDate).toBe("2026-12-03");
    expect(w.isOvernight).toBe(true);
    expect(w.scheduledStart.toISOString()).toBe("2026-12-03T15:00:00.000Z");
    expect(w.scheduledEnd.toISOString()).toBe("2026-12-03T23:00:00.000Z");
  });

  it("assigns an overnight check-in before the shift to today", () => {
    const now = new Date("2026-12-04T14:50:00Z"); // Fri 21:50 WIB
    const w = resolveShiftWindow(now, night, JKT);
    expect(w.workDate).toBe("2026-12-04");
    expect(w.scheduledEnd.toISOString()).toBe("2026-12-04T23:00:00.000Z");
  });

  it("does not pull a Monday-morning check-in into Sunday when Sunday is off", () => {
    const now = new Date("2026-12-06T18:00:00Z"); // Mon 01:00 WIB
    const w = resolveShiftWindow(now, night, JKT);
    expect(w.workDate).toBe("2026-12-07");
  });

  it("handles daylight-saving transitions (Europe/Berlin spring forward)", () => {
    const shift = { ...regular, workingDays: [1, 2, 3, 4, 5, 6, 7] };
    // 2026-03-29: clocks go 02:00 → 03:00; 08:00 local is 06:00 UTC (CEST)
    const w = resolveShiftWindow(new Date("2026-03-29T06:30:00Z"), shift, "Europe/Berlin");
    expect(w.scheduledStart.toISOString()).toBe("2026-03-29T06:00:00.000Z");
    const before = resolveShiftWindow(new Date("2026-03-28T07:30:00Z"), shift, "Europe/Berlin");
    expect(before.scheduledStart.toISOString()).toBe("2026-03-28T07:00:00.000Z");
  });
});

describe("zonedInstant", () => {
  it("converts local wall time to UTC", () => {
    expect(zonedInstant("2026-12-04", "08:00", JKT).toISOString()).toBe("2026-12-04T01:00:00.000Z");
    expect(zonedInstant("2026-12-04", "08:00:00", "Asia/Jayapura").toISOString()).toBe("2026-12-03T23:00:00.000Z");
  });

  it("rejects malformed times", () => {
    expect(() => zonedInstant("2026-12-04", "25:00", JKT)).toThrow();
    expect(() => zonedInstant("2026-12-04", "8am", JKT)).toThrow();
  });
});

describe("lateMinutes / earlyLeaveMinutes", () => {
  const start = new Date("2026-12-04T01:00:00Z");
  const end = new Date("2026-12-04T10:00:00Z");

  it("is on time within the grace period", () => {
    expect(lateMinutes(new Date("2026-12-04T01:10:00Z"), start, 10)).toBe(0);
    expect(lateMinutes(new Date("2026-12-04T00:45:00Z"), start, 10)).toBe(0);
  });

  it("counts full minutes from the scheduled start once grace is exceeded", () => {
    expect(lateMinutes(new Date("2026-12-04T01:11:00Z"), start, 10)).toBe(11);
    expect(lateMinutes(new Date("2026-12-04T02:00:59Z"), start, 10)).toBe(60);
  });

  it("computes early departure", () => {
    expect(earlyLeaveMinutes(new Date("2026-12-04T09:30:00Z"), end, 0)).toBe(30);
    expect(earlyLeaveMinutes(new Date("2026-12-04T09:55:00Z"), end, 5)).toBe(0);
    expect(earlyLeaveMinutes(new Date("2026-12-04T10:30:00Z"), end, 0)).toBe(0);
  });
});

describe("workedSeconds", () => {
  const checkInAt = new Date("2026-12-04T01:00:00Z");

  it("subtracts completed breaks", () => {
    expect(
      workedSeconds({
        checkInAt,
        checkOutAt: new Date("2026-12-04T10:00:00Z"),
        breakSeconds: 3600,
        breakStartedAt: null,
        now: new Date("2026-12-04T12:00:00Z"),
      }),
    ).toBe(8 * 3600);
  });

  it("subtracts an ongoing break while still working", () => {
    expect(
      workedSeconds({
        checkInAt,
        checkOutAt: null,
        breakSeconds: 0,
        breakStartedAt: new Date("2026-12-04T05:00:00Z"),
        now: new Date("2026-12-04T05:30:00Z"),
      }),
    ).toBe(4 * 3600);
  });

  it("is zero without a check-in", () => {
    expect(workedSeconds({ checkInAt: null, checkOutAt: null, breakSeconds: 0, breakStartedAt: null, now: new Date() })).toBe(0);
  });

  it("formats durations", () => {
    expect(formatDuration(8 * 3600 + 5 * 60)).toBe("8j 05m");
  });
});
