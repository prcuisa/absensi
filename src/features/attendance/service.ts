import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { evaluateGeofences, type GeofenceLike } from "@/lib/domain/geo";
import { evaluateRisk, RISK_ENGINE_VERSION, type RiskResult } from "@/lib/domain/risk";
import { localDateString, resolveShiftWindow, type ShiftLike } from "@/lib/domain/schedule";
import { DEFAULT_POLICY, type AttendancePolicy, type WorkMode } from "@/lib/domain/types";
import { messageForDbError } from "@/lib/domain/errors";
import type { AttendanceSubmission } from "./schema";

export interface SubmitContext {
  userId: string;
  organizationId: string;
  timezone: string;
  ip: string | null;
  userAgent: string | null;
}

export type SubmitResult =
  | {
      ok: true;
      status: "accepted" | "flagged" | "pending_review" | "rejected";
      occurredAt: string;
      replay: boolean;
      message: string;
      risk: { score: number; level: string; rules: { code: string; detail: string }[] };
    }
  | { ok: false; httpStatus: number; error: string };

type PolicyRow = {
  max_gps_accuracy_m: number;
  allowed_work_modes: WorkMode[];
  outside_geofence_action: "flag" | "reject";
  max_offline_delay_minutes: number;
  max_client_clock_skew_seconds: number;
  max_travel_speed_kmh: number;
  min_seconds_between_events: number;
};

type ShiftRow = {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  break_minutes: number;
  grace_minutes: number;
  early_leave_grace_minutes: number;
  working_days: number[];
  is_active: boolean;
};

type GeofenceRow = {
  id: string;
  name: string;
  branch_id: string | null;
  latitude: number;
  longitude: number;
  radius_m: number;
  allowed_work_modes: WorkMode[];
  is_active: boolean;
};

const STATUS_MESSAGES = {
  accepted: "Absen berhasil dicatat.",
  flagged: "Absen dicatat dan menunggu review HR karena ada sinyal lokasi yang perlu dicek.",
  pending_review: "Absen offline diterima dan menunggu verifikasi HR.",
  rejected: "Absen ditolak oleh kebijakan organisasi.",
} as const;

export function toPolicy(row: PolicyRow | null): AttendancePolicy {
  if (!row) return DEFAULT_POLICY;
  return {
    maxGpsAccuracyM: row.max_gps_accuracy_m,
    allowedWorkModes: row.allowed_work_modes,
    outsideGeofenceAction: row.outside_geofence_action,
    maxOfflineDelayMinutes: row.max_offline_delay_minutes,
    maxClientClockSkewSeconds: row.max_client_clock_skew_seconds,
    maxTravelSpeedKmh: row.max_travel_speed_kmh,
    minSecondsBetweenEvents: row.min_seconds_between_events,
  };
}

export function toShift(row: ShiftRow): ShiftLike {
  return {
    id: row.id,
    name: row.name,
    startTime: row.start_time,
    endTime: row.end_time,
    breakMinutes: row.break_minutes,
    graceMinutes: row.grace_minutes,
    earlyLeaveGraceMinutes: row.early_leave_grace_minutes,
    workingDays: row.working_days,
  };
}

export function toGeofence(row: GeofenceRow): GeofenceLike {
  return {
    id: row.id,
    name: row.name,
    latitude: row.latitude,
    longitude: row.longitude,
    radiusM: row.radius_m,
    allowedWorkModes: row.allowed_work_modes,
    isActive: row.is_active,
  };
}

/**
 * Server-side attendance pipeline. The caller MUST have authenticated the
 * user (getUser) before calling. Everything the browser sent is treated as a
 * claim: the employee is resolved from the session, the official timestamp is
 * assigned by the database, and geofence + risk are evaluated here.
 */
