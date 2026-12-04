import type { Metadata } from "next";
import { Moon } from "lucide-react";
import { requirePermission } from "@/lib/auth/context";
import { listOrgStructure } from "@/features/admin/queries";
import { ShiftForm } from "@/features/org-structure/components/forms";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Shift" };

export default async function ShiftsPage() {
  const ctx = await requirePermission("shifts.manage");
  const { shifts } = await listOrgStructure(ctx.org.id);
  return (
    <>
      <PageHeader
        title="Shift"
        description="Jam kerja menurut zona waktu organisasi. Telat dihitung dari jam mulai setelah melewati toleransi."
      />
      <div className="grid gap-6 xl:grid-cols-2">
        {shifts.map((s) => (
          <Card key={s.id}>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  {s.name}
                  {s.is_overnight && (
                    <Badge tone="info">
                      <Moon className="size-3" aria-hidden /> Malam
                    </Badge>
                  )}
                  {!s.is_active && <Badge>Nonaktif</Badge>}
                </span>
              }
              description={`${s.start_time.slice(0, 5)}–${s.end_time.slice(0, 5)}`}
            />
            <div className="p-5">
              <ShiftForm values={s} />
            </div>
          </Card>
        ))}
        <Card>
          <CardHeader title="Tambah shift" />
          <div className="p-5">
            <ShiftForm />
          </div>
        </Card>
      </div>
    </>
  );
}
