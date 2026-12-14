import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { OrgForm, PolicyForm } from "./forms";
import { biometricProviderReady } from "@/lib/biometrics";

export const metadata: Metadata = { title: "Pengaturan" };

export default async function SettingsPage() {
  const ctx = await requirePermission("org.manage", "policies.manage");
  const supabase = await createClient();
  const { data: policy } = await supabase.from("attendance_policies").select("*").eq("organization_id", ctx.org.id).maybeSingle();

  return (
    <>
      <PageHeader title="Pengaturan" />
      <div className="grid gap-6 xl:grid-cols-2">
        {ctx.permissions.includes("org.manage") && (
          <Card>
            <CardHeader title="Profil organisasi" description={`Slug: ${ctx.org.slug}`} />
            <div className="p-5">
              <OrgForm name={ctx.org.name} timezone={ctx.org.timezone} />
            </div>
          </Card>
        )}
        {ctx.permissions.includes("policies.manage") && policy && (
          <Card>
            <CardHeader
              title="Kebijakan absen & deteksi kecurangan"
              description="Sinyal risiko dari GPS. Browser tidak bisa 100% mendeteksi Fake GPS, jadi absen mencurigakan masuk antrean review."
            />
            <div className="p-5">
              <PolicyForm policy={policy} faceProviderReady={biometricProviderReady()} />
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
