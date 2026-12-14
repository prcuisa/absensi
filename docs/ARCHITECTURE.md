# Absensi by PRCUISA: architecture & delivery plan

This document covers items A–H requested in PRD §26: audit, architecture, ERD, migration plan, routes, security, milestones, external services and costs.

---

## A. Repository audit (start of Phase 1)

- `prcuisa/absensi` was **empty** (no commits). There was no existing functionality to preserve.
- The Vercel team `prcuisa's projects` had no `absensi` project yet.
- The Supabase organization has one active project (`supabase-blue-fountain`), which **holds another product's data** (Buku Kas). Absensi must **not** share that database. It needs its own Supabase project (and ideally a separate staging project).

### Gaps and risks in the PRD

| # | Gap / risk | Decision |
|---|---|---|
| 1 | Browser PWAs cannot read Android mock-location flags or Play Integrity | Multi-signal risk score plus HR review. Never claim "Fake GPS proof". A native wrapper (Capacitor / TWA + Play Integrity) is a Phase 2+ option |
| 2 | Browser-only liveness is spoofable | Phase 2 uses a provider interface (`BiometricProvider`) and server-side verification by a vendor (AWS Rekognition Face Liveness / FaceTec / iProov) |
| 3 | Biometric data = sensitive personal data under UU PDP 27/2022 | Explicit consent, templates only (no raw images retained), purpose limitation, a non-biometric fallback |
| 4 | "Offline attendance" conflicts with "server time is authoritative" | The official time is when the server receives the event. The client time is stored only as a claim. Delayed submissions → `pending_review` |
| 5 | Employee onboarding without an email provider | Email-match linking: HR adds an employee with an email. When a user with that email **confirms** it, the account is linked and membership granted. No invitation emails required |
| 6 | Supabase default SMTP is rate-limited (a few emails per hour) | Configure custom SMTP (Resend / SES / Postmark) before go-live |
| 7 | Holiday data must not be hardcoded | Phase 3: `company_holidays` with import, not code |
| 8 | Cross-tenant references via foreign keys | Composite FKs `(organization_id, id)` everywhere, so a row can only reference rows of the same tenant |
| 9 | Cache leakage of tenant data | `cacheComponents` disabled; every authenticated page renders per request. The service worker never caches HTML or API responses |

---

## B. Architecture

```
Browser / installed PWA
  ├─ Server Components (pages)  ──►  Supabase (user JWT)  ──►  Postgres + RLS
  ├─ Server Actions (forms)     ──►  Supabase (user JWT)  ──►  Postgres + RLS
  └─ POST /api/attendance       ──►  getUser() ─► geofence + risk engine (TS)
                                       └─► service role ─► record_attendance_event()  (SECURITY DEFINER)
                                                              official now(), idempotency, state machine
proxy.ts: refreshes the Supabase session cookie and redirects unauthenticated users
public/sw.js: static asset cache + offline fallback (no HTML / API caching)
IndexedDB queue: offline attendance (PENDING SYNC) → replayed to /api/attendance
```

**Layering**

| Layer | Location | Rule |
|---|---|---|
| Domain (pure, tested) | `src/lib/domain/*` | No I/O. Geo, risk, schedule, RBAC mirror |
| Data access | `src/features/*/queries.ts` | Uses the user-scoped client, so RLS applies |
| Mutations | `src/features/*/actions.ts` (Server Actions) | Zod validation → user client → DB enforces permission |
| Privileged path | `src/features/attendance/service.ts`, `src/lib/audit/security.ts` | Only place the service role is used, after `getUser()` |
| Database | `supabase/migrations` | Source of truth for authorization (RLS + definer functions) |

Why attendance is not a plain RLS insert: the browser must not choose its timestamp, geofence verdict or risk score. The server computes them, and the database function owns the official time and the state machine.

---

## C. ERD (Phase 1)

```mermaid
erDiagram
  auth_users ||--|| profiles : has
  auth_users ||--o{ organization_members : "member of"
  organizations ||--o{ organization_members : has
  organizations ||--o{ role_permissions : "overrides"
  permissions ||--o{ role_permissions : grants
  organizations ||--o{ branches : has
  organizations ||--o{ departments : has
  departments ||--o{ teams : has
  organizations ||--o{ shifts : defines
  organizations ||--|| attendance_policies : configures
  organizations ||--o{ geofences : defines
  branches ||--o{ geofences : "scoped to"
  organizations ||--o{ employees : employs
  auth_users |o--o{ employees : "linked (confirmed email)"
  employees }o--o| branches : "works at"
  employees }o--o| departments : "belongs to"
  employees }o--o| shifts : "assigned"
  employees }o--o| employees : "supervised by"
  employees ||--o{ attendance_sessions : "one per work_date"
  attendance_sessions ||--o{ attendance_events : contains
  employees ||--o{ attendance_events : records
  geofences |o--o{ attendance_events : "nearest"
  attendance_events ||--|| attendance_risk_assessments : "scored by"
  organizations ||--o{ audit_logs : "append-only"
  organizations ||--o{ security_events : "append-only"
```

