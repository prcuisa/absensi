-- =============================================================================
-- Absensi by PRCUISA — 0004 Attendance
-- attendance_policies, geofences, attendance_sessions, attendance_events,
-- attendance_risk_assessments
-- =============================================================================

create table public.attendance_policies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations (id) on delete cascade,
  -- GPS fixes less accurate than this (meters) raise risk
  max_gps_accuracy_m integer not null default 100 check (max_gps_accuracy_m between 5 and 5000),
  allowed_work_modes public.work_mode[] not null default '{wfo,wfh,field}',
  -- WFO outside every geofence: flag for review, or reject
  outside_geofence_action public.geofence_violation_action not null default 'flag',
  -- offline events submitted later than this need HR review
  max_offline_delay_minutes integer not null default 30 check (max_offline_delay_minutes between 1 and 10080),
  max_client_clock_skew_seconds integer not null default 300 check (max_client_clock_skew_seconds between 10 and 86400),
  max_travel_speed_kmh integer not null default 250 check (max_travel_speed_kmh between 10 and 1200),
  min_seconds_between_events integer not null default 30 check (min_seconds_between_events between 0 and 3600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger attendance_policies_updated_at before update on public.attendance_policies
  for each row execute function app.set_updated_at();

create table public.geofences (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- NULL branch = applies to every employee in the organization
  branch_id uuid,
  name text not null check (char_length(name) between 1 and 120),
  address text check (char_length(address) <= 500),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  radius_m integer not null default 100 check (radius_m between 10 and 5000),
  allowed_work_modes public.work_mode[] not null default '{wfo}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id)
);

create index geofences_org_active_idx on public.geofences (organization_id) where is_active;

create trigger geofences_updated_at before update on public.geofences
  for each row execute function app.set_updated_at();

-- One working day of one employee. Derived state; only written by
-- public.record_attendance_event(). Never edited by users.
create table public.attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  work_date date not null,
  shift_id uuid,
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  work_mode public.work_mode not null,
  status public.session_status not null default 'open',
  check_in_at timestamptz,
  check_out_at timestamptz,
  check_in_event_id uuid,
  check_out_event_id uuid,
  break_started_at timestamptz,
  break_seconds integer not null default 0 check (break_seconds >= 0),
  late_minutes integer not null default 0 check (late_minutes >= 0),
  early_leave_minutes integer not null default 0 check (early_leave_minutes >= 0),
  -- true while any event of this session awaits HR review
  has_flags boolean not null default false,
  -- set when HR rejects the check-in during review; the session no longer counts
  invalidated boolean not null default false,
  -- set when the session was auto-closed because the employee never checked out
  missing_check_out boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- duplicate prevention: one session per employee per work date
  unique (employee_id, work_date),
  unique (organization_id, id),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, shift_id) references public.shifts (organization_id, id)
);

create index attendance_sessions_org_date_idx on public.attendance_sessions (organization_id, work_date);
create index attendance_sessions_open_idx on public.attendance_sessions (employee_id) where status = 'open';

create trigger attendance_sessions_updated_at before update on public.attendance_sessions
  for each row execute function app.set_updated_at();

-- Immutable, append-only log of every attendance attempt (including rejected).
create table public.attendance_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  session_id uuid,
  event_type public.attendance_event_type not null,
  work_mode public.work_mode not null,
  status public.attendance_status not null,
  verification_method public.verification_method not null default 'gps',
  -- OFFICIAL timestamp: always assigned by the database, never by the client
  occurred_at timestamptz not null default now(),
  -- client claims, stored as evidence only
  client_event_id uuid not null,
  client_captured_at timestamptz,
  submitted_offline boolean not null default false,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  accuracy_m double precision check (accuracy_m >= 0),
  location_captured_at timestamptz,
  geofence_id uuid,
  distance_m double precision check (distance_m >= 0),
  within_geofence boolean,
  ip_address inet,
  user_agent text check (char_length(user_agent) <= 512),
  created_at timestamptz not null default now(),
  -- idempotency: replaying the same client event never creates a duplicate
  unique (employee_id, client_event_id),
  unique (organization_id, id),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, session_id) references public.attendance_sessions (organization_id, id),
  foreign key (organization_id, geofence_id) references public.geofences (organization_id, id)
);

create index attendance_events_org_time_idx on public.attendance_events (organization_id, occurred_at desc);
create index attendance_events_employee_time_idx on public.attendance_events (employee_id, occurred_at desc);
create index attendance_events_session_idx on public.attendance_events (session_id);

create trigger attendance_events_immutable before update or delete on public.attendance_events
  for each row execute function app.prevent_mutation();

create table public.attendance_risk_assessments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  event_id uuid not null unique,
  employee_id uuid not null,
  score integer not null check (score between 0 and 100),
  level public.risk_level not null,
  -- [{ "code": "...", "weight": n, "detail": "..." }]
  triggered_rules jsonb not null default '[]'::jsonb check (jsonb_typeof(triggered_rules) = 'array'),
  evidence jsonb not null default '{}'::jsonb check (jsonb_typeof(evidence) = 'object'),
  engine_version text not null,
  review_status public.review_status not null default 'not_required',
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, event_id) references public.attendance_events (organization_id, id) on delete cascade,
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);

create index attendance_risk_pending_idx on public.attendance_risk_assessments (organization_id, created_at desc)
  where review_status = 'pending';

create trigger attendance_risk_assessments_updated_at before update on public.attendance_risk_assessments
  for each row execute function app.set_updated_at();
