import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CalendarCheck, Check, Clock, Home, ShieldAlert, UserMinus, Users } from "lucide-react";
import { requireAdminConsole } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { localDateString } from "@/lib/domain/schedule";
import { listEmployees, listSessionsForDate, weekdayOf } from "@/features/admin/queries";
import { EVENT_LABELS, STATUS_META } from "@/features/attendance/labels";
import type { AttendanceEventType, AttendanceStatus } from "@/lib/domain/types";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { formatDate, formatTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Ringkasan" };

export default async function AdminOverview({ searchParams }: PageProps<"/admin">) {
  const ctx = await requireAdminConsole();
  const sp = await searchParams;
  const tz = ctx.org.timezone;
  const today = localDateString(new Date(), tz);
  const supabase = await createClient();

  const [employees, sessions, pending, recent, geofenceCount] = await Promise.all([
    listEmployees(ctx.org.id),
    listSessionsForDate(ctx.org.id, today),
    supabase
      .from("attendance_risk_assessments")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.org.id)
      .eq("review_status", "pending"),
    supabase
      .from("attendance_events")
      .select("id, event_type, status, occurred_at, employees(full_name)")
      .eq("organization_id", ctx.org.id)
      .order("occurred_at", { ascending: false })
      .limit(8),
    supabase.from("geofences").select("id", { count: "exact", head: true }).eq("organization_id", ctx.org.id),
  ]);

  const active = employees.filter((e) => e.employment_status === "active" || e.employment_status === "probation");
  const valid = sessions.filter((s) => !s.invalidated);
  const presentIds = new Set(valid.map((s) => s.employee_id));
  const wd = weekdayOf(today);
  const scheduledToday = active.filter((e) => e.shifts?.working_days?.includes(wd));
  const absent = scheduledToday.filter((e) => !presentIds.has(e.id));
  const late = valid.filter((s) => s.late_minutes > 0);
  const remote = valid.filter((s) => s.work_mode !== "wfo");
  const working = valid.filter((s) => s.status === "open");

  const byBranch = new Map<string, { name: string; total: number; present: number; late: number }>();
  for (const e of scheduledToday) {
    const key = e.branch_id ?? "-";
    const row = byBranch.get(key) ?? {
      name: e.branches?.name ?? "Tanpa cabang",
      total: 0,
      present: 0,
      late: 0,
    };
    row.total++;
    if (presentIds.has(e.id)) row.present++;
    if (late.some((s) => s.employee_id === e.id)) row.late++;
    byBranch.set(key, row);
  }

  const recentEvents = (recent.data ?? []) as unknown as {
    id: string;
    event_type: AttendanceEventType;
    status: AttendanceStatus;
    occurred_at: string;
    employees: { full_name: string } | null;
  }[];

  const isTeamScope = ctx.org.role === "manager";
  const steps = [
    {
      href: "/admin/locations",
      title: "Tambah lokasi kantor",
      hint: "Geofence untuk absen WFO",
      done: (geofenceCount.count ?? 0) > 0,
    },
    {
      href: "/admin/shifts",
      title: "Atur shift",
      hint: "Jam kerja dan toleransi telat",
      done: employees.some((e) => e.shifts),
    },
    {
      href: "/admin/employees/new",
      title: "Tambah karyawan",
      hint: "Mereka daftar dengan email yang sama",
      done: employees.length > 1,
    },
  ];
  const doneCount = steps.filter((st) => st.done).length;
  const needsSetup = doneCount < steps.length;

  return (
    <>
      <PageHeader
        title={isTeamScope ? "Tim kamu hari ini" : "Ringkasan hari ini"}
        description={
          (isTeamScope ? "Hanya anggota tim yang kamu pimpin. " : "") +
          formatDate(today, tz, {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })
        }
        actions={
          <Link href="/admin/attendance" className={buttonClasses("outline", "sm")}>
            Lihat kehadiran
          </Link>
        }
      />

      {(sp.welcome || needsSetup) && ctx.permissions.includes("employees.manage") && (
        <Card className="mb-6 p-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-display text-base font-semibold">Siapkan organisasi kamu</p>
            <span className="text-xs text-muted-foreground tabular">
              {doneCount} dari {steps.length} selesai
            </span>
          </div>
          <ol className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
            {steps.map((st, i) => (
              <li key={st.href}>
                <Link
                  className={`flex items-start gap-3 rounded-[10px] border p-3 hover:bg-surface-muted ${st.done ? "border-success/30 bg-success-soft/40" : "border-border"}`}
                  href={st.href}
                >
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${st.done ? "bg-success text-white" : "bg-surface-muted text-muted-foreground"}`}
                  >
                    {st.done ? <Check className="size-3.5" aria-label="Selesai" /> : i + 1}
                  </span>
                  <span>
                    <span className={`font-medium ${st.done ? "text-muted-foreground line-through decoration-1" : ""}`}>{st.title}</span>
                    <span className="block text-xs text-muted-foreground">{st.hint}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <StatCard label={isTeamScope ? "Anggota tim" : "Karyawan aktif"} value={active.length} icon={<Users className="size-4" />} />
        <StatCard
          label="Hadir"
          value={valid.length}
          tone="success"
          hint={scheduledToday.length ? `dari ${scheduledToday.length} terjadwal` : undefined}
          icon={<CalendarCheck className="size-4" />}
        />
        <StatCard
          label="Belum hadir"
          value={absent.length}
          tone={absent.length ? "danger" : "default"}
          icon={<UserMinus className="size-4" />}
        />
        <StatCard label="Terlambat" value={late.length} tone={late.length ? "warning" : "default"} icon={<Clock className="size-4" />} />
        <StatCard
          label="Remote / lapangan"
          value={remote.length}
          tone="info"
          hint={`${working.length} sedang bekerja`}
          icon={<Home className="size-4" />}
        />
        <StatCard
          label="Perlu review"
          value={pending.count ?? 0}
          tone={pending.count ? "warning" : "default"}
          icon={<ShieldAlert className="size-4" />}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Perbandingan cabang" description="Karyawan terjadwal hari ini" />
          {byBranch.size ? (
            <Table>
              <thead>
                <tr>
                  <Th>Cabang</Th>
                  <Th className="text-right">Terjadwal</Th>
                  <Th className="text-right">Hadir</Th>
                  <Th className="text-right">Telat</Th>
                  <Th className="w-1/3">Kehadiran</Th>
                </tr>
              </thead>
              <tbody>
                {[...byBranch.values()].map((b) => {
                  const pct = b.total ? Math.round((b.present / b.total) * 100) : 0;
                  return (
                    <tr key={b.name}>
                      <Td className="font-medium">{b.name}</Td>
                      <Td className="text-right tabular">{b.total}</Td>
                      <Td className="text-right tabular">{b.present}</Td>
                      <Td className="text-right tabular">{b.late}</Td>
                      <Td>
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 rounded-full bg-surface-muted" role="presentation">
                            <div className="h-1.5 rounded-full bg-primary" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="w-10 text-right text-xs tabular">{pct}%</span>
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          ) : (
            <EmptyState title="Tidak ada karyawan terjadwal hari ini" />
          )}
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Aktivitas terbaru" />
          {recentEvents.length ? (
            <ul className="divide-y divide-border">
              {recentEvents.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{e.employees?.full_name ?? "—"}</p>
                    <p className="text-xs text-muted-foreground">{EVENT_LABELS[e.event_type]}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {e.status !== "accepted" && <Badge tone={STATUS_META[e.status].tone}>{STATUS_META[e.status].label}</Badge>}
                    <span className="text-xs text-muted-foreground tabular">{formatTime(e.occurred_at, tz)}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Belum ada aktivitas" />
          )}
        </Card>
      </div>

      {absent.length > 0 && (
        <Card className="mt-6">
          <CardHeader
            title={`Belum hadir (${absent.length})`}
            description="Terjadwal hari ini tapi belum check-in"
            action={<AlertTriangle className="size-4 text-warning" aria-hidden />}
          />
          <ul className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-3">
            {absent.slice(0, 30).map((e) => (
              <li key={e.id} className="bg-surface px-5 py-2.5 text-sm">
                <span className="font-medium">{e.full_name}</span>
                <span className="block text-xs text-muted-foreground">
                  {e.departments?.name ?? "—"} · {e.branches?.name ?? "—"}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
