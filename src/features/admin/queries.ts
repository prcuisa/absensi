import "server-only";
import { createClient } from "@/lib/supabase/server";
import { SESSION_COLUMNS, type SessionRow } from "@/features/attendance/queries";

export interface EmployeeListRow {
  id: string;
  employee_code: string;
  full_name: string;
  email: string;
  phone: string | null;
  position: string | null;
  user_id: string | null;
  branch_id: string | null;
  department_id: string | null;
  shift_id: string | null;
  supervisor_id: string | null;
  employment_status: string;
  employment_type: string;
  invited_role: string;
  join_date: string | null;
  branches: { name: string } | null;
  departments: { name: string } | null;
  shifts: { name: string; working_days: number[] } | null;
}

export const EMPLOYEE_LIST_COLUMNS =
  "id, employee_code, full_name, email, phone, position, user_id, branch_id, department_id, shift_id, supervisor_id, employment_status, employment_type, invited_role, join_date, branches(name), departments(name), shifts(name, working_days)";

/** Employees visible to the current user (RLS: all / team / self). */
export async function listEmployees(orgId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("employees").select(EMPLOYEE_LIST_COLUMNS).eq("organization_id", orgId).order("full_name");
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as EmployeeListRow[];
}

export async function listSessionsForDate(orgId: string, date: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attendance_sessions")
    .select(SESSION_COLUMNS)
    .eq("organization_id", orgId)
    .eq("work_date", date);
  if (error) throw new Error(error.message);
  return (data ?? []) as SessionRow[];
}

export async function listOrgStructure(orgId: string) {
  const supabase = await createClient();
  const [branches, departments, shifts] = await Promise.all([
    supabase.from("branches").select("id, name, code, address, is_active").eq("organization_id", orgId).order("name"),
    supabase.from("departments").select("id, name, code, is_active").eq("organization_id", orgId).order("name"),
    supabase
      .from("shifts")
      .select(
        "id, name, start_time, end_time, break_minutes, grace_minutes, early_leave_grace_minutes, working_days, overtime_eligible, is_active, is_overnight, branch_id",
      )
      .eq("organization_id", orgId)
      .order("name"),
  ]);
  return {
    branches: (branches.data ?? []) as {
      id: string;
      name: string;
      code: string | null;
      address: string | null;
      is_active: boolean;
    }[],
    departments: (departments.data ?? []) as {
      id: string;
      name: string;
      code: string | null;
      is_active: boolean;
    }[],
    shifts: (shifts.data ?? []) as {
      id: string;
      name: string;
      start_time: string;
      end_time: string;
      break_minutes: number;
      grace_minutes: number;
      early_leave_grace_minutes: number;
      working_days: number[];
      overtime_eligible: boolean;
      is_active: boolean;
      is_overnight: boolean;
      branch_id: string | null;
    }[],
  };
}

/** ISO weekday (1..7) for a YYYY-MM-DD date. */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}

/**
 * Today at a glance for the console snapshot on the home screen.
 * RLS decides the scope: HR and owners see everyone, managers their team.
 * The viewer's own record is left out so a manager's numbers are about the team.
 */
export async function getTodaySnapshot(args: { orgId: string; today: string; selfEmployeeId: string | null }) {
  const supabase = await createClient();
  const [employees, sessions, pending] = await Promise.all([
    listEmployees(args.orgId),
    listSessionsForDate(args.orgId, args.today),
    supabase
      .from("attendance_risk_assessments")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", args.orgId)
      .eq("review_status", "pending")
      .neq("employee_id", args.selfEmployeeId ?? "00000000-0000-0000-0000-000000000000"),
  ]);
  const wd = weekdayOf(args.today);
  const scheduled = employees.filter(
    (e) =>
      e.id !== args.selfEmployeeId &&
      (e.employment_status === "active" || e.employment_status === "probation") &&
      e.shifts?.working_days?.includes(wd),
  );
  const present = new Set(sessions.filter((s) => !s.invalidated && s.employee_id !== args.selfEmployeeId).map((s) => s.employee_id));
  const late = sessions.filter((s) => !s.invalidated && s.late_minutes > 0 && s.employee_id !== args.selfEmployeeId).length;
  return {
    scheduled: scheduled.length,
    present: scheduled.filter((e) => present.has(e.id)).length,
    absent: scheduled.filter((e) => !present.has(e.id)).length,
    late,
    pendingReviews: pending.count ?? 0,
  };
}
