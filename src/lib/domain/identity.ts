import { haversineMeters, type GeoPoint } from "./geo";
import type { AttendancePolicy, DeviceStatus } from "./types";
import type { TriggeredRule } from "./risk";

/**
 * Identity signals for Phase 2: face verification and device binding.
 * Pure functions; the server feeds them data it loaded itself.
 */

// --- consent -----------------------------------------------------------------

/** Bump when the notice text changes; employees then consent again. */
export const BIOMETRIC_NOTICE_VERSION = "2026-12-v1";

export const BIOMETRIC_NOTICE = {
  title: "Persetujuan pemrosesan data wajah",
  points: [
    "Tujuan: memastikan yang absen benar-benar kamu. Data wajah tidak dipakai untuk tujuan lain.",
    "Yang disimpan: penyedia verifikasi (AWS Rekognition) menyimpan pola wajah dalam bentuk angka di koleksi privat milik organisasi kamu. Aplikasi ini tidak menyimpan foto wajahmu.",
    "Kalau HR perlu menyetujui pendaftaran, satu foto acuan disimpan privat paling lama 7 hari lalu dihapus otomatis setelah diputuskan.",
    "Kamu bisa menarik persetujuan kapan saja. Data wajahmu langsung dihapus dari penyedia.",
    "Kalau kamu tidak bisa atau tidak mau memakai verifikasi wajah, minta HR mengaktifkan cara absen tanpa wajah.",
  ],
  legal: "Diproses sesuai UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi.",
} as const;

// --- face requirement ----------------------------------------------------------

export type FaceRequirement =
  /** No face check for this employee. */
  | "none"
  /** Face check is done when possible; also used as step-up for medium risk. */
  | "optional"
  /** Every attendance needs a passed face check. */
  | "required"
  /** Policy requires a face check but the employee has not enrolled yet. */
  | "enroll_first"
  /** Policy requires a face check but no provider is configured on the server. */
  | "unavailable";

export function faceRequirement(args: {
  mode: AttendancePolicy["faceVerification"];
  providerReady: boolean;
  enrolled: boolean;
  exempt: boolean;
}): FaceRequirement {
  if (args.mode === "off" || args.exempt) return "none";
  if (!args.providerReady) return args.mode === "required" ? "unavailable" : "none";
  if (!args.enrolled) return args.mode === "required" ? "enroll_first" : "none";
  return args.mode;
}

// --- verification verdict --------------------------------------------------------

/** How long a passed attendance face check may be used. */
export const FACE_VERIFICATION_TTL_MS = 5 * 60_000;

export type LivenessStatus = "succeeded" | "failed" | "expired" | "in_progress";

export type FaceReason =
  | "LIVENESS_NOT_COMPLETED"
  | "LIVENESS_EXPIRED"
  | "LIVENESS_LOW_CONFIDENCE"
  | "NO_REFERENCE_IMAGE"
  | "NOT_ENROLLED"
  | "FACE_NOT_FOUND"
  | "FACE_MISMATCH";

export const FACE_REASON_MESSAGES: Record<FaceReason, string> = {
  LIVENESS_NOT_COMPLETED: "Pemeriksaan wajah belum selesai. Ulangi dari awal.",
  LIVENESS_EXPIRED: "Sesi pemeriksaan wajah kedaluwarsa. Ulangi lagi.",
  LIVENESS_LOW_CONFIDENCE: "Wajah tidak terdeteksi sebagai orang sungguhan. Pastikan cahaya cukup dan jangan pakai foto atau layar.",
  NO_REFERENCE_IMAGE: "Penyedia tidak mengembalikan gambar wajah. Ulangi lagi.",
  NOT_ENROLLED: "Wajah kamu belum terdaftar atau belum disetujui HR.",
  FACE_NOT_FOUND: "Wajah tidak terlihat jelas. Hadapkan wajah ke kamera dan ulangi.",
  FACE_MISMATCH: "Wajah tidak cocok dengan data yang terdaftar.",
};

export function judgeLiveness(args: { status: LivenessStatus; confidence: number | null; threshold: number }): FaceReason[] {
  if (args.status === "expired") return ["LIVENESS_EXPIRED"];
  if (args.status !== "succeeded" && args.status !== "failed") return ["LIVENESS_NOT_COMPLETED"];
  if (args.status === "failed" || args.confidence === null || args.confidence < args.threshold) return ["LIVENESS_LOW_CONFIDENCE"];
  return [];
}

/**
 * Decides an attendance face check from what the provider returned.
 * `matches` are provider search hits above the policy threshold.
 */
export function judgeFaceMatch(args: {
  enrolledSubjectId: string | null;
  faceDetected: boolean;
  matches: { subjectId: string; similarity: number }[];
  threshold: number;
}): { reasons: FaceReason[]; similarity: number | null } {
  if (!args.enrolledSubjectId) return { reasons: ["NOT_ENROLLED"], similarity: null };
  if (!args.faceDetected) return { reasons: ["FACE_NOT_FOUND"], similarity: null };
  const own = args.matches.filter((m) => m.subjectId === args.enrolledSubjectId);
  const best = own.length ? Math.max(...own.map((m) => m.similarity)) : null;
  if (best === null || best < args.threshold) return { reasons: ["FACE_MISMATCH"], similarity: best };
  return { reasons: [], similarity: best };
}

// --- devices -------------------------------------------------------------------------

