-- =============================================================================
-- Absensi by PRCUISA — 0009 Identity & fraud prevention (Phase 2)
-- Face enrollment + verification through a replaceable provider, device
-- registration, and the policy switches that drive them.
--
-- Privacy: no face image or face template is stored in this database. The
-- provider (e.g. AWS Rekognition) keeps the face vector in a private
-- per-organization collection; we keep only its opaque id. A reference image
-- is kept in a private bucket ONLY while an enrollment waits for HR approval.
-- =============================================================================

create type public.device_status as enum ('pending', 'approved', 'revoked');
create type public.biometric_enrollment_status as enum ('pending', 'active', 'rejected', 'revoked');
create type public.biometric_result as enum ('passed', 'failed', 'error');
create type public.biometric_purpose as enum ('enrollment', 'attendance');

-- -----------------------------------------------------------------------------
-- Permissions
-- -----------------------------------------------------------------------------
insert into public.permissions (key, description) values
  ('biometrics.manage',      'Review face enrollments and biometric exemptions'),
  ('devices.manage',         'Approve and revoke employee devices');

insert into public.role_permissions (role, permission_key) values
  ('owner', 'biometrics.manage'),
  ('owner', 'devices.manage'),
  ('hr_admin', 'biometrics.manage'),
  ('hr_admin', 'devices.manage');

-- -----------------------------------------------------------------------------
-- Policy switches
-- -----------------------------------------------------------------------------
alter table public.attendance_policies
  -- off: never ask; optional: verify when enrolled (and as step-up on medium risk);
  -- required: every attendance needs a passed face check unless the employee is exempt
  add column face_verification text not null default 'off'
    check (face_verification in ('off', 'optional', 'required')),
  add column face_match_threshold numeric(5, 2) not null default 95
    check (face_match_threshold between 80 and 99.9),
  add column liveness_threshold numeric(5, 2) not null default 85
    check (liveness_threshold between 50 and 99.9),
  add column face_enrollment_requires_approval boolean not null default true,
  -- off: ignore devices; flag: new devices need HR approval and their attendance is
  -- flagged; strict: attendance from an unapproved device is rejected
  add column device_binding text not null default 'flag'
    check (device_binding in ('off', 'flag', 'strict')),
  add column max_devices_per_employee integer not null default 2
    check (max_devices_per_employee between 1 and 5);

grant update (
  face_verification, face_match_threshold, liveness_threshold,
  face_enrollment_requires_approval, device_binding, max_devices_per_employee
) on public.attendance_policies to authenticated;

-- Non-biometric alternative (PDP law): HR may exempt an employee from face checks.
alter table public.employees
  add column biometric_exempt boolean not null default false,
  add column biometric_exempt_reason text check (char_length(biometric_exempt_reason) <= 300);

-- -----------------------------------------------------------------------------
-- Devices: a non-extractable ECDSA P-256 key generated in the browser.
-- Each attendance request is signed with it; the server verifies the signature.
-- -----------------------------------------------------------------------------
create table public.employee_devices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  -- RFC 7638 JWK thumbprint (base64url SHA-256)
  key_thumbprint text not null check (key_thumbprint ~ '^[A-Za-z0-9_-]{43}$'),
  public_key jsonb not null check (jsonb_typeof(public_key) = 'object'),
  label text check (char_length(label) <= 120),
  user_agent text check (char_length(user_agent) <= 512),
  status public.device_status not null default 'pending',
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_ip inet,
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, key_thumbprint),
  unique (organization_id, id),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);

create index employee_devices_org_thumb_idx on public.employee_devices (organization_id, key_thumbprint);
create index employee_devices_pending_idx on public.employee_devices (organization_id, created_at desc) where status = 'pending';
create index employee_devices_decided_by_idx on public.employee_devices (decided_by);

create trigger employee_devices_updated_at before update on public.employee_devices
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- Biometric consent (UU PDP): explicit, versioned, withdrawable.
-- -----------------------------------------------------------------------------
create table public.biometric_consents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  notice_version text not null check (char_length(notice_version) between 1 and 40),
  consented_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  ip_address inet,
  user_agent text check (char_length(user_agent) <= 512),
  unique (organization_id, id),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);

create index biometric_consents_employee_idx on public.biometric_consents (employee_id, consented_at desc);
create index biometric_consents_user_idx on public.biometric_consents (user_id);

