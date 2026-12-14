"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Loader2, ScanFace, X } from "lucide-react";
import "@aws-amplify/ui-react-liveness/styles.css";
import { Button } from "@/components/ui/button";

// The detector pulls in TensorFlow.js; load it only when a check starts.
const FaceLivenessDetectorCore = dynamic(
  () => import("@aws-amplify/ui-react-liveness").then((m) => m.FaceLivenessDetectorCore),
  { ssr: false, loading: () => <Centered text="Menyiapkan kamera…" /> },
);

export type LivenessPurpose = "enrollment" | "attendance";

type Session = {
  sessionId: string;
  region: string;
  credentials: { accessKeyId: string; secretAccessKey: string; sessionToken: string; expiration: string };
};

export type LivenessOutcome =
  | { ok: true; verificationId?: string; status?: "pending" | "active"; duplicate?: boolean }
  | { ok: false; error: string };

const DISPLAY_TEXT = {
  hintMoveFaceFrontOfCameraText: "Hadapkan wajah ke kamera",
  hintTooManyFacesText: "Pastikan hanya satu wajah di depan kamera",
  hintFaceDetectedText: "Wajah terdeteksi",
  hintCanNotIdentifyText: "Hadapkan wajah ke kamera",
  hintTooCloseText: "Mundur sedikit",
  hintTooFarText: "Dekatkan wajah",
  hintConnectingText: "Menghubungkan…",
  hintVerifyingText: "Memeriksa…",
  hintCheckCompleteText: "Selesai",
  hintIlluminationTooBrightText: "Cari tempat yang tidak terlalu terang",
  hintIlluminationTooDarkText: "Cari tempat yang lebih terang",
  hintIlluminationNormalText: "Cahaya cukup",
  hintHoldFaceForFreshnessText: "Tahan, jangan bergerak",
  hintCenterFaceText: "Posisikan wajah di tengah",
  hintCenterFaceInstructionText: "Posisikan wajah di dalam oval",
  hintFaceOffCenterText: "Wajah belum di tengah",
  hintMatchIndicatorText: "50% selesai. Dekatkan terus.",
  recordingIndicatorText: "Merekam",
  cancelLivenessCheckText: "Batal",
  goodFitCaptionText: "Pas",
  goodFitAltText: "Wajah pas di dalam oval",
  tooFarCaptionText: "Terlalu jauh",
  tooFarAltText: "Wajah terlalu jauh dari oval",
  photosensitivityWarningHeadingText: "Peringatan fotosensitif",
  photosensitivityWarningBodyText: "Pemeriksaan ini menampilkan kilatan warna. Hati-hati jika kamu sensitif terhadap cahaya berkedip.",
  photosensitivityWarningInfoText: "Sebagian kecil orang bisa mengalami kejang karena cahaya berkedip.",
  photosensitivityWarningLabelText: "Info fotosensitif",
  startScreenBeginCheckText: "Mulai pemeriksaan",
  waitingCameraPermissionText: "Menunggu izin kamera…",
  cameraNotFoundHeadingText: "Kamera tidak bisa dipakai",
  cameraNotFoundMessageText: "Izinkan akses kamera di browser, lalu coba lagi.",
  retryCameraPermissionsText: "Coba lagi",
  cameraMinSpecificationsHeadingText: "Kamera tidak memenuhi syarat",
  cameraMinSpecificationsMessageText: "Kamera minimal 320x240 dan 15 fps.",
  a11yVideoLabelText: "Kamera untuk pemeriksaan wajah",
  timeoutHeaderText: "Waktu habis",
  timeoutMessageText: "Wajah tidak masuk oval tepat waktu. Coba lagi dan dekatkan wajah dalam 7 detik.",
  faceDistanceHeaderText: "Gerakan terdeteksi",
  faceDistanceMessageText: "Jangan mendekat terlalu cepat.",
  multipleFacesHeaderText: "Lebih dari satu wajah",
  multipleFacesMessageText: "Pastikan hanya kamu yang ada di depan kamera.",
  clientHeaderText: "Ada masalah",
  clientMessageText: "Pemeriksaan gagal karena masalah di perangkat.",
  serverHeaderText: "Ada masalah",
  serverMessageText: "Layanan sedang bermasalah. Coba lagi.",
  landscapeHeaderText: "Mode lanskap tidak didukung",
  landscapeMessageText: "Putar HP ke posisi tegak.",
  portraitMessageText: "Pastikan HP tetap tegak selama pemeriksaan.",
  tryAgainText: "Coba lagi",
  connectionTimeoutHeaderText: "Koneksi habis waktu",
  connectionTimeoutMessageText: "Koneksi terputus. Coba lagi.",
  errorLabelText: "Galat",
};

