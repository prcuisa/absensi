import Link from "next/link";
import { Fingerprint, MapPinned, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh flex-1 lg:grid-cols-[1fr_minmax(0,560px)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-charcoal p-10 text-white lg:flex">
        <Link href="/" className="inline-flex items-center gap-2.5">
          <Logo className="[&_span]:text-white [&_span:last-child_span:last-child]:text-white/60" />
        </Link>
        <div className="max-w-md">
          <p className="font-display text-3xl leading-tight font-semibold tracking-tight">
            Smarter Attendance.
            <br />
            <span className="text-[#00C2CC]">Secure Workforce.</span>
          </p>
          <ul className="mt-8 space-y-4 text-sm text-white/75">
            <li className="flex gap-3">
              <MapPinned className="size-5 shrink-0 text-[#00C2CC]" aria-hidden />
              Validasi GPS & geofence di server, dengan skor risiko lokasi.
            </li>
            <li className="flex gap-3">
              <ShieldCheck className="size-5 shrink-0 text-[#00C2CC]" aria-hidden />
              Waktu resmi dari server. Riwayat absen tidak bisa diubah, setiap perubahan tercatat.
            </li>
            <li className="flex gap-3">
              <Fingerprint className="size-5 shrink-0 text-[#00C2CC]" aria-hidden />
              Isolasi data per perusahaan di level database.
            </li>
          </ul>
        </div>
        <p className="text-xs text-white/50">Built by PRCUISA Labs</p>
      </aside>
      <main className="flex flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-sm">
          <Link href="/" className="mb-8 inline-flex lg:hidden">
            <Logo />
          </Link>
          {children}
        </div>
      </main>
    </div>
  );
}