-- -----------------------------------------------------------------------------
-- Enrollments: an opaque provider face id, never the template itself.
-- -----------------------------------------------------------------------------
create table public.biometric_enrollments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  consent_id uuid not null,
  provider text not null check (char_length(provider) between 1 and 40),
  collection_id text not null check (char_length(collection_id) between 1 and 255),
  provider_subject_id text not null check (char_length(provider_subject_id) between 1 and 255),
  status public.biometric_enrollment_status not null,
  liveness_confidence numeric(5, 2),
  -- provider quality info + fraud hints (e.g. face already enrolled for someone else)
  quality jsonb not null default '{}'::jsonb check (jsonb_typeof(quality) = 'object'),
  -- private storage path of the reference image, only while waiting for review
  review_image_path text,
  review_image_expires_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 500),
  revoked_at timestamptz,
  revoked_reason text check (char_length(revoked_reason) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, consent_id) references public.biometric_consents (organization_id, id)
);

-- at most one live (pending or active) enrollment per employee
create unique index biometric_enrollments_live_uniq on public.biometric_enrollments (employee_id)
  where status in ('pending', 'active');
create index biometric_enrollments_pending_idx on public.biometric_enrollments (organization_id, created_at desc)
  where status = 'pending';
create index biometric_enrollments_consent_idx on public.biometric_enrollments (organization_id, consent_id);
create index biometric_enrollments_decided_by_idx on public.biometric_enrollments (decided_by);

create trigger biometric_enrollments_updated_at before update on public.biometric_enrollments
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- Liveness sessions: issued by the server, bound to one employee and purpose,
-- single use. Service role only.
-- -----------------------------------------------------------------------------
create table public.liveness_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null,
  provider_session_id text not null unique check (char_length(provider_session_id) between 1 and 255),
  purpose public.biometric_purpose not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  completed_at timestamptz,
  unique (organization_id, id),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);

create index liveness_sessions_employee_idx on public.liveness_sessions (organization_id, employee_id, created_at desc);
create index liveness_sessions_user_idx on public.liveness_sessions (user_id);

-- -----------------------------------------------------------------------------
-- Verification log: one row per completed liveness (+ face match) check.
-- Append-only except that a passed attendance check is consumed exactly once.
-- -----------------------------------------------------------------------------
create table public.biometric_verification_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  liveness_session_id uuid,
  enrollment_id uuid,
  purpose public.biometric_purpose not null,
  provider text not null,
  result public.biometric_result not null,
  liveness_confidence numeric(5, 2),
  match_similarity numeric(5, 2),
  reasons text[] not null default '{}',
  -- a passed attendance verification is valid for a few minutes
  expires_at timestamptz not null,
  consumed_at timestamptz,
  attendance_event_id uuid,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (liveness_session_id),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, liveness_session_id) references public.liveness_sessions (organization_id, id),
  foreign key (organization_id, enrollment_id) references public.biometric_enrollments (organization_id, id),
  foreign key (organization_id, attendance_event_id) references public.attendance_events (organization_id, id)
);

create index biometric_verification_employee_idx on public.biometric_verification_logs (employee_id, created_at desc);
create index biometric_verification_org_idx on public.biometric_verification_logs (organization_id, created_at desc);
create index biometric_verification_enrollment_idx on public.biometric_verification_logs (organization_id, enrollment_id);
create index biometric_verification_event_idx on public.biometric_verification_logs (organization_id, attendance_event_id);

create or replace function app.verification_log_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'biometric_verification_logs is append-only' using errcode = 'insufficient_privilege';
  end if;
  if old.consumed_at is not null
     or (to_jsonb(new) - 'consumed_at' - 'attendance_event_id') <> (to_jsonb(old) - 'consumed_at' - 'attendance_event_id') then
    raise exception 'biometric_verification_logs is append-only' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger biometric_verification_logs_guard before update or delete on public.biometric_verification_logs
  for each row execute function app.verification_log_guard();

-- -----------------------------------------------------------------------------
-- Attendance events reference the device and the face check they used.
-- -----------------------------------------------------------------------------
alter table public.attendance_events
  add column device_id uuid,
  add column biometric_verification_id uuid,
  add foreign key (organization_id, device_id) references public.employee_devices (organization_id, id),
  add foreign key (organization_id, biometric_verification_id) references public.biometric_verification_logs (organization_id, id);

