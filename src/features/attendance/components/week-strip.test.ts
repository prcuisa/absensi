import { describe, expect, it } from "vitest";
import { buildWeek } from "./week-strip";
import { arcPoint, shiftFraction } from "./shift-arc";

describe("buildWeek", () => {
  it("lays out Monday..Sunday and classifies each day", () => {
    // 2026-12-10 is a Thursday.
    const week = buildWeek({
      today: "2026-12-10",
      workingDays: [1, 2, 3, 4, 5],
      sessions: [
        { work_date: "2026-12-07", late_minutes: 0 },
        { work_date: "2026-12-08", late_minutes: 12 },
      ],
    });
    expect(week.map((d) => d.date)).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
    expect(week.map((d) => d.state)).toEqual(["ontime", "late", "absent", "today", "upcoming", "off", "off"]);
  });

  it("marks today as done once a session exists, and Sunday weeks start on Monday", () => {
    const week = buildWeek({
      today: "2026-12-13",
      workingDays: [7],
      sessions: [{ work_date: "2026-12-13", late_minutes: 0 }],
    });
    expect(week[0].date).toBe("2026-12-07");
    expect(week[6].state).toBe("ontime");
  });
});

describe("shift arc geometry", () => {
  it("clamps fractions and maps start, middle and end onto the half circle", () => {
    expect(shiftFraction(5, 10, 20)).toBe(0);
    expect(shiftFraction(15, 10, 20)).toBe(0.5);
    expect(shiftFraction(25, 10, 20)).toBe(1);
    expect(shiftFraction(1, 5, 5)).toBe(0);
    const start = arcPoint(0);
    const top = arcPoint(0.5);
    const end = arcPoint(1);
    expect(start.y).toBeCloseTo(end.y);
    expect(start.x).toBeLessThan(top.x);
    expect(top.y).toBeLessThan(start.y);
    expect(end.x).toBeGreaterThan(top.x);
  });
});
