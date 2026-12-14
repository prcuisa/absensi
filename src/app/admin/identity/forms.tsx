"use client";
import { useActionState, useState } from "react";
import { decideEnrollment, setBiometricExemption, setDeviceStatus } from "@/features/biometrics/actions";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";
import { Input } from "@/components/ui/field";

export function EnrollmentDecision({ enrollmentId }: { enrollmentId: string }) {
  const [state, action] = useActionState(decideEnrollment, null);
  const [rejecting, setRejecting] = useState(false);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="enrollmentId" value={enrollmentId} />
      <FormMessage state={state} />
      {rejecting && <Input name="note" placeholder="Alasan penolakan (dilihat karyawan)" required minLength={3} maxLength={500} aria-label="Alasan penolakan" />}
      <div className="flex gap-2">
        {rejecting ? (
          <>
            <SubmitButton name="decision" value="rejected" variant="danger" size="sm" pendingText="Menolak…">
              Tolak
            </SubmitButton>
            <button type="button" className="text-sm text-muted-foreground" onClick={() => setRejecting(false)}>
              Batal
            </button>
          </>
        ) : (
          <>
            <SubmitButton name="decision" value="active" size="sm" pendingText="Menyetujui…">
              Setujui wajah
            </SubmitButton>
            <button type="button" className="h-8 rounded-[10px] px-3 text-sm text-muted-foreground hover:bg-surface-muted" onClick={() => setRejecting(true)}>
              Tolak…
            </button>
          </>
        )}
      </div>
    </form>
  );
}

export function RevokeEnrollment({ enrollmentId }: { enrollmentId: string }) {
  const [state, action] = useActionState(decideEnrollment, null);
  if (state?.ok) return <span className="text-xs text-muted-foreground">Dicabut</span>;
  return (
    <form action={action}>
      <input type="hidden" name="enrollmentId" value={enrollmentId} />
      <input type="hidden" name="decision" value="revoked" />
      <SubmitButton variant="ghost" size="sm" pendingText="…">
        Cabut wajah
      </SubmitButton>
      {state?.error && <p className="text-xs text-danger">{state.error}</p>}
    </form>
  );
}

export function DeviceDecision({ deviceId, canApprove }: { deviceId: string; canApprove: boolean }) {
  const [state, action] = useActionState(setDeviceStatus, null);
  if (state?.ok) return <span className="text-xs text-muted-foreground">{state.message}</span>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-1">
      <input type="hidden" name="deviceId" value={deviceId} />
      {canApprove && (
        <SubmitButton name="status" value="approved" size="sm" pendingText="…">
          Setujui
        </SubmitButton>
      )}
      <SubmitButton name="status" value="revoked" variant="ghost" size="sm" pendingText="…">
        Cabut
      </SubmitButton>
      {state?.error && <p className="w-full text-xs text-danger">{state.error}</p>}
    </form>
  );
}

export function ExemptionToggle({ employeeId, exempt }: { employeeId: string; exempt: boolean }) {
  const [state, action] = useActionState(setBiometricExemption, null);
  const [open, setOpen] = useState(false);
  if (state?.ok) return <span className="text-xs text-muted-foreground">{state.message}</span>;
  if (exempt) {
    return (
      <form action={action}>
        <input type="hidden" name="employeeId" value={employeeId} />
        <input type="hidden" name="exempt" value="false" />
        <SubmitButton variant="ghost" size="sm" pendingText="…">
          Wajibkan wajah lagi
        </SubmitButton>
      </form>
    );
  }
  if (!open) {
    return (
      <button type="button" className="h-8 rounded-[10px] px-3 text-sm text-muted-foreground hover:bg-surface-muted" onClick={() => setOpen(true)}>
        Absen tanpa wajah…
      </button>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="employeeId" value={employeeId} />
      <input type="hidden" name="exempt" value="true" />
      <Input name="reason" placeholder="Alasan (mis. kondisi medis)" required minLength={3} maxLength={300} className="h-8 w-56" aria-label="Alasan" />
      <SubmitButton size="sm" pendingText="…">
        Simpan
      </SubmitButton>
      {state?.error && <p className="w-full text-xs text-danger">{state.error}</p>}
    </form>
  );
}