Key constraints:
- `attendance_sessions (employee_id, work_date)` is unique: one working day per employee.
- `attendance_events (employee_id, client_event_id)` is unique: idempotent offline replay.
- `attendance_events`, `audit_logs`, `security_events`: UPDATE/DELETE are blocked by trigger and revoked from every role.
- `employees.user_id` cannot be written by users (column grants). It is set only by the linking trigger.

---

## D. Migration plan

| File | Contents |
|---|---|
| `…01_foundation.sql` | pgcrypto, private `app` schema, enums, `set_updated_at`, `prevent_mutation` |
| `…02_tenancy_rbac.sql` | profiles, organizations, organization_members, permissions catalogue + default role map, branches, departments, teams |
| `…03_workforce.sql` | shifts (overnight-aware), employees |
| `…04_attendance.sql` | attendance_policies, geofences, attendance_sessions, attendance_events, attendance_risk_assessments |
| `…05_audit.sql` | audit_logs, security_events, generic audit trigger on every business table |
| `…06_functions.sql` | authorization helpers, account↔employee linking, role-change guard, `create_organization`, `record_attendance_event`, `review_attendance_event`, `log_security_event` |
| `…07_rls.sql` | revoke-all baseline, RLS + explicit policies + column-level grants |
| `…08_fk_indexes.sql` | covering indexes for composite foreign keys (Supabase advisor) |
| `…09_identity.sql` | Phase 2: `employee_devices`, `biometric_consents`, `biometric_enrollments`, `liveness_sessions`, `biometric_verification_logs`; policy switches; `biometrics.manage` / `devices.manage`; RPCs `register_biometric_enrollment`, `decide_biometric_enrollment`, `set_biometric_exemption`, `set_device_status`; `record_attendance_event` v2 (single-use face check + device); private `biometric-review` bucket |

Future phases add new migrations only (never edit applied ones):
Phase 3 `leave_*`, `permission_*`, `overtime_*`, `attendance_corrections`, `company_holidays`, `employee_shifts`; Phase 4 `notifications`, `notification_preferences`; Phase 5 `subscription_plans`, `organization_subscriptions`, `billing_events`, `system_settings`.

Apply: `supabase db push` (linked project) or the Supabase MCP `apply_migration`. Verify: `npm run test:db` plus Supabase **Advisors** (security + performance).

---

## E. Routes

| Route | Who | Purpose |
|---|---|---|
| `/` | public | Landing |
| `/login` `/signup` `/forgot-password` `/reset-password` | public | Auth |
| `/auth/callback` `/auth/confirm` | public | PKCE / token-hash verification |
| `/onboarding` | signed-in, no org | Create organization / wait for HR |
| `/app` | member | Home: clock, attendance panel, monthly summary |
| `/app/attendance` | member | Attendance + today's event timeline + work locations |
| `/app/history` | member | Monthly history |
| `/app/requests` | member | Placeholder for Phase 3 (honest empty state) |
| `/app/profile` | member | Profile, org switch, theme, install, sign out |
| `/admin` | admin roles | Daily overview, branch comparison, absent list |
| `/admin/attendance` (+`/export`) | `attendance.read_*` | Daily attendance, filters, CSV export (`reports.export`) |
| `/admin/reviews` | `attendance.review` | Risk review queue |
| `/admin/employees` (`/new`, `/[id]`, `/import`) | `employees.*` | Directory, create/edit, access & role, CSV import |
| `/admin/branches` `/departments` `/shifts` `/locations` | `*.manage` | Org structure, shifts, geofences |
| `/admin/audit` | `audit.read` | Data-change & security logs |
| `/admin/settings` | `org.manage` / `policies.manage` | Org profile, attendance & fraud policy |
| `POST /api/attendance` | member | Online & offline-sync attendance submission |
| `/offline` | public, static | PWA offline fallback with offline capture |

---

## F. Security implementation

