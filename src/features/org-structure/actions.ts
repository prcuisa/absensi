"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { biometricProviderReady } from "@/lib/biometrics";
import { requirePermission } from "@/lib/auth/context";
import { messageForDbError } from "@/lib/domain/errors";
import { WORK_MODES } from "@/lib/domain/types";
import { formToObject, invalid, type ActionState } from "@/lib/actions";

const bool = z
  .enum(["on", "true", "false"])
  .optional()
  .transform((v) => v === "on" || v === "true");
const id = z.uuid().optional();

function dbError(message: string): ActionState {
  if (/duplicate key/.test(message)) return { error: "Nama sudah dipakai.", fieldErrors: { name: "Sudah dipakai" } };
  return { error: messageForDbError(message) };
}

async function save(
  table: "branches" | "departments" | "shifts" | "geofences",
  orgId: string,
  rowId: string | undefined,
  values: Record<string, unknown>,
  path: string,
): Promise<ActionState> {
  const supabase = await createClient();
  const res = rowId
    ? await supabase.from(table).update(values, { count: "exact" }).eq("id", rowId).eq("organization_id", orgId)
    : await supabase.from(table).insert({ organization_id: orgId, ...values }, { count: "exact" });
  if (res.error) return dbError(res.error.message);
  if (!res.count) return { error: "Data tidak ditemukan atau kamu tidak punya akses." };
  revalidatePath(path);
  return { ok: true, message: rowId ? "Perubahan disimpan." : "Data ditambahkan." };
}

// ---------------------------------------------------------------------------
const branchSchema = z.object({
  id,
  name: z.string({ error: "Wajib diisi" }).min(1, "Wajib diisi").max(120),
  code: z.string().max(20).optional(),
  address: z.string().max(500).optional(),
  isActive: bool,
});

export async function saveBranch(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const ctx = await requirePermission("branches.manage");
  const p = branchSchema.safeParse(formToObject(fd));
  if (!p.success) return invalid(p.error);
  return save(
    "branches",
    ctx.org.id,
    p.data.id,
    { name: p.data.name, code: p.data.code ?? null, address: p.data.address ?? null, is_active: p.data.id ? p.data.isActive : true },
    "/admin/branches",
  );
}

// ---------------------------------------------------------------------------
const departmentSchema = z.object({
  id,
  name: z.string({ error: "Wajib diisi" }).min(1, "Wajib diisi").max(120),
  code: z.string().max(20).optional(),
  isActive: bool,
});

export async function saveDepartment(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const ctx = await requirePermission("departments.manage");
  const p = departmentSchema.safeParse(formToObject(fd));
  if (!p.success) return invalid(p.error);
  return save(
    "departments",
    ctx.org.id,
    p.data.id,
    { name: p.data.name, code: p.data.code ?? null, is_active: p.data.id ? p.data.isActive : true },
    "/admin/departments",
  );
}

// ---------------------------------------------------------------------------
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Format HH:MM");
const minutes = (max: number) => z.coerce.number().int("Bilangan bulat").min(0, "Min. 0").max(max, `Maks. ${max}`);

const shiftSchema = z.object({
  id,
  name: z.string({ error: "Wajib diisi" }).min(1, "Wajib diisi").max(80),
  startTime: time,
  endTime: time,
  breakMinutes: minutes(480),
  graceMinutes: minutes(240),
  earlyLeaveGraceMinutes: minutes(240),
  overtimeEligible: bool,
  isActive: bool,
});

export async function saveShift(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const ctx = await requirePermission("shifts.manage");
  const p = shiftSchema.safeParse(formToObject(fd));
  if (!p.success) return invalid(p.error);
  const workingDays = fd
    .getAll("workingDays")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7);
  if (!workingDays.length) return { error: "Pilih minimal satu hari kerja.", fieldErrors: { workingDays: "Wajib" } };
  if (p.data.startTime === p.data.endTime) return { error: "Jam mulai dan selesai tidak boleh sama.", fieldErrors: { endTime: "Tidak valid" } };
  return save(
    "shifts",
    ctx.org.id,
    p.data.id,
    {
      name: p.data.name,
      start_time: p.data.startTime,
      end_time: p.data.endTime,
      break_minutes: p.data.breakMinutes,
      grace_minutes: p.data.graceMinutes,
      early_leave_grace_minutes: p.data.earlyLeaveGraceMinutes,
      working_days: [...new Set(workingDays)].sort(),
      overtime_eligible: p.data.overtimeEligible,
      is_active: p.data.id ? p.data.isActive : true,
    },
    "/admin/shifts",
  );
}

