/** Maps database error codes (raised as `ATT_*`) to user-facing messages (Bahasa Indonesia). */
export const ATTENDANCE_ERROR_MESSAGES: Record<string, string> = {
  ATT_NOT_AUTHENTICATED: "Sesi kamu sudah berakhir. Silakan masuk lagi.",
  ATT_EMAIL_NOT_CONFIRMED: "Konfirmasi email kamu dulu sebelum membuat organisasi.",
  ATT_INVALID_TIMEZONE: "Zona waktu tidak valid.",
  ATT_RATE_LIMITED: "Terlalu cepat. Tunggu sebentar lalu coba lagi.",
  ATT_INVALID_PAYLOAD: "Data absen tidak lengkap.",
  ATT_EMPLOYEE_INACTIVE: "Akun karyawan kamu tidak aktif. Hubungi HR.",
  ATT_ALREADY_CHECKED_IN: "Kamu sudah check-in. Lakukan check-out dulu.",
  ATT_ALREADY_ATTENDED_TODAY: "Kamu sudah absen untuk hari kerja ini.",
  ATT_NOT_CHECKED_IN: "Kamu belum check-in.",
  ATT_BREAK_ALREADY_STARTED: "Istirahat sudah dimulai.",
  ATT_NO_ACTIVE_BREAK: "Tidak ada istirahat yang sedang berjalan.",
  ATT_INVALID_DECISION: "Keputusan review tidak valid.",
  ATT_NOTE_REQUIRED: "Tulis alasan penolakan (min. 3 karakter).",
  ATT_NOT_FOUND: "Data tidak ditemukan.",
  ATT_FORBIDDEN: "Kamu tidak punya akses untuk tindakan ini.",
  ATT_ALREADY_REVIEWED: "Data ini sudah direview.",
  ATT_FACE_VERIFICATION_INVALID: "Verifikasi wajah sudah kedaluwarsa atau sudah dipakai. Ulangi verifikasi wajah.",
  BIO_NOT_AUTHENTICATED: "Sesi kamu sudah berakhir. Silakan masuk lagi.",
  BIO_INVALID_DECISION: "Keputusan tidak valid.",
  BIO_NOT_FOUND: "Data wajah tidak ditemukan.",
  BIO_FORBIDDEN: "Kamu tidak punya akses untuk tindakan ini.",
  BIO_SELF_REVIEW: "Kamu tidak bisa menyetujui data wajahmu sendiri.",
  BIO_ALREADY_DECIDED: "Pendaftaran wajah ini sudah diputuskan.",
  BIO_NOTE_REQUIRED: "Tulis alasannya (min. 3 karakter).",
  BIO_EMPLOYEE_NOT_FOUND: "Data karyawan tidak ditemukan.",
  DEV_NOT_AUTHENTICATED: "Sesi kamu sudah berakhir. Silakan masuk lagi.",
  DEV_INVALID_STATUS: "Status perangkat tidak valid.",
  DEV_NOT_FOUND: "Perangkat tidak ditemukan.",
  DEV_FORBIDDEN: "Kamu tidak punya akses untuk tindakan ini.",
  DEV_SELF_APPROVAL: "Kamu tidak bisa menyetujui perangkatmu sendiri.",
  DEV_REVOKED: "Perangkat yang sudah dicabut tidak bisa diaktifkan lagi. Daftarkan ulang dari perangkatnya.",
};

export function messageForDbError(raw: string | undefined | null, fallback = "Terjadi kesalahan. Coba lagi."): string {
  if (!raw) return fallback;
  const code = /(?:ATT|BIO|DEV)_[A-Z_]+/.exec(raw)?.[0];
  if (code && ATTENDANCE_ERROR_MESSAGES[code]) return ATTENDANCE_ERROR_MESSAGES[code];
  if (/duplicate key/i.test(raw)) return "Data dengan nilai yang sama sudah ada.";
  if (/row-level security|permission denied|insufficient_privilege/i.test(raw)) return "Kamu tidak punya akses untuk tindakan ini.";
  if (/Only an owner|own role|at least one active owner/i.test(raw)) return raw;
  return fallback;
}
