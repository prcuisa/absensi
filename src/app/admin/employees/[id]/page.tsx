import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { EMPLOYEE_LIST_COLUMNS, listEmployees, listOrgStructure, type EmployeeListRow } from "@/features/admin/queries";
import { SESSION_COLUMNS, type SessionRow } from "@/features/attendance/queries";
import { updateEmployee } from "@/features/employees/actions";
import { EmployeeForm } from "@/features/employees/components/employee-form";
import { EMPLOYMENT_STATUS_LABELS, EMPLOYMENT_TYPE_LABELS } from "@/features/employees/schema";
import { WORK_MODE_SHORT } from "@/features/attendance/labels";
import { ROLE_LABELS, assignableRoles } from "@/lib/domain/rbac";
import type { AppRole } from "@/lib/domain/types";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate, formatTime } from "@/lib/utils";
import { AccessForm } from "./access-form";

export const metadata: Metadata = { title: "Detail karyawan" };

export default async function EmployeeDetailPage({ params, searchParams }: PageProps<"/admin/employees/[id]">) {
  const ctx = await requirePermission("employees.read", "employees.read_team");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data } = await supabase.from("employees").select(EMPLOYEE_LIST_COLUMNS).eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!data) notFound();
  const employee = data as unknown as EmployeeListRow;

  const canManage = ctx.permissions.includes("employees.manage");
  const canManageRoles = ctx.permissions.includes("members.manage_roles");
  const canSeeAttendance = ctx.permissions.includes("attendance.read_all") || ctx.permissions.includes("attendance.read_team");

  const [structure, employees, membership, sessions] = await Promise.all([
    canManage ? listOrgStructure(ctx.org.id) : null,
    canManage ? listEmployees(ctx.org.id) : null,
    employee.user_id && canManageRoles
      ? supabase.from("organization_members").select("role, status").eq("organization_id", ctx.org.id).eq("user_id", employee.user_id).maybeSingle()
      : Promise.resolve({ data: null }),
    canSeeAttendance
      ? supabase.from("attendance_sessions").select(SESSION_COLUMNS).eq("employee_id", id).order("work_date", { ascending: false }).limit(14)
      : Promise.resolve({ data: [] }),
  ]);
  const tz = ctx.org.timezone;

  return (
    <>
      <Link href="/admin/employees" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Karyawan
      </Link>
      <PageHeader
        title={employee.full_name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {employee.employee_code} · {employee.position ?? "—"}
            {employee.user_id ? <Badge tone="primary">Akun terhubung</Badge> : <Badge>Menunggu karyawan mendaftar</Badge>}
          </span>
        }
      />
      {sp.created && (
        <p role="status" className="mb-4 rounded-[10px] bg-success-soft px-3 py-2 text-sm text-success">
          Karyawan ditambahkan. Minta {employee.full_name} mendaftar di aplikasi dengan email {employee.email}.
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader title="Data karyawan" />
            <div className="p-5">
              {canManage && structure && employees ? (
                <EmployeeForm
                  action={updateEmployee}
                  values={employee}
                  branches={structure.branches}
                  departments={structure.departments}
                  shifts={structure.shifts}
                  supervisors={employees.map((e) => ({ id: e.id, name: e.full_name }))}
                  roles={assignableRoles(ctx.org.role)}
                  submitLabel="Simpan perubahan"
                  emailLocked={Boolean(employee.user_id)}
                />
              ) : (
                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                  {[
                    ["Email", employee.email],
                    ["No. HP", employee.phone ?? "—"],
                    ["Departemen", employee.departments?.name ?? "—"],
                    ["Cabang", employee.branches?.name ?? "—"],
                    ["Shift", employee.shifts?.name ?? "—"],
                    ["Status", EMPLOYMENT_STATUS_LABELS[employee.employment_status as keyof typeof EMPLOYMENT_STATUS_LABELS]],
                    ["Jenis", EMPLOYMENT_TYPE_LABELS[employee.employment_type as keyof typeof EMPLOYMENT_TYPE_LABELS]],
                    ["Bergabung", formatDate(employee.join_date, tz)],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs text-muted-foreground">{k}</dt>
                      <dd className="font-medium">{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          </Card>

          {canSeeAttendance && (
            <Card>
              <CardHeader title="Kehadiran 14 hari terakhir" />
              {(sessions.data ?? []).length ? (
                <Table>
                  <thead>
                    <tr>
                      <Th>Tanggal</Th>
                      <Th>Masuk</Th>
                      <Th>Pulang</Th>
                      <Th>Mode</Th>
                      <Th>Catatan</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {((sessions.data ?? []) as SessionRow[]).map((s) => (
                      <tr key={s.id}>
                        <Td>{formatDate(s.work_date, tz, { weekday: "short", day: "numeric", month: "short" })}</Td>
                        <Td className="tabular">{formatTime(s.check_in_at, tz)}</Td>
                        <Td className="tabular">{formatTime(s.check_out_at, tz)}</Td>
                        <Td>{WORK_MODE_SHORT[s.work_mode]}</Td>
                        <Td>
                          <div className="flex flex-wrap gap-1">
                            {s.invalidated && <Badge tone="danger">Tidak sah</Badge>}
                            {s.late_minutes > 0 && <Badge tone="warning">Telat {s.late_minutes}m</Badge>}
                            {s.early_leave_minutes > 0 && <Badge tone="warning">Pulang awal {s.early_leave_minutes}m</Badge>}
                            {s.missing_check_out && <Badge tone="danger">Lupa check-out</Badge>}
                            {s.has_flags && <Badge tone="info">Review</Badge>}
                          </div>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              ) : (
                <EmptyState title="Belum ada kehadiran" />
              )}
            </Card>
          )}
        </div>

        <div className="space-y-6">
          {canManageRoles && (
            <Card>
              <CardHeader title="Akses aplikasi" description="Peran menentukan apa yang bisa dilihat & diubah." />
              <div className="p-5">
                {employee.user_id && membership.data ? (
                  employee.user_id === ctx.userId ? (
                    <p className="text-sm text-muted-foreground">
                      Peran kamu: <span className="font-medium text-foreground">{ROLE_LABELS[membership.data.role as AppRole]}</span>. Kamu tidak bisa
                      mengubah akses sendiri.
                    </p>
                  ) : (
                    <AccessForm
                      userId={employee.user_id}
                      role={membership.data.role as AppRole}
                      status={membership.data.status as "active" | "suspended"}
                      roles={assignableRoles(ctx.org.role)}
                    />
                  )
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Belum ada akun terhubung. Saat {employee.full_name} mendaftar dengan {employee.email} dan mengonfirmasi email, ia mendapat
                    peran <span className="font-medium text-foreground">{ROLE_LABELS[employee.invited_role as AppRole]}</span>.
                  </p>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
