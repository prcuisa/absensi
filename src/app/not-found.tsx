import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-5 py-16 text-center">
      <p className="font-display text-5xl font-semibold text-primary">404</p>
      <h1 className="mt-3 text-lg font-semibold">Halaman tidak ditemukan</h1>
      <p className="mt-1 text-sm text-muted-foreground">Halaman tidak ada atau kamu tidak punya akses ke halaman ini.</p>
      <Link href="/app" className={buttonClasses("primary", "md", "mt-6")}>
        Ke beranda
      </Link>
    </main>
  );
}
