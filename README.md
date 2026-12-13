# Absensi by PRCUISA

**Smarter Attendance. Secure Workforce.** Platform absensi & manajemen tenaga kerja (PWA) oleh PRCUISA Labs.

Stack: Next.js 16 (App Router, TypeScript) · Tailwind CSS v4 · Supabase (Postgres, Auth, RLS) · Vercel.

> Status: **Phase 1 (Foundation & MVP)** selesai. Lihat [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) untuk audit, arsitektur, ERD, rencana keamanan, roadmap, dan estimasi biaya.

## Fitur Phase 1

| Area | Yang sudah jalan |
|---|---|
| Auth | Daftar, masuk, konfirmasi email, lupa/ubah kata sandi, log login & gagal login |
| Multi-tenant | Organisasi → cabang → departemen → karyawan. Isolasi data di database (RLS) |
| RBAC | Owner, HR Admin, Manager, Employee, Auditor. Permission bisa di-override per organisasi |
| Absensi | Check-in/out, istirahat, mode kerja (WFO/WFH/lapangan/…), **waktu resmi dari server**, anti-duplikat, idempoten |
| GPS & geofence | Banyak lokasi per organisasi/cabang, radius bisa diatur, jarak dihitung di server |
| Anti Fake GPS | Mesin skor risiko multi-sinyal → diterima / ditandai / ditolak. Antrean review HR |
| Shift | Shift tetap & malam (lintas tengah malam), toleransi telat & pulang awal, zona waktu WIB/WITA/WIT |
| HR console | Ringkasan harian, kehadiran + filter, ekspor CSV, review anomali, karyawan (+impor CSV), cabang, departemen, shift, lokasi, kebijakan, log audit |
| Audit | Log perubahan data & keamanan yang append-only. Event absen tidak bisa diubah/dihapus |
| PWA | Bisa dipasang, service worker, halaman offline, absen offline = `PENDING SYNC`, notifikasi update |

Belum (fase berikutnya): face recognition & liveness (Phase 2), cuti/izin/lembur/koreksi (Phase 3), laporan lanjutan & notifikasi (Phase 4), billing (Phase 5).

## Menjalankan secara lokal