export async function submitAttendance(ctx: SubmitContext, input: AttendanceSubmission): Promise<SubmitResult> {
  const db = createAdminClient();
  const serverNow = new Date();

  // 1. Resolve the employee from the authenticated user — never from the payload.
  const { data: membership } = await db
    .from("organization_members")
    .select("status, organizations!inner(is_active, deleted_at)")
    .eq("organization_id", ctx.organizationId)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  const orgRow = membership?.organizations as unknown as { is_active: boolean; deleted_at: string | null } | undefined;
  if (!membership || membership.status !== "active" || !orgRow?.is_active || orgRow.deleted_at) {
    return { ok: false, httpStatus: 403, error: "Kamu bukan anggota aktif organisasi ini." };
  }

  const { data: employee } = await db
    .from("employees")
    .select("id, branch_id, shift_id, employment_status")
    .eq("organization_id", ctx.organizationId)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (!employee) return { ok: false, httpStatus: 403, error: "Akun kamu belum terhubung ke data karyawan. Hubungi HR." };
  if (!["active", "probation"].includes(employee.employment_status)) {
    return { ok: false, httpStatus: 403, error: messageForDbError("ATT_EMPLOYEE_INACTIVE") };
  }

  // 2. Load policy, shift, geofences, open session and recent locations.
  const [policyRes, shiftRes, geofenceRes, openSessionRes, recentRes] = await Promise.all([
    db.from("attendance_policies").select("*").eq("organization_id", ctx.organizationId).maybeSingle<PolicyRow>(),
    employee.shift_id
      ? db.from("shifts").select("*").eq("id", employee.shift_id).eq("organization_id", ctx.organizationId).maybeSingle<ShiftRow>()
      : Promise.resolve({ data: null }),
    db
      .from("geofences")
      .select("id, name, branch_id, latitude, longitude, radius_m, allowed_work_modes, is_active")
      .eq("organization_id", ctx.organizationId)
      .eq("is_active", true)
      .returns<GeofenceRow[]>(),
    db
      .from("attendance_sessions")
      .select("id, work_mode")
      .eq("employee_id", employee.id)
      .eq("status", "open")
      .order("check_in_at", { ascending: false })
      .limit(1)
      .maybeSingle<{ id: string; work_mode: WorkMode }>(),
    db
      .from("attendance_events")
      .select("latitude, longitude, occurred_at")
      .eq("employee_id", employee.id)
      .not("latitude", "is", null)
      .neq("status", "rejected")
      .order("occurred_at", { ascending: false })
      .limit(10),
  ]);

  const policy = toPolicy(policyRes.data ?? null);
  const shift = shiftRes.data && shiftRes.data.is_active ? toShift(shiftRes.data) : null;

  // Employees see geofences of their branch plus organization-wide ones.
  const geofences = (geofenceRes.data ?? [])
    .filter((g) => g.branch_id === null || g.branch_id === employee.branch_id || employee.branch_id === null)
    .map(toGeofence);

  // For break / check-out the work mode is the one chosen at check-in.
  const workMode: WorkMode =
    input.eventType === "check_in" ? input.workMode : (openSessionRes.data?.work_mode ?? input.workMode);

  // 3. Geofence + risk.
  const location = input.location
    ? {
        latitude: input.location.latitude,
        longitude: input.location.longitude,
        accuracyM: input.location.accuracyM,
        capturedAt: new Date(input.location.capturedAt),
      }
    : null;
  const geo = location
    ? evaluateGeofences(location, geofences, workMode)
    : { geofenceId: null, geofenceName: null, distanceM: null, withinGeofence: false, candidates: 0 };

  const risk: RiskResult = evaluateRisk({
    serverNow,
    workMode,
    policy,
    location,
    geofence: { candidates: geo.candidates, withinGeofence: geo.withinGeofence, distanceM: geo.distanceM, name: geo.geofenceName },
    previousEvents: (recentRes.data ?? []).map((e) => ({
      latitude: e.latitude as number,
      longitude: e.longitude as number,
      occurredAt: new Date(e.occurred_at as string),
    })),
    clientCapturedAt: new Date(input.clientCapturedAt),
    submittedOffline: input.submittedOffline,
  });

  // 4. Schedule (check-in only; later events follow the open session).
  const window = shift ? resolveShiftWindow(serverNow, shift, ctx.timezone) : null;
  const workDate = window?.workDate ?? localDateString(serverNow, ctx.timezone);

  // 5. Persist through the database function (official time, idempotency, state machine).
  const { data, error } = await db.rpc("record_attendance_event", {
    p: {
      organization_id: ctx.organizationId,
      employee_id: employee.id,
      event_type: input.eventType,
      work_mode: workMode,
      status: risk.status,
      client_event_id: input.clientEventId,
      client_captured_at: input.clientCapturedAt,
      submitted_offline: input.submittedOffline,
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null,
      accuracy_m: location?.accuracyM ?? null,
      location_captured_at: input.location?.capturedAt ?? null,
      geofence_id: geo.geofenceId,
      distance_m: geo.distanceM,
      within_geofence: location ? geo.withinGeofence : null,
      ip_address: ctx.ip,
      user_agent: ctx.userAgent,
      work_date: workDate,
      shift_id: window ? shift!.id : null,
      scheduled_start: window?.isWorkingDay ? window.scheduledStart.toISOString() : null,
      scheduled_end: window?.isWorkingDay ? window.scheduledEnd.toISOString() : null,
      risk_score: risk.score,
      risk_level: risk.level,
      triggered_rules: risk.rules.map(({ code, weight, blocking, detail }) => ({ code, weight, blocking: !!blocking, detail })),
      evidence: {
        geofence: geo,
        policy,
        server_received_at: serverNow.toISOString(),
        client_clock_offset_ms: new Date(input.clientCapturedAt).getTime() - serverNow.getTime(),
      },
      engine_version: RISK_ENGINE_VERSION,
    },
  });

  if (error) {
    const code = /ATT_[A-Z_]+/.exec(error.message)?.[0];
    const httpStatus = code === "ATT_RATE_LIMITED" ? 429 : code ? 409 : 500;
    if (!code) console.error("record_attendance_event failed", { code: error.code, message: error.message });
    return { ok: false, httpStatus, error: messageForDbError(error.message) };
  }

  const result = data as {
    status: "accepted" | "flagged" | "pending_review" | "rejected";
    occurred_at: string;
    replay: boolean;
  };

  // 6. Security signal for HR (best-effort, never blocks the response).
  if (!result.replay && (risk.level === "high" || risk.level === "critical")) {
    await db
      .rpc("log_security_event", {
        p_event_type: "attendance.high_risk",
        p_severity: risk.level,
        p_user_id: ctx.userId,
        p_organization_id: ctx.organizationId,
        p_details: { event_type: input.eventType, status: result.status, score: risk.score, rules: risk.rules.map((r) => r.code) },
        p_ip: ctx.ip,
        p_user_agent: ctx.userAgent,
      })
      .then(({ error: e }) => e && console.error("log_security_event failed", e.message));
  }

  return {
    ok: true,
    status: result.status,
    occurredAt: result.occurred_at,
    replay: result.replay,
    message: STATUS_MESSAGES[result.status],
    risk: { score: risk.score, level: risk.level, rules: risk.rules.map(({ code, detail }) => ({ code, detail })) },
  };
}
