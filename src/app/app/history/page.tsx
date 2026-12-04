import type { Metadata } from "next";
import Link from "next/link";
import { CalendarX2, ChevronLeft, ChevronRight } from "lucide-react";
import { requireOrgContext } from "@/lib/auth/context";
import { getSessionsInRange, monthRange } from "@/features/attendance/queries";
import { localDateString, formatDuration, workedSeconds } from "@/lib/domain/schedule";
import { WORK_MODE_SHORT } from "@/features/attendance/labels";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { formatDate, formatTime } from "@/lib/utils";
import { NoEmployeeRecord } from "../no-employee";

export const metadata: Metadata = { title: "Riwayat" };

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function HistoryPage({ searchParams }: PageProps<"/app/history">) {
  const ctx = await requireOrgContext();
  if (!ctx.employee) return <NoEmployeeRecord />;
  const sp = await searchParams;
  const current = localDateString(new Date(), ctx.org.timezone).slice(0, 7);
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) && sp.month <= current ? sp.month : current;
  const { from, to } = monthRange(`${month}-01`);
  const sessions = await getSessionsInRange(ctx.employee.id, from, to);
  const now = new Date();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-xl font-semibold tracking-tight">Riwayat</h1>
        <div className="flex items-center gap-1">
          <Link href={`/app/history?month=${shiftMonth(month, -1)}`} className={buttonClasses("ghost", "sm")} aria-label="Bulan sebelumnya">
            <ChevronLeft className="size-4" />
          </Link>
          <span className="min-w-28 text-center text-sm font-medium">
            {formatDate(`${month}-01`, ctx.org.timezone, { month: "long", year: "numeric" })}
          </span>
          {month < current ? (
            <Link href={`/app/history?month=${shiftMonth(month, 1)}`} className={buttonClasses("ghost", "sm")} aria-label="Bulan berikutnya">
              <ChevronRight className="size-4" />
            </Link>
          ) : (
            <span className="size-8" />
          )}
        </div>
      </div>

      <Card>
        {sessions.length ? (
          <ul className="divide-y divide-border">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <p className="font-medium">{formatDate(s.work_date, ctx.org.timezone, { weekday: "short", day: "numeric", month: "short" })}</p>
                  <p className="text-xs text-muted-foreground tabular">
                    {formatTime(s.check_in_at, ctx.org.timezone)} – {formatTime(s.check_out_at, ctx.org.timezone)} · {WORK_MODE_SHORT[s.work_mode]}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {s.invalidated && <Badge tone="danger">Tidak sah</Badge>}
                    {s.late_minutes > 0 && <Badge tone="warning">Telat {s.late_minutes} mnt</Badge>}
                    {s.early_leave_minutes > 0 && <Badge tone="warning">Pulang awal {s.early_leave_minutes} mnt</Badge>}
                    {s.missing_check_out && <Badge tone="danger">Lupa check-out</Badge>}
                    {s.has_flags && <Badge tone="info">Direview HR</Badge>}
                  </div>
                </div>
                <span className="font-display text-sm font-semibold tabular">
                  {formatDuration(
                    workedSeconds({
                      checkInAt: s.check_in_at ? new Date(s.check_in_at) : null,
                      checkOutAt: s.check_out_at ? new Date(s.check_out_at) : null,
                      breakSeconds: s.break_seconds,
                      breakStartedAt: s.break_started_at ? new Date(s.break_started_at) : null,
                      now: s.missing_check_out ? new Date(s.check_in_at!) : now,
                    }),
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<CalendarX2 className="size-5" />} title="Tidak ada absen di bulan ini" />
        )}
      </Card>
    </div>
  );
}
