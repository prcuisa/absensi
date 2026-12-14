"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AlertTriangle, CheckCircle2, Clock, CloudOff, Coffee, Loader2, LogIn, LogOut, MapPin, RefreshCw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn, formatTime } from "@/lib/utils";
import { evaluateGeofences } from "@/lib/domain/geo";
import { formatDuration, workedSeconds } from "@/lib/domain/schedule";
import type { AttendanceEventType, WorkMode } from "@/lib/domain/types";
import { useOnline } from "@/components/pwa/network-status";
import {
  flushOfflineQueue,
  offlineQueue,
  postAttendance,
  type AttendanceResult,
  type PendingAttendance,
  type SyncOutcome,
} from "../offline-queue";
import type { AttendanceSubmission } from "../schema";
import { EVENT_LABELS, STATUS_META, WORK_MODE_LABELS } from "../labels";
import { ShiftArc } from "./shift-arc";
import Link from "next/link";
import { ScanFace } from "lucide-react";
import { deviceSigningPayload, type FaceRequirement } from "@/lib/domain/identity";
import { signWithDeviceKey } from "@/features/devices/device-key";
import { LivenessCheck } from "@/features/biometrics/components/liveness-check";

export interface PanelSession {
  status: "open" | "closed";
  work_mode: WorkMode;
  check_in_at: string | null;
  check_out_at: string | null;
  break_started_at: string | null;
  break_seconds: number;
  late_minutes: number;
  early_leave_minutes: number;
  has_flags: boolean;
}

export interface PanelGeofence {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radius_m: number;
  allowed_work_modes: WorkMode[];
}

interface Fix {
  latitude: number;
  longitude: number;
  accuracyM: number;
  capturedAt: string;
}

type Phase =
  | { kind: "idle" }
  | { kind: "locating"; eventType: AttendanceEventType }
  | {
      kind: "confirm";
      eventType: AttendanceEventType;
      fix: Fix | null;
      locationError?: string;
    }
  | { kind: "sending"; eventType: AttendanceEventType }
  | { kind: "face"; eventType: AttendanceEventType; fix: Fix | null; reason: "required" | "stepup"; error?: string }
  | { kind: "done"; result: AttendanceResult; eventType: AttendanceEventType }
  | { kind: "queued"; eventType: AttendanceEventType }
  | { kind: "error"; message: string };

const GEO_ERRORS: Record<number, string> = {
  1: "Izin lokasi ditolak. Aktifkan izin lokasi untuk situs ini di pengaturan browser.",
  2: "Lokasi tidak tersedia. Pastikan GPS aktif.",
  3: "Waktu mencari lokasi habis. Coba di area terbuka.",
};

function getFix(): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("Perangkat tidak mendukung GPS."));
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracyM: p.coords.accuracy,
          capturedAt: new Date(p.timestamp).toISOString(),
        }),
      (e) => reject(new Error(GEO_ERRORS[e.code] ?? "Gagal membaca lokasi.")),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  });
}

const subscribeNoop = () => () => {};

const clockFormat = (t: number, timeZone: string) =>
  new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone,
  }).format(t);
const dateFormat = (t: number, timeZone: string) =>
  new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone,
  }).format(t);

/** Ticking clock aligned to the server's clock (the server time is authoritative). */
function useServerClock(serverNowIso: string) {
  const offset = useRef<number | null>(null);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    offset.current = new Date(serverNowIso).getTime() - Date.now();
    const tick = () => setNow(Date.now() + (offset.current ?? 0));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [serverNowIso]);
  return now;
}

