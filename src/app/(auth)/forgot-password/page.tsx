"use client";
import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset } from "@/features/auth/actions";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";

export default function ForgotPasswordPage() {
  const [state, action] = useActionState(requestPasswordReset, null);
  return (
    <>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Lupa kata sandi</h1>
      <p className="mt-1 text-sm text-muted-foreground">Kami akan mengirim link untuk membuat kata sandi baru.</p>
      <form action={action} className="mt-6 space-y-4" noValidate>
        <FormMessage state={state?.fieldErrors ? null : state} />
        <Field label="Email" htmlFor="email" error={state?.fieldErrors?.email}>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <SubmitButton className="w-full" size="lg" pendingText="Mengirim…">
          Kirim link reset
        </SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm">
        <Link href="/login" className="text-primary hover:underline">
          Kembali ke halaman masuk
        </Link>
      </p>
    </>
  );
}
