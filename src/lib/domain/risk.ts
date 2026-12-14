import { haversineMeters, type GeoPoint } from "./geo";
import type { AttendancePolicy, AttendanceStatus, RiskLevel, WorkMode } from "./types";

/**
 * Location-integrity risk engine.
 *
 * IMPORTANT: a browser PWA cannot reliably detect mock-location apps or
 * rooted devices. This engine combines weak signals into a risk score so
 * HR can review suspicious attendance; it never claims to *prevent* fake GPS.
 */
export const RISK_ENGINE_VERSION = "2026.12-phase2";

export type RiskRuleCode =
  | "LOCATION_MISSING"
  | "WORK_MODE_NOT_ALLOWED"
  | "OUTSIDE_GEOFENCE"
  | "NO_GEOFENCE_CONFIGURED"
  | "GPS_LOW_ACCURACY"
  | "GPS_VERY_LOW_ACCURACY"
  | "GPS_SUSPICIOUS_PRECISION"
  | "STALE_LOCATION"
  | "LOCATION_FROM_FUTURE"
  | "IMPOSSIBLE_TRAVEL"
  | "IDENTICAL_COORDINATES"
  | "CLIENT_CLOCK_SKEW"
  | "OFFLINE_DELAYED"
  // Phase 2 identity signals (see identity.ts)
  | "DEVICE_MISSING"
  | "DEVICE_SIGNATURE_INVALID"
  | "DEVICE_REVOKED"
  | "DEVICE_PENDING"
  | "DEVICE_SHARED"
  | "FACE_REQUIRED_MISSING"
  | "FACE_NOT_ENROLLED"
  | "FACE_CHECK_UNAVAILABLE"
  | "RECENT_FACE_FAILURES"
  | "IP_LOCATION_MISMATCH"
  | "REPEATED_FLAGS";

export interface TriggeredRule {
  code: RiskRuleCode;
  weight: number;
  /** A blocking rule rejects the attempt regardless of score. */
  blocking?: boolean;
  detail: string;
}

export interface PreviousEvent extends GeoPoint {
  occurredAt: Date;
}

export interface RiskInput {
  /** Authoritative server time of the submission. */
  serverNow: Date;
  workMode: WorkMode;
  policy: AttendancePolicy;
  location: (GeoPoint & { accuracyM: number; capturedAt: Date }) | null;
  geofence: { candidates: number; withinGeofence: boolean; distanceM: number | null; name: string | null };
  /** Most recent previous events of this employee that carried a location. */
  previousEvents: PreviousEvent[];
  /** Client's own clock at capture time (claim only). */
  clientCapturedAt: Date | null;
  submittedOffline: boolean;
  /** Device, face and behaviour rules computed by identity.ts. */
  identityRules?: TriggeredRule[];
  /** A passed, single-use face check backs this attempt. */
  faceVerified?: boolean;
}

export interface RiskResult {
  score: number;
  level: RiskLevel;
  status: AttendanceStatus;
  rules: TriggeredRule[];
}

const MINUTE = 60_000;

export function levelForScore(score: number): RiskLevel {
  if (score >= 75) return "critical";
  if (score >= 50) return "high";
  if (score >= 25) return "medium";
  return "low";
}

/** Work modes that must happen inside a configured geofence. */
const GEOFENCED_MODES: WorkMode[] = ["wfo"];

