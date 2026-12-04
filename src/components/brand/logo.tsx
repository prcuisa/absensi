import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={cn("size-8", className)}>
      <rect width="64" height="64" rx="16" fill="#009AA5" />
      <path d="M32 13c-8.3 0-15 6.6-15 14.8C17 39 32 51 32 51s15-12 15-23.2C47 19.6 40.3 13 32 13Z" fill="#fff" />
      <path d="m25.5 28.5 4.6 4.6 8.4-8.6" fill="none" stroke="#009AA5" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ className, subtitle = true }: { className?: string; subtitle?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="leading-tight">
        <span className="block font-display text-[15px] font-semibold tracking-tight text-foreground">Absensi</span>
        {subtitle && <span className="block text-[11px] text-muted-foreground">by PRCUISA</span>}
      </span>
    </span>
  );
}
