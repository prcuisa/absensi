"use client";
import { useActionState, useState, useTransition } from "react";
import { CheckCircle2, Clock3, ScanFace, ShieldCheck } from "lucide-react";
import { BIOMETRIC_NOTICE } from "@/lib/domain/identity";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";
import { consentToBiometrics, withdrawFace } from "../actions";
import { LivenessCheck, type LivenessOutcome } from "./liveness-check";

export type FaceState =
  | { kind: "unavailable" }
  | { kind: "off" }
  | { kind: "exempt"; reason: string | null }
  | { kind: "none"; consented: boolean; lastRejection: string | null }
  | { kind: "pending"; enrollmentId: string; since: string }
  | { kind: "active"; enrollmentId: string; since: string };

export function FacePanel({ state, required }: { state: FaceState; required: boolean }) {
  const [step, setStep] = useState<"idle" | "consent" | "camera">("idle");
  const [outcome, setOutcome] = useState<LivenessOutcome | null>(null);
  const [consenting, startConsent] = useTransition();
  const [consentError, setConsentError] = useState<string | null>(null);
  const [withdrawState, withdrawAction] = useActionState(withdrawFace, null);

  if (state.kind === "unavailable") {
    return (
      <Note icon={<ScanFace className="size-5" />} title="Verifikasi wajah belum tersedia">
        Layanan verifikasi wajah belum diaktifkan di server aplikasi. Untuk sekarang kamu absen dengan GPS dan perangkat.
      </Note>
    );
  }
  if (state.kind === "off") {
    return (
      <Note icon={<ScanFace className="size-5" />} title="Organisasi kamu tidak memakai verifikasi wajah">
        Kamu absen dengan GPS dan perangkat terdaftar.
      </Note>
    );
  }
  if (state.kind === "exempt") {
    return (
      <Note icon={<ShieldCheck className="size-5" />} title="Kamu absen tanpa verifikasi wajah">
        HR mengaktifkan cara absen tanpa wajah untukmu{state.reason ? ` (${state.reason})` : ""}.
      </Note>
    );
  }

  const done = outcome?.ok ? outcome : null;
  const needsConsent = state.kind === "none" && !state.consented;

  async function onConsent() {
    setConsentError(null);
    startConsent(async () => {
      const res = await consentToBiometrics();
      if (res.error) setConsentError(res.error);
      else setStep("camera");
    });
  }

  if (done) {
    return (
      <Note
        icon={<CheckCircle2 className="size-5 text-success" />}
        title={done.status === "pending" ? "Wajah terkirim, menunggu persetujuan HR" : "Wajah berhasil didaftarkan"}
      >
        {done.status === "pending"
          ? done.duplicate
            ? "Wajah ini mirip dengan karyawan lain yang sudah terdaftar, jadi HR akan memeriksanya dulu."
            : "Kamu akan bisa absen dengan wajah setelah HR menyetujui."
          : "Mulai sekarang absen kamu diverifikasi dengan wajah."}
      </Note>
    );
  }

  if (step === "camera") {
    return (
      <div className="space-y-3">
        {outcome && !outcome.ok && <p className="rounded-[10px] bg-danger-soft px-3 py-2 text-sm text-danger">{outcome.error}</p>}
        <LivenessCheck
          key={outcome ? "retry" : "first"}
          purpose="enrollment"
          onCancel={() => setStep("idle")}
          onDone={(o) => {
            setOutcome(o);
            if (!o.ok) setStep("idle");
          }}
        />
      </div>
    );
  }

  if (step === "consent" || (needsConsent && step !== "idle")) {
    return (
      <div className="space-y-4">
        <div className="space-y-3 rounded-[12px] bg-surface-muted p-4">
          <p className="font-display text-base font-semibold">{BIOMETRIC_NOTICE.title}</p>
          <ul className="space-y-2 text-sm leading-relaxed">
            {BIOMETRIC_NOTICE.points.map((p) => (
              <li key={p} className="flex gap-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                {p}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{BIOMETRIC_NOTICE.legal}</p>
        </div>
        {consentError && <p className="text-sm text-danger">{consentError}</p>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={onConsent} disabled={consenting}>
            {consenting ? "Menyimpan…" : "Saya setuju, lanjut"}
          </Button>
          <Button variant="ghost" onClick={() => setStep("idle")}>
            Nanti saja
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {outcome && !outcome.ok && <p className="rounded-[10px] bg-danger-soft px-3 py-2 text-sm text-danger">{outcome.error}</p>}
      {state.kind === "active" && (
        <Note icon={<CheckCircle2 className="size-5 text-success" />} title="Wajah kamu sudah terdaftar">
          Aktif sejak {state.since}. Absen kamu diverifikasi dengan wajah.
        </Note>
      )}
      {state.kind === "pending" && (
        <Note icon={<Clock3 className="size-5 text-warning" />} title="Menunggu persetujuan HR">
          Dikirim {state.since}. Sambil menunggu, kamu {required ? "belum bisa absen dengan wajah" : "tetap absen seperti biasa"}.
        </Note>
      )}
      {state.kind === "none" && (
        <Note icon={<ScanFace className="size-5 text-primary" />} title={required ? "Daftarkan wajah untuk mulai absen" : "Daftarkan wajah kamu"}>
          {state.lastRejection
            ? `Pendaftaran sebelumnya ditolak HR: ${state.lastRejection}. Coba lagi di tempat yang terang.`
            : "Butuh sekitar 10 detik. Cari tempat terang, lepas masker dan kacamata hitam."}
        </Note>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setStep(needsConsent ? "consent" : "camera")}>
          {state.kind === "none" ? "Daftarkan wajah" : "Daftar ulang"}
        </Button>
        {(state.kind === "active" || state.kind === "pending") && (
          <form action={withdrawAction}>
            <input type="hidden" name="enrollmentId" value={state.enrollmentId} />
            <SubmitButton variant="ghost" pendingText="Menghapus…">
              Hapus data wajah
            </SubmitButton>
          </form>
        )}
      </div>
      <FormMessage state={withdrawState} />
    </div>
  );
}

function Note({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 shrink-0 text-muted-foreground">{icon}</span>
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{children}</p>
      </div>
    </div>
  );
}
