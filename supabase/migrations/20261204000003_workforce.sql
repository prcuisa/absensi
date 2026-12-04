-- =============================================================================
-- Absensi by PRCUISA — 0003 Workforce
-- shifts, employees
-- =============================================================================

create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  branch_id uuid,
  name text not null check (char_length(name) between 1 and 80),
  start_time time not null,
  end_time time not null,
  break_minutes integer not null default 60 check (break_minutes between 0 and 480),
  -- minutes after start_time that are still "on time"
  grace_minutes integer not null default 10 check (grace_minutes between 0 and 240),
  -- minutes before end_time that are still "not early"
  early_leave_grace_minutes integer not null default 0 check (early_leave_grace_minutes between 0 and 240),
  -- ISO weekdays, 1 = Monday ... 7 = Sunday
  working_days smallint[] not null default '{1,2,3,4,5}'
    check (working_days <@ '{1,2,3,4,5,6,7}'::smallint[] and cardinality(working_days) between 1 and 7),
  overtime_eligible boolean not null default false,
  is_active boolean not null default true,
  -- end <= start means the shift crosses midnight
  is_overnight boolean generated always as (end_time <= start_time) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id)
);

create trigger shifts_updated_at before update on public.shifts
  for each row execute function app.set_updated_at();

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- linked automatically once a user with a confirmed, matching email exists
  user_id uuid references auth.users (id) on delete set null,
  employee_code text not null check (char_length(employee_code) between 1 and 32),
  full_name text not null check (char_length(full_name) between 2 and 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  phone text check (char_length(phone) <= 32),
  position text check (char_length(position) <= 120),
  branch_id uuid,
  department_id uuid,
  team_id uuid,
  supervisor_id uuid,
  shift_id uuid,
  employment_status public.employment_status not null default 'active',
  employment_type public.employment_type not null default 'permanent',
  join_date date,
  -- role granted when the employee's account is linked
  invited_role public.app_role not null default 'employee',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, employee_code),
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, department_id) references public.departments (organization_id, id),
  foreign key (organization_id, team_id) references public.teams (organization_id, id),
  foreign key (organization_id, shift_id) references public.shifts (organization_id, id),
  foreign key (organization_id, supervisor_id) references public.employees (organization_id, id),
  check (supervisor_id is null or supervisor_id <> id)
);

create unique index employees_org_email_uniq on public.employees (organization_id, lower(email));
create unique index employees_org_user_uniq on public.employees (organization_id, user_id) where user_id is not null;
create index employees_user_idx on public.employees (user_id) where user_id is not null;
create index employees_email_unlinked_idx on public.employees (lower(email)) where user_id is null;
create index employees_supervisor_idx on public.employees (supervisor_id) where supervisor_id is not null;
create index employees_org_branch_idx on public.employees (organization_id, branch_id);

create trigger employees_updated_at before update on public.employees
  for each row execute function app.set_updated_at();
