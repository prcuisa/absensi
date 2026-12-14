import type { AppRole } from "@/lib/domain/types";
import { ROLE_DESCRIPTIONS } from "@/lib/domain/rbac";
import { signOut } from "@/features/auth/actions";
import { initials } from "@/lib/utils";
import { RoleBadge } from "./role-badge";

/** Who is signed in and what that role can do. Sidebar footer and mobile menu of the console. */
export function IdentityCard({ name, role }: { name: string; role: AppRole }) {
  return (
    <div className="space-y-3 rounded-[12px] bg-surface-muted p-3">
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface text-xs font-semibold text-primary">
          {initials(name)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{name}</p>
          <RoleBadge role={role} size="xs" className="mt-0.5" />
        </div>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</p>
      <form action={signOut}>
        <button className="text-xs font-medium text-muted-foreground hover:text-danger">Keluar</button>
      </form>
    </div>
  );
}