Prasyarat: Node.js ≥ 20.9, npm. Untuk database lokal: [Supabase CLI](https://supabase.com/docs/guides/local-development) + Docker.

```bash
npm install
cp .env.example .env.local        # isi nilainya (lihat tabel env di bawah)

# Opsi A: Supabase lokal (Docker)
npx supabase start                # lalu salin URL + anon key + service_role key ke .env.local
npx supabase db reset             # jalankan migrasi + seed demo

# Opsi B: pakai project Supabase cloud
npx supabase link --project-ref <ref>
npx supabase db push              # jalankan migrasi (seed TIDAK dijalankan)

npm run dev                       # http://localhost:3000
```

Akun demo (hanya dari `supabase/seed.sql`, lokal): `owner@demo.prcuisa.test`, `hr@…`, `manager@…`, `rina@…`, `budi@…`, `sari@…`, `audit@…`. Kata sandi: `Absensi123!`. Email lokal bisa dilihat di Mailpit (`http://127.0.0.1:54324`).

> Kamera & GPS butuh **HTTPS** (atau `localhost`). Untuk tes di HP, pakai URL Preview Vercel atau tunnel HTTPS.

## Environment variables

| Variable | Wajib | Rahasia | Dipakai di | Sumber |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Tidak | browser + server | Supabase → Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | Tidak* | browser + server | Supabase → API Keys → anon / publishable |
| `NEXT_PUBLIC_APP_URL` | ✅ prod | Tidak | redirect email auth | `https://absensi.prcuisa.com` (Production). Di Preview boleh kosong: otomatis pakai `NEXT_PUBLIC_VERCEL_URL` |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | **YA** | server saja | Supabase → API Keys → service_role / secret |

\* Anon key memang publik; keamanannya datang dari RLS di setiap tabel.
`SUPABASE_SERVICE_ROLE_KEY` hanya di-import dari `src/lib/env.server.ts` (`server-only`): build gagal jika terimpor dari kode client.

### Vercel

1. Import repo `prcuisa/absensi` di Vercel (framework terdeteksi otomatis: Next.js).
2. **Settings → Environment Variables**: isi 4 variabel di atas untuk *Production* dan *Preview*.
   Disarankan Preview memakai project Supabase terpisah (staging).
3. **Settings → Domains**: tambah `absensi.prcuisa.com`, lalu buat record DNS `CNAME absensi → cname.vercel-dns.com`.
4. Di Supabase → **Authentication → URL Configuration**:
   - Site URL: `https://absensi.prcuisa.com`
   - Redirect URLs: `https://absensi.prcuisa.com/auth/callback`, `https://*-prcuisas-projects.vercel.app/**` (preview), `http://localhost:3000/auth/callback`
5. Pastikan **Confirm email** aktif (Authentication → Providers → Email). Penautan akun ↔ karyawan hanya terjadi untuk email yang sudah dikonfirmasi.
6. Link email bawaan Supabase memakai PKCE: kalau link konfirmasi dibuka di perangkat lain, email tetap terkonfirmasi dan user diarahkan ke halaman masuk. Untuk template email sendiri (`/auth/confirm?token_hash=…`) paket gratis Supabase mewajibkan custom SMTP.

### GitHub

Secret **tidak** disimpan di repo (`.env*` di-ignore kecuali `.env.example`).
CI (`.github/workflows/ci.yml`) menjalankan typecheck, lint, unit test, build dan test database **tanpa secret apa pun**.
Kalau nanti ingin CI menjalankan `supabase db push` otomatis, tambahkan di *Settings → Secrets and variables → Actions*:
`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID`.

## Testing

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm test            # unit test: geofence, risk engine, shift/telat/overnight/DST, RBAC, CSV
npm run test:db     # migrasi + RLS + isolasi tenant + state machine absen + immutability + audit
npm run build
```

`test:db` menyalakan Postgres sementara (butuh binary server PostgreSQL), memasang stub minimal Supabase (`auth.uid()`, role `anon`/`authenticated`/`service_role`), menjalankan semua migrasi, ~40 skenario keamanan, lalu memvalidasi seed.

## Struktur proyek

```
src/
  app/                    # routes (App Router)
    (auth)/               # login, signup, forgot/reset password
    app/                  # aplikasi karyawan (mobile-first, bottom nav)
    admin/                # konsol HR (sidebar)
    api/attendance/       # endpoint absen (dipakai online & sinkron offline)
    auth/                 # callback/confirm email
    offline/              # fallback offline PWA
  features/               # logika per fitur (actions, queries, komponen)
  lib/
    domain/               # logika murni + test: geo, risk, schedule, rbac
    supabase/             # client server / browser / admin(service role) / proxy
    auth/context.ts       # sesi, organisasi aktif, permission
  proxy.ts                # refresh sesi + guard route (pengganti middleware di Next 16)
supabase/
  migrations/             # skema, fungsi, RLS (urut)
  tests/                  # test SQL
  seed.sql                # data demo (LOKAL saja)
public/sw.js              # service worker
```

## Prinsip keamanan (ringkas)

- Semua tabel tenant memakai **RLS**. `anon` tidak punya akses tabel sama sekali.
- Otorisasi di-enforce di database (`app.has_permission`, `app.can_view_attendance`, …), UI hanya menyembunyikan menu.
- Absen hanya bisa ditulis lewat `record_attendance_event()` (service role) setelah server memverifikasi user, menghitung geofence & risiko. **Timestamp resmi = `now()` database.**
- `attendance_events`, `audit_logs`, `security_events` append-only (trigger + revoke), bahkan untuk service role.
- Fake GPS **tidak bisa dicegah 100%** dari browser; sistem memberi skor risiko dan mengirim kasus mencurigakan ke HR.

Detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
