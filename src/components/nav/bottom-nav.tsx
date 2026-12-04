"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarClock, FileText, History, House, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

const items = [
  { href: "/app", label: "Beranda", icon: House },
  { href: "/app/attendance", label: "Absen", icon: CalendarClock },
  { href: "/app/requests", label: "Pengajuan", icon: FileText },
  { href: "/app/history", label: "Riwayat", icon: History },
  { href: "/app/profile", label: "Profil", icon: UserRound },
];

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {items.map(({ href, label, icon: Icon }) => {
          const active = href === "/app" ? pathname === "/app" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-5" aria-hidden strokeWidth={active ? 2.25 : 1.75} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
