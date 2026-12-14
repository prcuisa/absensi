import { describe, expect, it } from "vitest";
import {
  deviceSigningPayload,
  evaluateDevice,
  evaluateFaceSignals,
  evaluatePatternSignals,
  faceRequirement,
  judgeFaceMatch,
  judgeLiveness,
} from "./identity";
import { evaluateRisk } from "./risk";
import { DEFAULT_POLICY } from "./types";

describe("faceRequirement", () => {
  const base = { mode: "required" as const, providerReady: true, enrolled: true, exempt: false };
  it("follows the policy for enrolled employees", () => {
    expect(faceRequirement(base)).toBe("required");
    expect(faceRequirement({ ...base, mode: "optional" })).toBe("optional");
    expect(faceRequirement({ ...base, mode: "off" })).toBe("none");
  });
  it("gives exempt employees a non-biometric path", () => {
    expect(faceRequirement({ ...base, exempt: true })).toBe("none");
  });
  it("asks to enroll first only when required", () => {
    expect(faceRequirement({ ...base, enrolled: false })).toBe("enroll_first");
    expect(faceRequirement({ ...base, mode: "optional", enrolled: false })).toBe("none");
  });
  it("never pretends to verify without a provider", () => {
    expect(faceRequirement({ ...base, providerReady: false })).toBe("unavailable");
    expect(faceRequirement({ ...base, mode: "optional", providerReady: false })).toBe("none");
  });
});

describe("judgeLiveness", () => {
  it("passes a confident live session", () => {
    expect(judgeLiveness({ status: "succeeded", confidence: 97.2, threshold: 85 })).toEqual([]);
  });
  it("fails low confidence (photo / screen replay)", () => {
    expect(judgeLiveness({ status: "succeeded", confidence: 41, threshold: 85 })).toEqual(["LIVENESS_LOW_CONFIDENCE"]);
    expect(judgeLiveness({ status: "failed", confidence: 99, threshold: 85 })).toEqual(["LIVENESS_LOW_CONFIDENCE"]);
  });
  it("fails unfinished or expired sessions", () => {
    expect(judgeLiveness({ status: "in_progress", confidence: null, threshold: 85 })).toEqual(["LIVENESS_NOT_COMPLETED"]);
    expect(judgeLiveness({ status: "expired", confidence: null, threshold: 85 })).toEqual(["LIVENESS_EXPIRED"]);
  });
});

describe("judgeFaceMatch", () => {
  const args = { enrolledSubjectId: "face-1", faceDetected: true, threshold: 95 };
  it("accepts the enrolled face above threshold", () => {
    const r = judgeFaceMatch({ ...args, matches: [{ subjectId: "face-1", similarity: 99.1 }] });
    expect(r).toEqual({ reasons: [], similarity: 99.1 });
  });
  it("rejects a different person even if they are enrolled", () => {
    const r = judgeFaceMatch({ ...args, matches: [{ subjectId: "face-2", similarity: 99.9 }] });
    expect(r.reasons).toEqual(["FACE_MISMATCH"]);
  });
  it("rejects below threshold, missing face and missing enrollment", () => {
    expect(judgeFaceMatch({ ...args, matches: [{ subjectId: "face-1", similarity: 90 }] }).reasons).toEqual(["FACE_MISMATCH"]);
    expect(judgeFaceMatch({ ...args, faceDetected: false, matches: [] }).reasons).toEqual(["FACE_NOT_FOUND"]);
    expect(judgeFaceMatch({ ...args, enrolledSubjectId: null, matches: [] }).reasons).toEqual(["NOT_ENROLLED"]);
  });
});

