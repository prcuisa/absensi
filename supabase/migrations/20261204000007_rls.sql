-- =============================================================================
-- Absensi by PRCUISA — 0007 Row Level Security & grants
-- Every tenant-owned table has RLS enabled. anon has no table access at all.
-- Writes to derived / append-only tables are only possible through
-- SECURITY DEFINER functions.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Baseline grants: start from zero, then grant explicitly.
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Append-only tables: even service_role cannot rewrite history through the API
revoke update, delete, truncate on public.attendance_events from service_role;
revoke update, delete, truncate on public.audit_logs from service_role;
revoke update, delete, truncate on public.security_events from service_role;

alter table public.profiles                    enable row level security;
alter table public.organizations               enable row level security;
alter table public.organization_members        enable row level security;
alter table public.permissions                 enable row level security;
alter table public.role_permissions            enable row level security;
alter table public.branches                    enable row level security;
alter table public.departments                 enable row level security;
alter table public.teams                       enable row level security;
alter table public.shifts                      enable row level security;
alter table public.employees                   enable row level security;
alter table public.attendance_policies         enable row level security;
alter table public.geofences                   enable row level security;
alter table public.attendance_sessions         enable row level security;
alter table public.attendance_events           enable row level security;
alter table public.attendance_risk_assessments enable row level security;
alter table public.audit_logs                  enable row level security;
alter table public.security_events             enable row level security;

-- -----------------------------------------------------------------------------
-- profiles
-- -----------------------------------------------------------------------------
grant select on public.profiles to authenticated;
grant update (full_name, phone, avatar_url) on public.profiles to authenticated;

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select app.is_platform_admin()));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- organizations
-- -----------------------------------------------------------------------------
grant select on public.organizations to authenticated;
grant update (name, timezone, logo_url) on public.organizations to authenticated;

create policy organizations_select on public.organizations
  for select to authenticated
  using (app.is_member(id) or (select app.is_platform_admin()));

create policy organizations_update on public.organizations
  for update to authenticated
  using (app.has_permission(id, 'org.manage'))
  with check (app.has_permission(id, 'org.manage'));

-- -----------------------------------------------------------------------------
-- organization_members
-- -----------------------------------------------------------------------------
grant select on public.organization_members to authenticated;
grant update (role, status) on public.organization_members to authenticated;

create policy organization_members_select on public.organization_members
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or app.has_permission(organization_id, 'employees.read')
    or app.has_permission(organization_id, 'members.manage_roles')
  );

create policy organization_members_update on public.organization_members
  for update to authenticated
  using (app.has_permission(organization_id, 'members.manage_roles'))
  with check (app.has_permission(organization_id, 'members.manage_roles'));

-- -----------------------------------------------------------------------------
-- permissions / role_permissions (read-only catalogue for members)
-- -----------------------------------------------------------------------------
grant select on public.permissions to authenticated;
grant select on public.role_permissions to authenticated;

create policy permissions_select on public.permissions
  for select to authenticated using (true);

create policy role_permissions_select on public.role_permissions
  for select to authenticated
  using (organization_id is null or app.is_member(organization_id));

-- -----------------------------------------------------------------------------
-- Org structure: branches / departments / teams / shifts / geofences / policies
-- Readable by every member; writable with the matching permission.
-- -----------------------------------------------------------------------------
grant select, insert, update on public.branches to authenticated;
create policy branches_select on public.branches
  for select to authenticated using (app.is_member(organization_id));
create policy branches_insert on public.branches
  for insert to authenticated with check (app.has_permission(organization_id, 'branches.manage'));
create policy branches_update on public.branches
  for update to authenticated
  using (app.has_permission(organization_id, 'branches.manage'))
  with check (app.has_permission(organization_id, 'branches.manage'));

grant select, insert, update on public.departments to authenticated;
create policy departments_select on public.departments
  for select to authenticated using (app.is_member(organization_id));
create policy departments_insert on public.departments
  for insert to authenticated with check (app.has_permission(organization_id, 'departments.manage'));
create policy departments_update on public.departments
  for update to authenticated
  using (app.has_permission(organization_id, 'departments.manage'))
  with check (app.has_permission(organization_id, 'departments.manage'));

grant select, insert, update on public.teams to authenticated;
create policy teams_select on public.teams
  for select to authenticated using (app.is_member(organization_id));