create index attendance_events_device_idx on public.attendance_events (organization_id, device_id);
create index attendance_events_verification_idx on public.attendance_events (organization_id, biometric_verification_id);

-- -----------------------------------------------------------------------------
-- Audit
-- -----------------------------------------------------------------------------
create trigger audit_employee_devices after insert or update or delete on public.employee_devices
  for each row execute function app.audit_row_change();
create trigger audit_biometric_enrollments after insert or update or delete on public.biometric_enrollments
  for each row execute function app.audit_row_change();
create trigger audit_biometric_consents after insert or update on public.biometric_consents
  for each row execute function app.audit_row_change();

-- -----------------------------------------------------------------------------
-- RLS: read-only for users. Every write goes through the server (service role)
-- or a SECURITY DEFINER function below.
-- -----------------------------------------------------------------------------
alter table public.employee_devices            enable row level security;
alter table public.biometric_consents          enable row level security;
alter table public.biometric_enrollments       enable row level security;
alter table public.liveness_sessions           enable row level security;
alter table public.biometric_verification_logs enable row level security;

revoke all on public.employee_devices, public.biometric_consents, public.biometric_enrollments,
  public.liveness_sessions, public.biometric_verification_logs from anon, authenticated;
revoke update, delete, truncate on public.biometric_verification_logs from service_role;
grant update (consumed_at, attendance_event_id) on public.biometric_verification_logs to service_role;

grant select on public.employee_devices to authenticated;
create policy employee_devices_select on public.employee_devices
  for select to authenticated
  using (
    app.can_view_attendance(organization_id, employee_id)
    or app.has_permission(organization_id, 'devices.manage')
  );

grant select on public.biometric_consents to authenticated;
create policy biometric_consents_select on public.biometric_consents
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or app.has_permission(organization_id, 'biometrics.manage')
    or app.has_permission(organization_id, 'audit.read')
  );

-- review_image_path is never readable by users; HR gets a short-lived signed
-- URL from the server after a permission check.
grant select (
  id, organization_id, employee_id, consent_id, provider, status, liveness_confidence, quality,
  review_image_expires_at, decided_by, decided_at, decision_note, revoked_at, revoked_reason, created_at, updated_at
) on public.biometric_enrollments to authenticated;
create policy biometric_enrollments_select on public.biometric_enrollments
  for select to authenticated
  using (
    employee_id = app.current_employee_id(organization_id)
    or app.has_permission(organization_id, 'biometrics.manage')
    or app.has_permission(organization_id, 'audit.read')
  );

grant select on public.biometric_verification_logs to authenticated;
create policy biometric_verification_logs_select on public.biometric_verification_logs
  for select to authenticated
  using (app.can_view_attendance(organization_id, employee_id));

-- liveness_sessions: no policy => no access for authenticated users.

