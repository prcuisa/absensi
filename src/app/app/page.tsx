import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck2, Clock3, Hourglass, MapPin, Navigation, TimerOff } from "lucide-react";
import { TZDate } from "@date-fns/tz";
import { requireOrgContext } from "@/lib/auth/context";
import { canAccessAdmin, can } from "@/lib/domain/rbac";
import { getEmployeeToday, getSessionsInRange, monthRange, countWorkingDays } from "@/features/attendance/queries";
import { getTodaySnapshot } from "@/features/admin/queries";
import { AttendancePanel } from "@/features/attendance/components/attendance-panel";
import { EventTimeline } from "@/features/attendance/components/event-timeline";
import { WeekStrip, buildWeek } from "@/features/attendance/components/week-strip";
import { ConsoleSnapshot } from "@/features/admin/components/console-snapshot";
import { formatDuration, localDateString, resolveShiftWindow, workedSeconds } from "@/lib/domain/schedule";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { NoEmployeeRecord } from "./no-employee";

export const metadata: Metadata = { title: "Beranda" };

function greeting(now: Date, timeZone: string): string {
  const h = new TZDate(now.getTime(), timeZone).getHours();
  if (h < 11) return "Selamat pagi";
  if (h < 15) return "Selamat siang";
  if (h < 18) return "Selamat sore";
  return "Selamat malam";
}

export default async function EmployeeHome() {
  const ctx = await requireOrgContext();
  const now = new Date();
  const tz = ctx.org.timezone;
  const hasConsole = canAccessAdmin(ctx.permissions);

  if (!ctx.employee) {
    return (
      <div className="space-y-5">
        <h1 className="font-display text-xl font-semibold tracking-tight">{greeting(now, tz)}</h1>
        {hasConsole && (
          <ConsoleSnapshot
            role={ctx.org.role}
            canReview={can(ctx.permissions, "attendance.review")}
            snapshot={await getTodaySnapshot({
              orgId: ctx.org.id,
              today: localDateString(now, tz),
              selfEmployeeId: null,
            })}
          />
        )}
        <NoEmployeeRecord />
      </div>
    );
  }

  const today = await getEmployeeToday({
    orgId: ctx.org.id,
    employeeId: ctx.employee.id,
    shiftId: ctx.employee.shift_id,
    branchId: ctx.employee.branch_id,
    timezone: tz,
  });

  // Sessions from the earlier of "first of month" and "Monday of this week".
  const { from: monthFrom } = monthRange(today.today);
  const week0 = buildWeek({
    today: today.today,
    workingDays: [],
    sessions: [],
  })[0].date;
  const from = week0 < monthFrom ? week0 : monthFrom;
  const [allSessions, snapshot] = await Promise.all([
    getSessionsInRange(ctx.employee.id, from, today.today),
    hasConsole
      ? getTodaySnapshot({
          orgId: ctx.org.id,
          today: today.today,
          selfEmployeeId: ctx.employee.id,
        })
      : null,
  ]);
  const valid = allSessions.filter((s) => !s.invalidated);
  const sessions = valid.filter((s) => s.work_date >= monthFrom);
  const week = buildWeek({
    today: today.today,
    workingDays: today.shift?.working_days ?? [],
    sessions: valid,
  });

  const expectedDays = today.shift ? countWorkingDays(monthFrom, today.today, today.shift.working_days) : 0;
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

  // The shift arc: the session's own schedule when there is one, otherwise today's shift if it is a working day.
  let shiftWindow: { start: string; end: string } | null = null;
  if (today.session?.scheduled_start && today.session.scheduled_end) {
    shiftWindow = {
      start: today.session.scheduled_start,
      end: today.session.scheduled_end,
    };
  } else if (today.shift) {
    const w = resolveShiftWindow(
      now,
      {
        id: today.shift.id,
        name: today.shift.name,
        startTime: today.shift.start_time,
        endTime: today.shift.end_time,
        breakMinutes: today.shift.break_minutes,
        graceMinutes: today.shift.grace_minutes,
        earlyLeaveGraceMinutes: 0,
        workingDays: today.shift.working_days,
      },
      tz,
    );
    if (w.isWorkingDay)
      shiftWindow = {
        start: w.scheduledStart.toISOString(),
        end: w.scheduledEnd.toISOString(),
      };
  }

  const shiftLabel = today.shift ? `${today.shift.name} ${today.shift.start_time.slice(0, 5)}–${today.shift.end_time.slice(0, 5)}` : null;
  const firstName = ctx.employee.full_name.split(" ")[0];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-muted-foreground">{greeting(now, tz)},</p>
        <h1 className="font-display text-2xl font-semibold tracking-tight">{firstName}</h1>
      </div>

      <AttendancePanel
        serverNow={now.toISOString()}
        timezone={tz}
        session={today.session}
        shiftLabel={shiftLabel}
        shiftWindow={shiftWindow}
        allowedWorkModes={today.allowedWorkModes}
        geofences={today.geofences}
        maxAccuracyM={today.maxAccuracyM}
        face={today.face}
      />

      {snapshot && <ConsoleSnapshot role={ctx.org.role} snapshot={snapshot} canReview={can(ctx.permissions, "attendance.review")} />}

      <section aria-labelledby="week">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="week" className="text-sm font-semibold">
            Minggu ini
          </h2>
          <Link href="/app/history" className="text-xs font-medium text-primary hover:underline">
            Riwayat lengkap
          </Link>
        </div>
        <WeekStrip days={week} />
      </section>

      <section aria-labelledby="month-summary">
        <h2 id="month-summary" className="mb-3 text-sm font-semibold">
          Bulan ini
        </h2>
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
            label="Lupa absen pulang"
            value={sessions.filter((s) => s.missing_check_out).length}
            hint="kali"
            icon={<TimerOff className="size-4" />}
          />
        </div>
      </section>

      {today.events.length > 0 && (
        <Card>
          <CardHeader title="Catatan absen hari ini" description="Setiap percobaan absen tersimpan permanen, termasuk yang ditolak." />
          <EventTimeline events={today.events} timezone={tz} />
        </Card>
      )}

      <Card>
        <CardHeader title="Lokasi kerja kamu" description="Absen WFO dihitung di dalam area ini." />
        {today.geofences.length ? (
          <ul className="divide-y divide-border">
            {today.geofences.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="flex items-center gap-2">
                  <MapPin className="size-4 text-primary" aria-hidden />
                  <span>
                    <span className="font-medium">{g.name}</span>
                    <span className="block text-xs text-muted-foreground">Radius {g.radius_m} m</span>
                  </span>
                </span>
                <a
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  href={`https://www.google.com/maps/search/?api=1&query=${g.latitude},${g.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Navigation className="size-3.5" aria-hidden /> Buka peta
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-4 text-sm text-muted-foreground">
            {can(ctx.permissions, "geofences.manage") ? (
              <>
                Belum ada lokasi kantor, jadi absen WFO akan ditandai untuk direview.{" "}
                <Link href="/admin/locations" className="font-medium text-primary hover:underline">
                  Tambah lokasi kantor
                </Link>
              </>
            ) : (
              "HR belum menambahkan lokasi kantor, jadi absen WFO akan ditandai untuk direview. Pilih WFH atau lapangan bila sesuai."
            )}
          </p>
        )}
      </Card>
    </div>
  );
}
