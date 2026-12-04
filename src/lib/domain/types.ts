// Shared domain types. These mirror the Postgres enums in supabase/migrations.

export const APP_ROLES = ["owner", "hr_admin", "manager", "employee", "auditor"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const WORK_MODES = ["wfo", "wfh", "wfa", "field", "business_trip"] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const ATTENDANCE_EVENT_TYPES = ["check_in", "check_out", "break_start", "break_end"] as const;
export type AttendanceEventType = (typeof ATTENDANCE_EVENT_TYPES)[number];

export type AttendanceStatus = "accepted" | "flagged" | "pending_review" | "rejected";
export type RiskLevel = "low" | "medium" | "high" | "critical";
export type ReviewStatus = "not_required" | "pending" | "approved" | "rejected";
export type EmploymentStatus = "active" | "probation" | "inactive" | "terminated";
export type EmploymentType = "permanent" | "contract" | "intern" | "freelance" | "daily";
export type GeofenceViolationAction = "flag" | "reject";

export interface AttendancePolicy {
  maxGpsAccuracyM: number;
  allowedWorkModes: WorkMode[];
  outsideGeofenceAction: GeofenceViolationAction;
  maxOfflineDelayMinutes: number;
  maxClientClockSkewSeconds: number;
  maxTravelSpeedKmh: number;
  minSecondsBetweenEvents: number;
}

export const DEFAULT_POLICY: AttendancePolicy = {
  maxGpsAccuracyM: 100,
  allowedWorkModes: ["wfo", "wfh", "field"],
  outsideGeofenceAction: "flag",
  maxOfflineDelayMinutes: 30,
  maxClientClockSkewSeconds: 300,
  maxTravelSpeedKmh: 250,
  minSecondsBetweenEvents: 30,
};