create policy teams_insert on public.teams
  for insert to authenticated with check (app.has_permission(organization_id, 'departments.manage'));
create policy teams_update on public.teams
  for update to authenticated
  using (app.has_permission(organization_id, 'departments.manage'))
  with check (app.has_permission(organization_id, 'departments.manage'));

grant select, insert, update on public.shifts to authenticated;
create policy shifts_select on public.shifts
  for select to authenticated using (app.is_member(organization_id));
create policy shifts_insert on public.shifts
  for insert to authenticated with check (app.has_permission(organization_id, 'shifts.manage'));
create policy shifts_update on public.shifts
  for update to authenticated
  using (app.has_permission(organization_id, 'shifts.manage'))
  with check (app.has_permission(organization_id, 'shifts.manage'));

grant select, insert, update on public.geofences to authenticated;
create policy geofences_select on public.geofences
  for select to authenticated using (app.is_member(organization_id));
create policy geofences_insert on public.geofences
  for insert to authenticated with check (app.has_permission(organization_id, 'geofences.manage'));
create policy geofences_update on public.geofences
  for update to authenticated
  using (app.has_permission(organization_id, 'geofences.manage'))
  with check (app.has_permission(organization_id, 'geofences.manage'));

grant select on public.attendance_policies to authenticated;
grant update (
  max_gps_accuracy_m, allowed_work_modes, outside_geofence_action, max_offline_delay_minutes,
  max_client_clock_skew_seconds, max_travel_speed_kmh, min_seconds_between_events
) on public.attendance_policies to authenticated;
create policy attendance_policies_select on public.attendance_policies
  for select to authenticated using (app.is_member(organization_id));
create policy attendance_policies_update on public.attendance_policies
  for update to authenticated
  using (app.has_permission(organization_id, 'policies.manage'))
  with check (app.has_permission(organization_id, 'policies.manage'));

-- -----------------------------------------------------------------------------
-- employees — resource-level visibility (self / team / all)
-- user_id is never writable by users; it is linked by trigger.
-- -----------------------------------------------------------------------------
grant select on public.employees to authenticated;
grant insert (
  organization_id, employee_code, full_name, email, phone, position, branch_id, department_id,
  team_id, supervisor_id, shift_id, employment_status, employment_type, join_date, invited_role
) on public.employees to authenticated;
grant update (
  employee_code, full_name, email, phone, position, branch_id, department_id,
  team_id, supervisor_id, shift_id, employment_status, employment_type, join_date, invited_role
) on public.employees to authenticated;

create policy employees_select on public.employees
  for select to authenticated
  using (app.can_view_employee(organization_id, id));

create policy employees_insert on public.employees
  for insert to authenticated
  with check (app.has_permission(organization_id, 'employees.manage'));

create policy employees_update on public.employees
  for update to authenticated
  using (app.has_permission(organization_id, 'employees.manage'))
  with check (app.has_permission(organization_id, 'employees.manage'));

-- -----------------------------------------------------------------------------
-- Attendance — read-only for users; written only by record_attendance_event()
-- -----------------------------------------------------------------------------
grant select on public.attendance_sessions to authenticated;
create policy attendance_sessions_select on public.attendance_sessions
  for select to authenticated
  using (app.can_view_attendance(organization_id, employee_id));

grant select on public.attendance_events to authenticated;
create policy attendance_events_select on public.attendance_events
  for select to authenticated
  using (app.can_view_attendance(organization_id, employee_id));

grant select on public.attendance_risk_assessments to authenticated;
create policy attendance_risk_select on public.attendance_risk_assessments
  for select to authenticated
  using (app.can_view_attendance(organization_id, employee_id));

-- -----------------------------------------------------------------------------
-- Audit & security events — read-only for authorized roles
-- -----------------------------------------------------------------------------
grant select on public.audit_logs to authenticated;
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (
    (organization_id is not null and app.has_permission(organization_id, 'audit.read'))
    or (select app.is_platform_admin())
  );

grant select on public.security_events to authenticated;
create policy security_events_select on public.security_events
  for select to authenticated
  using (
    (organization_id is not null and app.has_permission(organization_id, 'audit.read'))
    or (select app.is_platform_admin())
  );
