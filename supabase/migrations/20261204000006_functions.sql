-- =============================================================================
-- Absensi by PRCUISA — 0006 Authorization helpers & business functions
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Authorization helpers (schema app = not exposed via the Data API)
-- -----------------------------------------------------------------------------

-- Role of the current user in an organization, NULL when not an active member
-- of an active organization.
create or replace function app.member_role(p_org uuid)
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.organization_members m
  join public.organizations o on o.id = m.organization_id
  where m.organization_id = p_org
    and m.user_id = (select auth.uid())
    and m.status = 'active'
    and o.is_active
    and o.deleted_at is null
$$;

create or replace function app.is_member(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.member_role(p_org) is not null
$$;

-- Effective permission check. Org-specific role mappings replace the platform
-- defaults for that role when present.
create or replace function app.has_permission(p_org uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with r as (select app.member_role(p_org) as role)
  select coalesce((
    select exists (
      select 1
      from public.role_permissions rp, r
      where rp.role = r.role
        and rp.permission_key = p_permission
        and (
          rp.organization_id = p_org
          or (
            rp.organization_id is null
            and not exists (
              select 1 from public.role_permissions o
              where o.organization_id = p_org and o.role = r.role
            )
          )
        )
    )
    from r where r.role is not null
  ), false)
$$;

create or replace function app.current_employee_id(p_org uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id from public.employees e
  where e.organization_id = p_org and e.user_id = (select auth.uid())
$$;

create or replace function app.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_platform_admin from public.profiles p where p.id = (select auth.uid())), false)
$$;

-- Resource-level check: may the current user see this employee?
create or replace function app.can_view_employee(p_org uuid, p_employee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.is_member(p_org) and (
    app.has_permission(p_org, 'employees.read')
    or exists (
      select 1 from public.employees e
      where e.id = p_employee and e.organization_id = p_org
        and (
          e.user_id = (select auth.uid())
          or (app.has_permission(p_org, 'employees.read_team')
              and e.supervisor_id = app.current_employee_id(p_org))
        )
    )
  )
$$;

-- Resource-level check: may the current user see this employee's attendance?
create or replace function app.can_view_attendance(p_org uuid, p_employee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.is_member(p_org) and (
    app.has_permission(p_org, 'attendance.read_all')
    or exists (
      select 1 from public.employees e
      where e.id = p_employee and e.organization_id = p_org
        and (
          e.user_id = (select auth.uid())
          or (app.has_permission(p_org, 'attendance.read_team')
              and e.supervisor_id = app.current_employee_id(p_org))
        )
    )
  )
$$;

-- Resource-level check: may the current user review this employee's attendance?
create or replace function app.can_review_attendance(p_org uuid, p_employee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.has_permission(p_org, 'attendance.review')
    -- nobody reviews their own attendance
    and not exists (select 1 from public.employees e where e.id = p_employee and e.user_id = (select auth.uid()))
    and (
      app.has_permission(p_org, 'attendance.read_all')
      or exists (
        select 1 from public.employees e
        where e.id = p_employee and e.organization_id = p_org
          and e.supervisor_id = app.current_employee_id(p_org)
      )
    )
$$;

grant execute on all functions in schema app to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Account <-> employee linking
-- An employee record created by HR is linked to a user account only when the
-- account's email is CONFIRMED and matches. Linking grants membership with the
-- employee's invited_role.
-- -----------------------------------------------------------------------------
create or replace function app.employees_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role public.app_role;
begin
  new.email := lower(trim(new.email));

  -- Only owners may invite owners (service role / internal calls have no auth.uid()).
  if (select auth.uid()) is not null
     and new.invited_role = 'owner'
     and (tg_op = 'INSERT' or old.invited_role is distinct from 'owner') then
    v_caller_role := app.member_role(new.organization_id);
    if v_caller_role is distinct from 'owner' then
      raise exception 'Only an owner can invite another owner' using errcode = 'insufficient_privilege';
    end if;
  end if;

  if new.user_id is null then
    select u.id into new.user_id
    from auth.users u
    where lower(u.email) = new.email
      and u.email_confirmed_at is not null
      and not exists (
        select 1 from public.employees e2
        where e2.organization_id = new.organization_id and e2.user_id = u.id
      )
    limit 1;
  end if;

  return new;
end;
$$;

create trigger employees_before_write
  before insert or update of email, invited_role on public.employees
  for each row execute function app.employees_before_write();

create or replace function app.employees_grant_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is not null and (tg_op = 'INSERT' or old.user_id is distinct from new.user_id) then
    insert into public.organization_members (organization_id, user_id, role)
    values (new.organization_id, new.user_id, new.invited_role)
    on conflict (organization_id, user_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger employees_grant_membership
  after insert or update of user_id on public.employees
  for each row execute function app.employees_grant_membership();

create or replace function app.handle_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.profiles (id, full_name)
    values (new.id, nullif(left(trim(new.raw_user_meta_data ->> 'full_name'), 120), ''))
    on conflict (id) do nothing;
  end if;

  if new.email_confirmed_at is not null then
    update public.employees e
       set user_id = new.id
     where e.user_id is null
       and lower(e.email) = lower(new.email)
       and e.employment_status in ('active', 'probation')
       and not exists (
         select 1 from public.employees e2
         where e2.organization_id = e.organization_id and e2.user_id = new.id
       );
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_auth_user();

create trigger on_auth_user_confirmed
  after update of email_confirmed_at, email on auth.users
  for each row execute function app.handle_auth_user();

-- -----------------------------------------------------------------------------
-- Role-change guard on organization_members
-- -----------------------------------------------------------------------------
create or replace function app.organization_members_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_caller_role public.app_role;
  v_owner_count integer;
begin
  if new.organization_id <> old.organization_id or new.user_id <> old.user_id then
    raise exception 'Membership organization and user cannot be changed' using errcode = 'insufficient_privilege';
  end if;

  if v_caller is not null then
    v_caller_role := app.member_role(new.organization_id);

    if old.user_id = v_caller and (new.role <> old.role or new.status <> old.status) then
      raise exception 'You cannot change your own role or access' using errcode = 'insufficient_privilege';
    end if;

    if (old.role = 'owner' or new.role = 'owner') and new.role is distinct from old.role
       and v_caller_role is distinct from 'owner' then
      raise exception 'Only an owner can grant or revoke the owner role' using errcode = 'insufficient_privilege';
    end if;

    if old.role = 'owner' and new.status <> old.status and v_caller_role is distinct from 'owner' then
      raise exception 'Only an owner can suspend an owner' using errcode = 'insufficient_privilege';
    end if;
  end if;

  if old.role = 'owner' and old.status = 'active' and (new.role <> 'owner' or new.status <> 'active') then
    select count(*) into v_owner_count
    from public.organization_members
    where organization_id = old.organization_id and role = 'owner' and status = 'active';
    if v_owner_count <= 1 then
      raise exception 'An organization must keep at least one active owner' using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

create trigger organization_members_guard
  before update on public.organization_members
  for each row execute function app.organization_members_guard();

-- -----------------------------------------------------------------------------
-- RPC: create_organization — onboarding for a confirmed user
-- -----------------------------------------------------------------------------
create or replace function public.create_organization(
  p_name text,
  p_slug text,
  p_timezone text default 'Asia/Jakarta',
  p_full_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_confirmed timestamptz;
  v_org uuid;
  v_shift uuid;
  v_name text;
begin
  if v_uid is null then
    raise exception 'ATT_NOT_AUTHENTICATED' using errcode = 'insufficient_privilege';
  end if;

  select u.email, u.email_confirmed_at into v_email, v_confirmed from auth.users u where u.id = v_uid;
  if v_confirmed is null then
    raise exception 'ATT_EMAIL_NOT_CONFIRMED' using errcode = 'insufficient_privilege';
  end if;

  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'ATT_INVALID_TIMEZONE' using errcode = 'invalid_parameter_value';
  end if;

  if (select count(*) from public.organizations o
      where o.created_by = v_uid and o.created_at > now() - interval '1 day') >= 3 then
    raise exception 'ATT_RATE_LIMITED' using errcode = 'P0001';
  end if;

  v_name := coalesce(
    nullif(trim(p_full_name), ''),
    (select p.full_name from public.profiles p where p.id = v_uid),
    split_part(v_email, '@', 1)
  );

  insert into public.organizations (name, slug, timezone, created_by)
  values (trim(p_name), lower(trim(p_slug)), p_timezone, v_uid)
  returning id into v_org;

  insert into public.organization_members (organization_id, user_id, role)
  values (v_org, v_uid, 'owner');

  insert into public.attendance_policies (organization_id) values (v_org);

  insert into public.shifts (organization_id, name, start_time, end_time, break_minutes, grace_minutes)
  values (v_org, 'Reguler', '08:00', '17:00', 60, 10)
  returning id into v_shift;

  insert into public.employees (organization_id, employee_code, full_name, email, invited_role, shift_id, position, join_date)
  values (v_org, 'EMP-0001', v_name, v_email, 'owner', v_shift, 'Owner', current_date);

  update public.profiles set full_name = coalesce(full_name, v_name) where id = v_uid;

  return v_org;
end;
$$;

revoke all on function public.create_organization(text, text, text, text) from public, anon;
grant execute on function public.create_organization(text, text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- RPC: record_attendance_event — SERVICE ROLE ONLY.
-- Called by the Next.js server after it has authenticated the user, resolved
-- the employee and evaluated geofence + risk. The database:
--   * assigns the official timestamp (now()), never the client's
--   * guarantees idempotency (employee_id, client_event_id)
--   * serializes concurrent submissions per employee (row lock)
--   * enforces the attendance state machine and rate limit
--   * computes lateness / early departure from the shift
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
    geofence_id, distance_m, within_geofence, ip_address, user_agent)
  values (
    v_org, v_emp, v_session_id, v_type, v_mode, v_status, 'gps',
    v_now, v_client_event, (p ->> 'client_captured_at')::timestamptz, coalesce((p ->> 'submitted_offline')::boolean, false),
    (p ->> 'latitude')::double precision, (p ->> 'longitude')::double precision,
    (p ->> 'accuracy_m')::double precision, (p ->> 'location_captured_at')::timestamptz,
    (p ->> 'geofence_id')::uuid, (p ->> 'distance_m')::double precision, (p ->> 'within_geofence')::boolean,
    (p ->> 'ip_address')::inet, left(p ->> 'user_agent', 512))
  returning id into v_event_id;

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

-- -----------------------------------------------------------------------------
-- RPC: review_attendance_event — HR / manager decision on a flagged event
-- -----------------------------------------------------------------------------
create or replace function public.review_attendance_event(
  p_event_id uuid,
  p_decision public.review_status,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_risk public.attendance_risk_assessments%rowtype;
  v_event public.attendance_events%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'ATT_NOT_AUTHENTICATED' using errcode = 'insufficient_privilege';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'ATT_INVALID_DECISION' using errcode = 'invalid_parameter_value';
  end if;
  if p_decision = 'rejected' and char_length(coalesce(trim(p_note), '')) < 3 then
    raise exception 'ATT_NOTE_REQUIRED' using errcode = 'invalid_parameter_value';
  end if;

  select * into v_event from public.attendance_events where id = p_event_id;
  if not found then
    raise exception 'ATT_NOT_FOUND' using errcode = 'P0001';
  end if;

  if not app.can_review_attendance(v_event.organization_id, v_event.employee_id) then
    raise exception 'ATT_FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;

  select * into v_risk from public.attendance_risk_assessments where event_id = p_event_id for update;
  if v_risk.review_status <> 'pending' then
    raise exception 'ATT_ALREADY_REVIEWED' using errcode = 'P0001';
  end if;

  update public.attendance_risk_assessments
     set review_status = p_decision,
         reviewed_by = (select auth.uid()),
         reviewed_at = now(),
         review_note = nullif(trim(p_note), '')
   where id = v_risk.id;

  if v_event.session_id is not null then
    update public.attendance_sessions s
       set invalidated = s.invalidated or (p_decision = 'rejected' and v_event.event_type = 'check_in'),
           has_flags = exists (
             select 1 from public.attendance_events ae
             join public.attendance_risk_assessments ra on ra.event_id = ae.id
             where ae.session_id = s.id and ra.review_status = 'pending')
     where s.id = v_event.session_id;
  end if;
end;
$$;

revoke all on function public.review_attendance_event(uuid, public.review_status, text) from public, anon;
grant execute on function public.review_attendance_event(uuid, public.review_status, text) to authenticated;

-- -----------------------------------------------------------------------------
-- RPC: log_security_event — SERVICE ROLE ONLY (failed logins, fraud alerts...)
-- -----------------------------------------------------------------------------
create or replace function public.log_security_event(
  p_event_type text,
  p_severity public.risk_level default 'low',
  p_user_id uuid default null,
  p_organization_id uuid default null,
  p_details jsonb default '{}'::jsonb,
  p_ip inet default null,
  p_user_agent text default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.security_events (organization_id, user_id, event_type, severity, details, ip_address, user_agent)
  values (p_organization_id, p_user_id, p_event_type, p_severity, coalesce(p_details, '{}'::jsonb), p_ip, left(p_user_agent, 512));
$$;

revoke all on function public.log_security_event(text, public.risk_level, uuid, uuid, jsonb, inet, text) from public, anon, authenticated;
grant execute on function public.log_security_event(text, public.risk_level, uuid, uuid, jsonb, inet, text) to service_role;