export function evaluateRisk(input: RiskInput): RiskResult {
  const { policy, location, serverNow } = input;
  const rules: TriggeredRule[] = [];

  if (!policy.allowedWorkModes.includes(input.workMode)) {
    rules.push({
      code: "WORK_MODE_NOT_ALLOWED",
      weight: 100,
      blocking: true,
      detail: `Mode kerja ${input.workMode} tidak diizinkan oleh kebijakan organisasi`,
    });
  }

  if (!location) {
    rules.push({ code: "LOCATION_MISSING", weight: 100, blocking: true, detail: "Lokasi GPS tidak tersedia" });
  } else {
    // --- accuracy -----------------------------------------------------------
    if (location.accuracyM > policy.maxGpsAccuracyM * 5) {
      rules.push({
        code: "GPS_VERY_LOW_ACCURACY",
        weight: 40,
        detail: `Akurasi GPS ${Math.round(location.accuracyM)} m (batas ${policy.maxGpsAccuracyM} m)`,
      });
    } else if (location.accuracyM > policy.maxGpsAccuracyM) {
      rules.push({
        code: "GPS_LOW_ACCURACY",
        weight: 20,
        detail: `Akurasi GPS ${Math.round(location.accuracyM)} m (batas ${policy.maxGpsAccuracyM} m)`,
      });
    }
    // Real phone GPS almost never reports < 1 m; mock-location apps often do.
    if (location.accuracyM < 1) {
      rules.push({
        code: "GPS_SUSPICIOUS_PRECISION",
        weight: 20,
        detail: `Akurasi GPS tidak wajar (${location.accuracyM} m)`,
      });
    }

    // --- freshness ----------------------------------------------------------
    // For offline submissions the reference point is the client's capture time.
    const reference = input.submittedOffline && input.clientCapturedAt ? input.clientCapturedAt : serverNow;
    const ageMs = reference.getTime() - location.capturedAt.getTime();
    if (ageMs > 2 * MINUTE) {
      rules.push({
        code: "STALE_LOCATION",
        weight: 15,
        detail: `Lokasi diambil ${Math.round(ageMs / MINUTE)} menit sebelum absen`,
      });
    } else if (ageMs < -policy.maxClientClockSkewSeconds * 1000) {
      rules.push({ code: "LOCATION_FROM_FUTURE", weight: 25, detail: "Waktu lokasi lebih baru dari waktu server" });
    }

    // --- geofence -----------------------------------------------------------
    if (GEOFENCED_MODES.includes(input.workMode)) {
      if (input.geofence.candidates === 0) {
        rules.push({
          code: "NO_GEOFENCE_CONFIGURED",
          weight: 25,
          detail: "Belum ada lokasi kerja (geofence) untuk WFO",
        });
      } else if (!input.geofence.withinGeofence) {
        const blocking = policy.outsideGeofenceAction === "reject";
        rules.push({
          code: "OUTSIDE_GEOFENCE",
          weight: blocking ? 100 : 50,
          blocking,
          detail: `Di luar area ${input.geofence.name ?? "kantor"} (${Math.round(input.geofence.distanceM ?? 0)} m dari titik pusat)`,
        });
      }
    }

    // --- movement history ---------------------------------------------------
    const previous = [...input.previousEvents].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
    const last = previous[0];
    if (last) {
      const distanceM = haversineMeters(last, location);
      const hours = Math.max((location.capturedAt.getTime() - last.occurredAt.getTime()) / 3_600_000, 1 / 60);
      const speedKmh = distanceM / 1000 / hours;
      // Ignore small hops that are within GPS noise.
      if (distanceM > 1000 && speedKmh > policy.maxTravelSpeedKmh) {
        rules.push({
          code: "IMPOSSIBLE_TRAVEL",
          weight: 50,
          detail: `Perpindahan ${(distanceM / 1000).toFixed(1)} km dalam ${Math.round(hours * 60)} menit (~${Math.round(speedKmh)} km/j)`,
        });
      }
    }

    // Real GPS jitters; byte-identical coordinates across separate days are a
    // classic sign of a spoofed fixed location.
    const identical = previous.filter(
      (p) =>
        p.latitude === location.latitude &&
        p.longitude === location.longitude &&
        Math.abs(serverNow.getTime() - p.occurredAt.getTime()) > 60 * MINUTE,
    );
    if (identical.length >= 2) {
      rules.push({
        code: "IDENTICAL_COORDINATES",
        weight: 25,
        detail: `Koordinat persis sama dengan ${identical.length} absen sebelumnya`,
      });
    }
  }

  // --- client clock & offline delay -------------------------------------------
  if (input.clientCapturedAt) {
    const skewMs = input.clientCapturedAt.getTime() - serverNow.getTime();
    if (!input.submittedOffline && Math.abs(skewMs) > policy.maxClientClockSkewSeconds * 1000) {
      rules.push({
        code: "CLIENT_CLOCK_SKEW",
        weight: 15,
        detail: `Jam perangkat selisih ${Math.round(Math.abs(skewMs) / MINUTE)} menit dari server`,
      });
    }
    if (input.submittedOffline && -skewMs > policy.maxOfflineDelayMinutes * MINUTE) {
      rules.push({
        code: "OFFLINE_DELAYED",
        weight: 10,
        detail: `Dikirim ${Math.round(-skewMs / MINUTE)} menit setelah dibuat (offline)`,
      });
    }
  }

  rules.push(...(input.identityRules ?? []));

  const score = Math.min(100, rules.reduce((sum, r) => sum + r.weight, 0));
  const level = levelForScore(score);

  let status: AttendanceStatus;
  if (rules.some((r) => r.blocking)) status = "rejected";
  // Medium risk needs extra verification: a passed face check is that verification.
  else if (level === "medium" && input.faceVerified) status = "accepted";
  else if (level !== "low") status = "flagged";
  else if (rules.some((r) => r.code === "OFFLINE_DELAYED")) status = "pending_review";
  else status = "accepted";

  return { score, level, status, rules };
}
