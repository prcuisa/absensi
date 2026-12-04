-- =============================================================================
-- Absensi by PRCUISA — 0002 Tenancy & RBAC
-- profiles, organizations, organization_members, permissions, role_permissions,
-- branches, departments, teams
-- =============================================================================

-- -----------------------------------------------------------------------------
-- profiles (1:1 with auth.users)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) <= 120),
  phone text check (char_length(phone) <= 32),
  avatar_url text,
  -- Platform-level super admin. Only settable with the service role.
  is_platform_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- organizations (tenants)
-- -----------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  timezone text not null default 'Asia/Jakarta',
  logo_url text,
  is_active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create trigger organizations_updated_at before update on public.organizations
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- organization_members (user <-> org with a role)
-- -----------------------------------------------------------------------------
create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.app_role not null default 'employee',
  status public.member_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create index organization_members_user_idx on public.organization_members (user_id) where status = 'active';

create trigger organization_members_updated_at before update on public.organization_members
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- permissions catalogue + role mapping
-- organization_id NULL  => platform default mapping
-- organization_id set   => org-specific override (replaces defaults for that role)
-- -----------------------------------------------------------------------------
create table public.permissions (
  key text primary key check (key ~ '^[a-z_]+\.[a-z_]+$'),
  description text not null
);

create table public.role_permissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  role public.app_role not null,
  permission_key text not null references public.permissions (key) on delete cascade,
  created_at timestamptz not null default now()
);

create unique index role_permissions_default_uniq
  on public.role_permissions (role, permission_key) where organization_id is null;
create unique index role_permissions_org_uniq
  on public.role_permissions (organization_id, role, permission_key) where organization_id is not null;

insert into public.permissions (key, description) values
  ('org.read',               'View organization profile'),
  ('org.manage',             'Edit organization profile and settings'),
  ('branches.manage',        'Create and edit branches'),
  ('departments.manage',     'Create and edit departments and teams'),
  ('employees.read',         'View all employees in the organization'),
  ('employees.read_team',    'View employees that report to you'),
  ('employees.manage',       'Create and edit employees'),
  ('members.manage_roles',   'Change member roles and access status'),
  ('shifts.manage',          'Create and edit shifts'),
  ('geofences.manage',       'Create and edit geofences / work locations'),
  ('policies.manage',        'Configure attendance policies'),
  ('attendance.read_all',    'View attendance of every employee'),
  ('attendance.read_team',   'View attendance of direct reports'),
  ('attendance.review',      'Review and override flagged attendance'),
  ('reports.export',         'Export reports'),
  ('audit.read',             'View audit logs');

insert into public.role_permissions (role, permission_key)
select 'owner'::public.app_role, key from public.permissions;

insert into public.role_permissions (role, permission_key) values
  ('hr_admin', 'org.read'),
  ('hr_admin', 'branches.manage'),
  ('hr_admin', 'departments.manage'),
  ('hr_admin', 'employees.read'),
  ('hr_admin', 'employees.read_team'),
  ('hr_admin', 'employees.manage'),
  ('hr_admin', 'members.manage_roles'),
  ('hr_admin', 'shifts.manage'),
  ('hr_admin', 'geofences.manage'),
  ('hr_admin', 'attendance.read_all'),
  ('hr_admin', 'attendance.read_team'),
  ('hr_admin', 'attendance.review'),
  ('hr_admin', 'reports.export'),
  ('hr_admin', 'audit.read'),
  ('manager',  'org.read'),
  ('manager',  'employees.read_team'),
  ('manager',  'attendance.read_team'),
  ('manager',  'attendance.review'),
  ('employee', 'org.read'),
  ('auditor',  'org.read'),
  ('auditor',  'employees.read'),
  ('auditor',  'attendance.read_all'),
  ('auditor',  'reports.export'),
  ('auditor',  'audit.read');

-- -----------------------------------------------------------------------------
-- branches / departments / teams
-- -----------------------------------------------------------------------------
create table public.branches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  code text check (char_length(code) <= 20),
  address text check (char_length(address) <= 500),
  timezone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (organization_id, id)
);

create trigger branches_updated_at before update on public.branches
  for each row execute function app.set_updated_at();

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  code text check (char_length(code) <= 20),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (organization_id, id)
);

create trigger departments_updated_at before update on public.departments
  for each row execute function app.set_updated_at();

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  department_id uuid,
  name text not null check (char_length(name) between 1 and 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (organization_id, id),
  -- composite FK guarantees the department belongs to the same tenant
  foreign key (organization_id, department_id) references public.departments (organization_id, id)
);

create trigger teams_updated_at before update on public.teams
  for each row execute function app.set_updated_at();
