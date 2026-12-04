"use client";
import { useActionState, useState } from "react";
import { LocateFixed } from "lucide-react";
import type { ActionState } from "@/lib/actions";
import { WORK_MODES, type WorkMode } from "@/lib/domain/types";
import { WORK_MODE_LABELS } from "@/features/attendance/labels";
import { Field, Input, Select } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";
import { Button } from "@/components/ui/button";
import { saveBranch, saveDepartment, saveGeofence, saveShift } from "../actions";

function Checkbox({ name, label, defaultChecked, value }: { name: string; label: string; defaultChecked?: boolean; value?: string }) {
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <input type="checkbox" name={name} value={value ?? "on"} defaultChecked={defaultChecked} className="size-4 accent-[var(--primary)]" />
      {label}
    </label>
  );
}

function useForm(action: (p: ActionState | null, fd: FormData) => Promise<ActionState>) {
  return useActionState(action, null);
}

export function BranchForm({ values }: { values?: { id: string; name: string; code: string | null; address: string | null; is_active: boolean } }) {
  const [state, action] = useForm(saveBranch);
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[1fr_120px_2fr_auto] sm:items-end">
      {values && <input type="hidden" name="id" value={values.id} />}
      <Field label="Nama cabang" htmlFor={`bn-${values?.id ?? "new"}`} error={fe.name}>
        <Input id={`bn-${values?.id ?? "new"}`} name="name" defaultValue={values?.name} required />
      </Field>
      <Field label="Kode" htmlFor={`bc-${values?.id ?? "new"}`} error={fe.code}>
        <Input id={`bc-${values?.id ?? "new"}`} name="code" defaultValue={values?.code ?? ""} />
      </Field>
      <Field label="Alamat" htmlFor={`ba-${values?.id ?? "new"}`} error={fe.address}>
        <Input id={`ba-${values?.id ?? "new"}`} name="address" defaultValue={values?.address ?? ""} />
      </Field>
      <div className="flex items-center gap-3">
        {values && <Checkbox name="isActive" label="Aktif" defaultChecked={values.is_active} />}
        <SubmitButton variant={values ? "outline" : "primary"} pendingText="…">
          {values ? "Simpan" : "Tambah"}
        </SubmitButton>
      </div>
      <div className="sm:col-span-4">
        <FormMessage state={state?.fieldErrors ? null : state} />
      </div>
    </form>
  );
}

export function DepartmentForm({ values }: { values?: { id: string; name: string; code: string | null; is_active: boolean } }) {
  const [state, action] = useForm(saveDepartment);
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
      {values && <input type="hidden" name="id" value={values.id} />}
      <Field label="Nama departemen" htmlFor={`dn-${values?.id ?? "new"}`} error={fe.name}>
        <Input id={`dn-${values?.id ?? "new"}`} name="name" defaultValue={values?.name} required />
      </Field>
      <Field label="Kode" htmlFor={`dc-${values?.id ?? "new"}`} error={fe.code}>
        <Input id={`dc-${values?.id ?? "new"}`} name="code" defaultValue={values?.code ?? ""} />
      </Field>
      <div className="flex items-center gap-3">
        {values && <Checkbox name="isActive" label="Aktif" defaultChecked={values.is_active} />}
        <SubmitButton variant={values ? "outline" : "primary"} pendingText="…">
          {values ? "Simpan" : "Tambah"}
        </SubmitButton>
      </div>
      <div className="sm:col-span-3">
        <FormMessage state={state?.fieldErrors ? null : state} />
      </div>
    </form>
  );
}

const DAYS = [
  [1, "Sen"],
  [2, "Sel"],
  [3, "Rab"],
  [4, "Kam"],
  [5, "Jum"],
  [6, "Sab"],
  [7, "Min"],
] as const;

export interface ShiftValues {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  break_minutes: number;
  grace_minutes: number;
  early_leave_grace_minutes: number;
  working_days: number[];
  overtime_eligible?: boolean;
  is_active: boolean;
}

