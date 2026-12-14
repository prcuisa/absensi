import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBiometricProvider } from "@/lib/biometrics";
import { ProviderFaceNotFoundError, type BiometricProvider } from "@/lib/biometrics/provider";
import {
  BIOMETRIC_NOTICE_VERSION,
  FACE_REASON_MESSAGES,
  FACE_VERIFICATION_TTL_MS,
  judgeFaceMatch,
  judgeLiveness,
  type FaceReason,
} from "@/lib/domain/identity";
import type { AttendancePolicy } from "@/lib/domain/types";
import { toPolicy } from "@/features/attendance/service";

export interface BioContext {
  userId: string;
  organizationId: string;
  ip: string | null;
  userAgent: string | null;
}

export type BioPurpose = "enrollment" | "attendance";

type Fail = { ok: false; status: number; error: string };
const fail = (status: number, error: string): Fail => ({ ok: false, status, error });

export const REVIEW_BUCKET = "biometric-review";
const REVIEW_IMAGE_TTL_MS = 7 * 86_400_000;
const LIVENESS_SESSION_TTL_MS = 5 * 60_000;
const MAX_SESSIONS_PER_10_MIN = 8;
/** Similarity at which another employee's face counts as "the same person". */
const DUPLICATE_FACE_THRESHOLD = 95;

type Db = ReturnType<typeof createAdminClient>;

const UNAVAILABLE = "Verifikasi wajah belum diaktifkan di server. Hubungi admin aplikasi.";

async function loadEmployee(db: Db, ctx: BioContext) {
  const { data } = await db
    .from("employees")
    .select("id, full_name, biometric_exempt, employment_status")
    .eq("organization_id", ctx.organizationId)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (!data || !["active", "probation"].includes(data.employment_status)) return null;
  return data;
}

async function loadPolicy(db: Db, organizationId: string): Promise<AttendancePolicy> {
  const { data } = await db.from("attendance_policies").select("*").eq("organization_id", organizationId).maybeSingle();
  return toPolicy(data);
}

