"use client";
import { useActionState } from "react";
import type { ActionState } from "@/lib/actions";
import { ROLE_LABELS } from "@/lib/domain/rbac";
import type { AppRole } from "@/lib/domain/types";
import { Field, Input, Select } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPLOYMENT_STATUS_LABELS, EMPLOYMENT_TYPE_LABELS } from "../schema";

type Option = { id: string; name: string };

export interface EmployeeFormValues {
  id?: string;
  employee_code?: string;
  full_name?: string;
  email?: string;
  phone?: string | null;
  position?: string | null;
  branch_id?: string | null;
  department_id?: string | null;
  shift_id?: string | null;
  supervisor_id?: string | null;
  employment_status?: string;
  employment_type?: string;
  join_date?: string | null;
  invited_role?: string;
}

export function EmployeeForm({
  action,
  values = {},
  branches,
  departments,
  shifts,
  supervisors,
  roles,
  submitLabel,
  emailLocked,
}: {
  action: (prev: ActionState | null, fd: FormData) => Promise<ActionState>;
  values?: EmployeeFormValues;
  branches: Option[];
  departments: Option[];
  shifts: Option[];
  supervisors: Option[];
  roles: AppRole[];
  submitLabel: string;
  emailLocked?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={formAction} className="space-y-5" noValidate>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ID karyawan" htmlFor="employeeCode" error={fe.employeeCode}>
          <Input id="employeeCode" name="employeeCode" defaultValue={values.employee_code} required />
        </Field>
        <Field label="Nama lengkap" htmlFor="fullName" error={fe.fullName}>
          <Input id="fullName" name="fullName" defaultValue={values.full_name} required />
        </Field>
        <Field
          label="Email kerja"
          htmlFor="email"
          error={fe.email}
          hint={emailLocked ? "Akun sudah terhubung. Email login diubah oleh karyawan sendiri." : "Karyawan mendaftar dengan email ini untuk terhubung otomatis."}
        >
          <Input id="email" name="email" type="email" defaultValue={values.email} required readOnly={emailLocked} />
        </Field>
        <Field label="No. HP" htmlFor="phone" error={fe.phone}>
          <Input id="phone" name="phone" type="tel" defaultValue={values.phone ?? ""} />
        </Field>
        <Field label="Jabatan" htmlFor="position" error={fe.position}>
          <Input id="position" name="position" defaultValue={values.position ?? ""} />
        </Field>
        <Field label="Tanggal bergabung" htmlFor="joinDate" error={fe.joinDate}>
          <Input id="joinDate" name="joinDate" type="date" defaultValue={values.join_date ?? ""} />
        </Field>
        <Field label="Cabang" htmlFor="branchId" error={fe.branchId}>
          <Select id="branchId" name="branchId" defaultValue={values.branch_id ?? ""}>
            <option value="">—</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Departemen" htmlFor="departmentId" error={fe.departmentId}>
          <Select id="departmentId" name="departmentId" defaultValue={values.department_id ?? ""}>
            <option value="">—</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Shift" htmlFor="shiftId" error={fe.shiftId} hint="Dipakai untuk hitung telat & pulang awal.">
          <Select id="shiftId" name="shiftId" defaultValue={values.shift_id ?? ""}>
            <option value="">Tanpa shift</option>
            {shifts.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Atasan langsung" htmlFor="supervisorId" error={fe.supervisorId}>
          <Select id="supervisorId" name="supervisorId" defaultValue={values.supervisor_id ?? ""}>
            <option value="">—</option>
            {supervisors
              .filter((s) => s.id !== values.id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Status kepegawaian" htmlFor="employmentStatus" error={fe.employmentStatus}>
          <Select id="employmentStatus" name="employmentStatus" defaultValue={values.employment_status ?? "active"}>
            {Object.entries(EMPLOYMENT_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Jenis kepegawaian" htmlFor="employmentType" error={fe.employmentType}>
          <Select id="employmentType" name="employmentType" defaultValue={values.employment_type ?? "permanent"}>
            {Object.entries(EMPLOYMENT_TYPE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Peran saat akun terhubung" htmlFor="invitedRole" error={fe.invitedRole} hint="Setelah terhubung, ubah peran di bagian Akses.">
          <Select id="invitedRole" name="invitedRole" defaultValue={values.invited_role ?? "employee"}>
            {(values.invited_role && !roles.includes(values.invited_role as AppRole) ? [values.invited_role as AppRole, ...roles] : roles).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <SubmitButton pendingText="Menyimpan…">{submitLabel}</SubmitButton>
    </form>
  );
}