export function ShiftForm({ values }: { values?: ShiftValues }) {
  const [state, action] = useForm(saveShift);
  const fe = state?.fieldErrors ?? {};
  const k = values?.id ?? "new";
  return (
    <form action={action} className="space-y-4">
      {values && <input type="hidden" name="id" value={values.id} />}
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Nama shift" htmlFor={`sn-${k}`} error={fe.name}>
          <Input id={`sn-${k}`} name="name" defaultValue={values?.name} required />
        </Field>
        <Field label="Mulai" htmlFor={`ss-${k}`} error={fe.startTime}>
          <Input id={`ss-${k}`} name="startTime" type="time" defaultValue={values?.start_time.slice(0, 5) ?? "08:00"} required />
        </Field>
        <Field label="Selesai" htmlFor={`se-${k}`} error={fe.endTime} hint="Lebih kecil dari jam mulai = shift malam">
          <Input id={`se-${k}`} name="endTime" type="time" defaultValue={values?.end_time.slice(0, 5) ?? "17:00"} required />
        </Field>
        <Field label="Istirahat (menit)" htmlFor={`sb-${k}`} error={fe.breakMinutes}>
          <Input id={`sb-${k}`} name="breakMinutes" type="number" min={0} max={480} defaultValue={values?.break_minutes ?? 60} />
        </Field>
        <Field label="Toleransi telat (menit)" htmlFor={`sg-${k}`} error={fe.graceMinutes}>
          <Input id={`sg-${k}`} name="graceMinutes" type="number" min={0} max={240} defaultValue={values?.grace_minutes ?? 10} />
        </Field>
        <Field label="Toleransi pulang awal (menit)" htmlFor={`sl-${k}`} error={fe.earlyLeaveGraceMinutes}>
          <Input id={`sl-${k}`} name="earlyLeaveGraceMinutes" type="number" min={0} max={240} defaultValue={values?.early_leave_grace_minutes ?? 0} />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Hari kerja</legend>
        <div className="flex flex-wrap gap-3">
          {DAYS.map(([d, label]) => (
            <Checkbox key={d} name="workingDays" value={String(d)} label={label} defaultChecked={(values?.working_days ?? [1, 2, 3, 4, 5]).includes(d)} />
          ))}
        </div>
        {fe.workingDays && <p className="mt-1 text-xs text-danger">{fe.workingDays}</p>}
      </fieldset>
      <div className="flex flex-wrap items-center gap-4">
        <Checkbox name="overtimeEligible" label="Bisa lembur" defaultChecked={values?.overtime_eligible} />
        {values && <Checkbox name="isActive" label="Aktif" defaultChecked={values.is_active} />}
        <SubmitButton variant={values ? "outline" : "primary"} pendingText="Menyimpan…">
          {values ? "Simpan" : "Tambah shift"}
        </SubmitButton>
      </div>
    </form>
  );
}

export interface GeofenceValues {
  id: string;
  name: string;
  address: string | null;
  branch_id: string | null;
  latitude: number;
  longitude: number;
  radius_m: number;
  allowed_work_modes: WorkMode[];
  is_active: boolean;
}

export function GeofenceForm({ values, branches }: { values?: GeofenceValues; branches: { id: string; name: string }[] }) {
  const [state, action] = useForm(saveGeofence);
  const fe = state?.fieldErrors ?? {};
  const k = values?.id ?? "new";
  const [lat, setLat] = useState(values ? String(values.latitude) : "");
  const [lng, setLng] = useState(values ? String(values.longitude) : "");
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const useHere = () => {
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLat(p.coords.latitude.toFixed(6));
        setLng(p.coords.longitude.toFixed(6));
        setLocating(false);
      },
      () => {
        setGeoError("Gagal membaca lokasi. Izinkan akses lokasi atau isi manual.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  };

  return (
    <form action={action} className="space-y-4">
      {values && <input type="hidden" name="id" value={values.id} />}
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama lokasi" htmlFor={`gn-${k}`} error={fe.name}>
          <Input id={`gn-${k}`} name="name" defaultValue={values?.name} required placeholder="Kantor Pusat" />
        </Field>
        <Field label="Cabang" htmlFor={`gb-${k}`} error={fe.branchId} hint="Kosong = berlaku untuk semua karyawan">
          <Select id={`gb-${k}`} name="branchId" defaultValue={values?.branch_id ?? ""}>
            <option value="">Semua cabang</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Alamat" htmlFor={`ga-${k}`} error={fe.address} className="sm:col-span-2">
          <Input id={`ga-${k}`} name="address" defaultValue={values?.address ?? ""} />
        </Field>
        <Field label="Latitude" htmlFor={`glat-${k}`} error={fe.latitude}>
          <Input id={`glat-${k}`} name="latitude" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} required placeholder="-6.175392" />
        </Field>
        <Field label="Longitude" htmlFor={`glng-${k}`} error={fe.longitude}>
          <Input id={`glng-${k}`} name="longitude" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} required placeholder="106.827153" />
        </Field>
        <Field label="Radius (meter)" htmlFor={`gr-${k}`} error={fe.radiusM} hint="Disarankan 50–200 m">
          <Input id={`gr-${k}`} name="radiusM" type="number" min={10} max={5000} defaultValue={values?.radius_m ?? 100} />
        </Field>
        <div className="flex items-end">
          <Button variant="outline" onClick={useHere} disabled={locating} className="w-full">
            <LocateFixed className="size-4" aria-hidden />
            {locating ? "Mencari…" : "Pakai lokasi saya sekarang"}
          </Button>
        </div>
      </div>
      {geoError && <p className="text-xs text-danger">{geoError}</p>}
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Berlaku untuk mode kerja</legend>
        <div className="flex flex-wrap gap-3">
          {WORK_MODES.map((m) => (
            <Checkbox key={m} name="allowedWorkModes" value={m} label={WORK_MODE_LABELS[m]} defaultChecked={(values?.allowed_work_modes ?? ["wfo"]).includes(m)} />
          ))}
        </div>
        {fe.allowedWorkModes && <p className="mt-1 text-xs text-danger">{fe.allowedWorkModes}</p>}
      </fieldset>
      <div className="flex items-center gap-4">
        {values && <Checkbox name="isActive" label="Aktif" defaultChecked={values.is_active} />}
        <SubmitButton variant={values ? "outline" : "primary"} pendingText="Menyimpan…">
          {values ? "Simpan" : "Tambah lokasi"}
        </SubmitButton>
      </div>
    </form>
  );
}
