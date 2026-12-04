import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/context";
import { listEmployees, listOrgStructure } from "@/features/admin/queries";
import { createEmployee } from "@/features/employees/actions";
import { EmployeeForm } from "@/features/employees/components/employee-form";
import { assignableRoles } from "@/lib/domain/rbac";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Tambah karyawan" };

export default async function NewEmployeePage() {
  const ctx = await requirePermission("employees.manage");
  const [structure, employees] = await Promise.all([listOrgStructure(ctx.org.id), listEmployees(ctx.org.id)]);
  const nextCode = `EMP-${String(employees.length + 1).padStart(4, "0")}`;
  return (
    <>
      <PageHeader title="Tambah karyawan" description="Karyawan membuat akun sendiri dengan email ini; akun otomatis terhubung setelah email dikonfirmasi." />
      <Card className="p-5 sm:p-6">
        <EmployeeForm
          action={createEmployee}
          values={{ employee_code: nextCode, shift_id: structure.shifts.find((s) => s.is_active)?.id }}
          branches={structure.branches.filter((b) => b.is_active)}
          departments={structure.departments.filter((d) => d.is_active)}
          shifts={structure.shifts.filter((s) => s.is_active)}
          supervisors={employees.filter((e) => ["active", "probation"].includes(e.employment_status)).map((e) => ({ id: e.id, name: e.full_name }))}
          roles={assignableRoles(ctx.org.role)}
          submitLabel="Simpan karyawan"
        />
      </Card>
    </>
  );
}
