"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Two-way switch between the personal attendance app and the console.
 * Shown only to members who can open the console, in both shells, so the way
 * back is always in the same place.
 */
export function ModeSwitch({ consoleName, className }: { consoleName: string; className?: string }) {
  const pathname = usePathname();
  const inConsole = pathname.startsWith("/admin");
  const item = (active: boolean) =>
    cn(
      "flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors",
      active ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
    );
  return (
    <nav aria-label="Pindah mode" className={cn("flex rounded-full bg-surface-muted p-0.5", className)}>
      <Link href="/app" aria-current={!inConsole ? "page" : undefined} className={item(!inConsole)}>
        <Smartphone className="size-3.5" aria-hidden />
        Absen saya
      </Link>
      <Link href="/admin" aria-current={inConsole ? "page" : undefined} className={item(inConsole)}>
        <LayoutDashboard className="size-3.5" aria-hidden />
        {consoleName}
      </Link>
    </nav>
  );
}
