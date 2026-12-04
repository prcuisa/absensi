"use client";
import { useActionState } from "react";
import { updatePassword } from "@/features/auth/actions";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";

export default function ResetPasswordPage() {
  const [state, action] = useActionState(updatePassword, null);
  return (
    <>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Kata sandi baru</h1>
      <form action={action} className="mt-6 space-y-4" noValidate>
        <FormMessage state={state?.fieldErrors ? null : state} />
        <Field label="Kata sandi baru" htmlFor="password" hint="Min. 8 karakter, ada huruf dan angka." error={state?.fieldErrors?.password}>
          <Input id="password" name="password" type="password" autoComplete="new-password" required />
        </Field>
        <Field label="Ulangi kata sandi" htmlFor="confirm" error={state?.fieldErrors?.confirm}>
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
        </Field>
        <SubmitButton className="w-full" size="lg" pendingText="Menyimpan…">
          Simpan kata sandi
        </SubmitButton>
      </form>
    </>
  );
}
