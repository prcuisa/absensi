import Link from "next/link";
import { Eye } from "lucide-react";
import { requireAdminConsole } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { consoleLabel, isReadOnlyConsole } from "@/lib/domain/rbac";
import type { Permission } from "@/lib/domain/rbac";
import { Logo } from "@/components/brand/logo";
import { AdminNav, type AdminNavKey } from "@/components/nav/admin-nav";
import { AdminMobileMenu } from "@/components/nav/admin-mobile-menu";
import { ModeSwitch } from "@/components/nav/mode-switch";
import { RoleBadge } from "@/components/role/role-badge";
import { IdentityCard } from "@/components/role/identity-card";
import { buttonClasses } from "@/components/ui/button";
import { switchOrganization } from "@/features/org/actions";

const NAV_PERMISSIONS: Record<AdminNavKey, Permission[]> = {
  overview: [],
  attendance: ["attendance.read_all", "attendance.read_team"],
  reviews: ["attendance.review"],
  identity: ["biometrics.manage", "devices.manage"],
  employees: ["employees.read", "employees.read_team"],
  departments: ["departments.manage"],
  branches: ["branches.manage"],
  locations: ["geofences.manage"],
  shifts: ["shifts.manage"],
  audit: ["audit.read"],
  settings: ["org.manage", "policies.manage"],
};

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const ctx = await requireAdminConsole();
  const allowed = (Object.keys(NAV_PERMISSIONS) as AdminNavKey[]).filter(
    (k) => NAV_PERMISSIONS[k].length === 0 || NAV_PERMISSIONS[k].some((p) => ctx.permissions.includes(p)),
  );

  let pendingReviews = 0;
  if (allowed.includes("reviews")) {
    const supabase = await createClient();
    let q = supabase
      .from("attendance_risk_assessments")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.org.id)
      .eq("review_status", "pending");
    // Nobody reviews their own attendance, so do not count it.
    if (ctx.employee) q = q.neq("employee_id", ctx.employee.id);
    const { count } = await q;
    pendingReviews = count ?? 0;
  }
  let pendingIdentity = 0;
  if (allowed.includes("identity")) {
    const supabase = await createClient();
    const [enr, dev] = await Promise.all([
      ctx.permissions.includes("biometrics.manage")
        ? supabase.from("biometric_enrollments").select("id", { count: "exact", head: true }).eq("organization_id", ctx.org.id).eq("status", "pending")
        : Promise.resolve({ count: 0 }),
      ctx.permissions.includes("devices.manage")
        ? supabase.from("employee_devices").select("id", { count: "exact", head: true }).eq("organization_id", ctx.org.id).eq("status", "pending")
        : Promise.resolve({ count: 0 }),
    ]);
    pendingIdentity = (enr.count ?? 0) + (dev.count ?? 0);
  }
  const badges = { reviews: pendingReviews, identity: pendingIdentity };
  const name = ctx.employee?.full_name ?? ctx.fullName ?? ctx.email;
  const readOnly = isReadOnlyConsole(ctx.permissions);
  const identity = <IdentityCard name={name} role={ctx.org.role} />;

  return (
    <div className="flex min-h-dvh flex-1">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-border bg-surface lg:flex">
        <div className="flex h-16 items-center justify-between px-5">
          <Link href="/admin">
            <Logo />
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-2">
          <AdminNav allowed={allowed} badges={badges} />
        </div>
        <div className="p-3">{identity}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
            <AdminMobileMenu allowed={allowed} badges={badges} footer={identity} />
            <div className="min-w-0 flex-1">
              {ctx.organizations.length > 1 ? (
                <form action={switchOrganization} className="flex items-center gap-2">
                  <input type="hidden" name="redirectTo" value="/admin" />
                  <select
                    name="organizationId"
                    defaultValue={ctx.org.id}
                    aria-label="Organisasi"
                    className="h-9 max-w-56 truncate rounded-[10px] border border-border bg-surface px-2 text-sm font-medium"
                  >
                    {ctx.organizations.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                  <button className={buttonClasses("ghost", "sm")}>Ganti</button>
                </form>
              ) : (
                <p className="truncate text-sm font-semibold">{ctx.org.name}</p>
              )}
            </div>
            <ModeSwitch consoleName={consoleLabel(ctx.org.role)} className="hidden w-72 sm:flex" />
            <RoleBadge role={ctx.org.role} className="lg:hidden" />
          </div>
          <div className="px-4 pb-2.5 sm:hidden">
            <ModeSwitch consoleName={consoleLabel(ctx.org.role)} />
          </div>
        </header>
        {readOnly && (
          <p className="flex items-center gap-2 border-b border-border bg-warning-soft px-4 py-2 text-xs font-medium text-warning sm:px-6">
            <Eye className="size-3.5 shrink-0" aria-hidden />
            Mode baca saja. Peran {ctx.org.role === "auditor" ? "Auditor" : "kamu"} bisa melihat dan mengekspor data, tapi tidak bisa
            mengubahnya.
          </p>
        )}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
