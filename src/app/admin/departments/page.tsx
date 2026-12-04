import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/context";
import { listOrgStructure } from "@/features/admin/queries";
import { DepartmentForm } from "@/features/org-structure/components/forms";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Departemen" };

export default async function DepartmentsPage() {
  const ctx = await requirePermission("departments.manage");
  const { departments } = await listOrgStructure(ctx.org.id);
  return (
    <>
      <PageHeader title="Departemen" />
      <Card className="mb-6">
        <CardHeader title="Tambah departemen" />
        <div className="p-5">
          <DepartmentForm />
        </div>
      </Card>
      <Card>
        <CardHeader title={`${departments.length} departemen`} />
        {departments.length ? (
          <ul className="divide-y divide-border">
            {departments.map((d) => (
              <li key={d.id} className="p-5">
                <DepartmentForm values={d} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="Belum ada departemen" />
        )}
      </Card>
    </>
  );
}
