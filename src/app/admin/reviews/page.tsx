import type { Metadata } from "next";
import { MapPin, ShieldCheck } from "lucide-react";
import { requirePermission } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { EVENT_LABELS, REVIEW_META, RISK_META, STATUS_META, WORK_MODE_SHORT } from "@/features/attendance/labels";
import type { AttendanceEventType, AttendanceStatus, RiskLevel, WorkMode } from "@/lib/domain/types";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { formatDateTime } from "@/lib/utils";
import { ReviewForm } from "./review-form";
import { DEVICE_STATUS_META } from "@/features/devices/labels";
import Link from "next/link";

export const metadata: Metadata = { title: "Review anomali" };

type Row = {
  id: string;
  score: number;
  level: RiskLevel;
  review_status: string;
  review_note: string | null;
  reviewed_at: string | null;
  triggered_rules: { code: string; detail: string }[];
  evidence: { face?: { verified?: boolean; similarity?: number | null } } | null;
  attendance_events: {
    id: string;
    event_type: AttendanceEventType;
    work_mode: WorkMode;
    status: AttendanceStatus;
    occurred_at: string;
    client_captured_at: string | null;
    submitted_offline: boolean;
    latitude: number | null;
    longitude: number | null;
    accuracy_m: number | null;
    distance_m: number | null;
    verification_method: string;
    geofences: { name: string } | null;
    employee_devices: { label: string | null; status: string } | null;
  };
  employees: { id: string; full_name: string; employee_code: string; user_id: string | null };
};

export default async function ReviewsPage({ searchParams }: PageProps<"/admin/reviews">) {
  const ctx = await requirePermission("attendance.review");
  const tz = ctx.org.timezone;
  const sp = await searchParams;
  const tab = sp.tab === "done" ? "done" : "pending";
  const supabase = await createClient();

  let query = supabase
    .from("attendance_risk_assessments")
    .select(
      "id, score, level, review_status, review_note, reviewed_at, triggered_rules, evidence, attendance_events!inner(id, event_type, work_mode, status, occurred_at, client_captured_at, submitted_offline, latitude, longitude, accuracy_m, distance_m, verification_method, geofences(name), employee_devices(label, status)), employees!inner(id, full_name, employee_code, user_id)",
    )
    .eq("organization_id", ctx.org.id)
    .order("created_at", { ascending: false })
    .limit(100);
  query = tab === "pending" ? query.eq("review_status", "pending") : query.in("review_status", ["approved", "rejected"]);
  const { data } = await query;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <>
      <PageHeader
        title="Review anomali"
        description="Absen dengan sinyal risiko lokasi, perangkat atau wajah, atau yang dikirim offline. Keputusan kamu tercatat di log audit; data asli tidak diubah."
      />
      <div className="mb-4 flex gap-2">
        <Link href="/admin/reviews" className={buttonClasses(tab === "pending" ? "primary" : "outline", "sm")}>
          Menunggu
        </Link>
        <Link href="/admin/reviews?tab=done" className={buttonClasses(tab === "done" ? "primary" : "outline", "sm")}>
          Selesai
        </Link>
      </div>

      {rows.length === 0 ? (
        <Card>
          <EmptyState icon={<ShieldCheck className="size-5" />} title={tab === "pending" ? "Tidak ada yang perlu direview" : "Belum ada riwayat review"} />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((r) => {
            const e = r.attendance_events;
            const isSelf = r.employees.user_id === ctx.userId;
            return (
              <Card key={r.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{r.employees.full_name}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.employees.employee_code} · {EVENT_LABELS[e.event_type]} · {WORK_MODE_SHORT[e.work_mode]} · {formatDateTime(e.occurred_at, tz)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge tone={RISK_META[r.level].tone}>
                      {RISK_META[r.level].label} · {r.score}
                    </Badge>
                    <Badge tone={STATUS_META[e.status].tone}>{STATUS_META[e.status].label}</Badge>
                  </div>
                </div>

                <ul className="mt-3 space-y-1 text-sm">
                  {r.triggered_rules.map((rule) => (
                    <li key={rule.code} className="flex gap-2">
                      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-warning" aria-hidden />
                      <span>{rule.detail}</span>
                    </li>
                  ))}
                </ul>

                <dl className="mt-3 grid grid-cols-2 gap-2 rounded-[10px] bg-surface-muted p-3 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Lokasi</dt>
                    <dd>
                      {e.latitude !== null ? (
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${e.latitude},${e.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          <MapPin className="size-3" aria-hidden />
                          {e.latitude.toFixed(5)}, {e.longitude?.toFixed(5)}
                        </a>
                      ) : (
                        "Tidak ada"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Akurasi / jarak</dt>
                    <dd>
                      {e.accuracy_m !== null ? `±${Math.round(e.accuracy_m)} m` : "—"}
                      {e.distance_m !== null && ` · ${Math.round(e.distance_m)} m dari ${e.geofences?.name ?? "lokasi"}`}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Jam perangkat (klaim)</dt>
                    <dd>{formatDateTime(e.client_captured_at, tz)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Dikirim</dt>
                    <dd>{e.submitted_offline ? "Dari antrean offline" : "Online"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Wajah</dt>
                    <dd>
                      {e.verification_method === "gps_face"
                        ? `Cocok${r.evidence?.face?.similarity ? ` (${Number(r.evidence.face.similarity).toFixed(1)}%)` : ""}, lolos liveness`
                        : "Tidak diverifikasi"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Perangkat</dt>
                    <dd>
                      {e.employee_devices
                        ? `${e.employee_devices.label ?? "Perangkat"} (${DEVICE_STATUS_META[e.employee_devices.status as "approved"]?.label ?? e.employee_devices.status})`
                        : "Tanpa kunci perangkat"}
                    </dd>
                  </div>
                </dl>

                {tab === "pending" ? (
                  isSelf ? (
                    <p className="mt-4 text-xs text-muted-foreground">Absen kamu sendiri harus direview orang lain.</p>
                  ) : (
                    <ReviewForm eventId={e.id} />
                  )
                ) : (
                  <div className="mt-4 text-sm">
                    <Badge tone={REVIEW_META[r.review_status].tone}>{REVIEW_META[r.review_status].label}</Badge>
                    <span className="ml-2 text-xs text-muted-foreground">{formatDateTime(r.reviewed_at, tz)}</span>
                    {r.review_note && <p className="mt-2 text-muted-foreground">&ldquo;{r.review_note}&rdquo;</p>}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
