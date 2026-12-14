"use client";
import { useActionState } from "react";
import { updateMemberAccess } from "@/features/employees/actions";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/lib/domain/rbac";
import { RoleBadge } from "@/components/role/role-badge";
import type { AppRole } from "@/lib/domain/types";
import { Field, Select } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";

export function AccessForm({
  userId,
  role,
  status,
  roles,
}: {
  userId: string;
  role: AppRole;
  status: "active" | "suspended";
  roles: AppRole[];
}) {
  const [state, action] = useActionState(updateMemberAccess, null);
  const options = roles.includes(role) ? roles : [role, ...roles];
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="userId" value={userId} />
      <FormMessage state={state} />
      <fieldset disabled={!roles.includes(role)} className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Peran</legend>
        {!roles.includes(role) && <p className="text-xs text-muted-foreground">Kamu tidak bisa mengubah peran {ROLE_LABELS[role]}.</p>}
        {options.map((r) => (
          <label
            key={r}
            className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-border p-3 hover:bg-surface-muted has-checked:border-primary has-checked:bg-primary-soft/50 has-disabled:cursor-not-allowed has-disabled:opacity-70"
          >
            <input type="radio" name="role" value={r} defaultChecked={r === role} className="mt-1 accent-primary" />
            <span className="min-w-0">
              <RoleBadge role={r} size="xs" />
              <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{ROLE_DESCRIPTIONS[r]}</span>
            </span>
          </label>
        ))}
      </fieldset>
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
