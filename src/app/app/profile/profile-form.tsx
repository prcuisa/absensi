"use client";
import { useActionState } from "react";
import { updateProfile } from "@/features/profile/actions";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";

export function ProfileForm({ fullName, phone }: { fullName: string; phone: string }) {
  const [state, action] = useActionState(updateProfile, null);
  return (
    <form action={action} className="space-y-4 px-5 py-4">
      <FormMessage state={state?.fieldErrors ? null : state} />
      <Field label="Nama" htmlFor="fullName" error={state?.fieldErrors?.fullName}>
        <Input id="fullName" name="fullName" defaultValue={fullName} autoComplete="name" />
      </Field>
      <Field label="No. HP" htmlFor="phone" error={state?.fieldErrors?.phone}>
        <Input id="phone" name="phone" defaultValue={phone} type="tel" autoComplete="tel" />
      </Field>
      <SubmitButton variant="outline" pendingText="Menyimpan…">
        Simpan
      </SubmitButton>
    </form>
  );
}