export interface DeviceSignal {
  /** null when the browser sent no device proof (old browser, no WebCrypto). */
  presented: boolean;
  signatureValid: boolean;
  /** Status if this key is already registered to the employee; null = new key. */
  knownStatus: DeviceStatus | null;
  /** Approved devices the employee already has (excluding this one). */
  approvedCount: number;
  /** Other employees of the organization that registered the same key. */
  sharedWith: number;
}

export interface DeviceDecision {
  /** Register a new key with this status (null = do not register). */
  registerAs: DeviceStatus | null;
  rules: TriggeredRule[];
}

export function evaluateDevice(policy: Pick<AttendancePolicy, "deviceBinding" | "maxDevicesPerEmployee">, d: DeviceSignal): DeviceDecision {
  const rules: TriggeredRule[] = [];
  const strict = policy.deviceBinding === "strict";

  if (policy.deviceBinding === "off") {
    return { registerAs: d.presented && d.signatureValid && d.knownStatus === null ? "approved" : null, rules };
  }

  if (!d.presented) {
    rules.push({
      code: "DEVICE_MISSING",
      weight: strict ? 100 : 20,
      blocking: strict,
      detail: "Browser tidak mengirim kunci perangkat",
    });
    return { registerAs: null, rules };
  }
  if (!d.signatureValid) {
    rules.push({ code: "DEVICE_SIGNATURE_INVALID", weight: 100, blocking: true, detail: "Tanda tangan perangkat tidak valid" });
    return { registerAs: null, rules };
  }

  let registerAs: DeviceStatus | null = null;
  let status = d.knownStatus;
  if (status === null) {
    // The first device bootstraps itself; later ones wait for HR.
    status = d.approvedCount === 0 ? "approved" : "pending";
    registerAs = status;
  }

  if (status === "revoked") {
    rules.push({ code: "DEVICE_REVOKED", weight: 100, blocking: true, detail: "Perangkat ini sudah dicabut HR atau pemiliknya" });
  } else if (status === "pending") {
    const overLimit = d.approvedCount >= policy.maxDevicesPerEmployee;
    rules.push({
      code: "DEVICE_PENDING",
      weight: strict ? 100 : 30,
      blocking: strict,
      detail: overLimit
        ? `Perangkat baru (sudah ${d.approvedCount} perangkat disetujui, batas ${policy.maxDevicesPerEmployee})`
        : "Perangkat baru, menunggu persetujuan HR",
    });
  }

  if (d.sharedWith > 0) {
    rules.push({
      code: "DEVICE_SHARED",
      weight: 35,
      detail: `Perangkat yang sama juga dipakai ${d.sharedWith} karyawan lain`,
    });
  }

  return { registerAs, rules };
}

// --- face + behaviour signals -------------------------------------------------------------

export function evaluateFaceSignals(args: {
  requirement: FaceRequirement;
  verified: boolean;
  recentFailures: number;
}): TriggeredRule[] {
  const rules: TriggeredRule[] = [];
  if (args.requirement === "required" && !args.verified) {
    rules.push({ code: "FACE_REQUIRED_MISSING", weight: 100, blocking: true, detail: "Absen wajib verifikasi wajah" });
  }
  if (args.requirement === "enroll_first") {
    rules.push({ code: "FACE_NOT_ENROLLED", weight: 100, blocking: true, detail: "Wajah belum terdaftar, padahal wajib" });
  }
  if (args.requirement === "unavailable") {
    rules.push({
      code: "FACE_CHECK_UNAVAILABLE",
      weight: 25,
      detail: "Verifikasi wajah wajib tapi layanan verifikasi belum aktif di server",
    });
  }
  if (args.recentFailures >= 3) {
    rules.push({
      code: "RECENT_FACE_FAILURES",
      weight: 20,
      detail: `${args.recentFailures} kali gagal verifikasi wajah dalam 30 menit terakhir`,
    });
  }
  return rules;
}

/** IP geolocation is coarse (mobile carriers route far away); never decisive on its own. */
export const IP_MISMATCH_KM = 1000;

export function evaluatePatternSignals(args: {
  location: GeoPoint | null;
  ipLocation: GeoPoint | null;
  recentFlagged: number;
}): TriggeredRule[] {
  const rules: TriggeredRule[] = [];
  if (args.location && args.ipLocation) {
    const km = haversineMeters(args.location, args.ipLocation) / 1000;
    if (km > IP_MISMATCH_KM) {
      rules.push({ code: "IP_LOCATION_MISMATCH", weight: 10, detail: `Lokasi jaringan ~${Math.round(km)} km dari GPS` });
    }
  }
  if (args.recentFlagged >= 3) {
    rules.push({
      code: "REPEATED_FLAGS",
      weight: 10,
      detail: `${args.recentFlagged} absen ditandai dalam 14 hari terakhir`,
    });
  }
  return rules;
}

// --- device signing payload (shared by browser and server) -------------------------------

export function deviceSigningPayload(p: {
  clientEventId: string;
  eventType: string;
  workMode: string;
  clientCapturedAt: string;
  latitude: number | null;
  longitude: number | null;
  biometricVerificationId: string | null;
}): string {
  return [
    "absensi-attendance-v1",
    p.clientEventId,
    p.eventType,
    p.workMode,
    p.clientCapturedAt,
    p.latitude ?? "",
    p.longitude ?? "",
    p.biometricVerificationId ?? "",
  ].join("\n");
}
