import type { Metadata } from "next";
import { ChevronRight, LogOut, ScanFace, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { requireOrgContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS } from "@/lib/domain/rbac";
import { signOut } from "@/features/auth/actions";
import { switchOrganization } from "@/features/org/actions";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { ThemeToggle } from "@/components/theme-toggle";
import { InstallButton } from "@/components/pwa/install-button";
import { initials } from "@/lib/utils";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profil" };

export default async function ProfilePage() {
  const ctx = await requireOrgContext();
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("full_name, phone").eq("id", ctx.userId).maybeSingle();

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex size-12 items-center justify-center rounded-full bg-primary-soft font-display font-semibold text-primary">
          {initials(ctx.employee?.full_name ?? ctx.fullName)}
        </div>
        <div className="min-w-0">
          <h1 className="truncate font-display text-lg font-semibold">{ctx.employee?.full_name ?? ctx.fullName ?? ctx.email}</h1>
          <p className="truncate text-sm text-muted-foreground">
            {ROLE_LABELS[ctx.org.role]} · {ctx.org.name}
          </p>
        </div>
      </div>

      {ctx.employee && (
        <Card>
          <CardHeader title="Data karyawan" description="Diubah oleh HR." />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 py-4 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">ID karyawan</dt>
              <dd className="font-medium">{ctx.employee.employee_code}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Jabatan</dt>
              <dd className="font-medium">{ctx.employee.position ?? "—"}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-muted-foreground">Email</dt>
              <dd className="font-medium break-all">{ctx.employee.email}</dd>
            </div>
          </dl>
        </Card>
      )}

      {ctx.employee && (
        <Link href="/app/security" className="block">
          <Card className="flex items-center gap-3 px-5 py-4 hover:bg-surface-muted">
            <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
              <ScanFace className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Keamanan absen</span>
              <span className="block text-sm text-muted-foreground">Wajah dan perangkat yang dipakai untuk absen</span>
            </span>
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
          </Card>
        </Link>
      )}

      <Card>
        <CardHeader title="Akun" />
        <ProfileForm fullName={profile?.full_name ?? ""} phone={profile?.phone ?? ""} />
      </Card>

      {ctx.organizations.length > 1 && (
        <Card>
          <CardHeader title="Organisasi aktif" />
          <form action={switchOrganization} className="flex gap-2 px-5 py-4">
            <input type="hidden" name="redirectTo" value="/app" />
            <Select name="organizationId" defaultValue={ctx.org.id} aria-label="Organisasi">
              {ctx.organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} ({ROLE_LABELS[o.role]})
                </option>
              ))}
            </Select>
            <Button type="submit" variant="outline">
              Ganti
            </Button>
          </form>
        </Card>
      )}

      <Card>
        <CardHeader title="Tampilan & aplikasi" />
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <ThemeToggle />
          <InstallButton />
        </div>
      </Card>

      <Card className="flex gap-3 p-5 text-sm">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <p className="text-muted-foreground">
          Lokasi hanya diambil saat kamu menekan tombol absen, digunakan untuk verifikasi kehadiran, dan hanya bisa dilihat
          oleh kamu, atasan langsung dan HR organisasi ini (UU PDP No. 27/2022).
        </p>
      </Card>

      <form action={signOut}>
        <Button type="submit" variant="outline" className="w-full text-danger">
          <LogOut className="size-4" aria-hidden />
          Keluar
        </Button>
      </form>
    </div>
  );
}
