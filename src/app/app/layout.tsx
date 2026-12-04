import Link from "next/link";
import { LayoutDashboard } from "lucide-react";
import { requireOrgContext } from "@/lib/auth/context";
import { canAccessAdmin } from "@/lib/domain/rbac";
import { Logo } from "@/components/brand/logo";
import { BottomNav } from "@/components/nav/bottom-nav";
import { buttonClasses } from "@/components/ui/button";

export default async function EmployeeLayout({ children }: LayoutProps<"/app">) {
  const ctx = await requireOrgContext();
  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-4">
          <Link href="/app" aria-label="Beranda">
            <Logo subtitle={false} />
          </Link>
          <div className="flex items-center gap-2">
            <span className="max-w-36 truncate text-xs text-muted-foreground">{ctx.org.name}</span>
            {canAccessAdmin(ctx.permissions) && (
              <Link href="/admin" className={buttonClasses("outline", "sm")}>
                <LayoutDashboard className="size-4" aria-hidden />
                <span className="hidden sm:inline">Konsol HR</span>
              </Link>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-lg flex-1 px-4 pt-5 pb-28">{children}</main>
      <BottomNav />
    </div>
  );
}
