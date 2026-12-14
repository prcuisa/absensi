import Link from "next/link";
import { requireOrgContext } from "@/lib/auth/context";
import { canAccessAdmin, consoleLabel } from "@/lib/domain/rbac";
import { Logo } from "@/components/brand/logo";
import { BottomNav } from "@/components/nav/bottom-nav";
import { ModeSwitch } from "@/components/nav/mode-switch";
import { RoleBadge } from "@/components/role/role-badge";

export default async function EmployeeLayout({ children }: LayoutProps<"/app">) {
  const ctx = await requireOrgContext();
  const hasConsole = canAccessAdmin(ctx.permissions);
  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between gap-3 px-4">
          <Link href="/app" aria-label="Beranda">
            <Logo subtitle={false} />
          </Link>
          <Link href="/app/profile" className="flex min-w-0 items-center gap-2" aria-label="Profil dan peran kamu">
            <span className="hidden max-w-36 truncate text-xs text-muted-foreground min-[380px]:inline">{ctx.org.name}</span>
            <RoleBadge role={ctx.org.role} size="xs" />
          </Link>
        </div>
        {hasConsole && (
          <div className="mx-auto max-w-lg px-4 pb-2.5">
            <ModeSwitch consoleName={consoleLabel(ctx.org.role)} />
          </div>
        )}
      </header>
      <main className="mx-auto w-full max-w-lg flex-1 px-4 pt-5 pb-28">{children}</main>
      <BottomNav />
    </div>
  );
}
