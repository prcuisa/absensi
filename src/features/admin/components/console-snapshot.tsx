import Link from "next/link";
import { ArrowUpRight, ShieldAlert } from "lucide-react";
import type { AppRole } from "@/lib/domain/types";
import { consoleLabel } from "@/lib/domain/rbac";
import { ROLE_STYLE } from "@/components/role/role-badge";
import { cn } from "@/lib/utils";

/**
 * For members who also run the console: today's numbers on their own home
 * screen, so clocking in and checking on the team happen in one place.
 */
export function ConsoleSnapshot({
  role,
  snapshot,
  canReview,
}: {
  role: AppRole;
  canReview: boolean;
  snapshot: {
    scheduled: number;
    present: number;
    absent: number;
    late: number;
    pendingReviews: number;
  };
}) {
  const scope = role === "manager" ? "Tim kamu" : "Organisasi";
  const pct = snapshot.scheduled ? Math.round((snapshot.present / snapshot.scheduled) * 100) : 0;
  return (
    <Link
      href={canReview && snapshot.pendingReviews ? "/admin/reviews" : "/admin"}
      className="group block rounded-[14px] border border-border bg-surface p-4 transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <span className={cn("size-2 rounded-full", ROLE_STYLE[role].dot)} aria-hidden />
          {scope} hari ini
        </p>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
          {consoleLabel(role)}
          <ArrowUpRight className="size-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
        </span>
      </div>
      {snapshot.scheduled ? (
        <>
          <p className="mt-3 font-display text-2xl font-semibold tabular">
            {snapshot.present}
            <span className="text-base font-medium text-muted-foreground">/{snapshot.scheduled} hadir</span>
          </p>
          <div className="mt-2 h-1.5 rounded-full bg-surface-muted" role="presentation">
            <div className="h-1.5 rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {snapshot.absent} belum hadir, {snapshot.late} terlambat
          </p>
        </>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          {role === "manager"
            ? "Belum ada anggota tim yang terjadwal hari ini."
            : "Belum ada karyawan yang terjadwal hari ini. Tambahkan karyawan di konsol."}
        </p>
      )}
      {canReview && snapshot.pendingReviews > 0 && (
        <p className="mt-3 flex items-center gap-2 rounded-[10px] bg-warning-soft px-3 py-2 text-xs font-medium text-warning">
          <ShieldAlert className="size-3.5" aria-hidden />
          {snapshot.pendingReviews} absen menunggu review kamu
        </p>
      )}
    </Link>
  );
}
