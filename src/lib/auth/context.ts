import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/domain/types";
import { canAccessAdmin, type Permission } from "@/lib/domain/rbac";

export const ACTIVE_ORG_COOKIE = "absensi_org";

export interface OrgSummary {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  role: AppRole;
}

export interface EmployeeSummary {
  id: string;
  employee_code: string;
  full_name: string;
  email: string;
  position: string | null;
  branch_id: string | null;
  department_id: string | null;
  shift_id: string | null;
  supervisor_id: string | null;
  employment_status: string;
}

export interface AuthContext {
  userId: string;
  email: string;
  fullName: string | null;
  isPlatformAdmin: boolean;
  organizations: OrgSummary[];
  org: OrgSummary | null;
  permissions: Permission[];
  employee: EmployeeSummary | null;
}

type MembershipRow = {
  role: AppRole;
  organizations: { id: string; name: string; slug: string; timezone: string; is_active: boolean } | null;
};

/** Loads the signed-in user, their organizations and effective permissions. Cached per request. */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: memberships }, { data: profile }] = await Promise.all([
    supabase
      .from("organization_members")
      .select("role, organizations(id, name, slug, timezone, is_active)")
      .eq("user_id", user.id)
      .eq("status", "active")
      .returns<MembershipRow[]>(),
    supabase.from("profiles").select("full_name, is_platform_admin").eq("id", user.id).maybeSingle(),
  ]);

  const organizations: OrgSummary[] = (memberships ?? [])
    .filter((m) => m.organizations?.is_active)
    .map((m) => ({
      id: m.organizations!.id,
      name: m.organizations!.name,
      slug: m.organizations!.slug,
      timezone: m.organizations!.timezone,
      role: m.role,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const wanted = (await cookies()).get(ACTIVE_ORG_COOKIE)?.value;
  const org = organizations.find((o) => o.id === wanted) ?? organizations[0] ?? null;

  let permissions: Permission[] = [];
  let employee: EmployeeSummary | null = null;

  if (org) {
    const [{ data: rolePerms }, { data: emp }] = await Promise.all([
      supabase
        .from("role_permissions")
        .select("organization_id, permission_key")
        .eq("role", org.role)
        .or(`organization_id.is.null,organization_id.eq.${org.id}`),
      supabase
        .from("employees")
        .select(
          "id, employee_code, full_name, email, position, branch_id, department_id, shift_id, supervisor_id, employment_status",
        )
        .eq("organization_id", org.id)
        .eq("user_id", user.id)
        .maybeSingle<EmployeeSummary>(),
    ]);
    // Org-specific mappings replace the defaults (mirrors app.has_permission).
    const rows = rolePerms ?? [];
    const orgRows = rows.filter((r) => r.organization_id === org.id);
    permissions = (orgRows.length > 0 ? orgRows : rows.filter((r) => r.organization_id === null)).map(
      (r) => r.permission_key as Permission,
    );
    employee = emp ?? null;
  }

  return {
    userId: user.id,
    email: user.email ?? "",
    fullName: profile?.full_name ?? (user.user_metadata?.full_name as string | undefined) ?? null,
    isPlatformAdmin: Boolean(profile?.is_platform_admin),
    organizations,
    org,
    permissions,
    employee,
  };
});

/** Signed-in user with an active organization, or redirect. */
export async function requireOrgContext() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  if (!ctx.org) redirect("/onboarding");
  return ctx as AuthContext & { org: OrgSummary };
}

/** UI-level guard. The database still enforces every permission through RLS. */
export async function requirePermission(...anyOf: Permission[]) {
  const ctx = await requireOrgContext();
  if (!anyOf.some((p) => ctx.permissions.includes(p))) notFound();
  return ctx;
}

export async function requireAdminConsole() {
  const ctx = await requireOrgContext();
  if (!canAccessAdmin(ctx.permissions)) redirect("/app");
  return ctx;
}
