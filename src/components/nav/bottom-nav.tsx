"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, History, House, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

const items = [
  { href: "/app", label: "Absen", icon: House },
  { href: "/app/history", label: "Riwayat", icon: History },
  { href: "/app/requests", label: "Pengajuan", icon: FileText, soon: true },
  { href: "/app/profile", label: "Profil", icon: UserRound },
];

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-4">
        {items.map(({ href, label, icon: Icon, soon }) => {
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
                <span className="relative">
                  <Icon className="size-5" aria-hidden strokeWidth={active ? 2.25 : 1.75} />
                  {soon && (
                    <span className="absolute -top-1.5 left-3.5 rounded-full bg-surface-muted px-1 text-[9px] leading-tight font-semibold text-muted-foreground ring-2 ring-surface">
                      segera
                    </span>
                  )}
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
