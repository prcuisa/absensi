import type { Metadata } from "next";
import { FileClock } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Pengajuan" };

export default function RequestsPage() {
  return (
    <div className="space-y-4">
      <h1 className="font-display text-xl font-semibold tracking-tight">Pengajuan</h1>
      <Card>
        <EmptyState
          icon={<FileClock className="size-5" />}
          title="Cuti, izin, lembur & koreksi absen"
          description="Pengajuan dan alur persetujuan sedang dibangun (Fase 3). Sementara ini, hubungi atasan atau HR langsung."
        />
      </Card>
    </div>
  );
}
