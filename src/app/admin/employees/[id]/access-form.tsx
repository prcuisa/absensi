"use client";
import { useActionState } from "react";
import { updateMemberAccess } from "@/features/employees/actions";
import { ROLE_LABELS } from "@/lib/domain/rbac";
import type { AppRole } from "@/lib/domain/types";
import { Field, Select } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";

export function AccessForm({ userId, role, status, roles }: { userId: string; role: AppRole; status: "active" | "suspended"; roles: AppRole[] }) {
  const [state, action] = useActionState(updateMemberAccess, null);
  const options = roles.includes(role) ? roles : [role, ...roles];
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="userId" value={userId} />
      <FormMessage state={state} />
      <Field label="Peran" htmlFor="role">
        <Select id="role" name="role" defaultValue={role} disabled={!roles.includes(role)}>
          {options.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </Select>
      </Field>
      {!roles.includes(role) && <input type="hidden" name="role" value={role} />}
      <Field label="Status akses" htmlFor="status" hint="Akses yang ditangguhkan langsung kehilangan akses ke data organisasi.">
        <Select id="status" name="status" defaultValue={status}>
          <option value="active">Aktif</option>
          <option value="suspended">Ditangguhkan</option>
        </Select>
      </Field>
      <SubmitButton variant="outline" pendingText="Menyimpan…">
        Simpan akses
      </SubmitButton>
    </form>
  );
}
