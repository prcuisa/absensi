-- =============================================================================
-- Database tests: tenant isolation, RLS, RBAC, attendance state machine,
-- immutability, audit. Run with scripts/test-db.sh (plain Postgres + stub)
-- or against a local Supabase stack.
-- Every check raises an exception on failure; psql runs with ON_ERROR_STOP.
-- =============================================================================
\set ON_ERROR_STOP 1
\set QUIET 1

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), false);
  if p_uid is null then execute 'set role anon'; else execute 'set role authenticated'; end if;
end $$;

create function tests.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', false);
  execute 'set role service_role';
end $$;

create function tests.expect_error(p_sql text, p_pattern text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm !~* p_pattern then
      raise exception 'expected error matching "%" but got "%" for: %', p_pattern, sqlerrm, p_sql;
    end if;
    return;
  end;
  raise exception 'expected error matching "%" but statement succeeded: %', p_pattern, p_sql;
end $$;

create function tests.eq(p_actual anyelement, p_expected anyelement, p_label text) returns void language plpgsql as $$
begin
  if p_actual is distinct from p_expected then
    raise exception 'FAIL %: expected %, got %', p_label, p_expected, p_actual;
  end if;
  raise notice 'ok - %', p_label;
end $$;

grant execute on all functions in schema tests to anon, authenticated, service_role;
grant select on all tables in schema auth to service_role;

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000a001', 'owner@acme.test', now(), '{"full_name":"Ayu Owner"}'),
  ('00000000-0000-0000-0000-00000000a002', 'hr@acme.test',    now(), '{"full_name":"Hana HR"}'),
  ('00000000-0000-0000-0000-00000000a003', 'mgr@acme.test',   now(), '{"full_name":"Made Manager"}'),
  ('00000000-0000-0000-0000-00000000a004', 'emp1@acme.test',  now(), '{"full_name":"Eka Employee"}'),
  ('00000000-0000-0000-0000-00000000a005', 'emp2@acme.test',  now(), '{"full_name":"Dwi Employee"}'),
  ('00000000-0000-0000-0000-00000000b001', 'owner@beta.test', now(), '{"full_name":"Budi Owner"}'),
  ('00000000-0000-0000-0000-00000000c001', 'late@acme.test',  null,  '{"full_name":"Late Confirm"}');

-- profiles were created by trigger
select tests.eq((select count(*)::int from public.profiles), 7, 'profile created for every auth user');

-- Unconfirmed user cannot create an organization
select tests.login('00000000-0000-0000-0000-00000000c001');
select tests.expect_error($$ select public.create_organization('Nope', 'nope') $$, 'ATT_EMAIL_NOT_CONFIRMED');
reset role;

-- Owners create their organizations
select tests.login('00000000-0000-0000-0000-00000000a001');
select public.create_organization('Acme Indonesia', 'acme', 'Asia/Jakarta', 'Ayu Owner') as org_a \gset
select tests.login('00000000-0000-0000-0000-00000000b001');
select public.create_organization('Beta Corp', 'beta', 'Asia/Makassar') as org_b \gset
reset role;

select tests.eq(
  (select role::text from public.organization_members where organization_id = :'org_a' and user_id = '00000000-0000-0000-0000-00000000a001'),
  'owner', 'creator is owner');
select tests.eq(
  (select user_id from public.employees where organization_id = :'org_a' and employee_code = 'EMP-0001'),
  '00000000-0000-0000-0000-00000000a001'::uuid, 'owner employee record linked');

-- Duplicate slug rejected
select tests.login('00000000-0000-0000-0000-00000000b001');
select tests.expect_error($$ select public.create_organization('Acme Clone', 'acme') $$, 'duplicate key');
reset role;

-- Owner A sets up staff (confirmed users link immediately)
select tests.login('00000000-0000-0000-0000-00000000a001');
insert into public.branches (organization_id, name) values (:'org_a', 'Kantor Pusat');
insert into public.employees (organization_id, employee_code, full_name, email, invited_role)
  values (:'org_a', 'EMP-0002', 'Hana HR', 'HR@acme.test', 'hr_admin');
insert into public.employees (organization_id, employee_code, full_name, email, invited_role)
  values (:'org_a', 'EMP-0003', 'Made Manager', 'mgr@acme.test', 'manager');
insert into public.employees (organization_id, employee_code, full_name, email, supervisor_id)
  values (:'org_a', 'EMP-0004', 'Eka Employee', 'emp1@acme.test',
          (select id from public.employees where organization_id = :'org_a' and employee_code = 'EMP-0003'));
insert into public.employees (organization_id, employee_code, full_name, email)
  values (:'org_a', 'EMP-0005', 'Dwi Employee', 'emp2@acme.test');
insert into public.employees (organization_id, employee_code, full_name, email)
  values (:'org_a', 'EMP-0006', 'Late Confirm', 'late@acme.test');
reset role;

select id as emp1 from public.employees where email = 'emp1@acme.test' \gset
select id as emp2 from public.employees where email = 'emp2@acme.test' \gset
select id as emp_mgr from public.employees where email = 'mgr@acme.test' \gset
select id as shift_a from public.shifts where organization_id = :'org_a' limit 1 \gset

select tests.eq((select role::text from public.organization_members
  where user_id = '00000000-0000-0000-0000-00000000a002' and organization_id = :'org_a'), 'hr_admin', 'HR linked with invited role');
select tests.eq((select email from public.employees where id = (select id from public.employees where employee_code='EMP-0002' and organization_id = :'org_a')),
  'hr@acme.test', 'employee email normalized to lower case');
select tests.eq((select user_id from public.employees where email = 'late@acme.test'), null::uuid, 'unconfirmed account NOT linked');

-- Confirming the email links the account
update auth.users set email_confirmed_at = now() where id = '00000000-0000-0000-0000-00000000c001';
select tests.eq((select user_id from public.employees where email = 'late@acme.test'),
  '00000000-0000-0000-0000-00000000c001'::uuid, 'account linked after email confirmation');
select tests.eq((select role::text from public.organization_members where user_id = '00000000-0000-0000-0000-00000000c001'),
  'employee', 'membership granted after confirmation');

-- ---------------------------------------------------------------------------
-- Tenant isolation
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000b001');
select tests.eq((select count(*)::int from public.employees where organization_id = :'org_a'), 0, 'org B cannot see org A employees');
select tests.eq((select count(*)::int from public.organizations), 1, 'org B sees only its own organization');
select tests.eq((select count(*)::int from public.shifts where organization_id = :'org_a'), 0, 'org B cannot see org A shifts');
select tests.eq((select count(*)::int from public.audit_logs where organization_id = :'org_a'), 0, 'org B cannot see org A audit log');
select tests.expect_error(format($$ insert into public.employees (organization_id, employee_code, full_name, email)
  values (%L, 'X-1', 'Intruder', 'x@beta.test') $$, :'org_a'), 'row-level security');
select tests.expect_error(format($$ insert into public.branches (organization_id, name) values (%L, 'Hacked') $$, :'org_a'), 'row-level security');
-- updates on invisible rows silently affect nothing
update public.organizations set name = 'pwned' where id = :'org_a';
reset role;
select tests.eq((select name from public.organizations where id = :'org_a'), 'Acme Indonesia', 'org B cannot rename org A');

-- Cross-tenant references are blocked by composite foreign keys
select tests.login('00000000-0000-0000-0000-00000000b001');
select tests.expect_error(format($$ insert into public.employees (organization_id, employee_code, full_name, email, shift_id)
  values (%L, 'B-1', 'Beta Person', 'p@beta.test', %L) $$, :'org_b', :'shift_a'), 'foreign key');
reset role;

-- anon has no access at all
select tests.login(null);
select tests.expect_error($$ select * from public.employees $$, 'permission denied');
select tests.expect_error($$ select * from public.organizations $$, 'permission denied');
select tests.expect_error($$ select public.create_organization('x','xx') $$, 'permission denied');
reset role;

-- ---------------------------------------------------------------------------
-- Resource-level visibility
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000a004'); -- emp1
select tests.eq((select count(*)::int from public.employees), 1, 'employee sees only own employee record');
select tests.eq((select count(*)::int from public.audit_logs), 0, 'employee cannot read audit log');
select tests.expect_error(format($$ insert into public.branches (organization_id, name) values (%L, 'Nope') $$, :'org_a'), 'row-level security');
-- cannot escalate own role (no update policy matches; zero rows)
update public.organization_members set role = 'owner' where user_id = '00000000-0000-0000-0000-00000000a004';
select tests.eq((select role::text from public.organization_members where user_id = '00000000-0000-0000-0000-00000000a004'), 'employee', 'employee cannot self-promote');
select tests.expect_error($$ update public.profiles set is_platform_admin = true $$, 'permission denied');
select tests.expect_error(format($$ update public.employees set user_id = '00000000-0000-0000-0000-00000000a001' where id = %L $$, :'emp1'), 'permission denied');
reset role;

select tests.login('00000000-0000-0000-0000-00000000a003'); -- manager
select tests.eq((select count(*)::int from public.employees), 2, 'manager sees self + direct report');
select tests.eq((select count(*)::int from public.employees where id = :'emp2'), 0, 'manager cannot see non-report');
reset role;

select tests.login('00000000-0000-0000-0000-00000000a002'); -- HR
select tests.eq((select count(*)::int from public.employees), 6, 'HR sees all employees in org');
select tests.expect_error(format($$ insert into public.employees (organization_id, employee_code, full_name, email, invited_role)
  values (%L, 'EMP-0099', 'Wannabe Owner', 'own@acme.test', 'owner') $$, :'org_a'), 'Only an owner can invite');
select tests.expect_error($$ update public.organization_members set role = 'manager' where user_id = '00000000-0000-0000-0000-00000000a001' $$,
  'Only an owner can grant or revoke');
select tests.expect_error($$ update public.organization_members set role = 'owner' where user_id = '00000000-0000-0000-0000-00000000a004' $$,
  'Only an owner can grant or revoke');
select tests.expect_error($$ update public.organization_members set role = 'employee' where user_id = '00000000-0000-0000-0000-00000000a002' $$,
  'cannot change your own role');
-- HR can promote employee to manager
update public.organization_members set role = 'manager' where user_id = '00000000-0000-0000-0000-00000000c001';
reset role;
select tests.eq((select role::text from public.organization_members where user_id = '00000000-0000-0000-0000-00000000c001'), 'manager', 'HR can change employee role');

-- Last owner protection (holds even for internal / service-role writes)
select set_config('request.jwt.claim.sub', '', false);
select tests.expect_error(format($$ update public.organization_members set role = 'hr_admin'
  where organization_id = %L and user_id = '00000000-0000-0000-0000-00000000a001' $$, :'org_a'), 'at least one active owner');

-- ---------------------------------------------------------------------------
-- Attendance: only the server (service role) can record
-- ---------------------------------------------------------------------------
update public.attendance_policies set min_seconds_between_events = 0 where organization_id = :'org_a';

select tests.login('00000000-0000-0000-0000-00000000a004');
select tests.expect_error(format($$ select public.record_attendance_event(jsonb_build_object(
  'organization_id', %L, 'employee_id', %L, 'event_type', 'check_in', 'work_mode', 'wfo',
  'status', 'accepted', 'client_event_id', gen_random_uuid())) $$, :'org_a', :'emp1'), 'permission denied');
select tests.expect_error(format($$ insert into public.attendance_events
  (organization_id, employee_id, event_type, work_mode, status, client_event_id)
  values (%L, %L, 'check_in', 'wfo', 'accepted', gen_random_uuid()) $$, :'org_a', :'emp1'), 'permission denied');
reset role;

select tests.as_service();
select public.record_attendance_event(jsonb_build_object(
  'organization_id', :'org_a', 'employee_id', :'emp1', 'event_type', 'check_in', 'work_mode', 'wfo',
  'status', 'flagged', 'client_event_id', '11111111-1111-1111-1111-111111111111',
  'client_captured_at', '2000-01-01T00:00:00Z',
  'work_date', current_date, 'shift_id', :'shift_a',
  'scheduled_start', now() - interval '30 minutes', 'scheduled_end', now() + interval '8 hours',
  'latitude', -6.2, 'longitude', 106.8, 'accuracy_m', 15,
  'risk_score', 40, 'risk_level', 'medium',
  'triggered_rules', '[{"code":"GPS_LOW_ACCURACY","weight":40}]'::jsonb, 'engine_version', 'test'
)) as r1 \gset
reset role;

select tests.eq((:'r1'::jsonb ->> 'replay')::boolean, false, 'check-in recorded');
select tests.eq((:'r1'::jsonb ->> 'late_minutes')::int >= 29, true, 'late minutes computed from server time');
select tests.eq((select occurred_at > now() - interval '1 minute' from public.attendance_events
  where client_event_id = '11111111-1111-1111-1111-111111111111'), true, 'official timestamp is server time, not client claim');

-- Idempotent replay
select tests.as_service();
select public.record_attendance_event(jsonb_build_object(
  'organization_id', :'org_a', 'employee_id', :'emp1', 'event_type', 'check_in', 'work_mode', 'wfo',
  'status', 'accepted', 'client_event_id', '11111111-1111-1111-1111-111111111111', 'work_date', current_date)) as r2 \gset
reset role;
select tests.eq((:'r2'::jsonb ->> 'replay')::boolean, true, 'replayed client event is idempotent');
select tests.eq((select count(*)::int from public.attendance_events where employee_id = :'emp1'), 1, 'no duplicate event on replay');

-- Duplicate check-in
select tests.as_service();
select tests.expect_error(format($$ select public.record_attendance_event(jsonb_build_object(
  'organization_id', %L, 'employee_id', %L, 'event_type', 'check_in', 'work_mode', 'wfo',
  'status', 'accepted', 'client_event_id', gen_random_uuid(), 'work_date', current_date)) $$, :'org_a', :'emp1'),
  'ATT_ALREADY_CHECKED_IN');
-- Break without check-in for emp2
select tests.expect_error(format($$ select public.record_attendance_event(jsonb_build_object(
  'organization_id', %L, 'employee_id', %L, 'event_type', 'break_start', 'work_mode', 'wfo',
  'status', 'accepted', 'client_event_id', gen_random_uuid())) $$, :'org_a', :'emp2'), 'ATT_NOT_CHECKED_IN');
-- Cross-tenant: employee of org A recorded under org B
select tests.expect_error(format($$ select public.record_attendance_event(jsonb_build_object(
  'organization_id', %L, 'employee_id', %L, 'event_type', 'check_in', 'work_mode', 'wfo',
  'status', 'accepted', 'client_event_id', gen_random_uuid(), 'work_date', current_date)) $$, :'org_b', :'emp1'),
  'ATT_EMPLOYEE_INACTIVE');
-- Break + check-out
select public.record_attendance_event(jsonb_build_object('organization_id', :'org_a', 'employee_id', :'emp1',
  'event_type', 'break_start', 'work_mode', 'wfo', 'status', 'accepted', 'client_event_id', gen_random_uuid()));
select tests.expect_error(format($$ select public.record_attendance_event(jsonb_build_object(
  'organization_id', %L, 'employee_id', %L, 'event_type', 'break_start', 'work_mode', 'wfo',
  'status', 'accepted', 'client_event_id', gen_random_uuid())) $$, :'org_a', :'emp1'), 'ATT_BREAK_ALREADY_STARTED');
select public.record_attendance_event(jsonb_build_object('organization_id', :'org_a', 'employee_id', :'emp1',
  'event_type', 'check_out', 'work_mode', 'wfo', 'status', 'accepted', 'client_event_id', gen_random_uuid())) as r3 \gset
reset role;
select tests.eq((:'r3'::jsonb ->> 'early_leave_minutes')::int > 400, true, 'early departure computed');
select tests.eq((select status::text from public.attendance_sessions where employee_id = :'emp1'), 'closed', 'session closed on check-out');

-- Rejected attempts are logged but do not open a session
select tests.as_service();
select public.record_attendance_event(jsonb_build_object('organization_id', :'org_a', 'employee_id', :'emp2',
  'event_type', 'check_in', 'work_mode', 'wfo', 'status', 'rejected', 'client_event_id', gen_random_uuid(),
  'work_date', current_date, 'risk_score', 90, 'risk_level', 'critical'));
reset role;
select tests.eq((select count(*)::int from public.attendance_sessions where employee_id = :'emp2'), 0, 'rejected attempt opens no session');
select tests.eq((select count(*)::int from public.attendance_events where employee_id = :'emp2' and status = 'rejected'), 1, 'rejected attempt kept for audit');

-- Immutability: nobody can edit or delete attendance events
select tests.as_service();
select tests.expect_error(format($$ update public.attendance_events set occurred_at = now() - interval '2 hours' where employee_id = %L $$, :'emp1'), 'permission denied|not allowed');
select tests.expect_error(format($$ delete from public.attendance_events where employee_id = %L $$, :'emp1'), 'permission denied|not allowed');
select tests.expect_error($$ delete from public.audit_logs $$, 'permission denied|not allowed');
reset role;
select tests.expect_error(format($$ update public.attendance_events set status = 'accepted' where employee_id = %L $$, :'emp1'), 'append-only');
select tests.expect_error($$ delete from public.audit_logs $$, 'append-only');

-- Attendance visibility
select tests.login('00000000-0000-0000-0000-00000000a005'); -- emp2
select tests.eq((select count(*)::int from public.attendance_events where employee_id = :'emp1'), 0, 'employee cannot see colleague attendance');
reset role;
select tests.login('00000000-0000-0000-0000-00000000a003'); -- manager
select tests.eq((select count(*)::int from public.attendance_events where employee_id = :'emp1') > 0, true, 'manager sees team attendance');
select tests.eq((select count(*)::int from public.attendance_events where employee_id = :'emp2'), 0, 'manager cannot see non-team attendance');
reset role;
select tests.login('00000000-0000-0000-0000-00000000b001');
select tests.eq((select count(*)::int from public.attendance_events), 0, 'other tenant sees no attendance');
reset role;

-- ---------------------------------------------------------------------------
-- Review workflow
-- ---------------------------------------------------------------------------
select id as ev1 from public.attendance_events where client_event_id = '11111111-1111-1111-1111-111111111111' \gset

select tests.login('00000000-0000-0000-0000-00000000a004'); -- emp1 reviewing self
select tests.expect_error(format($$ select public.review_attendance_event(%L, 'approved') $$, :'ev1'), 'ATT_FORBIDDEN');
reset role;
select tests.login('00000000-0000-0000-0000-00000000b001'); -- other tenant
select tests.expect_error(format($$ select public.review_attendance_event(%L, 'approved') $$, :'ev1'), 'ATT_FORBIDDEN');
reset role;
select tests.login('00000000-0000-0000-0000-00000000a003'); -- manager of emp1
select tests.expect_error(format($$ select public.review_attendance_event(%L, 'rejected', '') $$, :'ev1'), 'ATT_NOTE_REQUIRED');
select public.review_attendance_event(:'ev1', 'approved', 'Lokasi sudah dicek');
select tests.expect_error(format($$ select public.review_attendance_event(%L, 'rejected', 'again') $$, :'ev1'), 'ATT_ALREADY_REVIEWED');
reset role;
select tests.eq((select review_status::text from public.attendance_risk_assessments where event_id = :'ev1'), 'approved', 'review stored');
select tests.eq((select has_flags from public.attendance_sessions where employee_id = :'emp1'), false, 'session flag cleared after review');

-- ---------------------------------------------------------------------------
-- Audit trail
-- ---------------------------------------------------------------------------
select tests.eq((select count(*)::int > 0 from public.audit_logs where action = 'attendance_risk_assessments.update'
  and actor_user_id = '00000000-0000-0000-0000-00000000a003'), true, 'review audited with actor');
select tests.eq((select count(*)::int > 0 from public.audit_logs where action = 'organization_members.update'
  and organization_id = :'org_a'), true, 'role change audited');
select tests.login('00000000-0000-0000-0000-00000000a002'); -- HR has audit.read
select tests.eq((select count(*)::int > 0 from public.audit_logs), true, 'HR can read org audit log');
select tests.eq((select count(*)::int from public.audit_logs where organization_id = :'org_b'), 0, 'HR cannot read other tenant audit log');
reset role;

-- Suspended members lose access immediately
select tests.login('00000000-0000-0000-0000-00000000a001');
update public.organization_members set status = 'suspended' where user_id = '00000000-0000-0000-0000-00000000a005';
reset role;
select tests.login('00000000-0000-0000-0000-00000000a005');
select tests.eq((select count(*)::int from public.employees), 0, 'suspended member sees nothing');
select tests.eq((select count(*)::int from public.organizations), 0, 'suspended member sees no organization');
reset role;

\warn 'core database tests passed'
