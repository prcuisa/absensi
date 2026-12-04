"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/context";
import { messageForDbError } from "@/lib/domain/errors";
import { APP_ROLES } from "@/lib/domain/types";
import { assignableRoles } from "@/lib/domain/rbac";
import { formToObject, invalid, type ActionState } from "@/lib/actions";
import { employeeSchema, parseEmployeeCsv } from "./schema";

function toRow(d: z.infer<typeof employeeSchema>) {
  return {
    employee_code: d.employeeCode,
    full_name: d.fullName,
    email: d.email,
    phone: d.phone ?? null,
    position: d.position ?? null,
    branch_id: d.branchId ?? null,
    department_id: d.departmentId ?? null,
    shift_id: d.shiftId ?? null,
    supervisor_id: d.supervisorId ?? null,
    employment_status: d.employmentStatus,
    employment_type: d.employmentType,
    join_date: d.joinDate ?? null,
    invited_role: d.invitedRole,
  };
}

export async function createEmployee(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const ctx = await requirePermission("employees.manage");
  const parsed = employeeSchema.safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  if (!assignableRoles(ctx.org.role).includes(parsed.data.invitedRole)) {
    return { error: "Kamu tidak bisa memberikan peran tersebut.", fieldErrors: { invitedRole: "Tidak diizinkan" } };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("employees")
    .insert({ organization_id: ctx.org.id, ...toRow(parsed.data) })
    .select("id")
    .single();
  if (error) {
    if (/employee_code/.test(error.message)) return { error: "ID karyawan sudah dipakai.", fieldErrors: { employeeCode: "Sudah dipakai" } };
    if (/email/.test(error.message)) return { error: "Email sudah terdaftar di organisasi ini.", fieldErrors: { email: "Sudah terdaftar" } };
    return { error: messageForDbError(error.message) };
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/employees/${data.id}?created=1`);
}

export async function updateEmployee(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const ctx = await requirePermission("employees.manage");
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "ID tidak valid." };
  const parsed = employeeSchema.safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  if (parsed.data.supervisorId === id.data) return { error: "Atasan tidak boleh diri sendiri.", fieldErrors: { supervisorId: "Tidak valid" } };

  const supabase = await createClient();
  const { data: current } = await supabase.from("employees").select("invited_role").eq("id", id.data).maybeSingle();
  if (current && current.invited_role !== parsed.data.invitedRole && !assignableRoles(ctx.org.role).includes(parsed.data.invitedRole)) {
    return { error: "Kamu tidak bisa memberikan peran tersebut.", fieldErrors: { invitedRole: "Tidak diizinkan" } };
  }

  const { error, count } = await supabase
    .from("employees")
    .update(toRow(parsed.data), { count: "exact" })
    .eq("id", id.data)
    .eq("organization_id", ctx.org.id);
  if (error) {
    if (/employee_code/.test(error.message)) return { error: "ID karyawan sudah dipakai.", fieldErrors: { employeeCode: "Sudah dipakai" } };
    if (/email/.test(error.message)) return { error: "Email sudah terdaftar di organisasi ini.", fieldErrors: { email: "Sudah terdaftar" } };
    return { error: messageForDbError(error.message) };
  }
  if (!count) return { error: "Data tidak ditemukan atau kamu tidak punya akses." };
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Data karyawan disimpan." };
}

const accessSchema = z.object({
  userId: z.uuid(),
  role: z.enum(APP_ROLES),
  status: z.enum(["active", "suspended"]),
});

export async function updateMemberAccess(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const ctx = await requirePermission("members.manage_roles");
  const parsed = accessSchema.safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  if (parsed.data.userId === ctx.userId) return { error: "Kamu tidak bisa mengubah akses diri sendiri." };

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("organization_members")
    .update({ role: parsed.data.role, status: parsed.data.status }, { count: "exact" })
    .eq("organization_id", ctx.org.id)
    .eq("user_id", parsed.data.userId);
  // The database guard enforces owner rules and "at least one owner".
  if (error) return { error: messageForDbError(error.message, error.message) };
  if (!count) return { error: "Akun belum terhubung atau kamu tidak punya akses." };
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Akses diperbarui." };
}

export async function importEmployees(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const ctx = await requirePermission("employees.manage");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Pilih file CSV." };
  if (file.size > 1024 * 1024) return { error: "Maksimal 1 MB per file." };

  const supabase = await createClient();
  const [{ data: branches }, { data: departments }, { data: shifts }] = await Promise.all([
    supabase.from("branches").select("id, name").eq("organization_id", ctx.org.id),
    supabase.from("departments").select("id, name").eq("organization_id", ctx.org.id),
    supabase.from("shifts").select("id, name").eq("organization_id", ctx.org.id),
  ]);

  const { rows, errors } = parseEmployeeCsv(await file.text(), {
    branches: branches ?? [],
    departments: departments ?? [],
    shifts: shifts ?? [],
  });
  if (errors.length) return { error: `Ada ${errors.length} baris bermasalah: ${errors.slice(0, 5).join("; ")}` };
  if (!rows.length) return { error: "File tidak berisi data." };
  if (rows.length > 1000) return { error: "Maksimal 1000 karyawan per impor." };

  const { error } = await supabase.from("employees").insert(rows.map((r) => ({ organization_id: ctx.org.id, ...toRow(r) })));
  if (error) {
    if (/duplicate key/.test(error.message)) return { error: "Ada ID karyawan atau email yang sudah terdaftar. Tidak ada data yang disimpan." };
    return { error: messageForDbError(error.message) };
  }
  revalidatePath("/admin", "layout");
  return { ok: true, message: `${rows.length} karyawan berhasil diimpor.` };
}
