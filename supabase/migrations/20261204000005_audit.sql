-- =============================================================================
-- Absensi by PRCUISA — 0005 Audit log & security events
-- Append-only. Written only by SECURITY DEFINER triggers / functions.
-- =============================================================================

create table public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid, -- no FK: audit records outlive the tenant
  actor_user_id uuid,
  action text not null check (char_length(action) <= 80),
  target_table text,
  target_id text,
  old_values jsonb,
  new_values jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);

create index audit_logs_org_time_idx on public.audit_logs (organization_id, created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_user_id, created_at desc);

create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function app.prevent_mutation();

create table public.security_events (
  id bigint generated always as identity primary key,
  organization_id uuid, -- no FK: audit records outlive the tenant
  user_id uuid,
  event_type text not null check (char_length(event_type) <= 80),
  severity public.risk_level not null default 'low',
  details jsonb not null default '{}'::jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);

create index security_events_org_time_idx on public.security_events (organization_id, created_at desc);

create trigger security_events_append_only before update or delete on public.security_events
  for each row execute function app.prevent_mutation();

-- -----------------------------------------------------------------------------
-- Generic row-change audit trigger
-- -----------------------------------------------------------------------------
create or replace function app.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_old jsonb;
  v_new jsonb;
  v_id text;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;

  -- skip no-op updates (only updated_at changed)
  if tg_op = 'UPDATE' and (v_old - 'updated_at') = (v_new - 'updated_at') then
    return new;
  end if;

  if tg_table_name = 'organizations' then
    v_org := coalesce(new.id, old.id);
  else
    v_org := coalesce((v_new ->> 'organization_id')::uuid, (v_old ->> 'organization_id')::uuid);
  end if;

  v_id := coalesce(v_new ->> 'id', v_old ->> 'id');

  insert into public.audit_logs (organization_id, actor_user_id, action, target_table, target_id, old_values, new_values)
  values (v_org, auth.uid(), lower(tg_table_name) || '.' || lower(tg_op), tg_table_name, v_id, v_old, v_new);

  return coalesce(new, old);
end;
$$;

create trigger audit_organizations after insert or update or delete on public.organizations
  for each row execute function app.audit_row_change();
create trigger audit_organization_members after insert or update or delete on public.organization_members
  for each row execute function app.audit_row_change();
create trigger audit_role_permissions after insert or update or delete on public.role_permissions
  for each row execute function app.audit_row_change();
create trigger audit_branches after insert or update or delete on public.branches
  for each row execute function app.audit_row_change();
create trigger audit_departments after insert or update or delete on public.departments
  for each row execute function app.audit_row_change();
create trigger audit_teams after insert or update or delete on public.teams
  for each row execute function app.audit_row_change();
create trigger audit_shifts after insert or update or delete on public.shifts
  for each row execute function app.audit_row_change();
create trigger audit_employees after insert or update or delete on public.employees
  for each row execute function app.audit_row_change();
create trigger audit_geofences after insert or update or delete on public.geofences
  for each row execute function app.audit_row_change();
create trigger audit_attendance_policies after insert or update or delete on public.attendance_policies
  for each row execute function app.audit_row_change();
create trigger audit_attendance_events after insert on public.attendance_events
  for each row execute function app.audit_row_change();
create trigger audit_attendance_risk_assessments after update on public.attendance_risk_assessments
  for each row execute function app.audit_row_change();
