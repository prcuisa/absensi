import type { Metadata } from "next";
import Link from "next/link";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Daftar" };

export default function SignupPage() {
  return (
    <>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Buat akun</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Karyawan: daftar dengan email yang didaftarkan HR, akun akan otomatis terhubung setelah email dikonfirmasi.
      </p>
      <SignupForm />
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Sudah punya akun?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Masuk
        </Link>
      </p>
    </>
  );
}
