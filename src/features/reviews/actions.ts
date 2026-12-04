"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/context";
import { messageForDbError } from "@/lib/domain/errors";
import { formToObject, invalid, type ActionState } from "@/lib/actions";

const schema = z.object({
  eventId: z.uuid(),
  decision: z.enum(["approved", "rejected"]),
  note: z.string().max(1000).optional(),
});

export async function reviewEvent(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  await requirePermission("attendance.review");
  const parsed = schema.safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  // Authorization (permission + team scope + no self-review) is enforced in the database function.
  const { error } = await supabase.rpc("review_attendance_event", {
    p_event_id: parsed.data.eventId,
    p_decision: parsed.data.decision,
    p_note: parsed.data.note ?? null,
  });
  if (error) return { error: messageForDbError(error.message) };
  revalidatePath("/admin", "layout");
  return { ok: true, message: parsed.data.decision === "approved" ? "Absen disetujui." : "Absen ditolak." };
}