-- -----------------------------------------------------------------------------
-- RPC: register_biometric_enrollment — SERVICE ROLE ONLY.
-- Replaces any live enrollment of the employee atomically and returns the
-- provider ids of the replaced faces so the server can delete them.
-- -----------------------------------------------------------------------------
create or replace function public.register_biometric_enrollment(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := (p ->> 'organization_id')::uuid;
  v_emp uuid := (p ->> 'employee_id')::uuid;
  v_replaced jsonb;
  v_id uuid;
begin
  perform 1 from public.employees e where e.id = v_emp and e.organization_id = v_org for update;
  if not found then
    raise exception 'BIO_EMPLOYEE_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- capture the replaced rows BEFORE the update clears their image path
  select coalesce(jsonb_agg(jsonb_build_object(
           'provider', e.provider, 'collection_id', e.collection_id,
           'provider_subject_id', e.provider_subject_id, 'review_image_path', e.review_image_path)), '[]'::jsonb)
    into v_replaced
    from public.biometric_enrollments e
   where e.employee_id = v_emp and e.status in ('pending', 'active');

  update public.biometric_enrollments
     set status = 'revoked', revoked_at = now(), revoked_reason = 'Diganti pendaftaran baru',
         review_image_path = null, review_image_expires_at = null
   where employee_id = v_emp and status in ('pending', 'active');

  insert into public.biometric_enrollments (
    organization_id, employee_id, consent_id, provider, collection_id, provider_subject_id,
    status, liveness_confidence, quality, review_image_path, review_image_expires_at)
  values (
    v_org, v_emp, (p ->> 'consent_id')::uuid, p ->> 'provider', p ->> 'collection_id', p ->> 'provider_subject_id',
    (p ->> 'status')::public.biometric_enrollment_status, (p ->> 'liveness_confidence')::numeric,
    coalesce(p -> 'quality', '{}'::jsonb), p ->> 'review_image_path', (p ->> 'review_image_expires_at')::timestamptz)
  returning id into v_id;

  return jsonb_build_object('enrollment_id', v_id, 'replaced', v_replaced);
end;
$$;

revoke all on function public.register_biometric_enrollment(jsonb) from public, anon, authenticated;
grant execute on function public.register_biometric_enrollment(jsonb) to service_role;

-- -----------------------------------------------------------------------------
-- RPC: decide_biometric_enrollment — HR approves / rejects / revokes, or the
-- employee withdraws their own face data. Returns what the server must delete
-- at the provider and in storage.
-- -----------------------------------------------------------------------------
create or replace function public.decide_biometric_enrollment(
  p_enrollment_id uuid,
  p_decision public.biometric_enrollment_status,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.biometric_enrollments%rowtype;
  v_is_self boolean;
begin
  if (select auth.uid()) is null then
    raise exception 'BIO_NOT_AUTHENTICATED' using errcode = 'insufficient_privilege';
  end if;
  if p_decision not in ('active', 'rejected', 'revoked') then
    raise exception 'BIO_INVALID_DECISION' using errcode = 'invalid_parameter_value';
  end if;

  select * into v_row from public.biometric_enrollments where id = p_enrollment_id for update;
  if not found then
    raise exception 'BIO_NOT_FOUND' using errcode = 'P0001';
  end if;

  v_is_self := v_row.employee_id = app.current_employee_id(v_row.organization_id);

  if p_decision = 'revoked' and v_is_self then
    null; -- an employee may always withdraw their own face data
  elsif not app.has_permission(v_row.organization_id, 'biometrics.manage') then
    raise exception 'BIO_FORBIDDEN' using errcode = 'insufficient_privilege';
  elsif v_is_self and p_decision <> 'revoked' then
    raise exception 'BIO_SELF_REVIEW' using errcode = 'insufficient_privilege';
  end if;

  if p_decision in ('active', 'rejected') and v_row.status <> 'pending' then
    raise exception 'BIO_ALREADY_DECIDED' using errcode = 'P0001';
  end if;
  if p_decision = 'revoked' and v_row.status not in ('pending', 'active') then
    raise exception 'BIO_ALREADY_DECIDED' using errcode = 'P0001';
  end if;
  if p_decision = 'rejected' and char_length(coalesce(trim(p_note), '')) < 3 then
    raise exception 'BIO_NOTE_REQUIRED' using errcode = 'invalid_parameter_value';
  end if;

  update public.biometric_enrollments
     set status = p_decision,
         decided_by = case when p_decision = 'revoked' then decided_by else (select auth.uid()) end,
         decided_at = case when p_decision = 'revoked' then decided_at else now() end,
         decision_note = case when p_decision = 'revoked' then decision_note else nullif(trim(p_note), '') end,
         revoked_at = case when p_decision = 'revoked' then now() else revoked_at end,
         revoked_reason = case when p_decision = 'revoked'
                               then coalesce(nullif(trim(p_note), ''), case when v_is_self then 'Ditarik oleh karyawan' else 'Dicabut HR' end)
                               else revoked_reason end,
         review_image_path = null,
         review_image_expires_at = null
   where id = v_row.id;

  if p_decision = 'revoked' and v_is_self then
    update public.biometric_consents set withdrawn_at = now()
     where id = v_row.consent_id and withdrawn_at is null;
  end if;

  return jsonb_build_object(
    'delete_face', p_decision in ('rejected', 'revoked'),
    'provider', v_row.provider,
    'collection_id', v_row.collection_id,
    'provider_subject_id', v_row.provider_subject_id,
    'review_image_path', v_row.review_image_path);
end;
$$;

revoke all on function public.decide_biometric_enrollment(uuid, public.biometric_enrollment_status, text) from public, anon;
grant execute on function public.decide_biometric_enrollment(uuid, public.biometric_enrollment_status, text) to authenticated;

-- -----------------------------------------------------------------------------
-- RPC: set_biometric_exemption — non-biometric alternative for one employee
-- -----------------------------------------------------------------------------
create or replace function public.set_biometric_exemption(p_employee_id uuid, p_exempt boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.employees where id = p_employee_id;
  if v_org is null then
    raise exception 'BIO_NOT_FOUND' using errcode = 'P0001';
  end if;
  if not app.has_permission(v_org, 'biometrics.manage') then
    raise exception 'BIO_FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  if p_exempt and char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'BIO_NOTE_REQUIRED' using errcode = 'invalid_parameter_value';
  end if;
  update public.employees
     set biometric_exempt = p_exempt,
         biometric_exempt_reason = case when p_exempt then trim(p_reason) else null end
   where id = p_employee_id;
end;
$$;

revoke all on function public.set_biometric_exemption(uuid, boolean, text) from public, anon;
grant execute on function public.set_biometric_exemption(uuid, boolean, text) to authenticated;

-- -----------------------------------------------------------------------------
-- RPC: set_device_status — HR approves / revokes; an employee may revoke their own
-- -----------------------------------------------------------------------------
create or replace function public.set_device_status(p_device_id uuid, p_status public.device_status, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.employee_devices%rowtype;
  v_is_self boolean;
begin
  if (select auth.uid()) is null then
    raise exception 'DEV_NOT_AUTHENTICATED' using errcode = 'insufficient_privilege';
  end if;
  if p_status not in ('approved', 'revoked') then
    raise exception 'DEV_INVALID_STATUS' using errcode = 'invalid_parameter_value';
  end if;

  select * into v_row from public.employee_devices where id = p_device_id for update;
  if not found then
    raise exception 'DEV_NOT_FOUND' using errcode = 'P0001';
  end if;
  v_is_self := v_row.employee_id = app.current_employee_id(v_row.organization_id);

  if p_status = 'revoked' and v_is_self then
    null;
  elsif not app.has_permission(v_row.organization_id, 'devices.manage') then
    raise exception 'DEV_FORBIDDEN' using errcode = 'insufficient_privilege';
  elsif v_is_self then
    raise exception 'DEV_SELF_APPROVAL' using errcode = 'insufficient_privilege';
  end if;

  if v_row.status = p_status then
    return;
  end if;
  if v_row.status = 'revoked' then
    raise exception 'DEV_REVOKED' using errcode = 'P0001';
  end if;

  update public.employee_devices
     set status = p_status, decided_by = (select auth.uid()), decided_at = now(),
         decision_note = nullif(trim(p_note), '')
   where id = v_row.id;
end;
$$;

revoke all on function public.set_device_status(uuid, public.device_status, text) from public, anon;
grant execute on function public.set_device_status(uuid, public.device_status, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Private storage for enrollment review images (Supabase only; skipped in the
-- plain-Postgres test harness). No storage policies: only the server reads it.
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage')
     and exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'storage' and c.relname = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('biometric-review', 'biometric-review', false, 2097152, array['image/jpeg'])
    on conflict (id) do nothing;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- RPC: record_attendance_event (v2) — adds the verification method, the
-- signing device and a single-use face check. Everything else is unchanged
-- from 0006.
-- -----------------------------------------------------------------------------
create or replace function public.record_attendance_event(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := (p ->> 'organization_id')::uuid;
  v_emp uuid := (p ->> 'employee_id')::uuid;
  v_type public.attendance_event_type := (p ->> 'event_type')::public.attendance_event_type;
  v_mode public.work_mode := (p ->> 'work_mode')::public.work_mode;
  v_status public.attendance_status := (p ->> 'status')::public.attendance_status;
  v_client_event uuid := (p ->> 'client_event_id')::uuid;
  v_now timestamptz := now();
  v_existing public.attendance_events%rowtype;
  v_session public.attendance_sessions%rowtype;
  v_policy public.attendance_policies%rowtype;
  v_shift public.shifts%rowtype;
  v_event_id uuid;
  v_session_id uuid;
  v_late integer := 0;
  v_early integer := 0;
  v_flag boolean := v_status in ('flagged', 'pending_review');
  v_method public.verification_method := coalesce((p ->> 'verification_method')::public.verification_method, 'gps');
  v_device uuid := nullif(p ->> 'device_id', '')::uuid;
  v_verification uuid := nullif(p ->> 'biometric_verification_id', '')::uuid;
begin
  if v_org is null or v_emp is null or v_type is null or v_mode is null or v_status is null or v_client_event is null then
    raise exception 'ATT_INVALID_PAYLOAD' using errcode = 'invalid_parameter_value';
  end if;

  -- Idempotent replay (e.g. offline queue retry): return the original result.
  select * into v_existing from public.attendance_events
   where employee_id = v_emp and client_event_id = v_client_event;
  if found then
    return jsonb_build_object(
      'event_id', v_existing.id, 'session_id', v_existing.session_id,
      'status', v_existing.status, 'occurred_at', v_existing.occurred_at, 'replay', true);
  end if;

  -- Serialize per employee and make sure the employee may record attendance.
  perform 1 from public.employees e
   where e.id = v_emp and e.organization_id = v_org
     and e.employment_status in ('active', 'probation')
   for update;
  if not found then
    raise exception 'ATT_EMPLOYEE_INACTIVE' using errcode = 'P0001';
  end if;

  select * into v_policy from public.attendance_policies where organization_id = v_org;

  if exists (
    select 1 from public.attendance_events ae
     where ae.employee_id = v_emp
       and ae.occurred_at > v_now - make_interval(secs => coalesce(v_policy.min_seconds_between_events, 30))
  ) then
    raise exception 'ATT_RATE_LIMITED' using errcode = 'P0001';
  end if;

  -- A face check is single use, short-lived and bound to this employee.
  if v_verification is not null then
    perform 1 from public.biometric_verification_logs l
     where l.id = v_verification and l.organization_id = v_org and l.employee_id = v_emp
       and l.purpose = 'attendance' and l.result = 'passed'
       and l.consumed_at is null and l.expires_at > v_now
     for update;
    if not found then
      raise exception 'ATT_FACE_VERIFICATION_INVALID' using errcode = 'P0001';
    end if;
  elsif v_method = 'gps_face' then
    raise exception 'ATT_FACE_VERIFICATION_INVALID' using errcode = 'P0001';
  end if;

  if v_device is not null then
    perform 1 from public.employee_devices d
     where d.id = v_device and d.organization_id = v_org and d.employee_id = v_emp;
    if not found then
      raise exception 'ATT_INVALID_PAYLOAD' using errcode = 'invalid_parameter_value';
    end if;
  end if;

  -- Auto-close stale sessions (employee forgot to check out).
  update public.attendance_sessions s
     set status = 'closed', missing_check_out = true, break_started_at = null
   where s.employee_id = v_emp and s.status = 'open'
     and s.check_in_at < v_now - interval '20 hours';

  if v_status <> 'rejected' then
    if v_type = 'check_in' then
      if exists (select 1 from public.attendance_sessions s where s.employee_id = v_emp and s.status = 'open') then
        raise exception 'ATT_ALREADY_CHECKED_IN' using errcode = 'P0001';
      end if;
      if exists (select 1 from public.attendance_sessions s
                  where s.employee_id = v_emp and s.work_date = (p ->> 'work_date')::date) then
        raise exception 'ATT_ALREADY_ATTENDED_TODAY' using errcode = 'P0001';
      end if;

      if p ? 'shift_id' and p ->> 'shift_id' is not null then
        select * into v_shift from public.shifts where id = (p ->> 'shift_id')::uuid and organization_id = v_org;
      end if;
      if p ->> 'scheduled_start' is not null then
        v_late := greatest(0, floor(extract(epoch from (v_now - (p ->> 'scheduled_start')::timestamptz)) / 60)::integer);
        if v_late <= coalesce(v_shift.grace_minutes, 0) then v_late := 0; end if;
      end if;

      insert into public.attendance_sessions (
        organization_id, employee_id, work_date, shift_id, scheduled_start, scheduled_end,
        work_mode, status, check_in_at, late_minutes, has_flags)
      values (
        v_org, v_emp, (p ->> 'work_date')::date, v_shift.id,
        (p ->> 'scheduled_start')::timestamptz, (p ->> 'scheduled_end')::timestamptz,
        v_mode, 'open', v_now, v_late, v_flag)
      returning id into v_session_id;
    else
      select * into v_session from public.attendance_sessions s
       where s.employee_id = v_emp and s.status = 'open'
       order by s.check_in_at desc limit 1
       for update;
      if not found then
        raise exception 'ATT_NOT_CHECKED_IN' using errcode = 'P0001';
      end if;
      v_session_id := v_session.id;

      if v_type = 'break_start' then
        if v_session.break_started_at is not null then
          raise exception 'ATT_BREAK_ALREADY_STARTED' using errcode = 'P0001';
        end if;
        update public.attendance_sessions set break_started_at = v_now,
          has_flags = has_flags or v_flag where id = v_session_id;
      elsif v_type = 'break_end' then
        if v_session.break_started_at is null then
          raise exception 'ATT_NO_ACTIVE_BREAK' using errcode = 'P0001';
        end if;
        update public.attendance_sessions
           set break_seconds = break_seconds + floor(extract(epoch from (v_now - break_started_at)))::integer,
               break_started_at = null,
               has_flags = has_flags or v_flag
         where id = v_session_id;
      elsif v_type = 'check_out' then
        if v_session.shift_id is not null then
          select * into v_shift from public.shifts where id = v_session.shift_id;
        end if;
        if v_session.scheduled_end is not null and v_now < v_session.scheduled_end then
          v_early := floor(extract(epoch from (v_session.scheduled_end - v_now)) / 60)::integer;
          if v_early <= coalesce(v_shift.early_leave_grace_minutes, 0) then v_early := 0; end if;
        end if;
        update public.attendance_sessions
           set status = 'closed',
               check_out_at = v_now,
               early_leave_minutes = v_early,
               break_seconds = break_seconds + coalesce(floor(extract(epoch from (v_now - break_started_at)))::integer, 0),
               break_started_at = null,
               has_flags = has_flags or v_flag
         where id = v_session_id;
      end if;
    end if;
  end if;

  insert into public.attendance_events (
    organization_id, employee_id, session_id, event_type, work_mode, status, verification_method,
    occurred_at, client_event_id, client_captured_at, submitted_offline,
    latitude, longitude, accuracy_m, location_captured_at,
    geofence_id, distance_m, within_geofence, ip_address, user_agent, device_id, biometric_verification_id)
  values (
    v_org, v_emp, v_session_id, v_type, v_mode, v_status, v_method,
    v_now, v_client_event, (p ->> 'client_captured_at')::timestamptz, coalesce((p ->> 'submitted_offline')::boolean, false),
    (p ->> 'latitude')::double precision, (p ->> 'longitude')::double precision,
    (p ->> 'accuracy_m')::double precision, (p ->> 'location_captured_at')::timestamptz,
    (p ->> 'geofence_id')::uuid, (p ->> 'distance_m')::double precision, (p ->> 'within_geofence')::boolean,
    (p ->> 'ip_address')::inet, left(p ->> 'user_agent', 512), v_device, v_verification)
  returning id into v_event_id;

  if v_verification is not null then
    update public.biometric_verification_logs
       set consumed_at = v_now, attendance_event_id = v_event_id
     where id = v_verification;
  end if;

  if v_type = 'check_in' and v_session_id is not null then
    update public.attendance_sessions set check_in_event_id = v_event_id where id = v_session_id;
  elsif v_type = 'check_out' and v_session_id is not null then
    update public.attendance_sessions set check_out_event_id = v_event_id where id = v_session_id;
  end if;

  insert into public.attendance_risk_assessments (
    organization_id, event_id, employee_id, score, level, triggered_rules, evidence, engine_version, review_status)
  values (
    v_org, v_event_id, v_emp,
    coalesce((p ->> 'risk_score')::integer, 0),
    coalesce((p ->> 'risk_level')::public.risk_level, 'low'),
    coalesce(p -> 'triggered_rules', '[]'::jsonb),
    coalesce(p -> 'evidence', '{}'::jsonb),
    coalesce(p ->> 'engine_version', 'unknown'),
    case when v_status = 'accepted' then 'not_required'::public.review_status
         when v_status = 'rejected' then 'not_required'::public.review_status
         else 'pending'::public.review_status end);

  return jsonb_build_object(
    'event_id', v_event_id, 'session_id', v_session_id,
    'status', v_status, 'occurred_at', v_now, 'replay', false,
    'late_minutes', v_late, 'early_leave_minutes', v_early);
end;
$$;

revoke all on function public.record_attendance_event(jsonb) from public, anon, authenticated;
grant execute on function public.record_attendance_event(jsonb) to service_role;
