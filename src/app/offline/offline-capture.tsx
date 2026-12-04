"use client";
import { useEffect, useState } from "react";
import { CloudOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { offlineQueue } from "@/features/attendance/offline-queue";
import type { AttendanceEventType } from "@/lib/domain/types";

export function OfflineCapture() {
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState<AttendanceEventType | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    offlineQueue.all().then((x) => setCount(x.length), () => setCount(0));
  }, []);

  const capture = (eventType: AttendanceEventType) => {
    setBusy(eventType);
    setNote(null);
    navigator.geolocation.getCurrentPosition(
      async (p) => {
        const now = new Date().toISOString();
        const id = crypto.randomUUID();
        await offlineQueue.add({
          clientEventId: id,
          createdAt: now,
          payload: {
            clientEventId: id,
            eventType,
            workMode: "wfo",
            clientCapturedAt: now,
            submittedOffline: true,
            location: {
              latitude: p.coords.latitude,
              longitude: p.coords.longitude,
              accuracyM: p.coords.accuracy,
              capturedAt: new Date(p.timestamp).toISOString(),
            },
          },
        });
        setCount((c) => (c ?? 0) + 1);
        setNote("Tersimpan sebagai PENDING SYNC. Buka aplikasi lagi saat online untuk mengirim.");
        setBusy(null);
      },
      () => {
        setNote("Lokasi tidak bisa dibaca. Absen tanpa lokasi akan ditolak.");
        setBusy(null);
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  };

  return (
    <div className="mt-6 space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Button size="lg" onClick={() => capture("check_in")} disabled={!!busy}>
          {busy === "check_in" && <Loader2 className="size-4 animate-spin" />} Check In
        </Button>
        <Button size="lg" variant="outline" onClick={() => capture("check_out")} disabled={!!busy}>
          {busy === "check_out" && <Loader2 className="size-4 animate-spin" />} Check Out
        </Button>
      </div>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      {count !== null && count > 0 && (
        <p className="flex items-center gap-2 rounded-[10px] border border-dashed border-border px-3 py-2 text-sm">
          <CloudOff className="size-4" aria-hidden /> {count} absen menunggu dikirim
        </p>
      )}
      <Button variant="ghost" className="w-full" onClick={() => window.location.reload()}>
        Coba muat ulang
      </Button>
    </div>
  );
}
