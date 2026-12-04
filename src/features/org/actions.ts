"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { ACTIVE_ORG_COOKIE, getAuthContext, requirePermission } from "@/lib/auth/context";
import { formToObject, invalid, type ActionState } from "@/lib/actions";
import { messageForDbError } from "@/lib/domain/errors";
import { TIMEZONE_VALUES } from "./timezones";

const cookieOptions = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 };

const orgSchema = z.object({
  name: z.string().min(2, "Minimal 2 karakter").max(120),
  slug: z
    .string()
    .min(3, "Minimal 3 karakter")
    .max(48)
    .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])$/, "Huruf kecil, angka dan tanda hubung saja"),
  timezone: z.enum(TIMEZONE_VALUES),
});

export async function createOrganization(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const parsed = orgSchema.safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_organization", {
    p_name: parsed.data.name,
    p_slug: parsed.data.slug,
    p_timezone: parsed.data.timezone,
  });
  if (error) {
    if (/duplicate key/i.test(error.message)) return { error: "Slug sudah dipakai.", fieldErrors: { slug: "Slug sudah dipakai" } };
    return { error: messageForDbError(error.message) };
  }

  (await cookies()).set(ACTIVE_ORG_COOKIE, data as string, cookieOptions);
  revalidatePath("/", "layout");
  redirect("/admin?welcome=1");
}

export async function switchOrganization(formData: FormData) {
  const id = String(formData.get("organizationId") ?? "");
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  // Only switch to organizations the user actually belongs to.
  if (ctx.organizations.some((o) => o.id === id)) {
    (await cookies()).set(ACTIVE_ORG_COOKIE, id, cookieOptions);
  }
  revalidatePath("/", "layout");
  redirect(String(formData.get("redirectTo") ?? "/app").startsWith("/admin") ? "/admin" : "/app");
}

const updateOrgSchema = z.object({ name: z.string().min(2).max(120), timezone: z.enum(TIMEZONE_VALUES) });

export async function updateOrganization(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const ctx = await requirePermission("org.manage");
  const parsed = updateOrgSchema.safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.from("organizations").update(parsed.data).eq("id", ctx.org.id);
  if (error) return { error: messageForDbError(error.message) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Profil organisasi disimpan." };
}
