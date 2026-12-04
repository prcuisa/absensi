"use server";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { logSecurityEvent } from "@/lib/audit/security";
import { formToObject, invalid, type ActionState } from "@/lib/actions";

const email = z.email("Email tidak valid").max(254).transform((v) => v.toLowerCase());
const password = z
  .string()
  .min(8, "Minimal 8 karakter")
  .max(72, "Maksimal 72 karakter")
  .regex(/[A-Za-z]/, "Harus mengandung huruf")
  .regex(/\d/, "Harus mengandung angka");

/** Only allow internal relative redirects (prevents open redirect). */
function safeNext(next: string | undefined, fallback = "/app"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

const hashEmail = (e: string) => createHash("sha256").update(e).digest("hex").slice(0, 16);

export async function signIn(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ email, password: z.string().min(1, "Wajib diisi"), next: z.string().optional() })
    .safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    // Email is hashed: we want to correlate attempts without storing it in clear.
    await logSecurityEvent({
      type: "auth.login_failed",
      severity: "medium",
      details: { email_sha256: hashEmail(parsed.data.email), reason: error.code ?? error.message },
    });
    if (error.code === "email_not_confirmed") {
      return { error: "Email belum dikonfirmasi. Cek kotak masuk kamu." };
    }
    if (error.status === 429) return { error: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi." };
    return { error: "Email atau kata sandi salah." };
  }

  await logSecurityEvent({ type: "auth.login", userId: data.user.id });
  redirect(safeNext(parsed.data.next));
}

export async function signUp(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({
      fullName: z.string().min(2, "Minimal 2 karakter").max(120),
      email,
      password,
    })
    .safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${publicEnv.NEXT_PUBLIC_APP_URL}/auth/callback?next=/onboarding`,
    },
  });

  if (error) {
    if (error.status === 429) return { error: "Terlalu banyak percobaan. Coba lagi nanti." };
    if (error.code === "weak_password") return { error: "Kata sandi terlalu lemah." };
    return { error: "Pendaftaran gagal. Coba lagi." };
  }

  // When email confirmation is disabled the user is signed in immediately.
  if (data.session) redirect("/onboarding");

  // Same message whether or not the email already exists (no account enumeration).
  return {
    ok: true,
    message: "Cek email kamu untuk link konfirmasi. Setelah konfirmasi, kamu bisa langsung masuk.",
  };
}

export async function requestPasswordReset(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ email }).safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${publicEnv.NEXT_PUBLIC_APP_URL}/auth/callback?next=/reset-password`,
  });
  await logSecurityEvent({ type: "auth.password_reset_requested", details: { email_sha256: hashEmail(parsed.data.email) } });
  return { ok: true, message: "Jika email terdaftar, link reset kata sandi sudah dikirim." };
}

export async function updatePassword(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ password, confirm: z.string() })
    .refine((v) => v.password === v.confirm, { message: "Kata sandi tidak sama", path: ["confirm"] })
    .safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Link reset sudah kedaluwarsa. Minta link baru." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: error.code === "same_password" ? "Gunakan kata sandi yang berbeda." : "Gagal mengubah kata sandi." };
  await logSecurityEvent({ type: "auth.password_changed", userId: user.id });
  redirect("/app");
}

export async function signOut() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await supabase.auth.signOut();
  if (user) await logSecurityEvent({ type: "auth.logout", userId: user.id });
  redirect("/login");
}
