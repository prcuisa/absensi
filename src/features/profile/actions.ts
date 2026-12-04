"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { formToObject, invalid, type ActionState } from "@/lib/actions";

const schema = z.object({
  fullName: z.string().min(2, "Minimal 2 karakter").max(120),
  phone: z
    .string()
    .regex(/^\+?[0-9 ()-]{6,20}$/, "Nomor tidak valid")
    .optional(),
});

export async function updateProfile(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const parsed = schema.safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Sesi berakhir." };
  // RLS + column grants: users can only touch full_name / phone / avatar_url of their own profile.
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data.fullName, phone: parsed.data.phone ?? null })
    .eq("id", user.id);
  if (error) return { error: "Gagal menyimpan profil." };
  revalidatePath("/app/profile");
  return { ok: true, message: "Profil disimpan." };
}
