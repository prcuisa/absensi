import { AlertCircle, CheckCircle2 } from "lucide-react";
import type { ActionState } from "@/lib/actions";

export function FormMessage({ state }: { state: ActionState | null | undefined }) {
  if (!state || (!state.error && !state.message)) return null;
  const ok = !state.error;
  return (
    <div
      role={ok ? "status" : "alert"}
      className={
        ok
          ? "flex items-start gap-2 rounded-[10px] bg-success-soft px-3 py-2 text-sm text-success"
          : "flex items-start gap-2 rounded-[10px] bg-danger-soft px-3 py-2 text-sm text-danger"
      }
    >
      {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <AlertCircle className="mt-0.5 size-4 shrink-0" />}
      <span>{state.error ?? state.message}</span>
    </div>
  );
}