// ---------------------------------------------------------------------------
const geofenceSchema = z.object({
  id,
  name: z.string({ error: "Wajib diisi" }).min(1, "Wajib diisi").max(120),
  address: z.string().max(500).optional(),
  branchId: id,
  latitude: z.coerce.number({ error: "Wajib angka" }).min(-90).max(90),
  longitude: z.coerce.number({ error: "Wajib angka" }).min(-180).max(180),
  radiusM: z.coerce.number().int().min(10, "Min. 10 m").max(5000, "Maks. 5000 m"),
  isActive: bool,
});

export async function saveGeofence(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const ctx = await requirePermission("geofences.manage");
  const p = geofenceSchema.safeParse(formToObject(fd));
  if (!p.success) return invalid(p.error);
  const modes = fd.getAll("allowedWorkModes").map(String);
  const allowed = WORK_MODES.filter((m) => modes.includes(m));
  if (!allowed.length) return { error: "Pilih minimal satu mode kerja.", fieldErrors: { allowedWorkModes: "Wajib" } };
  return save(
    "geofences",
    ctx.org.id,
    p.data.id,
    {
      name: p.data.name,
      address: p.data.address ?? null,
      branch_id: p.data.branchId ?? null,
      latitude: p.data.latitude,
      longitude: p.data.longitude,
      radius_m: p.data.radiusM,
      allowed_work_modes: allowed,
      is_active: p.data.id ? p.data.isActive : true,
    },
    "/admin/locations",
  );
}

// ---------------------------------------------------------------------------
const policySchema = z.object({
  maxGpsAccuracyM: z.coerce.number().int().min(5).max(5000),
  outsideGeofenceAction: z.enum(["flag", "reject"]),
  maxOfflineDelayMinutes: z.coerce.number().int().min(1).max(10080),
  maxClientClockSkewSeconds: z.coerce.number().int().min(10).max(86400),
  maxTravelSpeedKmh: z.coerce.number().int().min(10).max(1200),
  minSecondsBetweenEvents: z.coerce.number().int().min(0).max(3600),
  faceVerification: z.enum(["off", "optional", "required"]),
  faceMatchThreshold: z.coerce.number().min(80).max(99.9),
  livenessThreshold: z.coerce.number().min(50).max(99.9),
  faceEnrollmentRequiresApproval: z.enum(["true", "false"]),
  deviceBinding: z.enum(["off", "flag", "strict"]),
  maxDevicesPerEmployee: z.coerce.number().int().min(1).max(5),
});

export async function savePolicy(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const ctx = await requirePermission("policies.manage");
  const p = policySchema.safeParse(formToObject(fd));
  if (!p.success) return invalid(p.error);
  const modes = fd.getAll("allowedWorkModes").map(String);
  const allowed = WORK_MODES.filter((m) => modes.includes(m));
  if (!allowed.length) return { error: "Pilih minimal satu mode kerja.", fieldErrors: { allowedWorkModes: "Wajib" } };
  if (p.data.faceVerification !== "off" && !biometricProviderReady()) {
    return {
      error: "Verifikasi wajah belum bisa diaktifkan: penyedia verifikasi belum dikonfigurasi di server.",
      fieldErrors: { faceVerification: "Penyedia belum dikonfigurasi" },
    };
  }
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("attendance_policies")
    .update(
      {
        max_gps_accuracy_m: p.data.maxGpsAccuracyM,
        allowed_work_modes: allowed,
        outside_geofence_action: p.data.outsideGeofenceAction,
        max_offline_delay_minutes: p.data.maxOfflineDelayMinutes,
        max_client_clock_skew_seconds: p.data.maxClientClockSkewSeconds,
        max_travel_speed_kmh: p.data.maxTravelSpeedKmh,
        min_seconds_between_events: p.data.minSecondsBetweenEvents,
        face_verification: p.data.faceVerification,
        face_match_threshold: p.data.faceMatchThreshold,
        liveness_threshold: p.data.livenessThreshold,
        face_enrollment_requires_approval: p.data.faceEnrollmentRequiresApproval === "true",
        device_binding: p.data.deviceBinding,
        max_devices_per_employee: p.data.maxDevicesPerEmployee,
      },
      { count: "exact" },
    )
    .eq("organization_id", ctx.org.id);
  if (error) return { error: messageForDbError(error.message) };
  if (!count) return { error: "Kebijakan tidak ditemukan." };
  revalidatePath("/admin/settings");
  return { ok: true, message: "Kebijakan absen disimpan." };
}
