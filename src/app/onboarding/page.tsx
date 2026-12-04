import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MailCheck } from "lucide-react";
import { getAuthContext } from "@/lib/auth/context";
import { Logo } from "@/components/brand/logo";
import { Card } from "@/components/ui/card";
import { signOut } from "@/features/auth/actions";
import { CreateOrgForm } from "./create-org-form";

export const metadata: Metadata = { title: "Mulai" };

export default async function OnboardingPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  if (ctx.org) redirect("/app");

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
      <div className="mb-8 flex items-center justify-between">
        <Logo />
        <form action={signOut}>
          <button className="text-sm text-muted-foreground hover:text-foreground">Keluar</button>
        </form>
      </div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Halo{ctx.fullName ? `, ${ctx.fullName}` : ""} 👋</h1>
      <p className="mt-1 text-sm text-muted-foreground">Akun kamu belum tergabung di organisasi mana pun.</p>

      <div className="mt-6 grid gap-4">
        <Card className="flex gap-3 p-5">
          <MailCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <div className="text-sm">
            <p className="font-medium">Karyawan?</p>
            <p className="mt-1 text-muted-foreground">
              Minta HR menambahkan email <span className="font-medium text-foreground">{ctx.email}</span> sebagai karyawan.
              Akun kamu otomatis terhubung, lalu muat ulang halaman ini.
            </p>
          </div>
        </Card>
        <Card className="p-5">
          <p className="text-sm font-medium">Pemilik / HR perusahaan?</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Buat organisasi baru. Kamu menjadi Owner, dan shift &ldquo;Reguler 08:00–17:00&rdquo; serta kebijakan absen default
            dibuat otomatis.
          </p>
          <CreateOrgForm />
        </Card>
      </div>
    </main>
  );
}