function Centered({ text }: { text: string }) {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
      <Loader2 className="size-6 animate-spin text-primary" aria-hidden />
      {text}
    </div>
  );
}

/**
 * Runs one provider liveness check. The browser only streams video; the
 * server fetches the provider's verdict itself and decides.
 */
export function LivenessCheck({
  purpose,
  onDone,
  onCancel,
}: {
  purpose: LivenessPurpose;
  onDone: (outcome: LivenessOutcome) => void;
  onCancel: () => void;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [phase, setPhase] = useState<"starting" | "camera" | "checking" | "error">("starting");
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const start = useCallback(async () => {
    setPhase("starting");
    setError(null);
    setSession(null);
    const res = await fetch("/api/biometrics/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ purpose }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) {
      setError(body.error ?? "Tidak bisa memulai pemeriksaan wajah. Periksa koneksi internet.");
      setPhase("error");
      return;
    }
    setSession(body as Session);
    setPhase("camera");
  }, [purpose]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
  }, [start]);

  async function finish() {
    if (!session) return;
    setPhase("checking");
    const res = await fetch(purpose === "enrollment" ? "/api/biometrics/enroll" : "/api/biometrics/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: session.sessionId }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) onDone({ ok: false, error: body.error ?? "Verifikasi wajah gagal. Coba lagi." });
    else onDone({ ok: true, ...body });
  }

  return (
    <div className="relative overflow-hidden rounded-[12px] border border-border bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <p className="flex items-center gap-2 text-sm font-medium">
          <ScanFace className="size-4 text-primary" aria-hidden />
          {purpose === "enrollment" ? "Daftarkan wajah" : "Verifikasi wajah"}
        </p>
        <button type="button" onClick={onCancel} className="rounded-full p-1 text-muted-foreground hover:bg-surface-muted" aria-label="Tutup">
          <X className="size-4" />
        </button>
      </div>
      <div className="p-3">
        {phase === "starting" && <Centered text="Menyiapkan sesi aman…" />}
        {phase === "checking" && <Centered text="Server sedang memeriksa hasilnya…" />}
        {phase === "error" && (
          <div className="flex min-h-48 flex-col items-center justify-center gap-3 px-4 text-center text-sm">
            <p className="text-danger">{error}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={onCancel}>
                Tutup
              </Button>
              <Button size="sm" onClick={() => void start()}>
                Coba lagi
              </Button>
            </div>
          </div>
        )}
        {phase === "camera" && session && (
          <FaceLivenessDetectorCore
            sessionId={session.sessionId}
            region={session.region}
            disableStartScreen={false}
            displayText={DISPLAY_TEXT}
            config={{
              credentialProvider: async () => ({
                accessKeyId: session.credentials.accessKeyId,
                secretAccessKey: session.credentials.secretAccessKey,
                sessionToken: session.credentials.sessionToken,
                expiration: new Date(session.credentials.expiration),
              }),
            }}
            onAnalysisComplete={finish}
            onUserCancel={onCancel}
            onError={(e) => {
              setError(
                e.state === "CAMERA_ACCESS_ERROR"
                  ? "Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser."
                  : "Pemeriksaan wajah terputus. Coba lagi.",
              );
              setPhase("error");
            }}
          />
        )}
      </div>
    </div>
  );
}
