import type { Metadata } from "next";
import { requireOrgContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { biometricProviderReady } from "@/lib/biometrics";
import { BIOMETRIC_NOTICE_VERSION } from "@/lib/domain/identity";
import { Card, CardHeader } from "@/components/ui/card";
import { NoEmployeeRecord } from "../no-employee";
import { FacePanel, type FaceState } from "@/features/biometrics/components/face-panel";
import { MyDevices } from "@/features/devices/components/my-devices";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Keamanan absen" };

export default async function SecurityPage() {
  const ctx = await requireOrgContext();
  if (!ctx.employee) return <NoEmployeeRecord />;
  const tz = ctx.org.timezone;
  const supabase = await createClient();
  const employeeId = ctx.employee.id;

  const [policyRes, empRes, enrollRes, consentRes, deviceRes] = await Promise.all([
    supabase.from("attendance_policies").select("face_verification, device_binding").eq("organization_id", ctx.org.id).maybeSingle(),
    supabase.from("employees").select("biometric_exempt, biometric_exempt_reason").eq("id", employeeId).maybeSingle(),
    supabase
      .from("biometric_enrollments")
      .select("id, status, created_at, decided_at, decision_note")
      .eq("employee_id", employeeId)
      .order("created_at", { ascending: false })
      .limit(3),
    supabase
      .from("biometric_consents")
      .select("id")
      .eq("user_id", ctx.userId)
      .eq("employee_id", employeeId)
      .eq("notice_version", BIOMETRIC_NOTICE_VERSION)
      .is("withdrawn_at", null)
      .limit(1),
    supabase
      .from("employee_devices")
      .select("id, label, status, key_thumbprint, last_seen_at")
      .eq("employee_id", employeeId)
      .order("last_seen_at", { ascending: false }),
  ]);

  const mode = (policyRes.data?.face_verification ?? "off") as "off" | "optional" | "required";
  const binding = policyRes.data?.device_binding ?? "flag";
  const enrollments = enrollRes.data ?? [];
  const live = enrollments.find((e) => e.status === "active" || e.status === "pending");
  const latest = enrollments[0];
  const fmt = (d: string) => formatDate(d, tz, { day: "numeric", month: "long", year: "numeric" });

  let state: FaceState;
  if (empRes.data?.biometric_exempt) state = { kind: "exempt", reason: empRes.data.biometric_exempt_reason };
  else if (mode === "off") state = { kind: "off" };
  else if (!biometricProviderReady()) state = { kind: "unavailable" };
  else if (live) state = { kind: live.status as "active" | "pending", enrollmentId: live.id, since: fmt(live.created_at) };
  else
    state = {
      kind: "none",
      consented: (consentRes.data ?? []).length > 0,
      lastRejection: latest?.status === "rejected" ? (latest.decision_note ?? "tanpa catatan") : null,
    };

  const devices = (deviceRes.data ?? []).map((d) => ({
    id: d.id,
    label: d.label,
    status: d.status as "pending" | "approved" | "revoked",
    key_thumbprint: d.key_thumbprint,
    last_seen: formatDate(d.last_seen_at, tz, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
  }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-xl font-semibold">Keamanan absen</h1>
        <p className="text-sm text-muted-foreground">Dua hal yang membuktikan absen ini benar-benar kamu: wajah dan perangkat.</p>
      </div>

      <Card>
        <CardHeader
          title="Wajah"
          description={mode === "required" ? "Wajib untuk setiap absen." : mode === "optional" ? "Dipakai saat ada sinyal yang perlu dicek." : undefined}
        />
        <div className="px-5 py-4">
          <FacePanel state={state} required={mode === "required"} />
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Perangkat"
          description={
            binding === "off"
              ? "Dicatat saja, tidak dibatasi."
              : binding === "strict"
                ? "Absen hanya bisa dari perangkat yang disetujui HR."
                : "Perangkat baru perlu disetujui HR. Sampai disetujui, absennya ditandai untuk dicek."
          }
        />
        <MyDevices devices={devices} />
      </Card>
    </div>
  );
}
