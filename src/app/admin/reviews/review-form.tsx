"use client";
import { useActionState } from "react";
import { reviewEvent } from "@/features/reviews/actions";
import { Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";

export function ReviewForm({ eventId }: { eventId: string }) {
  const [state, action] = useActionState(reviewEvent, null);
  if (state?.ok) return <div className="mt-4"><FormMessage state={state} /></div>;
  return (
    <form action={action} className="mt-4 space-y-2">
      <input type="hidden" name="eventId" value={eventId} />
      <FormMessage state={state} />
      <Textarea name="note" placeholder="Catatan (wajib jika ditolak)" aria-label="Catatan review" className="min-h-16" />
      <div className="flex gap-2">
        <SubmitButton name="decision" value="rejected" variant="outline" className="flex-1 text-danger">
          Tolak
        </SubmitButton>
        <SubmitButton name="decision" value="approved" className="flex-1">
          Setujui
        </SubmitButton>
      </div>
    </form>
  );
}
