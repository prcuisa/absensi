-- =============================================================================
-- Absensi by PRCUISA — 0008 Covering indexes for foreign keys
-- (Supabase performance advisor: unindexed_foreign_keys)
-- =============================================================================

create index attendance_events_org_employee_idx on public.attendance_events (organization_id, employee_id);
create index attendance_events_org_geofence_idx on public.attendance_events (organization_id, geofence_id) where geofence_id is not null;
create index attendance_events_org_session_idx on public.attendance_events (organization_id, session_id);
create index attendance_risk_org_employee_idx on public.attendance_risk_assessments (organization_id, employee_id);
create index attendance_risk_org_event_idx on public.attendance_risk_assessments (organization_id, event_id);
create index attendance_risk_reviewed_by_idx on public.attendance_risk_assessments (reviewed_by) where reviewed_by is not null;
create index attendance_sessions_org_employee_idx on public.attendance_sessions (organization_id, employee_id);
create index attendance_sessions_org_shift_idx on public.attendance_sessions (organization_id, shift_id) where shift_id is not null;
create index employees_org_department_idx on public.employees (organization_id, department_id);
create index employees_org_shift_idx on public.employees (organization_id, shift_id);
create index employees_org_supervisor_idx on public.employees (organization_id, supervisor_id);
create index employees_org_team_idx on public.employees (organization_id, team_id);
create index geofences_org_branch_idx on public.geofences (organization_id, branch_id);
create index organizations_created_by_idx on public.organizations (created_by);
create index role_permissions_permission_key_idx on public.role_permissions (permission_key);
create index shifts_org_branch_idx on public.shifts (organization_id, branch_id);
create index teams_org_department_idx on public.teams (organization_id, department_id);