describe("evaluateDevice", () => {
  const signal = { presented: true, signatureValid: true, knownStatus: null, approvedCount: 0, sharedWith: 0 };
  const flag = { deviceBinding: "flag" as const, maxDevicesPerEmployee: 2 };
  const strict = { deviceBinding: "strict" as const, maxDevicesPerEmployee: 2 };

  it("auto-approves the first device", () => {
    expect(evaluateDevice(flag, signal)).toEqual({ registerAs: "approved", rules: [] });
  });
  it("flags a second device for HR approval", () => {
    const r = evaluateDevice(flag, { ...signal, approvedCount: 1 });
    expect(r.registerAs).toBe("pending");
    expect(r.rules.map((x) => x.code)).toEqual(["DEVICE_PENDING"]);
    expect(r.rules[0].blocking).toBeFalsy();
  });
  it("rejects a pending device in strict mode", () => {
    const r = evaluateDevice(strict, { ...signal, knownStatus: "pending", approvedCount: 1 });
    expect(r.rules[0]).toMatchObject({ code: "DEVICE_PENDING", blocking: true });
  });
  it("always rejects revoked devices and bad signatures", () => {
    expect(evaluateDevice(flag, { ...signal, knownStatus: "revoked" }).rules[0]).toMatchObject({ code: "DEVICE_REVOKED", blocking: true });
    expect(evaluateDevice(flag, { ...signal, signatureValid: false }).rules[0]).toMatchObject({
      code: "DEVICE_SIGNATURE_INVALID",
      blocking: true,
    });
  });
  it("detects one phone used by several employees (buddy punching)", () => {
    const r = evaluateDevice(flag, { ...signal, knownStatus: "approved", sharedWith: 1 });
    expect(r.rules.map((x) => x.code)).toEqual(["DEVICE_SHARED"]);
  });
  it("handles browsers without device keys", () => {
    expect(evaluateDevice(flag, { ...signal, presented: false }).rules[0]).toMatchObject({ code: "DEVICE_MISSING", weight: 20 });
    expect(evaluateDevice(strict, { ...signal, presented: false }).rules[0]).toMatchObject({ code: "DEVICE_MISSING", blocking: true });
  });
  it("only records devices when binding is off", () => {
    expect(evaluateDevice({ ...flag, deviceBinding: "off" }, { ...signal, approvedCount: 3 })).toEqual({ registerAs: "approved", rules: [] });
  });
});

describe("face and pattern signals", () => {
  it("blocks attendance without a face check when required", () => {
    const rules = evaluateFaceSignals({ requirement: "required", verified: false, recentFailures: 0 });
    expect(rules[0]).toMatchObject({ code: "FACE_REQUIRED_MISSING", blocking: true });
    expect(evaluateFaceSignals({ requirement: "required", verified: true, recentFailures: 0 })).toEqual([]);
  });
  it("flags repeated failed face checks", () => {
    expect(evaluateFaceSignals({ requirement: "optional", verified: true, recentFailures: 3 }).map((r) => r.code)).toEqual([
      "RECENT_FACE_FAILURES",
    ]);
  });
  it("treats far IP geolocation as a weak signal only", () => {
    const jakarta = { latitude: -6.2, longitude: 106.8 };
    const amsterdam = { latitude: 52.37, longitude: 4.9 };
    const surabaya = { latitude: -7.25, longitude: 112.75 };
    expect(evaluatePatternSignals({ location: jakarta, ipLocation: surabaya, recentFlagged: 0 })).toEqual([]);
    const rules = evaluatePatternSignals({ location: jakarta, ipLocation: amsterdam, recentFlagged: 0 });
    expect(rules[0]).toMatchObject({ code: "IP_LOCATION_MISMATCH", weight: 10 });
    expect(rules[0].blocking).toBeFalsy();
  });
});

describe("risk engine with identity signals", () => {
  const now = new Date("2026-12-14T01:00:00Z");
  const base = {
    serverNow: now,
    workMode: "wfo" as const,
    policy: DEFAULT_POLICY,
    location: { latitude: -6.2, longitude: 106.8, accuracyM: 15, capturedAt: now },
    geofence: { candidates: 1, withinGeofence: true, distanceM: 10, name: "Kantor" },
    previousEvents: [],
    clientCapturedAt: now,
    submittedOffline: false,
  };
  const pending = evaluateDevice({ deviceBinding: "flag", maxDevicesPerEmployee: 2 }, {
    presented: true,
    signatureValid: true,
    knownStatus: "pending",
    approvedCount: 1,
    sharedWith: 0,
  }).rules;

  it("flags medium risk without extra verification", () => {
    const r = evaluateRisk({ ...base, identityRules: pending });
    expect(r).toMatchObject({ level: "medium", status: "flagged" });
  });
  it("accepts medium risk once a face check passed (step-up)", () => {
    const r = evaluateRisk({ ...base, identityRules: pending, faceVerified: true });
    expect(r).toMatchObject({ level: "medium", status: "accepted" });
  });
  it("does not let a face check override high risk or blocking rules", () => {
    const shared = [...pending, { code: "DEVICE_SHARED" as const, weight: 35, detail: "x" }];
    expect(evaluateRisk({ ...base, identityRules: shared, faceVerified: true }).status).toBe("flagged");
    const blocked = evaluateFaceSignals({ requirement: "enroll_first", verified: false, recentFailures: 0 });
    expect(evaluateRisk({ ...base, identityRules: blocked, faceVerified: true }).status).toBe("rejected");
  });
});

describe("deviceSigningPayload", () => {
  it("binds the event, location and face check", () => {
    const p = deviceSigningPayload({
      clientEventId: "e",
      eventType: "check_in",
      workMode: "wfo",
      clientCapturedAt: "t",
      latitude: 1.5,
      longitude: null,
      biometricVerificationId: null,
    });
    expect(p).toBe("absensi-attendance-v1\ne\ncheck_in\nwfo\nt\n1.5\n\n");
  });
});
