import type { Metadata } from "next";
import Link from "next/link";
import { Upload, UserPlus, Users } from "lucide-react";
import { requirePermission } from "@/lib/auth/context";
import { listEmployees, listOrgStructure } from "@/features/admin/queries";
import { EMPLOYMENT_STATUS_LABELS } from "@/features/employees/schema";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Karyawan" };

export default async function EmployeesPage({ searchParams }: PageProps<"/admin/employees">) {
  const ctx = await requirePermission("employees.read", "employees.read_team");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const branch = typeof sp.branch === "string" ? sp.branch : "";
  const department = typeof sp.department === "string" ? sp.department : "";
  const status = typeof sp.status === "string" ? sp.status : "";
  const canManage = ctx.permissions.includes("employees.manage");

  const [employees, structure] = await Promise.all([listEmployees(ctx.org.id), listOrgStructure(ctx.org.id)]);
  const rows = employees.filter(
    (e) =>
      (!q || [e.full_name, e.employee_code, e.email, e.position ?? ""].some((v) => v.toLowerCase().includes(q))) &&
      (!branch || e.branch_id === branch) &&
      (!department || e.department_id === department) &&
      (!status || e.employment_status === status),
  );

  return (
    <>
      <PageHeader
        title="Karyawan"
        description={`${employees.length} karyawan${ctx.permissions.includes("employees.read") ? "" : " di tim kamu"}`}
        actions={
          canManage && (
            <>
              <Link href="/admin/employees/import" className={buttonClasses("outline", "sm")}>
                <Upload className="size-4" aria-hidden /> Impor CSV
              </Link>
              <Link href="/admin/employees/new" className={buttonClasses("primary", "sm")}>
                <UserPlus className="size-4" aria-hidden /> Tambah karyawan
              </Link>
            </>
          )
        }
      />
      <Card className="mb-4 p-4">
        <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input name="q" defaultValue={q} placeholder="Cari nama, ID, email" aria-label="Cari" />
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
            <option value="">Semua status</option>
            {Object.entries(EMPLOYMENT_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Button type="submit">Terapkan</Button>
        </form>
      </Card>
      <Card>
        {rows.length ? (
          <Table>
            <thead>
              <tr>
                <Th>Nama</Th>
                <Th>Jabatan</Th>
                <Th>Departemen</Th>
                <Th>Cabang</Th>
                <Th>Shift</Th>
                <Th>Status</Th>
                <Th>Akun</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="hover:bg-surface-muted/60">
                  <Td>
                    <Link href={`/admin/employees/${e.id}`} className="font-medium hover:text-primary">
                      {e.full_name}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {e.employee_code} · {e.email}
                    </span>
                  </Td>
                  <Td>{e.position ?? "—"}</Td>
                  <Td>{e.departments?.name ?? "—"}</Td>
                  <Td>{e.branches?.name ?? "—"}</Td>
                  <Td>{e.shifts?.name ?? <span className="text-warning">Belum ada</span>}</Td>
                  <Td>
                    <Badge tone={e.employment_status === "active" ? "success" : e.employment_status === "probation" ? "info" : "neutral"}>
                      {EMPLOYMENT_STATUS_LABELS[e.employment_status as keyof typeof EMPLOYMENT_STATUS_LABELS]}
                    </Badge>
                  </Td>
                  <Td>{e.user_id ? <Badge tone="primary">Terhubung</Badge> : <Badge>Menunggu daftar</Badge>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState
            icon={<Users className="size-5" />}
            title={employees.length ? "Tidak ada yang cocok dengan filter" : "Belum ada karyawan"}
            action={
              canManage && !employees.length ? (
                <Link href="/admin/employees/new" className={buttonClasses("primary", "sm")}>
                  Tambah karyawan
                </Link>
              ) : undefined
            }
          />
        )}
      </Card>
    </>
  );
}
