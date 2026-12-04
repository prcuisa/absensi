import type { Metadata } from "next";
import { Info } from "lucide-react";
import { requirePermission } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { listOrgStructure } from "@/features/admin/queries";
import { GeofenceForm, type GeofenceValues } from "@/features/org-structure/components/forms";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Lokasi & geofence" };

export default async function LocationsPage() {
  const ctx = await requirePermission("geofences.manage");
  const supabase = await createClient();
  const [{ branches }, { data }] = await Promise.all([
    listOrgStructure(ctx.org.id),
    supabase
      .from("geofences")
      .select("id, name, address, branch_id, latitude, longitude, radius_m, allowed_work_modes, is_active")
      .eq("organization_id", ctx.org.id)
      .order("name"),
  ]);
  const geofences = (data ?? []) as GeofenceValues[];

  return (
    <>
      <PageHeader title="Lokasi & geofence" description="Area tempat karyawan boleh absen WFO. Jarak dihitung di server dari titik pusat." />
      <Card className="mb-6 flex gap-3 p-4 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <p>
          Akurasi GPS ponsel di dalam gedung bisa 20–100 m. Radius terlalu kecil membuat banyak absen ditandai untuk review; terlalu besar
          mengurangi ketelitian. Mulai dari 100 m, lalu sesuaikan dari data review.
        </p>
      </Card>
      <div className="grid gap-6 xl:grid-cols-2">
        {geofences.map((g) => (
          <Card key={g.id}>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  {g.name} {!g.is_active && <Badge>Nonaktif</Badge>}
                </span>
              }
              description={`${branches.find((b) => b.id === g.branch_id)?.name ?? "Semua cabang"} · radius ${g.radius_m} m`}
              action={
                <a
                  className="text-xs font-medium text-primary hover:underline"
                  href={`https://www.google.com/maps/search/?api=1&query=${g.latitude},${g.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Buka peta
                </a>
              }
            />
            <div className="p-5">
              <GeofenceForm values={g} branches={branches} />
            </div>
          </Card>
        ))}
        <Card>
          <CardHeader title="Tambah lokasi" />
          <div className="p-5">
            <GeofenceForm branches={branches.filter((b) => b.is_active)} />
          </div>
        </Card>
      </div>
    </>
  );
}
