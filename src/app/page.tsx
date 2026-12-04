import Link from "next/link";
import { ArrowRight, Building2, Clock4, FileSpreadsheet, Fingerprint, MapPinned, ScrollText, ShieldCheck, WifiOff } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { buttonClasses } from "@/components/ui/button";

const features = [
  { icon: MapPinned, title: "GPS & geofence di server", body: "Jarak ke lokasi kerja dihitung di server, bukan di ponsel. Radius per lokasi bisa diatur." },
  { icon: ShieldCheck, title: "Skor risiko Fake GPS", body: "Akurasi janggal, perpindahan mustahil, koordinat identik dan jam perangkat diperiksa. Yang mencurigakan masuk antrean review HR." },
  { icon: Clock4, title: "Waktu resmi dari server", body: "Jam ponsel tidak dipakai. Shift malam, toleransi telat dan zona waktu WIB/WITA/WIT ditangani dengan benar." },
  { icon: ScrollText, title: "Riwayat tidak bisa diubah", body: "Setiap percobaan absen dan perubahan data tercatat permanen di log audit." },
  { icon: Building2, title: "Multi-cabang, multi-perusahaan", body: "Data tiap perusahaan dipisah di level database dengan Row Level Security." },
  { icon: WifiOff, title: "Tetap jalan saat sinyal hilang", body: "PWA yang bisa dipasang. Absen offline disimpan sebagai PENDING SYNC dan diverifikasi ulang saat online." },
];

export default function Landing() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link href="/login" className={buttonClasses("ghost", "sm")}>
            Masuk
          </Link>
          <Link href="/signup" className={buttonClasses("primary", "sm")}>
            Coba gratis
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-5 pt-14 pb-16 sm:pt-20">
          <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted-foreground">
            <Fingerprint className="size-3.5 text-primary" aria-hidden /> Face verification & liveness segera hadir
          </p>
          <h1 className="mt-5 max-w-3xl font-display text-4xl leading-[1.05] font-semibold tracking-tight sm:text-6xl">
            Smarter Attendance.
            <br />
            <span className="text-primary">Secure Workforce.</span>
          </h1>
          <p className="mt-5 max-w-xl text-base text-muted-foreground sm:text-lg">
            Absensi by PRCUISA adalah platform kehadiran untuk UMKM sampai perusahaan multi-cabang. Absen dalam hitungan detik, dengan
            verifikasi yang bisa diaudit.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className={buttonClasses("primary", "lg")}>
              Buat akun perusahaan <ArrowRight className="size-4" aria-hidden />
            </Link>
            <Link href="/login" className={buttonClasses("outline", "lg")}>
              Saya karyawan
            </Link>
          </div>
        </section>

        <section className="border-t border-border bg-surface">
          <div className="mx-auto grid max-w-6xl gap-px bg-border sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, title, body }) => (
              <div key={title} className="bg-surface p-6">
                <Icon className="size-5 text-primary" aria-hidden />
                <h2 className="mt-3 text-sm font-semibold">{title}</h2>
                <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-14">
          <div className="flex flex-col gap-4 rounded-[16px] bg-charcoal p-8 text-white sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-display text-xl font-semibold">Mulai dalam 5 menit</p>
              <p className="mt-1 text-sm text-white/70">Buat organisasi → tambah lokasi kantor → undang karyawan lewat email.</p>
            </div>
            <Link href="/signup" className={buttonClasses("primary", "lg", "shrink-0")}>
              <FileSpreadsheet className="size-4" aria-hidden /> Mulai sekarang
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-6 text-xs text-muted-foreground sm:flex-row sm:justify-between">
          <span>© {new Date().getFullYear()} PRCUISA Labs. Absensi by PRCUISA.</span>
          <span>Data diproses sesuai UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi.</span>
        </div>
      </footer>
    </div>
  );
}
