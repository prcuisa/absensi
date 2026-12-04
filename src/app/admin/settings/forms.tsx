"use client";
import { useActionState } from "react";
import { updateOrganization } from "@/features/org/actions";
import { savePolicy } from "@/features/org-structure/actions";
import { TIMEZONES } from "@/features/org/timezones";
import { WORK_MODE_LABELS } from "@/features/attendance/labels";
import { WORK_MODES, type WorkMode } from "@/lib/domain/types";
import { Field, Input, Select } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";

export function OrgForm({ name, timezone }: { name: string; timezone: string }) {
  const [state, action] = useActionState(updateOrganization, null);
  return (
    <form action={action} className="space-y-4">
      <FormMessage state={state} />
      <Field label="Nama organisasi" htmlFor="org-name" error={state?.fieldErrors?.name}>
        <Input id="org-name" name="name" defaultValue={name} required />
      </Field>
      <Field label="Zona waktu" htmlFor="org-tz" hint="Dipakai untuk tanggal kerja, jam shift dan laporan." error={state?.fieldErrors?.timezone}>
        <Select id="org-tz" name="timezone" defaultValue={timezone}>
          {TIMEZONES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>
      </Field>
      <SubmitButton pendingText="Menyimpan…">Simpan</SubmitButton>
    </form>
  );
}

interface PolicyRow {
  max_gps_accuracy_m: number;
  allowed_work_modes: WorkMode[];
  outside_geofence_action: "flag" | "reject";
  max_offline_delay_minutes: number;
  max_client_clock_skew_seconds: number;
  max_travel_speed_kmh: number;
  min_seconds_between_events: number;
}

export function PolicyForm({ policy }: { policy: PolicyRow }) {
  const [state, action] = useActionState(savePolicy, null);
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4">
      <FormMessage state={state} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Mode kerja yang diizinkan</legend>
        <div className="flex flex-wrap gap-3">
          {WORK_MODES.map((m) => (
            <label key={m} className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" name="allowedWorkModes" value={m} defaultChecked={policy.allowed_work_modes.includes(m)} className="size-4 accent-[var(--primary)]" />
              {WORK_MODE_LABELS[m]}
            </label>
          ))}
        </div>
        {fe.allowedWorkModes && <p className="mt-1 text-xs text-danger">{fe.allowedWorkModes}</p>}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="WFO di luar geofence" htmlFor="ogf" error={fe.outsideGeofenceAction}>
          <Select id="ogf" name="outsideGeofenceAction" defaultValue={policy.outside_geofence_action}>
            <option value="flag">Catat & tandai untuk review</option>
            <option value="reject">Tolak</option>
          </Select>
        </Field>
        <Field label="Batas akurasi GPS (meter)" htmlFor="acc" error={fe.maxGpsAccuracyM}>
          <Input id="acc" name="maxGpsAccuracyM" type="number" min={5} max={5000} defaultValue={policy.max_gps_accuracy_m} />
        </Field>
        <Field label="Maks. tunda kirim offline (menit)" htmlFor="off" hint="Lebih lama dari ini → review HR" error={fe.maxOfflineDelayMinutes}>
          <Input id="off" name="maxOfflineDelayMinutes" type="number" min={1} max={10080} defaultValue={policy.max_offline_delay_minutes} />
        </Field>
        <Field label="Toleransi jam perangkat (detik)" htmlFor="skew" error={fe.maxClientClockSkewSeconds}>
          <Input id="skew" name="maxClientClockSkewSeconds" type="number" min={10} max={86400} defaultValue={policy.max_client_clock_skew_seconds} />
        </Field>
        <Field label="Kecepatan perpindahan maks. (km/jam)" htmlFor="spd" error={fe.maxTravelSpeedKmh}>
          <Input id="spd" name="maxTravelSpeedKmh" type="number" min={10} max={1200} defaultValue={policy.max_travel_speed_kmh} />
        </Field>
        <Field label="Jeda minimal antar absen (detik)" htmlFor="gap" error={fe.minSecondsBetweenEvents}>
          <Input id="gap" name="minSecondsBetweenEvents" type="number" min={0} max={3600} defaultValue={policy.min_seconds_between_events} />
        </Field>
      </div>
      <SubmitButton pendingText="Menyimpan…">Simpan kebijakan</SubmitButton>
    </form>
  );
}
