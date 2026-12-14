"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  CalendarClock,
  Clock4,
  FolderTree,
  LayoutDashboard,
  MapPinned,
  ScanFace,
  ScrollText,
  Settings,
  ShieldAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type AdminNavKey =
  | "overview"
  | "attendance"
  | "reviews"
  | "identity"
  | "employees"
  | "departments"
  | "branches"
  | "locations"
  | "shifts"
  | "audit"
  | "settings";

const ITEMS: {
  key: AdminNavKey;
  href: string;
  label: string;
  icon: LucideIcon;
  group: string;
}[] = [
  {
    key: "overview",
    href: "/admin",
    label: "Ringkasan",
    icon: LayoutDashboard,
    group: "Operasional",
  },
  {
    key: "attendance",
    href: "/admin/attendance",
    label: "Kehadiran",
    icon: CalendarClock,
    group: "Operasional",
  },
  {
    key: "reviews",
    href: "/admin/reviews",
    label: "Review anomali",
    icon: ShieldAlert,
    group: "Operasional",
  },
  {
    key: "identity",
    href: "/admin/identity",
    label: "Wajah & perangkat",
    icon: ScanFace,
    group: "Operasional",
  },
  {
    key: "employees",
    href: "/admin/employees",
    label: "Karyawan",
    icon: Users,
    group: "Organisasi",
  },
  {
    key: "departments",
    href: "/admin/departments",
    label: "Departemen",
    icon: FolderTree,
    group: "Organisasi",
  },
  {
    key: "branches",
    href: "/admin/branches",
    label: "Cabang",
    icon: Building2,
    group: "Organisasi",
  },
  {
    key: "locations",
    href: "/admin/locations",
    label: "Lokasi & geofence",
    icon: MapPinned,
    group: "Organisasi",
  },
  {
    key: "shifts",
    href: "/admin/shifts",
    label: "Shift",
    icon: Clock4,
    group: "Organisasi",
  },
  {
    key: "audit",
    href: "/admin/audit",
    label: "Log audit",
    icon: ScrollText,
    group: "Keamanan",
  },
  {
    key: "settings",
    href: "/admin/settings",
    label: "Pengaturan",
    icon: Settings,
    group: "Keamanan",
  },
];

export function AdminNav({
  allowed,
  badges,
  onNavigate,
}: {
  allowed: AdminNavKey[];
  badges?: Partial<Record<AdminNavKey, number>>;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const items = ITEMS.filter((i) => allowed.includes(i.key));
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <nav aria-label="Konsol HR" className="space-y-5">
      {groups.map((g) => (
        <div key={g}>
          <p className="mb-1.5 px-3 text-xs font-medium text-muted-foreground">{g}</p>
          <ul className="space-y-0.5">
            {items
              .filter((i) => i.group === g)
              .map(({ key, href, label, icon: Icon }) => {
                const active = href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
                const count = badges?.[key];
                return (
                  <li key={key}>
                    <Link
                      href={href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-9 items-center gap-2.5 rounded-[10px] px-3 text-sm",
                        active
                          ? "bg-primary-soft font-medium text-primary"
                          : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                      )}
                    >
                      <Icon className="size-4" aria-hidden />
                      <span className="flex-1">{label}</span>
                      {count ? (
                        <span className="rounded-full bg-warning-soft px-1.5 text-[11px] font-semibold text-warning tabular">{count}</span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
