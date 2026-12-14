# Absensi by PRCUISA

**Smarter Attendance. Secure Workforce.** Platform absensi & manajemen tenaga kerja (PWA) oleh PRCUISA Labs.

Stack: Next.js 16 (App Router, TypeScript) · Tailwind CSS v4 · Supabase (Postgres, Auth, RLS) · Vercel.

> Status: **Phase 1 (Foundation & MVP)** dan **Phase 2 (Identity & Fraud Prevention)** selesai. Lihat [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) untuk audit, arsitektur, ERD, rencana keamanan, roadmap, dan estimasi biaya.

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

## Fitur Phase 2 — Identity & Fraud Prevention

| Area | Yang sudah jalan |
|---|---|
| Face enrollment | Persetujuan (UU PDP, berversi, bisa ditarik) → liveness → pendaftaran wajah di koleksi privat per organisasi. Opsional persetujuan HR dengan foto acuan yang dihapus ≤ 7 hari |
| Face verification | Liveness + pencocokan wajah oleh **penyedia** (AWS Rekognition Face Liveness) di server. Hasilnya sekali pakai, berlaku 5 menit, terikat ke karyawan |
| Liveness | Tantangan gerak + kilatan cahaya acak dari penyedia (anti foto, layar, video ulang). Browser hanya mengirim video; server mengambil keputusan dari API penyedia |
| Provider | Interface `BiometricProvider` (`src/lib/biometrics`). Tanpa konfigurasi, verifikasi wajah tampil **"belum tersedia"**, tidak pernah dipalsukan |
| Device registration | Kunci ECDSA P-256 **non-extractable** di browser; setiap absen ditandatangani dan diverifikasi server. Perangkat baru → persetujuan HR; satu perangkat dipakai banyak karyawan → ditandai |
| Risk engine | Sinyal baru: perangkat baru/dicabut/dipakai bersama, tanda tangan palsu, wajah wajib tapi tidak ada, gagal wajah berulang, lokasi IP jauh dari GPS (sinyal lemah), pola flag berulang. **Risiko sedang → minta verifikasi wajah** (step-up) sebelum diterima |
| Review anomali | Bukti wajah (kemiripan) dan perangkat di setiap kartu review; halaman **Wajah & perangkat** untuk antrean persetujuan, cabut, dan jalur absen tanpa wajah |
| Kebijakan | Per organisasi: wajah (off / step-up / wajib), ambang kemiripan & liveness, persetujuan pendaftaran, mode perangkat (catat / tandai / ketat), batas perangkat |

Belum (fase berikutnya): cuti/izin/lembur/koreksi (Phase 3), laporan lanjutan & notifikasi (Phase 4), billing (Phase 5).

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

| `BIOMETRIC_PROVIDER` | Phase 2 | Tidak | server saja | `aws-rekognition`. Kosongkan untuk mematikan verifikasi wajah |
| `BIOMETRIC_AWS_REGION` | Phase 2 | Tidak | server saja | Region yang mendukung Face Liveness, mis. `ap-northeast-1` |
| `BIOMETRIC_AWS_ACCESS_KEY_ID` | Phase 2 | **YA** | server saja | IAM user khusus (lihat di bawah) |
| `BIOMETRIC_AWS_SECRET_ACCESS_KEY` | Phase 2 | **YA** | server saja | IAM user khusus |
| `BIOMETRIC_COLLECTION_PREFIX` | Tidak | Tidak | server saja | Default `absensi`. Pakai nilai berbeda untuk Preview/staging |

\* Anon key memang publik; keamanannya datang dari RLS di setiap tabel.
Nama `AWS_*` dicadangkan Vercel, jadi kredensial AWS memakai awalan `BIOMETRIC_`.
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

### Verifikasi wajah (AWS Rekognition)

1. Di AWS IAM buat user khusus (tanpa akses console), lalu lampirkan policy ini:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": [
           "rekognition:CreateFaceLivenessSession",
           "rekognition:GetFaceLivenessSessionResults",
           "rekognition:StartFaceLivenessSession",
           "rekognition:CreateCollection",
           "rekognition:IndexFaces",
           "rekognition:SearchFacesByImage",
           "rekognition:DeleteFaces"
         ],
         "Resource": "*"
       },
       { "Effect": "Allow", "Action": "sts:GetFederationToken", "Resource": "*" }
     ]
   }
   ```
2. Buat access key untuk user itu, lalu isi `BIOMETRIC_*` di Vercel (Production + Preview) dan redeploy.
3. Browser **tidak pernah** menerima key ini. Server memberi kredensial sementara 15 menit (`GetFederationToken`) yang hanya boleh `rekognition:StartFaceLivenessSession`.
4. Di konsol HR → **Pengaturan → Kebijakan absen**, pilih mode verifikasi wajah. Opsi wajah terkunci selama penyedia belum dikonfigurasi.
5. Biaya kira-kira: liveness ≈ US$0,015 per pemeriksaan, pencarian wajah ≈ US$0,001 per gambar, penyimpanan vektor wajah sangat kecil. Mode **step-up** hanya memanggil liveness saat risiko sedang, jadi jauh lebih hemat daripada **wajib**.

### GitHub

Secret **tidak** disimpan di repo (`.env*` di-ignore kecuali `.env.example`).
CI (`.github/workflows/ci.yml`) menjalankan typecheck, lint, unit test, build dan test database **tanpa secret apa pun**.
Kalau nanti ingin CI menjalankan `supabase db push` otomatis, tambahkan di *Settings → Secrets and variables → Actions*:
`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID`.

## Testing

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm test            # unit test: geofence, risk engine, identitas (wajah/perangkat), tanda tangan perangkat, provider AWS (mock), shift, RBAC, CSV
npm run test:db     # migrasi + RLS + isolasi tenant + state machine absen + immutability + audit + wajah/perangkat
npm run build
```

`test:db` menyalakan Postgres sementara (butuh binary server PostgreSQL), memasang stub minimal Supabase (`auth.uid()`, role `anon`/`authenticated`/`service_role`), menjalankan semua migrasi, ~70 skenario keamanan, lalu memvalidasi seed.

## Struktur proyek

```
src/
  app/                    # routes (App Router)
    (auth)/               # login, signup, forgot/reset password
    app/                  # aplikasi karyawan (mobile-first, bottom nav)
    admin/                # konsol HR (sidebar)
    api/attendance/       # endpoint absen (dipakai online & sinkron offline)
    api/biometrics/       # sesi liveness, enroll, verify (keputusan di server)
    auth/                 # callback/confirm email
    offline/              # fallback offline PWA
  features/               # logika per fitur (actions, queries, komponen)
  lib/
    domain/               # logika murni + test: geo, risk, identity, schedule, rbac
    biometrics/           # BiometricProvider + implementasi AWS Rekognition
    devices/              # verifikasi tanda tangan perangkat (ECDSA P-256)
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
- Tidak ada foto atau template wajah di database. Penyedia menyimpan vektor wajah di koleksi privat per organisasi; kita hanya menyimpan ID-nya. Hasil verifikasi wajah sekali pakai dan dikunci di `record_attendance_event()`.
- Kunci perangkat bukan atestasi hardware: menghapus data situs membuat kunci baru, yang lalu butuh persetujuan HR.

Detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
