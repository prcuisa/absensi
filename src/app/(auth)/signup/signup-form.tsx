"use client";
import { useActionState } from "react";
import { signUp } from "@/features/auth/actions";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";

export function SignupForm() {
  const [state, action] = useActionState(signUp, null);
  if (state?.ok) {
    return (
      <div className="mt-6">
        <FormMessage state={state} />
      </div>
    );
  }
  return (
    <form action={action} className="mt-6 space-y-4" noValidate>
      <FormMessage state={state?.fieldErrors ? null : state} />
      <Field label="Nama lengkap" htmlFor="fullName" error={state?.fieldErrors?.fullName}>
        <Input id="fullName" name="fullName" autoComplete="name" required />
      </Field>
      <Field label="Email kerja" htmlFor="email" error={state?.fieldErrors?.email}>
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required />
      </Field>
      <Field label="Kata sandi" htmlFor="password" hint="Min. 8 karakter, ada huruf dan angka." error={state?.fieldErrors?.password}>
        <Input id="password" name="password" type="password" autoComplete="new-password" required />
      </Field>
      <p className="text-xs text-muted-foreground">
        Dengan mendaftar kamu menyetujui pemrosesan data pribadi (termasuk lokasi saat absen) sesuai UU No. 27 Tahun 2022
        tentang Pelindungan Data Pribadi, untuk keperluan administrasi kehadiran.
      </p>
      <SubmitButton className="w-full" size="lg" pendingText="Mendaftarkan…">
        Daftar
      </SubmitButton>
    </form>
  );
}
