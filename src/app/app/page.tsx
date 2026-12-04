import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck2, Clock3, Hourglass, TimerOff } from "lucide-react";
import { requireOrgContext } from "@/lib/auth/context";
import { getEmployeeToday, getSessionsInRange, monthRange, countWorkingDays } from "@/features/attendance/queries";
import { AttendancePanel } from "@/features/attendance/components/attendance-panel";
import { formatDuration, workedSeconds } from "@/lib/domain/schedule";
import { StatCard } from "@/components/ui/card";
import { NoEmployeeRecord } from "./no-employee";

export const metadata: Metadata = { title: "Beranda" };

export default async function EmployeeHome() {
  const ctx = await requireOrgContext();
  if (!ctx.employee) return <NoEmployeeRecord />;

  const today = await getEmployeeToday({
    orgId: ctx.org.id,
    employeeId: ctx.employee.id,
    shiftId: ctx.employee.shift_id,
    branchId: ctx.employee.branch_id,
    timezone: ctx.org.timezone,
  });

  const { from } = monthRange(today.today);
  const sessions = (await getSessionsInRange(ctx.employee.id, from, today.today)).filter((s) => !s.invalidated);
  const now = new Date();
  const expectedDays = today.shift ? countWorkingDays(from, today.today, today.shift.working_days) : 0;
  const presentDays = sessions.length;
  const lateCount = sessions.filter((s) => s.late_minutes > 0).length;
  const totalWorked = sessions.reduce(
    (sum, s) =>
      sum +
      workedSeconds({
        checkInAt: s.check_in_at ? new Date(s.check_in_at) : null,
        checkOutAt: s.check_out_at ? new Date(s.check_out_at) : null,
        breakSeconds: s.break_seconds,
        breakStartedAt: s.break_started_at ? new Date(s.break_started_at) : null,
        now,
      }),
    0,
  );
  const rate = expectedDays > 0 ? Math.min(100, Math.round((presentDays / expectedDays) * 100)) : null;

  const shiftLabel = today.shift
    ? `${today.shift.name} ${today.shift.start_time.slice(0, 5)}–${today.shift.end_time.slice(0, 5)}`
    : null;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm text-muted-foreground">Selamat datang,</p>
        <h1 className="font-display text-xl font-semibold tracking-tight">{ctx.employee.full_name}</h1>
      </div>

      <AttendancePanel
        serverNow={now.toISOString()}
        timezone={ctx.org.timezone}
        session={today.session}
        shiftLabel={shiftLabel}
        allowedWorkModes={today.allowedWorkModes}
        geofences={today.geofences}
        maxAccuracyM={today.maxAccuracyM}
      />

      <section aria-labelledby="month-summary">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="month-summary" className="text-sm font-semibold">
            Ringkasan bulan ini
          </h2>
          <Link href="/app/history" className="text-xs font-medium text-primary hover:underline">
            Lihat riwayat
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <StatCard
            label="Kehadiran"
            value={rate === null ? presentDays : `${rate}%`}
            hint={expectedDays ? `${presentDays} dari ${expectedDays} hari kerja` : `${presentDays} hari`}
            icon={<CalendarCheck2 className="size-4" />}
          />
          <StatCard label="Total jam kerja" value={formatDuration(totalWorked)} icon={<Clock3 className="size-4" />} />
          <StatCard
            label="Terlambat"
            value={lateCount}
            tone={lateCount ? "warning" : "default"}
            hint="kali"
            icon={<Hourglass className="size-4" />}
          />
          <StatCard
            label="Lupa check-out"
            value={sessions.filter((s) => s.missing_check_out).length}
            hint="kali"
            icon={<TimerOff className="size-4" />}
          />
        </div>
      </section>
    </div>
  );
}
