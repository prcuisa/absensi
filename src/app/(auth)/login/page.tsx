import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  const linkError = sp.error === "link";
  const recoveryDeviceError = sp.error === "recovery_device";
  const confirmed = sp.confirmed === "1";
  return (
    <>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Masuk</h1>
      <p className="mt-1 text-sm text-muted-foreground">Gunakan email kerja kamu.</p>
      {linkError && (
        <p role="alert" className="mt-4 rounded-[10px] bg-danger-soft px-3 py-2 text-sm text-danger">
          Link tidak valid atau sudah kedaluwarsa. Silakan minta link baru.
        </p>
      )}
      {recoveryDeviceError && (
        <p role="alert" className="mt-4 rounded-[10px] bg-danger-soft px-3 py-2 text-sm text-danger">
          Link reset kata sandi harus dibuka di browser yang sama dengan tempat kamu memintanya. Silakan minta link
          baru dari perangkat ini.
        </p>
      )}
      {confirmed && (
        <p role="status" className="mt-4 rounded-[10px] bg-success-soft px-3 py-2 text-sm text-success">
          Email kamu sudah terkonfirmasi. Silakan masuk dengan email dan kata sandi kamu.
        </p>
      )}
      <LoginForm next={next} />
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Belum punya akun?{" "}
        <Link href="/signup" className="font-medium text-primary hover:underline">
          Daftar
        </Link>
      </p>
    </>
  );
}
