"use server";

import { isIP } from "node:net";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireOrgContext, requirePermission } from "@/lib/auth/context";
import { messageForDbError } from "@/lib/domain/errors";
import { formToObject, invalid, type ActionState } from "@/lib/actions";
import { applyEnrollmentDecision, giveConsent } from "./service";

async function requestMeta() {
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  return { ip: ip && isIP(ip) ? ip : null, userAgent: h.get("user-agent") };
}

type Decision = { delete_face: boolean; collection_id: string; provider_subject_id: string; review_image_path: string | null };

async function decide(enrollmentId: string, decision: "active" | "rejected" | "revoked", note: string | null): Promise<ActionState> {
  const supabase = await createClient();
  // Authorization (biometrics.manage, no self-approval, self-withdrawal allowed) is enforced in the database.
  const { data, error } = await supabase.rpc("decide_biometric_enrollment", {
    p_enrollment_id: enrollmentId,
    p_decision: decision,
    p_note: note,
  });
  if (error) return { error: messageForDbError(error.message) };
  try {
    await applyEnrollmentDecision(data as Decision);
  } catch (e) {
    console.error("provider cleanup failed", (e as Error).name);
    return { ok: true, message: "Status tersimpan, tapi penghapusan di penyedia gagal. Coba lagi nanti atau hubungi admin aplikasi." };
  }
  return { ok: true };
}

// --- employee -----------------------------------------------------------------------------

export async function consentToBiometrics(): Promise<ActionState> {
  const ctx = await requireOrgContext();
  const res = await giveConsent({ userId: ctx.userId, organizationId: ctx.org.id, ...(await requestMeta()) });
  if (!res.ok) return { error: res.error };
  revalidatePath("/app/security");
  return { ok: true };
}

const idSchema = z.object({ enrollmentId: z.uuid() });

export async function withdrawFace(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  await requireOrgContext();
  const parsed = idSchema.safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const res = await decide(parsed.data.enrollmentId, "revoked", null);
  revalidatePath("/app", "layout");
  return res.error ? res : { ok: true, message: res.message ?? "Data wajah kamu sudah dihapus." };
}

// --- HR -------------------------------------------------------------------------------------

const decisionSchema = z.object({
  enrollmentId: z.uuid(),
  decision: z.enum(["active", "rejected", "revoked"]),
  note: z.string().max(500).optional(),
});

export async function decideEnrollment(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  await requirePermission("biometrics.manage");
  const parsed = decisionSchema.safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const res = await decide(parsed.data.enrollmentId, parsed.data.decision, parsed.data.note ?? null);
  revalidatePath("/admin", "layout");
  if (res.error) return res;
  return {
    ok: true,
    message:
      res.message ??
      { active: "Wajah disetujui. Karyawan bisa absen dengan wajah.", rejected: "Pendaftaran ditolak.", revoked: "Data wajah dicabut." }[
        parsed.data.decision
      ],
  };
}

const exemptSchema = z.object({
  employeeId: z.uuid(),
  exempt: z.enum(["true", "false"]),
  reason: z.string().max(300).optional(),
});

export async function setBiometricExemption(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  await requirePermission("biometrics.manage");
  const parsed = exemptSchema.safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_biometric_exemption", {
    p_employee_id: parsed.data.employeeId,
    p_exempt: parsed.data.exempt === "true",
    p_reason: parsed.data.reason ?? null,
  });
  if (error) return { error: messageForDbError(error.message) };
  revalidatePath("/admin", "layout");
  return { ok: true, message: parsed.data.exempt === "true" ? "Karyawan bisa absen tanpa wajah." : "Verifikasi wajah berlaku lagi." };
}

// --- devices (HR or the owner of the device) -----------------------------------------------

const deviceSchema = z.object({
  deviceId: z.uuid(),
  status: z.enum(["approved", "revoked"]),
  note: z.string().max(500).optional(),
});

export async function setDeviceStatus(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  await requireOrgContext();
  const parsed = deviceSchema.safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_device_status", {
    p_device_id: parsed.data.deviceId,
    p_status: parsed.data.status,
    p_note: parsed.data.note ?? null,
  });
  if (error) return { error: messageForDbError(error.message) };
  revalidatePath("/app", "layout");
  revalidatePath("/admin", "layout");
  return { ok: true, message: parsed.data.status === "approved" ? "Perangkat disetujui." : "Perangkat dicabut." };
}