async function activeConsent(db: Db, employeeId: string) {
  const { data } = await db
    .from("biometric_consents")
    .select("id")
    .eq("employee_id", employeeId)
    .eq("notice_version", BIOMETRIC_NOTICE_VERSION)
    .is("withdrawn_at", null)
    .order("consented_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

async function activeEnrollment(db: Db, employeeId: string) {
  const { data } = await db
    .from("biometric_enrollments")
    .select("id, collection_id, provider_subject_id")
    .eq("employee_id", employeeId)
    .eq("status", "active")
    .maybeSingle();
  return data;
}

async function securityEvent(db: Db, ctx: BioContext, type: string, severity: "low" | "medium" | "high", details: Record<string, unknown>) {
  await db
    .rpc("log_security_event", {
      p_event_type: type,
      p_severity: severity,
      p_user_id: ctx.userId,
      p_organization_id: ctx.organizationId,
      p_details: details,
      p_ip: ctx.ip,
      p_user_agent: ctx.userAgent,
    })
    .then(({ error }) => error && console.error("log_security_event failed", error.message));
}

// --- consent --------------------------------------------------------------------------

export async function giveConsent(ctx: BioContext): Promise<{ ok: true } | Fail> {
  const db = createAdminClient();
  const employee = await loadEmployee(db, ctx);
  if (!employee) return fail(403, "Akun kamu belum terhubung ke data karyawan aktif.");
  if (await activeConsent(db, employee.id)) return { ok: true };
  const { error } = await db.from("biometric_consents").insert({
    organization_id: ctx.organizationId,
    employee_id: employee.id,
    user_id: ctx.userId,
    notice_version: BIOMETRIC_NOTICE_VERSION,
    ip_address: ctx.ip,
    user_agent: ctx.userAgent?.slice(0, 512) ?? null,
  });
  if (error) return fail(500, "Persetujuan gagal disimpan. Coba lagi.");
  return { ok: true };
}

// --- liveness session --------------------------------------------------------------------

export async function startLiveness(ctx: BioContext, purpose: BioPurpose) {
  const provider = getBiometricProvider();
  if (!provider) return fail(503, UNAVAILABLE);
  const db = createAdminClient();
  const employee = await loadEmployee(db, ctx);
  if (!employee) return fail(403, "Akun kamu belum terhubung ke data karyawan aktif.");

  if (purpose === "enrollment") {
    if (!(await activeConsent(db, employee.id))) return fail(412, "Setujui dulu pemberitahuan pemrosesan data wajah.");
  } else {
    const policy = await loadPolicy(db, ctx.organizationId);
    if (policy.faceVerification === "off") return fail(409, "Organisasi kamu tidak memakai verifikasi wajah.");
    if (!(await activeEnrollment(db, employee.id))) return fail(409, FACE_REASON_MESSAGES.NOT_ENROLLED);
  }

  const { count } = await db
    .from("liveness_sessions")
    .select("id", { count: "exact", head: true })
    .eq("employee_id", employee.id)
    .gte("created_at", new Date(Date.now() - 10 * 60_000).toISOString());
  if ((count ?? 0) >= MAX_SESSIONS_PER_10_MIN) return fail(429, "Terlalu banyak percobaan. Tunggu beberapa menit.");

  const id = randomUUID();
  let providerSessionId: string;
  let config;
  try {
    [providerSessionId, config] = await Promise.all([provider.createLivenessSession(id), provider.clientConfig()]);
  } catch (e) {
    console.error("liveness session failed", (e as Error).name, (e as Error).message);
    return fail(502, "Layanan verifikasi wajah sedang bermasalah. Coba lagi sebentar lagi.");
  }

  const { error } = await db.from("liveness_sessions").insert({
    id,
    organization_id: ctx.organizationId,
    employee_id: employee.id,
    user_id: ctx.userId,
    provider: provider.id,
    provider_session_id: providerSessionId,
    purpose,
    expires_at: new Date(Date.now() + LIVENESS_SESSION_TTL_MS).toISOString(),
  });
  if (error) return fail(500, "Sesi verifikasi gagal dibuat.");

  return { ok: true as const, sessionId: providerSessionId, region: config.region, credentials: config.credentials };
}

/** Single use: marks the session completed atomically and returns it. */
async function claimSession(db: Db, ctx: BioContext, providerSessionId: string, purpose: BioPurpose) {
  const { data } = await db
    .from("liveness_sessions")
    .update({ completed_at: new Date().toISOString() })
    .eq("provider_session_id", providerSessionId)
    .eq("organization_id", ctx.organizationId)
    .eq("user_id", ctx.userId)
    .eq("purpose", purpose)
    .is("completed_at", null)
    .gte("expires_at", new Date(Date.now() - 60_000).toISOString())
    .select("id, employee_id")
    .maybeSingle();
  return data;
}

async function logVerification(
  db: Db,
  row: {
    ctx: BioContext;
    employeeId: string;
    sessionRowId: string;
    purpose: BioPurpose;
    provider: string;
    passed: boolean;
    reasons: FaceReason[];
    livenessConfidence: number | null;
    similarity?: number | null;
    enrollmentId?: string | null;
  },
) {
  const { data, error } = await db
    .from("biometric_verification_logs")
    .insert({
      organization_id: row.ctx.organizationId,
      employee_id: row.employeeId,
      liveness_session_id: row.sessionRowId,
      enrollment_id: row.enrollmentId ?? null,
      purpose: row.purpose,
      provider: row.provider,
      result: row.passed ? "passed" : "failed",
      liveness_confidence: row.livenessConfidence,
      match_similarity: row.similarity ?? null,
      reasons: row.reasons,
      expires_at: new Date(Date.now() + (row.passed && row.purpose === "attendance" ? FACE_VERIFICATION_TTL_MS : 0)).toISOString(),
    })
    .select("id")
    .single();
  if (error) throw new Error(`verification log failed: ${error.message}`);
  return data.id as string;
}

function reasonMessage(reasons: FaceReason[]) {
  return FACE_REASON_MESSAGES[reasons[0]] ?? "Verifikasi wajah gagal.";
}

async function fetchLiveness(provider: BiometricProvider, sessionId: string, threshold: number) {
  const result = await provider.getLivenessResult(sessionId);
  const reasons = judgeLiveness({ status: result.status, confidence: result.confidence, threshold });
  if (!reasons.length && !result.referenceImage) reasons.push("NO_REFERENCE_IMAGE");
  return { result, reasons };
}

// --- enrollment ------------------------------------------------------------------------

export async function completeEnrollment(ctx: BioContext, providerSessionId: string) {
  const provider = getBiometricProvider();
  if (!provider) return fail(503, UNAVAILABLE);
  const db = createAdminClient();
  const employee = await loadEmployee(db, ctx);
  if (!employee) return fail(403, "Akun kamu belum terhubung ke data karyawan aktif.");
  const consent = await activeConsent(db, employee.id);
  if (!consent) return fail(412, "Setujui dulu pemberitahuan pemrosesan data wajah.");
  const session = await claimSession(db, ctx, providerSessionId, "enrollment");
  if (!session) return fail(409, FACE_REASON_MESSAGES.LIVENESS_EXPIRED);

  const policy = await loadPolicy(db, ctx.organizationId);
  const base = { ctx, employeeId: employee.id, sessionRowId: session.id, purpose: "enrollment" as const, provider: provider.id };

  try {
    const { result, reasons } = await fetchLiveness(provider, providerSessionId, policy.livenessThreshold);
    if (reasons.length) {
      await logVerification(db, { ...base, passed: false, reasons, livenessConfidence: result.confidence });
      return fail(422, reasonMessage(reasons));
    }
    const image = result.referenceImage!;
    const collection = provider.collectionFor(ctx.organizationId);

    // Is this face already enrolled for someone else? (one person, two accounts)
    let duplicates: string[] = [];
    try {
      const matches = await provider.searchFace(collection, image, DUPLICATE_FACE_THRESHOLD);
      const foreign = matches.filter((m) => m.externalId !== employee.id).map((m) => m.subjectId);
      if (foreign.length) {
        const { data } = await db
          .from("biometric_enrollments")
          .select("employee_id")
          .eq("organization_id", ctx.organizationId)
          .in("provider_subject_id", foreign)
          .in("status", ["active", "pending"])
          .neq("employee_id", employee.id);
        duplicates = [...new Set((data ?? []).map((d) => d.employee_id as string))];
      }
    } catch (e) {
      if (e instanceof ProviderFaceNotFoundError) {
        await logVerification(db, { ...base, passed: false, reasons: ["FACE_NOT_FOUND"], livenessConfidence: result.confidence });
        return fail(422, FACE_REASON_MESSAGES.FACE_NOT_FOUND);
      }
      throw e;
    }

    let indexed;
    try {
      indexed = await provider.indexFace(collection, image, employee.id);
    } catch (e) {
      if (e instanceof ProviderFaceNotFoundError) {
        await logVerification(db, { ...base, passed: false, reasons: ["FACE_NOT_FOUND"], livenessConfidence: result.confidence });
        return fail(422, "Kualitas foto wajah kurang. Cari cahaya yang lebih terang dan ulangi.");
      }
      throw e;
    }

    const needsReview = policy.faceEnrollmentRequiresApproval || duplicates.length > 0;
    let reviewPath: string | null = null;
    if (needsReview) {
      reviewPath = `${ctx.organizationId}/${employee.id}/${randomUUID()}.jpg`;
      const { error: upErr } = await db.storage.from(REVIEW_BUCKET).upload(reviewPath, image, { contentType: "image/jpeg", upsert: false });
      if (upErr) {
        console.error("review image upload failed", upErr.message);
        reviewPath = null; // HR can still decide without the photo
      }
    }

    const { data: reg, error: regErr } = await db.rpc("register_biometric_enrollment", {
      p: {
        organization_id: ctx.organizationId,
        employee_id: employee.id,
        consent_id: consent.id,
        provider: provider.id,
        collection_id: collection,
        provider_subject_id: indexed.subjectId,
        status: needsReview ? "pending" : "active",
        liveness_confidence: result.confidence,
        quality: { ...indexed.quality, duplicate_of: duplicates },
        review_image_path: reviewPath,
        review_image_expires_at: reviewPath ? new Date(Date.now() + REVIEW_IMAGE_TTL_MS).toISOString() : null,
      },
    });
    if (regErr) {
      await provider.deleteFaces(collection, [indexed.subjectId]).catch(() => undefined);
      if (reviewPath) await db.storage.from(REVIEW_BUCKET).remove([reviewPath]);
      throw new Error(`register enrollment failed: ${regErr.message}`);
    }

    const out = reg as { enrollment_id: string; replaced: { collection_id: string; provider_subject_id: string; review_image_path: string | null }[] };
    await cleanupReplaced(provider, db, out.replaced);
    await logVerification(db, { ...base, passed: true, reasons: [], livenessConfidence: result.confidence, enrollmentId: out.enrollment_id });
    if (duplicates.length) {
      await securityEvent(db, ctx, "biometric.duplicate_face", "high", { employee_id: employee.id, duplicate_of: duplicates });
    }

    return { ok: true as const, status: needsReview ? ("pending" as const) : ("active" as const), duplicate: duplicates.length > 0 };
  } catch (e) {
    console.error("enrollment failed", (e as Error).name, (e as Error).message);
    return fail(502, "Layanan verifikasi wajah sedang bermasalah. Coba lagi sebentar lagi.");
  }
}

async function cleanupReplaced(
  provider: BiometricProvider,
  db: Db,
  replaced: { collection_id: string; provider_subject_id: string; review_image_path: string | null }[],
) {
  for (const r of replaced) {
    await provider.deleteFaces(r.collection_id, [r.provider_subject_id]).catch((e) => console.error("delete face failed", e?.name));
  }
  const paths = replaced.map((r) => r.review_image_path).filter((p): p is string => !!p);
  if (paths.length) await db.storage.from(REVIEW_BUCKET).remove(paths);
}

// --- attendance verification --------------------------------------------------------------

export async function completeVerification(ctx: BioContext, providerSessionId: string) {
  const provider = getBiometricProvider();
  if (!provider) return fail(503, UNAVAILABLE);
  const db = createAdminClient();
  const employee = await loadEmployee(db, ctx);
  if (!employee) return fail(403, "Akun kamu belum terhubung ke data karyawan aktif.");
  const session = await claimSession(db, ctx, providerSessionId, "attendance");
  if (!session) return fail(409, FACE_REASON_MESSAGES.LIVENESS_EXPIRED);
  const [policy, enrollment] = await Promise.all([loadPolicy(db, ctx.organizationId), activeEnrollment(db, employee.id)]);
  const base = { ctx, employeeId: employee.id, sessionRowId: session.id, purpose: "attendance" as const, provider: provider.id };

  try {
    const { result, reasons } = await fetchLiveness(provider, providerSessionId, policy.livenessThreshold);
    if (reasons.length) {
      await logVerification(db, { ...base, passed: false, reasons, livenessConfidence: result.confidence, enrollmentId: enrollment?.id });
      await securityEvent(db, ctx, "biometric.liveness_failed", "medium", { reasons, confidence: result.confidence });
      return fail(422, reasonMessage(reasons));
    }

    let faceDetected = true;
    let matches: { subjectId: string; similarity: number }[] = [];
    if (enrollment) {
      try {
        matches = await provider.searchFace(enrollment.collection_id, result.referenceImage!, policy.faceMatchThreshold);
      } catch (e) {
        if (!(e instanceof ProviderFaceNotFoundError)) throw e;
        faceDetected = false;
      }
    }
    const verdict = judgeFaceMatch({
      enrolledSubjectId: enrollment?.provider_subject_id ?? null,
      faceDetected,
      matches,
      threshold: policy.faceMatchThreshold,
    });
    const passed = verdict.reasons.length === 0;
    const id = await logVerification(db, {
      ...base,
      passed,
      reasons: verdict.reasons,
      livenessConfidence: result.confidence,
      similarity: verdict.similarity,
      enrollmentId: enrollment?.id,
    });
    if (!passed) {
      if (verdict.reasons.includes("FACE_MISMATCH")) {
        await securityEvent(db, ctx, "biometric.face_mismatch", "high", { similarity: verdict.similarity });
      }
      return fail(422, reasonMessage(verdict.reasons));
    }
    return { ok: true as const, verificationId: id, similarity: verdict.similarity };
  } catch (e) {
    console.error("verification failed", (e as Error).name, (e as Error).message);
    return fail(502, "Layanan verifikasi wajah sedang bermasalah. Coba lagi sebentar lagi.");
  }
}

// --- deletion & retention ----------------------------------------------------------------

/** Deletes provider faces and review images after a decide_biometric_enrollment call. */
export async function applyEnrollmentDecision(out: {
  delete_face: boolean;
  collection_id: string;
  provider_subject_id: string;
  review_image_path: string | null;
}) {
  const db = createAdminClient();
  if (out.review_image_path) await db.storage.from(REVIEW_BUCKET).remove([out.review_image_path]);
  if (out.delete_face) {
    const provider = getBiometricProvider();
    if (provider) await provider.deleteFaces(out.collection_id, [out.provider_subject_id]);
    else console.error("face deletion pending: provider not configured", out.collection_id);
  }
}

/** Removes review images past their retention date. Called opportunistically. */
export async function purgeExpiredReviewImages(organizationId: string) {
  const db = createAdminClient();
  const { data } = await db
    .from("biometric_enrollments")
    .select("id, review_image_path")
    .eq("organization_id", organizationId)
    .not("review_image_path", "is", null)
    .lt("review_image_expires_at", new Date().toISOString())
    .limit(50);
  if (!data?.length) return;
  await db.storage.from(REVIEW_BUCKET).remove(data.map((d) => d.review_image_path as string));
  await db
    .from("biometric_enrollments")
    .update({ review_image_path: null, review_image_expires_at: null })
    .in(
      "id",
      data.map((d) => d.id),
    );
}

export async function reviewImageUrl(path: string): Promise<string | null> {
  const db = createAdminClient();
  const { data } = await db.storage.from(REVIEW_BUCKET).createSignedUrl(path, 120);
  return data?.signedUrl ?? null;
}
