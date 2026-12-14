import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ScanFace, ShieldCheck, Smartphone } from "lucide-react";
import { requirePermission } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { biometricProviderReady } from "@/lib/biometrics";
import { purgeExpiredReviewImages, reviewImageUrl } from "@/features/biometrics/service";
import { DEVICE_STATUS_META, ENROLLMENT_STATUS_META } from "@/features/devices/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, Td, Th } from "@/components/ui/table";
import { formatDateTime } from "@/lib/utils";
import { DeviceDecision, EnrollmentDecision, ExemptionToggle, RevokeEnrollment } from "./forms";

export const metadata: Metadata = { title: "Wajah & perangkat" };

const FACE_MODE_LABEL = { off: "tidak dipakai", optional: "dipakai saat risiko sedang", required: "wajib untuk setiap absen" } as const;
const BINDING_LABEL = { off: "hanya dicatat", flag: "perangkat baru ditandai", strict: "hanya perangkat disetujui" } as const;

type EnrollmentRow = {
  id: string;
  employee_id: string;
  status: "pending" | "active" | "rejected" | "revoked";
  liveness_confidence: number | null;
  quality: { duplicate_of?: string[] } | null;
  created_at: string;
  employees: { full_name: string; employee_code: string; user_id: string | null } | null;
};

type DeviceRow = {
  id: string;
  employee_id: string;
  label: string | null;
  status: "pending" | "approved" | "revoked";
  key_thumbprint: string;
  first_seen_at: string;
  last_seen_at: string;
  employees: { full_name: string; user_id: string | null } | null;
};

