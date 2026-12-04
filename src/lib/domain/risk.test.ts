import { describe, expect, it } from "vitest";
import { evaluateRisk, levelForScore, type RiskInput } from "./risk";
import { DEFAULT_POLICY } from "./types";

const now = new Date("2026-12-04T01:05:00Z");
const office = { latitude: -6.175392, longitude: 106.827153 };

function input(overrides: Partial<RiskInput> = {}): RiskInput {
  return {
    serverNow: now,
    workMode: "wfo",
    policy: DEFAULT_POLICY,
    location: { ...office, latitude: office.latitude + 0.0002, accuracyM: 18, capturedAt: new Date(now.getTime() - 5_000) },
    geofence: { candidates: 1, withinGeofence: true, distanceM: 22, name: "Kantor Pusat" },
    previousEvents: [],
    clientCapturedAt: new Date(now.getTime() - 3_000),
    submittedOffline: false,
    ...overrides,
  };
}

const codes = (r: ReturnType<typeof evaluateRisk>) => r.rules.map((x) => x.code);

describe("evaluateRisk", () => {
  it("accepts a clean in-office check-in", () => {
    const r = evaluateRisk(input());
    expect(r).toMatchObject({ score: 0, level: "low", status: "accepted" });
  });

  it("rejects when location is missing", () => {
    const r = evaluateRisk(input({ location: null }));
    expect(r.status).toBe("rejected");
    expect(codes(r)).toContain("LOCATION_MISSING");
  });

  it("rejects a work mode the policy does not allow", () => {
    const r = evaluateRisk(input({ workMode: "wfa" }));
    expect(r.status).toBe("rejected");
    expect(codes(r)).toContain("WORK_MODE_NOT_ALLOWED");
  });

  it("flags WFO outside the geofence when the policy says flag", () => {
    const r = evaluateRisk(input({ geofence: { candidates: 1, withinGeofence: false, distanceM: 850, name: "Kantor Pusat" } }));
    expect(r.status).toBe("flagged");
    expect(r.level).toBe("high");
    expect(codes(r)).toEqual(["OUTSIDE_GEOFENCE"]);
  });

  it("rejects WFO outside the geofence when the policy says reject", () => {
    const r = evaluateRisk(
      input({
        policy: { ...DEFAULT_POLICY, outsideGeofenceAction: "reject" },
        geofence: { candidates: 1, withinGeofence: false, distanceM: 850, name: "Kantor Pusat" },
      }),
    );
    expect(r.status).toBe("rejected");
    expect(r.level).toBe("critical");
  });

  it("does not require a geofence for WFH", () => {
    const r = evaluateRisk(input({ workMode: "wfh", geofence: { candidates: 0, withinGeofence: false, distanceM: null, name: null } }));
    expect(r.status).toBe("accepted");
  });

  it("flags WFO when no geofence is configured", () => {
    const r = evaluateRisk(input({ geofence: { candidates: 0, withinGeofence: false, distanceM: null, name: null } }));
    expect(codes(r)).toContain("NO_GEOFENCE_CONFIGURED");
    expect(r.status).toBe("flagged");
  });

  it("scores low and very low GPS accuracy", () => {
    const low = evaluateRisk(input({ location: { ...office, accuracyM: 150, capturedAt: now } }));
    expect(codes(low)).toEqual(["GPS_LOW_ACCURACY"]);
    expect(low.status).toBe("accepted"); // 20 points alone stays low risk

    const veryLow = evaluateRisk(input({ location: { ...office, accuracyM: 900, capturedAt: now } }));
    expect(codes(veryLow)).toEqual(["GPS_VERY_LOW_ACCURACY"]);
    expect(veryLow.status).toBe("flagged");
  });

  it("treats sub-meter accuracy as suspicious (typical of mock-location apps)", () => {
    const r = evaluateRisk(input({ location: { ...office, accuracyM: 0, capturedAt: now } }));
    expect(codes(r)).toContain("GPS_SUSPICIOUS_PRECISION");
  });

  it("detects stale locations", () => {
    const r = evaluateRisk(input({ location: { ...office, accuracyM: 20, capturedAt: new Date(now.getTime() - 10 * 60_000) } }));
    expect(codes(r)).toContain("STALE_LOCATION");
  });

  it("detects impossible travel", () => {
    // Surabaya 30 minutes ago → Jakarta now (~660 km)
    const r = evaluateRisk(
      input({ previousEvents: [{ latitude: -7.2575, longitude: 112.7521, occurredAt: new Date(now.getTime() - 30 * 60_000) }] }),
    );
    expect(codes(r)).toContain("IMPOSSIBLE_TRAVEL");
    expect(r.status).toBe("flagged");
  });

  it("ignores plausible travel and GPS noise", () => {
    const r = evaluateRisk(
      input({
        previousEvents: [
          { latitude: office.latitude + 0.0003, longitude: office.longitude, occurredAt: new Date(now.getTime() - 60_000) },
          { latitude: -6.3, longitude: 106.8, occurredAt: new Date(now.getTime() - 3 * 3_600_000) },
        ],
      }),
    );
    expect(codes(r)).not.toContain("IMPOSSIBLE_TRAVEL");
  });

  it("detects byte-identical coordinates across days", () => {
    const loc = { ...office, accuracyM: 15, capturedAt: now };
    const r = evaluateRisk(
      input({
        location: loc,
        previousEvents: [
          { ...office, occurredAt: new Date(now.getTime() - 24 * 3_600_000) },
          { ...office, occurredAt: new Date(now.getTime() - 48 * 3_600_000) },
        ],
      }),
    );
    expect(codes(r)).toContain("IDENTICAL_COORDINATES");
  });

  it("flags client clock skew for online submissions only", () => {
    const skewed = new Date(now.getTime() - 20 * 60_000);
    expect(codes(evaluateRisk(input({ clientCapturedAt: skewed })))).toContain("CLIENT_CLOCK_SKEW");
    expect(
      codes(
        evaluateRisk(
          input({ clientCapturedAt: skewed, submittedOffline: true, location: { ...office, accuracyM: 15, capturedAt: skewed } }),
        ),
      ),
    ).not.toContain("CLIENT_CLOCK_SKEW");
  });

  it("puts long-delayed offline submissions into pending review", () => {
    const captured = new Date(now.getTime() - 2 * 3_600_000);
    const r = evaluateRisk(
      input({ submittedOffline: true, clientCapturedAt: captured, location: { ...office, accuracyM: 15, capturedAt: captured } }),
    );
    expect(codes(r)).toEqual(["OFFLINE_DELAYED"]);
    expect(r.status).toBe("pending_review");
  });

  it("accepts a prompt offline submission", () => {
    const captured = new Date(now.getTime() - 5 * 60_000);
    const r = evaluateRisk(
      input({ submittedOffline: true, clientCapturedAt: captured, location: { ...office, accuracyM: 15, capturedAt: captured } }),
    );
    expect(r.status).toBe("accepted");
  });

  it("caps the score at 100", () => {
    const r = evaluateRisk(
      input({
        workMode: "wfa",
        location: { ...office, accuracyM: 0, capturedAt: new Date(now.getTime() - 3_600_000) },
        geofence: { candidates: 0, withinGeofence: false, distanceM: null, name: null },
      }),
    );
    expect(r.score).toBe(100);
  });
});

describe("levelForScore", () => {
  it("maps score bands", () => {
    expect(levelForScore(0)).toBe("low");
    expect(levelForScore(24)).toBe("low");
    expect(levelForScore(25)).toBe("medium");
    expect(levelForScore(50)).toBe("high");
    expect(levelForScore(75)).toBe("critical");
  });
});
