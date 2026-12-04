import Link from "next/link";
import { Smartphone } from "lucide-react";
import { requireAdminConsole } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS } from "@/lib/domain/rbac";
import type { Permission } from "@/lib/domain/rbac";
import { Logo } from "@/components/brand/logo";
import { AdminNav, type AdminNavKey } from "@/components/nav/admin-nav";
import { AdminMobileMenu } from "@/components/nav/admin-mobile-menu";
import { buttonClasses } from "@/components/ui/button";
import { switchOrganization } from "@/features/org/actions";
import { signOut } from "@/features/auth/actions";
import { initials } from "@/lib/utils";

const NAV_PERMISSIONS: Record<AdminNavKey, Permission[]> = {
  overview: [],
  attendance: ["attendance.read_all", "attendance.read_team"],
  reviews: ["attendance.review"],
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
    const { count } = await supabase
      .from("attendance_risk_assessments")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.org.id)
      .eq("review_status", "pending");
    pendingReviews = count ?? 0;
  }
  const badges = { reviews: pendingReviews };

  return (
    <div className="flex min-h-dvh flex-1">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-border bg-surface lg:flex">
        <div className="flex h-16 items-center px-5">
          <Link href="/admin">
            <Logo />
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-2">
          <AdminNav allowed={allowed} badges={badges} />
        </div>
        <div className="border-t border-border p-3">
          <Link href="/app" className={buttonClasses("outline", "sm", "w-full")}>
            <Smartphone className="size-4" aria-hidden />
            Aplikasi karyawan
          </Link>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-surface/95 px-4 backdrop-blur sm:px-6">
          <AdminMobileMenu allowed={allowed} badges={badges} />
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
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm leading-tight font-medium">{ctx.employee?.full_name ?? ctx.fullName ?? ctx.email}</p>
              <p className="text-xs text-muted-foreground">{ROLE_LABELS[ctx.org.role]}</p>
            </div>
            <div className="flex size-9 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
              {initials(ctx.employee?.full_name ?? ctx.fullName)}
            </div>
            <form action={signOut}>
              <button className={buttonClasses("ghost", "sm")}>Keluar</button>
            </form>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
