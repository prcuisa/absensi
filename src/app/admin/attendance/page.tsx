import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { requirePermission } from "@/lib/auth/context";
import { localDateString, formatDuration, workedSeconds } from "@/lib/domain/schedule";
import { listEmployees, listOrgStructure, listSessionsForDate, weekdayOf } from "@/features/admin/queries";
import { WORK_MODE_SHORT } from "@/features/attendance/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/field";
import { Button, buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate, formatTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Kehadiran" };

const STATUS_FILTERS = {
  all: "Semua",
  present: "Hadir",
  late: "Terlambat",
  absent: "Belum / tidak hadir",
  flagged: "Perlu review",
  remote: "Remote / lapangan",
} as const;

export default async function AttendanceAdminPage({ searchParams }: PageProps<"/admin/attendance">) {
  const ctx = await requirePermission("attendance.read_all", "attendance.read_team");
  const tz = ctx.org.timezone;
  const sp = await searchParams;
  const today = localDateString(new Date(), tz);
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const branch = typeof sp.branch === "string" ? sp.branch : "";
  const department = typeof sp.department === "string" ? sp.department : "";
  const status = (typeof sp.status === "string" && sp.status in STATUS_FILTERS ? sp.status : "all") as keyof typeof STATUS_FILTERS;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";

  const [employees, sessions, structure] = await Promise.all([
    listEmployees(ctx.org.id),
    listSessionsForDate(ctx.org.id, date),
    listOrgStructure(ctx.org.id),
  ]);

  const sessionByEmp = new Map(sessions.map((s) => [s.employee_id, s]));
  const wd = weekdayOf(date);
  const now = new Date();

  const rows = employees
    .filter((e) => (!branch || e.branch_id === branch) && (!department || e.department_id === department))
    .filter((e) => !q || e.full_name.toLowerCase().includes(q) || e.employee_code.toLowerCase().includes(q))
    .map((e) => {
      const s = sessionByEmp.get(e.id) ?? null;
      const scheduled = Boolean(e.shifts?.working_days?.includes(wd)) && ["active", "probation"].includes(e.employment_status);
      return { e, s, scheduled };
    })
    .filter(({ s, scheduled }) => s || scheduled)
    .filter(({ s }) => {
      switch (status) {
        case "present":
          return s && !s.invalidated;
        case "late":
          return s && s.late_minutes > 0;
        case "absent":
          return !s || s.invalidated;
        case "flagged":
          return s?.has_flags;
        case "remote":
          return s && s.work_mode !== "wfo";
        default:
          return true;
      }
    });

  const exportQs = new URLSearchParams({ from: date, to: date, ...(branch && { branch }), ...(department && { department }) });

  return (
    <>
      <PageHeader
        title="Kehadiran"
        description={formatDate(date, tz, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        actions={
          ctx.permissions.includes("reports.export") && (
            <a href={`/admin/attendance/export?${exportQs}`} className={buttonClasses("outline", "sm")}>
              <Download className="size-4" aria-hidden /> Ekspor CSV
            </a>
          )
        }
      />

      <Card className="mb-4 p-4">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6" method="get">
          <Input type="date" name="date" defaultValue={date} max={today} aria-label="Tanggal" />
          <Select name="branch" defaultValue={branch} aria-label="Cabang">
            <option value="">Semua cabang</option>
            {structure.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
          <Select name="department" defaultValue={department} aria-label="Departemen">
            <option value="">Semua departemen</option>
            {structure.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
          <Select name="status" defaultValue={status} aria-label="Status">
            {Object.entries(STATUS_FILTERS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Input name="q" defaultValue={q} placeholder="Cari nama / ID" aria-label="Cari karyawan" />
          <Button type="submit">Terapkan</Button>
        </form>
      </Card>

      <Card>
        {rows.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Karyawan</Th>
                <Th>Check-in</Th>
                <Th>Check-out</Th>
                <Th>Durasi</Th>
                <Th>Mode</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ e, s }) => (
                <tr key={e.id}>
                  <Td>
                    <Link href={`/admin/employees/${e.id}`} className="font-medium hover:text-primary">
                      {e.full_name}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {e.employee_code} · {e.departments?.name ?? "—"}
                    </span>
                  </Td>
                  <Td className="tabular">
                    {formatTime(s?.check_in_at, tz)}
                    {s && s.late_minutes > 0 && <span className="block text-xs text-warning">+{s.late_minutes} mnt</span>}
                  </Td>
                  <Td className="tabular">
                    {formatTime(s?.check_out_at, tz)}
                    {s && s.early_leave_minutes > 0 && <span className="block text-xs text-warning">−{s.early_leave_minutes} mnt</span>}
                  </Td>
                  <Td className="tabular">
                    {s
                      ? formatDuration(
                          workedSeconds({
                            checkInAt: s.check_in_at ? new Date(s.check_in_at) : null,
                            checkOutAt: s.check_out_at ? new Date(s.check_out_at) : null,
                            breakSeconds: s.break_seconds,
                            breakStartedAt: s.break_started_at ? new Date(s.break_started_at) : null,
                            now: s.missing_check_out ? new Date(s.check_in_at!) : now,
                          }),
                        )
                      : "—"}
                  </Td>
                  <Td>{s ? WORK_MODE_SHORT[s.work_mode] : "—"}</Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {!s && <Badge tone="danger">Belum hadir</Badge>}
                      {s?.invalidated && <Badge tone="danger">Tidak sah</Badge>}
                      {s && !s.invalidated && s.status === "open" && <Badge tone="primary">Bekerja</Badge>}
                      {s && !s.invalidated && s.status === "closed" && !s.missing_check_out && <Badge tone="success">Selesai</Badge>}
                      {s?.missing_check_out && <Badge tone="danger">Lupa check-out</Badge>}
                      {s?.has_flags && (
                        <Link href="/admin/reviews">
                          <Badge tone="warning">Perlu review</Badge>
                        </Link>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="Tidak ada data untuk filter ini" />
        )}
      </Card>
    </>
  );
}
