import { Crown, Eye, IdCard, ShieldCheck, UsersRound, type LucideIcon } from "lucide-react";
import type { AppRole } from "@/lib/domain/types";
import { ROLE_LABELS } from "@/lib/domain/rbac";
import { cn } from "@/lib/utils";

/** One colour and icon per role, used everywhere a role is shown. */
export const ROLE_STYLE: Record<AppRole, { icon: LucideIcon; chip: string; dot: string }> = {
  owner: {
    icon: Crown,
    chip: "bg-charcoal text-white dark:bg-foreground dark:text-background",
    dot: "bg-charcoal dark:bg-foreground",
  },
  hr_admin: {
    icon: ShieldCheck,
    chip: "bg-primary-soft text-primary",
    dot: "bg-primary",
  },
  manager: { icon: UsersRound, chip: "bg-info-soft text-info", dot: "bg-info" },
  employee: {
    icon: IdCard,
    chip: "bg-surface-muted text-muted-foreground",
    dot: "bg-muted-foreground",
  },
  auditor: {
    icon: Eye,
    chip: "bg-warning-soft text-warning",
    dot: "bg-warning",
  },
};

export function RoleBadge({ role, className, size = "sm" }: { role: AppRole; className?: string; size?: "sm" | "xs" }) {
  const { icon: Icon, chip } = ROLE_STYLE[role];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full font-medium whitespace-nowrap",
        size === "sm" ? "px-2 py-0.5 text-xs" : "px-1.5 py-px text-[11px]",
        chip,
        className,
      )}
    >
      <Icon className={size === "sm" ? "size-3.5" : "size-3"} aria-hidden />
      {ROLE_LABELS[role]}
    </span>
  );
}