export default async function IdentityPage() {
  const ctx = await requirePermission("biometrics.manage", "devices.manage");
  const tz = ctx.org.timezone;
  const canFaces = ctx.permissions.includes("biometrics.manage");
  const canDevices = ctx.permissions.includes("devices.manage");
  const supabase = await createClient();

  if (canFaces) await purgeExpiredReviewImages(ctx.org.id).catch(() => undefined);

  const [policyRes, enrollRes, deviceRes, employeeRes] = await Promise.all([
    supabase.from("attendance_policies").select("face_verification, device_binding").eq("organization_id", ctx.org.id).maybeSingle(),
    canFaces
      ? supabase
          .from("biometric_enrollments")
          .select("id, employee_id, status, liveness_confidence, quality, created_at, employees(full_name, employee_code, user_id)")
          .eq("organization_id", ctx.org.id)
          .in("status", ["pending", "active"])
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    canDevices
      ? supabase
          .from("employee_devices")
          .select("id, employee_id, label, status, key_thumbprint, first_seen_at, last_seen_at, employees(full_name, user_id)")
          .eq("organization_id", ctx.org.id)
          .neq("status", "revoked")
          .order("last_seen_at", { ascending: false })
          .limit(300)
      : Promise.resolve({ data: [] }),
    supabase
      .from("employees")
      .select("id, full_name, employee_code, user_id, biometric_exempt, biometric_exempt_reason")
      .eq("organization_id", ctx.org.id)
      .in("employment_status", ["active", "probation"])
      .order("full_name"),
  ]);

  const faceMode = (policyRes.data?.face_verification ?? "off") as keyof typeof FACE_MODE_LABEL;
  const binding = (policyRes.data?.device_binding ?? "flag") as keyof typeof BINDING_LABEL;
  const enrollments = (enrollRes.data ?? []) as unknown as EnrollmentRow[];
  const devices = (deviceRes.data ?? []) as unknown as DeviceRow[];
  const employees = employeeRes.data ?? [];
  const nameOf = new Map(employees.map((e) => [e.id, e.full_name]));

  const pendingEnrollments = enrollments.filter((e) => e.status === "pending");
  const pendingDevices = devices.filter((d) => d.status === "pending");
  const liveByEmployee = new Map(enrollments.map((e) => [e.employee_id, e]));
  const approvedDevices = new Map<string, number>();
  const usersPerKey = new Map<string, Set<string>>();
  for (const d of devices) {
    if (d.status === "approved") approvedDevices.set(d.employee_id, (approvedDevices.get(d.employee_id) ?? 0) + 1);
    (usersPerKey.get(d.key_thumbprint) ?? usersPerKey.set(d.key_thumbprint, new Set()).get(d.key_thumbprint)!).add(d.employee_id);
  }

  // Review photos: read with the service role only after the permission check above.
  const photos = new Map<string, string>();
  if (canFaces && pendingEnrollments.length) {
    const { data } = await createAdminClient()
      .from("biometric_enrollments")
      .select("id, review_image_path")
      .in(
        "id",
        pendingEnrollments.map((e) => e.id),
      )
      .eq("organization_id", ctx.org.id);
    await Promise.all(
      (data ?? [])
        .filter((r) => r.review_image_path)
        .map(async (r) => {
          const url = await reviewImageUrl(r.review_image_path as string);
          if (url) photos.set(r.id, url);
        }),
    );
  }

  const providerReady = biometricProviderReady();
  const queue = pendingEnrollments.length + pendingDevices.length;

  return (
    <>
      <PageHeader
        title="Wajah & perangkat"
        description="Bukti identitas di balik setiap absen. Wajah diperiksa penyedia verifikasi, perangkat dibuktikan dengan kunci kriptografi di browser."
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        <Card className="flex items-start gap-3 p-4">
          <ScanFace className={`mt-0.5 size-5 shrink-0 ${providerReady ? "text-primary" : "text-muted-foreground"}`} aria-hidden />
          <div className="text-sm">
            <p className="font-medium">Verifikasi wajah {FACE_MODE_LABEL[faceMode]}</p>
            <p className="text-muted-foreground">
              {providerReady
                ? "Penyedia: AWS Rekognition Face Liveness."
                : "Penyedia verifikasi belum dikonfigurasi di server, jadi wajah belum bisa diperiksa."}{" "}
              <Link href="/admin/settings" className="text-primary hover:underline">
                Ubah kebijakan
              </Link>
            </p>
          </div>
        </Card>
        <Card className="flex items-start gap-3 p-4">
          <Smartphone className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <div className="text-sm">
            <p className="font-medium">Perangkat: {BINDING_LABEL[binding]}</p>
            <p className="text-muted-foreground">Perangkat pertama tiap karyawan disetujui otomatis; berikutnya menunggu keputusanmu.</p>
          </div>
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader title={queue ? `Perlu keputusan (${queue})` : "Perlu keputusan"} />
        {queue === 0 ? (
          <EmptyState icon={<ShieldCheck className="size-5" />} title="Tidak ada yang menunggu" />
        ) : (
          <ul className="divide-y divide-border">
            {pendingEnrollments.map((e) => {
              const dup = e.quality?.duplicate_of ?? [];
              const isSelf = e.employees?.user_id === ctx.userId;
              return (
                <li key={e.id} className="flex flex-wrap items-start gap-4 px-5 py-4">
                  {photos.get(e.id) ? (
                    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, must not be cached or optimized
                    <img src={photos.get(e.id)} alt={`Foto acuan ${e.employees?.full_name ?? ""}`} className="size-20 rounded-[10px] object-cover" />
                  ) : (
                    <span className="flex size-20 items-center justify-center rounded-[10px] bg-surface-muted text-muted-foreground">
                      <ScanFace className="size-6" aria-hidden />
                    </span>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-medium">
                      {e.employees?.full_name} <span className="text-xs font-normal text-muted-foreground">mendaftarkan wajah</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(e.created_at, tz)}
                      {e.liveness_confidence !== null && `, liveness ${Number(e.liveness_confidence).toFixed(1)}%`}
                    </p>
                    {dup.length > 0 && (
                      <p className="flex items-start gap-1.5 text-xs text-danger">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        Wajah ini mirip dengan {dup.map((id) => nameOf.get(id) ?? "karyawan lain").join(", ")}. Satu orang mungkin memakai dua akun.
                      </p>
                    )}
                    {!photos.get(e.id) && <p className="text-xs text-muted-foreground">Foto acuan sudah dihapus (lewat 7 hari) atau tidak tersimpan.</p>}
                  </div>
                  <div className="w-full sm:w-auto">
                    {isSelf ? <p className="text-xs text-muted-foreground">Wajahmu sendiri disetujui orang lain.</p> : <EnrollmentDecision enrollmentId={e.id} />}
                  </div>
                </li>
              );
            })}
            {pendingDevices.map((d) => {
              const shared = (usersPerKey.get(d.key_thumbprint)?.size ?? 1) - 1;
              const isSelf = d.employees?.user_id === ctx.userId;
              return (
                <li key={d.id} className="flex flex-wrap items-start gap-4 px-5 py-4">
                  <span className="flex size-12 items-center justify-center rounded-full bg-warning-soft text-warning">
                    <Smartphone className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-medium">
                      {d.employees?.full_name} <span className="text-xs font-normal text-muted-foreground">memakai perangkat baru</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {d.label ?? "Perangkat"}, pertama dipakai {formatDateTime(d.first_seen_at, tz)}. Sudah {approvedDevices.get(d.employee_id) ?? 0} perangkat disetujui.
                    </p>
                    {shared > 0 && (
                      <p className="flex items-start gap-1.5 text-xs text-danger">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        Perangkat yang sama dipakai {shared} karyawan lain.
                      </p>
                    )}
                  </div>
                  <DeviceDecision deviceId={d.id} canApprove={!isSelf} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {canFaces && (
        <Card className="mb-6">
          <CardHeader title="Karyawan" description="Status wajah dan perangkat per karyawan, plus jalur absen tanpa wajah." />
          <Table>
            <thead>
              <tr>
                <Th>Nama</Th>
                <Th>Wajah</Th>
                <Th className="text-right">Perangkat</Th>
                <Th>Tindakan</Th>
              </tr>
            </thead>
            <tbody>
              {employees.map((emp) => {
                const live = liveByEmployee.get(emp.id);
                return (
                  <tr key={emp.id}>
                    <Td>
                      <p className="font-medium">{emp.full_name}</p>
                      <p className="text-xs text-muted-foreground">{emp.employee_code}</p>
                    </Td>
                    <Td>
                      {emp.biometric_exempt ? (
                        <Badge tone="info">Tanpa wajah</Badge>
                      ) : live ? (
                        <Badge tone={ENROLLMENT_STATUS_META[live.status].tone}>{ENROLLMENT_STATUS_META[live.status].label}</Badge>
                      ) : (
                        <Badge>Belum daftar</Badge>
                      )}
                      {emp.biometric_exempt && emp.biometric_exempt_reason && (
                        <p className="mt-1 text-xs text-muted-foreground">{emp.biometric_exempt_reason}</p>
                      )}
                    </Td>
                    <Td className="text-right tabular">{approvedDevices.get(emp.id) ?? 0}</Td>
                    <Td>
                      <div className="flex flex-wrap items-center gap-1">
                        {live?.status === "active" && emp.user_id !== ctx.userId && <RevokeEnrollment enrollmentId={live.id} />}
                        {emp.user_id !== ctx.userId && <ExemptionToggle employeeId={emp.id} exempt={emp.biometric_exempt} />}
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </Card>
      )}

      {canDevices && (
        <Card>
          <CardHeader title="Perangkat aktif" description="Mencabut perangkat membuat absen dari perangkat itu ditolak." />
          {devices.length === 0 ? (
            <EmptyState title="Belum ada perangkat" description="Perangkat terdaftar otomatis saat karyawan absen." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Karyawan</Th>
                  <Th>Perangkat</Th>
                  <Th>Status</Th>
                  <Th>Terakhir dipakai</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {devices.map((d) => (
                  <tr key={d.id}>
                    <Td className="font-medium">{d.employees?.full_name}</Td>
                    <Td>
                      {d.label ?? "Perangkat"}
                      {(usersPerKey.get(d.key_thumbprint)?.size ?? 1) > 1 && <Badge tone="danger" className="ml-2">Dipakai bersama</Badge>}
                    </Td>
                    <Td>
                      <Badge tone={DEVICE_STATUS_META[d.status].tone}>{DEVICE_STATUS_META[d.status].label}</Badge>
                    </Td>
                    <Td className="text-xs text-muted-foreground">{formatDateTime(d.last_seen_at, tz)}</Td>
                    <Td>
                      <DeviceDecision deviceId={d.id} canApprove={d.status === "pending" && d.employees?.user_id !== ctx.userId} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}
    </>
  );
}