| Control | Implementation |
|---|---|
| Tenant isolation | RLS on every table; `app.is_member()`; composite FKs; tested in `supabase/tests` |
| Resource-level authz | `app.can_view_employee / can_view_attendance / can_review_attendance` (self / team / all), not just role checks |
| Configurable permissions | `role_permissions` with platform defaults + per-org overrides |
| Privilege escalation | Column grants (no `user_id`, `is_platform_admin`, `organization_id` writes); guard trigger: only owners grant owner, no self role change, keep ≥ 1 owner |
| Server-authoritative time | `occurred_at default now()` inside `record_attendance_event`; client time stored as evidence |
| Duplicate / replay | unique `(employee_id, work_date)` & `(employee_id, client_event_id)`; per-employee row lock; min seconds between events |
| Immutability | `prevent_mutation` triggers + `revoke update, delete` (incl. service role) |
| Audit | Generic trigger on business tables (actor = `auth.uid()`), security events for login, failed login, password reset, high-risk attendance |
| Secrets | Service role only in `server-only` modules; `.env*` ignored; CI needs no secrets |
| CSRF | Server Actions (Next origin check); `/api/attendance` rejects foreign `Origin` |
| XSS / injection | React escaping; Zod validation; PostgREST parameterization; CSV formula-injection neutralized |
| Headers | HSTS, nosniff, frame-deny, referrer policy, Permissions-Policy (camera/geolocation self only) |
| Rate limiting | Supabase Auth limits; DB-level min interval per employee; org creation limit (3/day/user) |
| Account recovery | Email reset flow; account enumeration avoided in sign-up & reset |
| Privacy (UU PDP) | Location captured only on explicit action; visible to self, direct manager and HR only; consent notice at sign-up; no biometric data in Phase 1 |

**To do before production**: custom SMTP, Supabase leaked-password protection + MFA for admins, backups/PITR on a paid plan, a retention job for location evidence, a DPA/privacy notice page, and Supabase Advisors with zero warnings.

---

## G. Milestones

| Phase | Scope | Status |
|---|---|---|
| 1. Foundation & MVP | Auth, multi-tenant DB + RLS, RBAC, employees, GPS/geofence attendance, risk engine v1, history, HR console, audit, PWA | ✅ this release |
| 2. Identity & fraud | Face enrollment + consent, provider interface, liveness (vendor), device registration, risk engine v2 | next |
| 3. HR management | Leave, permissions, overtime, corrections (preserve originals), holidays, approval chains, rotating shifts | |
| 4. BI | Reports (Excel/PDF), analytics, notifications (email/WA via n8n), payroll prep export | |
| 5. SaaS | Plans & entitlements, billing, API, AI HR assistant (RLS-scoped) | |

Quality gates after every phase: `npm run check`, `npm run test:db`, `npm run build`, Supabase Advisors, manual RLS review.

---

## H. External services & estimated monthly cost (USD, Dec 2026 list prices; check before buying)

| Service | Purpose | Start | Scale |
|---|---|---|---|
| Vercel | Hosting, preview deploys, domain/SSL | Hobby $0 (non-commercial) → **Pro $20/user** for commercial use | Pro + usage |
| Supabase | Postgres, Auth, Storage | Free (pauses after inactivity, 2 projects) → **Pro $25/project** (daily backups, no pause) | + compute add-ons, PITR ~$100+ |
| SMTP (Resend / Postmark / SES) | Auth & notification email | Resend free 3k/month → ~$20 | SES ~$0.10/1k |
| Face liveness (Phase 2) | AWS Rekognition Face Liveness ≈ $0.015/check; FaceTec/iProov enterprise contracts | ~$15 per 1k check-ins | volume pricing |
| WhatsApp Business API (Phase 4) | Notifications | per-conversation pricing (Meta, IDR-based) | |
| n8n (Phase 4) | Automation | self-host ~$5–10 VPS, or cloud from ~$24 | |
| Domain | `absensi.prcuisa.com` | subdomain of an existing domain: $0 | |

Minimum production budget for Phase 1: **≈ $45/month** (Vercel Pro + Supabase Pro), plus SMTP.


## Phase 2 — identity flow

```
Browser                         Next.js server                         Provider (AWS)          Postgres
  | POST /api/biometrics/session  |                                         |                      |
  |------------------------------>| check consent / enrollment, rate limit  |                      |
  |                               |-- CreateFaceLivenessSession ----------->|                      |
  |                               |-- GetFederationToken (stream-only) ---->|                      |
  |                               |-- insert liveness_sessions (5 min) --------------------------->|
  |<-- sessionId + temp creds ----|                                         |                      |
  |== video stream (StartFaceLivenessSession, temp creds) ================>|                      |
  | POST /api/biometrics/verify   |                                         |                      |
  |------------------------------>| claim session (single use)              |                      |
  |                               |-- GetFaceLivenessSessionResults ------->| confidence + frame   |
  |                               |-- SearchFacesByImage (org collection) ->| similarity           |
  |                               |-- insert biometric_verification_logs (passed, expires 5 min) ->|
  |<-- verificationId ------------|                                         |                      |
  | POST /api/attendance (signed with device key, + verificationId)        |                      |
  |------------------------------>| verify ECDSA signature, device status, risk incl. identity     |
  |                               |-- record_attendance_event: locks + consumes the face check --->|
```

Decisions are made only on the server from provider APIs; the browser's claims (including "liveness passed") are never trusted.
Medium risk with an enrolled employee returns `428` and the client runs a face check before resubmitting (step-up).
