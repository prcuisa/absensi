import type { Metadata } from "next";
import { OfflineCapture } from "./offline-capture";
import { LogoMark } from "@/components/brand/logo";

export const metadata: Metadata = { title: "Offline" };
export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-10">
      <LogoMark className="size-10" />
      <h1 className="mt-5 font-display text-2xl font-semibold tracking-tight">Kamu sedang offline</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Halaman ini tidak bisa dimuat tanpa internet. Kamu tetap bisa menyimpan absen sebagai PENDING SYNC. Absen akan dikirim dan
        diverifikasi server saat online. Waktu resminya waktu server saat diterima, dan pengiriman terlambat direview HR.
      </p>
      <OfflineCapture />
    </main>
  );
}