export function AttendancePanel({
  serverNow,
  timezone,
  session,
  shiftLabel,
  shiftWindow,
  allowedWorkModes,
  geofences,
  maxAccuracyM,
  face = "none",
}: {
  serverNow: string;
  timezone: string;
  session: PanelSession | null;
  shiftLabel: string | null;
  /** Today's scheduled shift (ISO instants). Drives the shift arc; omitted on days without a shift. */
  shiftWindow?: { start: string; end: string } | null;
  allowedWorkModes: WorkMode[];
  geofences: PanelGeofence[];
  maxAccuracyM: number;
  /** Whether this employee's attendance needs a face check (computed on the server). */
  face?: FaceRequirement;
}) {
  const router = useRouter();
  const online = useOnline();
  const now = useServerClock(serverNow);
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const [workMode, setWorkMode] = useState<WorkMode>(allowedWorkModes[0] ?? "wfo");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [pending, setPending] = useState<PendingAttendance[]>([]);
  const [syncNote, setSyncNote] = useState<string | null>(null);

  const refreshPending = useCallback(async () => {
    try {
      setPending(await offlineQueue.all());
    } catch {
      setPending([]);
    }
  }, []);

  const applyOutcomes = useCallback(
    (outcomes: SyncOutcome[], items: PendingAttendance[]) => {
      setPending(items);
      const synced = outcomes.filter((o) => o.kind === "synced");
      const dropped = outcomes.filter((o) => o.kind === "failed" && o.permanent);
      if (synced.length || dropped.length) {
        setSyncNote(
          [
            synced.length ? `${synced.length} absen offline terkirim.` : "",
            ...dropped.map((d) => (d.kind === "failed" ? `Ditolak server: ${d.error}` : "")),
          ]
            .filter(Boolean)
            .join(" "),
        );
        router.refresh();
      }
    },
    [router],
  );

  const runSync = useCallback(
    () =>
      flushOfflineQueue()
        .then(async (outcomes) => ({
          outcomes,
          items: await offlineQueue.all(),
        }))
        .catch(() => ({
          outcomes: [] as SyncOutcome[],
          items: [] as PendingAttendance[],
        })),
    [],
  );

  const sync = async () => {
    const { outcomes, items } = await runSync();
    applyOutcomes(outcomes, items);
  };

  // Load the queue and flush it whenever we are (back) online.
  useEffect(() => {
    let cancelled = false;
    const job = online
      ? runSync()
      : offlineQueue
          .all()
          .then((items) => ({ outcomes: [] as SyncOutcome[], items }))
          .catch(() => ({
            outcomes: [] as SyncOutcome[],
            items: [] as PendingAttendance[],
          }));
    job.then(({ outcomes, items }) => {
      if (!cancelled) applyOutcomes(outcomes, items);
    });
    return () => {
      cancelled = true;
    };
  }, [online, runSync, applyOutcomes]);

  const state: "none" | "working" | "break" | "done" = !session
    ? "none"
    : session.status === "closed"
      ? "done"
      : session.break_started_at
        ? "break"
        : "working";

  const activeMode = session?.status === "open" ? session.work_mode : workMode;

  const begin = async (eventType: AttendanceEventType) => {
    setSyncNote(null);
    setPhase({ kind: "locating", eventType });
    try {
      const fix = await getFix();
      setPhase({ kind: "confirm", eventType, fix });
    } catch (e) {
      setPhase({
        kind: "confirm",
        eventType,
        fix: null,
        locationError: e instanceof Error ? e.message : String(e),
      });
    }
  };

  const confirm = async (eventType: AttendanceEventType, fix: Fix | null, biometricVerificationId: string | null = null) => {
    if (face === "required" && !biometricVerificationId) {
      if (!navigator.onLine) {
        setPhase({ kind: "error", message: "Absen di organisasi kamu wajib verifikasi wajah, dan itu butuh internet. Coba lagi saat online." });
        return;
      }
      setPhase({ kind: "face", eventType, fix, reason: "required" });
      return;
    }

    const base = {
      clientEventId: crypto.randomUUID(),
      eventType,
      workMode: activeMode,
      clientCapturedAt: new Date().toISOString(),
      location: fix,
      biometricVerificationId,
    };
    // Sign with this browser's non-extractable device key (null on very old browsers).
    const device = await signWithDeviceKey(
      deviceSigningPayload({
        ...base,
        latitude: fix?.latitude ?? null,
        longitude: fix?.longitude ?? null,
      }),
    );
    const payload: AttendanceSubmission = { ...base, submittedOffline: false, device };

    const queue = async () => {
      await offlineQueue.add({
        clientEventId: payload.clientEventId,
        payload: { ...payload, submittedOffline: true },
        createdAt: payload.clientCapturedAt,
      });
      await refreshPending();
      setPhase({ kind: "queued", eventType });
    };

    if (!navigator.onLine) return queue();

    setPhase({ kind: "sending", eventType });
    try {
      const r = await postAttendance(payload);
      if (r.ok) {
        setPhase({ kind: "done", result: r.result, eventType });
        router.refresh();
      } else if (r.status === 401) {
        router.push("/login?next=/app");
      } else if (r.status === 428) {
        // Medium risk: the server asks for a face check before accepting.
        setPhase({ kind: "face", eventType, fix, reason: "stepup" });
      } else {
        setPhase({ kind: "error", message: r.error });
      }
    } catch {
      // Network failure mid-request: keep it for later; the server dedupes by clientEventId.
      await queue();
    }
  };

  const preview = useMemo(() => {
    if (phase.kind !== "confirm" || !phase.fix) return null;
    return evaluateGeofences(
      phase.fix,
      geofences.map((g) => ({
        id: g.id,
        name: g.name,
        latitude: g.latitude,
        longitude: g.longitude,
        radiusM: g.radius_m,
        allowedWorkModes: g.allowed_work_modes,
        isActive: true,
      })),
      activeMode,
    );
  }, [phase, geofences, activeMode]);

  const worked =
    session && now
      ? workedSeconds({
          checkInAt: session.check_in_at ? new Date(session.check_in_at) : null,
          checkOutAt: session.check_out_at ? new Date(session.check_out_at) : null,
          breakSeconds: session.break_seconds,
          breakStartedAt: session.break_started_at ? new Date(session.break_started_at) : null,
          now: new Date(now),
        })
      : 0;

  const busy = phase.kind === "locating" || phase.kind === "sending";

  return (
    <Card className="overflow-hidden">
      {/* Clock: the shift arc when there is a shift today, a plain clock otherwise */}
      <div
        className={cn(
          "border-b border-border px-5 pt-5 pb-4 text-center",
          {
            none: "bg-primary-soft/60",
            working: "bg-primary-soft/60",
            break: "bg-warning-soft/70",
            done: "bg-surface-muted",
          }[state],
        )}
      >
        {shiftWindow ? (
          <ShiftArc
            start={new Date(shiftWindow.start).getTime()}
            end={new Date(shiftWindow.end).getTime()}
            now={now}
            checkInAt={session?.check_in_at ? new Date(session.check_in_at).getTime() : null}
            checkOutAt={session?.check_out_at ? new Date(session.check_out_at).getTime() : null}
            state={state}
            startLabel={formatTime(shiftWindow.start, timezone)}
            endLabel={formatTime(shiftWindow.end, timezone)}
          >
            <p className="font-display text-4xl font-semibold tracking-tight tabular" suppressHydrationWarning aria-live="off">
              {now ? clockFormat(now, timezone) : "--.--.--"}
            </p>
            <p className="text-xs text-muted-foreground" suppressHydrationWarning>
              {now ? dateFormat(now, timezone) : " "}
            </p>
          </ShiftArc>
        ) : (
          <>
            <p className="text-xs font-medium text-muted-foreground" suppressHydrationWarning>
              {now ? dateFormat(now, timezone) : " "}
            </p>
            <p className="mt-1 font-display text-4xl font-semibold tracking-tight tabular" suppressHydrationWarning aria-live="off">
              {now ? clockFormat(now, timezone) : "--.--.--"}
            </p>
          </>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          {shiftLabel ? `Shift ${shiftLabel}` : "Belum ada shift untuk kamu. Minta HR mengaturnya."} Jam mengikuti server.
        </p>
      </div>

      <div className="space-y-4 p-5">
        {/* Status */}
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-muted-foreground">Status hari ini</p>
            <p className="mt-0.5 text-sm font-semibold">
              {
                {
                  none: "Belum check-in",
                  working: "Sedang bekerja",
                  break: "Sedang istirahat",
                  done: "Selesai bekerja",
                }[state]
              }
            </p>
          </div>
          {session && (
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Durasi kerja</p>
              <p className="mt-0.5 font-display text-sm font-semibold tabular">{formatDuration(worked)}</p>
            </div>
          )}
        </div>

        {session && (
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-[10px] bg-surface-muted px-3 py-2">
              <p className="text-xs text-muted-foreground">Check-in</p>
              <p className="font-medium tabular">{formatTime(session.check_in_at, timezone)}</p>
              {session.late_minutes > 0 && <p className="text-xs text-warning">Terlambat {session.late_minutes} mnt</p>}
            </div>
            <div className="rounded-[10px] bg-surface-muted px-3 py-2">
              <p className="text-xs text-muted-foreground">Check-out</p>
              <p className="font-medium tabular">{formatTime(session.check_out_at, timezone)}</p>
              {session.early_leave_minutes > 0 && <p className="text-xs text-warning">Pulang awal {session.early_leave_minutes} mnt</p>}
            </div>
          </div>
        )}

        {session?.has_flags && (
          <p className="flex items-start gap-2 rounded-[10px] bg-warning-soft px-3 py-2 text-xs text-warning">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Ada absen yang menunggu review HR.
          </p>
        )}

        {/* Work mode (before check-in) */}
        {state === "none" && phase.kind === "idle" && allowedWorkModes.length > 1 && (
          <fieldset>
            <legend className="mb-2 text-xs font-medium text-muted-foreground">Lokasi kerja hari ini</legend>
            <div className="flex flex-wrap gap-2">
              {allowedWorkModes.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setWorkMode(m)}
                  aria-pressed={workMode === m}
                  className={cn(
                    "h-9 rounded-full border px-3 text-sm",
                    workMode === m ? "border-primary bg-primary-soft font-medium text-primary" : "border-border text-muted-foreground",
                  )}
                >
                  {WORK_MODE_LABELS[m]}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {/* Face check (required by policy, or asked by the server as step-up) */}
        {phase.kind === "face" && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              {phase.reason === "required"
                ? "Organisasi kamu mewajibkan verifikasi wajah untuk setiap absen."
                : "Ada sinyal yang perlu dicek, jadi verifikasi wajah dulu supaya absen langsung diterima."}
            </p>
            <LivenessCheck
              purpose="attendance"
              onCancel={() => setPhase({ kind: "idle" })}
              onDone={(o) => {
                if (o.ok && o.verificationId) void confirm(phase.eventType, phase.fix, o.verificationId);
                else setPhase({ kind: "error", message: o.ok ? "Verifikasi wajah gagal." : o.error });
              }}
            />
          </div>
        )}

        {/* Confirmation */}
        {phase.kind === "confirm" && (
          <div className="space-y-3 rounded-[12px] border border-border p-4">
            <p className="text-sm font-semibold">Konfirmasi {EVENT_LABELS[phase.eventType].toLowerCase()}</p>
            {phase.fix ? (
              <ul className="space-y-1.5 text-sm">
                <li className="flex items-center gap-2">
                  <MapPin className="size-4 text-primary" aria-hidden />
                  Akurasi GPS ±{Math.round(phase.fix.accuracyM)} m
                  {phase.fix.accuracyM > maxAccuracyM && <Badge tone="warning">kurang akurat</Badge>}
                </li>
                <li className="text-muted-foreground">
                  Mode: {WORK_MODE_LABELS[activeMode]}
                  {preview && preview.candidates > 0 && (
                    <>
                      {" · "}
                      {preview.withinGeofence ? (
                        <span className="text-success">di dalam area {preview.geofenceName}</span>
                      ) : (
                        <span className="text-warning">
                          {Math.round(preview.distanceM ?? 0)} m dari {preview.geofenceName}
                        </span>
                      )}
                    </>
                  )}
                </li>
                <li className="text-xs text-muted-foreground">Lokasi dicek ulang oleh server. Perkiraan di atas hanya panduan.</li>
              </ul>
            ) : (
              <p className="flex items-start gap-2 text-sm text-danger">
                <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                {phase.locationError} Absen tanpa lokasi akan ditolak.
              </p>
            )}
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setPhase({ kind: "idle" })}>
                Batal
              </Button>
              {phase.fix ? (
                <Button className="flex-1" onClick={() => confirm(phase.eventType, phase.fix)}>
                  Kirim
                </Button>
              ) : (
                <Button className="flex-1" onClick={() => begin(phase.eventType)}>
                  Coba lagi
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Result */}
        {phase.kind === "done" && (
          <div
            role="status"
            className={cn(
              "rounded-[12px] px-4 py-3 text-sm",
              {
                accepted: "bg-success-soft text-success",
                flagged: "bg-warning-soft text-warning",
                pending_review: "bg-info-soft text-info",
                rejected: "bg-danger-soft text-danger",
              }[phase.result.status],
            )}
          >
            <p className="flex items-center gap-2 font-semibold">
              {phase.result.status === "accepted" ? <CheckCircle2 className="size-4" /> : <AlertTriangle className="size-4" />}
              {EVENT_LABELS[phase.eventType]} · {STATUS_META[phase.result.status].label} · {formatTime(phase.result.occurredAt, timezone)}
            </p>
            <p className="mt-1">{phase.result.message}</p>
            {phase.result.risk.rules.length > 0 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs opacity-90">
                {phase.result.risk.rules.map((r) => (
                  <li key={r.code}>{r.detail}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {phase.kind === "queued" && (
          <div role="status" className="rounded-[12px] bg-surface-muted px-4 py-3 text-sm">
            <p className="flex items-center gap-2 font-semibold">
              <CloudOff className="size-4" aria-hidden />
              PENDING SYNC — belum tercatat
            </p>
            <p className="mt-1 text-muted-foreground">
              {EVENT_LABELS[phase.eventType]} disimpan di perangkat dan akan dikirim saat online. Waktu resmi ditentukan server, dan
              pengiriman yang terlambat akan direview HR.
            </p>
          </div>
        )}
        {phase.kind === "error" && (
          <p role="alert" className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-4 py-3 text-sm text-danger">
            <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {phase.message}
          </p>
        )}

        {face === "enroll_first" && state !== "done" && (
          <Link
            href="/app/security"
            className="flex items-start gap-3 rounded-[12px] border border-primary/30 bg-primary-soft/50 px-4 py-3 text-sm hover:bg-primary-soft"
          >
            <ScanFace className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            <span>
              <span className="font-medium">Daftarkan wajah dulu</span>
              <span className="block text-muted-foreground">Absen di organisasi kamu wajib verifikasi wajah. Butuh sekitar 10 detik.</span>
            </span>
          </Link>
        )}

        {/* Actions */}
        {phase.kind !== "confirm" && phase.kind !== "face" && face !== "enroll_first" && (
          <div className="space-y-2">
            {state === "none" && (
              <Button size="lg" className="h-14 w-full text-base" disabled={busy || !hydrated} onClick={() => begin("check_in")}>
                {busy ? <Loader2 className="size-5 animate-spin" /> : <LogIn className="size-5" />}
                {phase.kind === "locating" ? "Mencari lokasi…" : phase.kind === "sending" ? "Mengirim…" : "Check In"}
              </Button>
            )}
            {(state === "working" || state === "break") && (
              <>
                <Button
                  size="lg"
                  className="h-14 w-full text-base"
                  disabled={busy || !hydrated || state === "break"}
                  onClick={() => begin("check_out")}
                >
                  {busy ? <Loader2 className="size-5 animate-spin" /> : <LogOut className="size-5" />}
                  {phase.kind === "locating" ? "Mencari lokasi…" : phase.kind === "sending" ? "Mengirim…" : "Check Out"}
                </Button>
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={busy || !hydrated}
                  onClick={() => begin(state === "break" ? "break_end" : "break_start")}
                >
                  <Coffee className="size-4" />
                  {state === "break" ? "Selesai istirahat" : "Mulai istirahat"}
                </Button>
              </>
            )}
            {state === "done" && (
              <p className="flex items-center justify-center gap-2 rounded-[12px] bg-surface-muted px-4 py-3 text-sm text-muted-foreground">
                <Clock className="size-4" aria-hidden />
                Absen hari ini sudah lengkap. Sampai jumpa besok!
              </p>
            )}
          </div>
        )}

        {/* Offline queue */}
        {pending.length > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-[12px] border border-dashed border-border px-4 py-3 text-sm">
            <span className="flex items-center gap-2">
              <CloudOff className="size-4 text-muted-foreground" aria-hidden />
              {pending.length} absen PENDING SYNC
            </span>
            <Button size="sm" variant="outline" disabled={!online} onClick={() => sync()}>
              <RefreshCw className="size-3.5" />
              Sinkronkan
            </Button>
          </div>
        )}
        {syncNote && <p className="text-xs text-muted-foreground">{syncNote}</p>}
      </div>
    </Card>
  );
}
