import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/context";
import { listOrgStructure } from "@/features/admin/queries";
import { BranchForm } from "@/features/org-structure/components/forms";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Cabang" };

export default async function BranchesPage() {
  const ctx = await requirePermission("branches.manage");
  const { branches } = await listOrgStructure(ctx.org.id);
  return (
    <>
      <PageHeader title="Cabang" description="Cabang dipakai untuk mengelompokkan karyawan, lokasi geofence dan laporan." />
      <Card className="mb-6">
        <CardHeader title="Tambah cabang" />
        <div className="p-5">
          <BranchForm />
        </div>
      </Card>
      <Card>
        <CardHeader title={`${branches.length} cabang`} />
        {branches.length ? (
          <ul className="divide-y divide-border">
            {branches.map((b) => (
              <li key={b.id} className="p-5">
                <BranchForm values={b} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="Belum ada cabang" />
        )}
      </Card>
    </>
  );
}
