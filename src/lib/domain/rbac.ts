import type { AppRole } from "./types";

/**
 * Permission keys. The database (app.has_permission + RLS) is the source of
 * truth and enforces them; this mirror is used only to decide what UI to show.
 * A test keeps it in sync with supabase/migrations/*_tenancy_rbac.sql.
 */
export const PERMISSIONS = [
  "org.read",
  "org.manage",
  "branches.manage",
  "departments.manage",
  "employees.read",
  "employees.read_team",
  "employees.manage",
  "members.manage_roles",
  "shifts.manage",
  "geofences.manage",
  "policies.manage",
  "attendance.read_all",
  "attendance.read_team",
  "attendance.review",
  "reports.export",
  "audit.read",
  "biometrics.manage",
  "devices.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const DEFAULT_ROLE_PERMISSIONS: Record<AppRole, readonly Permission[]> = {
  owner: PERMISSIONS,
  hr_admin: [
    "org.read",
    "branches.manage",
    "departments.manage",
    "employees.read",
    "employees.read_team",
    "employees.manage",
    "members.manage_roles",
    "shifts.manage",
    "geofences.manage",
    "attendance.read_all",
    "attendance.read_team",
    "attendance.review",
    "reports.export",
    "audit.read",
    "biometrics.manage",
    "devices.manage",
  ],
  manager: ["org.read", "employees.read_team", "attendance.read_team", "attendance.review"],
  employee: ["org.read"],
  auditor: ["org.read", "employees.read", "attendance.read_all", "reports.export", "audit.read"],
};

export const ROLE_LABELS: Record<AppRole, string> = {
  owner: "Owner",
  hr_admin: "HR Admin",
  manager: "Manager / Supervisor",
  employee: "Karyawan",
  auditor: "Auditor",
};

export function can(permissions: readonly string[], permission: Permission): boolean {
  return permissions.includes(permission);
}

/** Any permission that gives access to the HR console. */
export const ADMIN_CONSOLE_PERMISSIONS: Permission[] = [
  "employees.read",
  "employees.read_team",
  "attendance.read_all",
  "attendance.read_team",
  "employees.manage",
  "audit.read",
];

export function canAccessAdmin(permissions: readonly string[]): boolean {
  return ADMIN_CONSOLE_PERMISSIONS.some((p) => permissions.includes(p));
}

/** Roles that `actor` may assign. Mirrors the organization_members guard trigger. */
export function assignableRoles(actor: AppRole): AppRole[] {
  if (actor === "owner") return ["owner", "hr_admin", "manager", "employee", "auditor"];
  if (actor === "hr_admin") return ["hr_admin", "manager", "employee", "auditor"];
  return [];
}

/** What each role does, in the words a member understands. Shown in headers, the profile and the access form. */
export const ROLE_DESCRIPTIONS: Record<AppRole, string> = {
  owner: "Pemilik organisasi. Mengatur semuanya, termasuk peran Owner lain dan kebijakan absen.",
  hr_admin: "Mengelola karyawan, cabang, shift, lokasi kerja, dan meninjau absen yang ditandai.",
  manager: "Melihat kehadiran tim yang melapor ke kamu dan meninjau absen mereka.",
  employee: "Absen masuk dan pulang, lalu melihat riwayat kehadiran sendiri.",
  auditor: "Hanya membaca kehadiran, laporan, dan log audit. Tidak bisa mengubah data.",
};

/** Name of the console for a role, so a manager or auditor does not see "HR" everywhere. */
export function consoleLabel(role: AppRole): string {
  if (role === "manager") return "Konsol tim";
  if (role === "auditor") return "Konsol audit";
  return "Konsol HR";
}

/** True when the role may only read in the console (no write permissions at all). */
export function isReadOnlyConsole(permissions: readonly string[]): boolean {
  const writes: Permission[] = [
    "org.manage",
    "branches.manage",
    "departments.manage",
    "employees.manage",
    "members.manage_roles",
    "shifts.manage",
    "geofences.manage",
    "policies.manage",
    "attendance.review",
  ];
  return !writes.some((p) => permissions.includes(p));
}
