import "server-only";
import { faceRequirement } from "@/lib/domain/identity";
import { biometricProviderReady } from "@/lib/biometrics";
import type { AttendancePolicy } from "@/lib/domain/types";
import { createClient } from "@/lib/supabase/server";
import { localDateString } from "@/lib/domain/schedule";
import type { AttendanceEventType, AttendanceStatus, WorkMode } from "@/lib/domain/types";

export interface SessionRow {
  id: string;
  employee_id: string;
  work_date: string;
  status: "open" | "closed";
  work_mode: WorkMode;
  check_in_at: string | null;
  check_out_at: string | null;
  break_started_at: string | null;
  break_seconds: number;
  late_minutes: number;
  early_leave_minutes: number;
  has_flags: boolean;
  invalidated: boolean;
  missing_check_out: boolean;
  scheduled_start: string | null;
  scheduled_end: string | null;
}

type RiskEmbed = { score: number; level: string; review_status: string; triggered_rules: { code: string; detail: string }[] | null };

export interface EventRow {
  id: string;
  event_type: AttendanceEventType;
  work_mode: WorkMode;
  status: AttendanceStatus;
  occurred_at: string;
  latitude: number | null;
  longitude: number | null;
  accuracy_m: number | null;
  distance_m: number | null;
  within_geofence: boolean | null;
  submitted_offline: boolean;
  geofences: { name: string } | null;
  attendance_risk_assessments: RiskEmbed | RiskEmbed[] | null;
}

export const SESSION_COLUMNS =
  "id, employee_id, work_date, status, work_mode, check_in_at, check_out_at, break_started_at, break_seconds, late_minutes, early_leave_minutes, has_flags, invalidated, missing_check_out, scheduled_start, scheduled_end";

export const EVENT_COLUMNS =
  "id, event_type, work_mode, status, occurred_at, latitude, longitude, accuracy_m, distance_m, within_geofence, submitted_offline, geofences(name), attendance_risk_assessments(score, level, review_status, triggered_rules)";

/** Data for the employee home: current session, today's events, shift, policy and work locations. */
export async function getEmployeeToday(args: { orgId: string; employeeId: string; shiftId: string | null; branchId: string | null; timezone: string }) {
  const supabase = await createClient();
  const today = localDateString(new Date(), args.timezone);

  const [openRes, todayRes, shiftRes, policyRes, geofenceRes, enrollRes, empRes] = await Promise.all([
    supabase
      .from("attendance_sessions")
      .select(SESSION_COLUMNS)
      .eq("employee_id", args.employeeId)
      .eq("status", "open")
      .order("check_in_at", { ascending: false })
      .limit(1)
      .maybeSingle<SessionRow>(),
    supabase.from("attendance_sessions").select(SESSION_COLUMNS).eq("employee_id", args.employeeId).eq("work_date", today).maybeSingle<SessionRow>(),
    args.shiftId
      ? supabase.from("shifts").select("id, name, start_time, end_time, break_minutes, grace_minutes, working_days").eq("id", args.shiftId).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("attendance_policies").select("allowed_work_modes, max_gps_accuracy_m, face_verification").eq("organization_id", args.orgId).maybeSingle(),
    supabase
      .from("geofences")
      .select("id, name, branch_id, latitude, longitude, radius_m, allowed_work_modes")
      .eq("organization_id", args.orgId)
      .eq("is_active", true),
    supabase.from("biometric_enrollments").select("id").eq("employee_id", args.employeeId).eq("status", "active").maybeSingle(),
    supabase.from("employees").select("biometric_exempt").eq("id", args.employeeId).maybeSingle(),
  ]);

  const session = openRes.data ?? todayRes.data ?? null;
  const events = session
    ? ((
        await supabase
          .from("attendance_events")
          .select(EVENT_COLUMNS)
          .eq("session_id", session.id)
          .order("occurred_at", { ascending: true })
      ).data as unknown as EventRow[] | null) ?? []
    : [];

  const geofences = (geofenceRes.data ?? []).filter(
    (g) => g.branch_id === null || args.branchId === null || g.branch_id === args.branchId,
  ) as { id: string; name: string; latitude: number; longitude: number; radius_m: number; allowed_work_modes: WorkMode[] }[];

  return {
    today,
    session,
    events,
    shift: shiftRes.data as {
      id: string;
      name: string;
      start_time: string;
      end_time: string;
      break_minutes: number;
      grace_minutes: number;
      working_days: number[];
    } | null,
    allowedWorkModes: (policyRes.data?.allowed_work_modes as WorkMode[] | undefined) ?? ["wfo", "wfh", "field"],
    maxAccuracyM: (policyRes.data?.max_gps_accuracy_m as number | undefined) ?? 100,
    geofences,
    face: faceRequirement({
      mode: (policyRes.data?.face_verification as AttendancePolicy["faceVerification"] | undefined) ?? "off",
      providerReady: biometricProviderReady(),
      enrolled: !!enrollRes.data,
      exempt: !!empRes.data?.biometric_exempt,
    }),
  };
}

export async function getSessionsInRange(employeeId: string, from: string, to: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("attendance_sessions")
    .select(SESSION_COLUMNS)
    .eq("employee_id", employeeId)
    .gte("work_date", from)
    .lte("work_date", to)
    .order("work_date", { ascending: false });
  return (data ?? []) as SessionRow[];
}

/** First and last day (YYYY-MM-DD) of the month containing `date`. */
export function monthRange(date: string): { from: string; to: string } {
  const [y, m] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${y}-${String(m).padStart(2, "0")}-01`, to: `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}` };
}

/** Counts scheduled working days of a shift in [from, min(to, today)]. */
export function countWorkingDays(from: string, to: string, workingDays: number[]): number {
  let count = 0;
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  const end = Date.UTC(ty, tm - 1, td);
  for (let t = Date.UTC(fy, fm - 1, fd); t <= end; t += 86_400_000) {
    const wd = new Date(t).getUTCDay() || 7;
    if (workingDays.includes(wd)) count++;
  }
  return count;
}
