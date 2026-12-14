-- =============================================================================
-- Phase 2: devices, biometric consent/enrollment/verification, attendance v2.
-- Runs in the same psql session after 10_rls_and_attendance.sql (reuses fixtures).
-- =============================================================================
reset role;
select id as org_a from public.organizations where slug = 'acme' \gset
select id as org_b from public.organizations where slug = 'beta' \gset
select id as emp1 from public.employees where email = 'emp1@acme.test' \gset
select id as emp_late from public.employees where email = 'late@acme.test' \gset
select id as emp_hr from public.employees where email = 'hr@acme.test' \gset

-- Permissions -------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000a002');
select tests.eq(app.has_permission(:'org_a', 'biometrics.manage'), true, 'HR can manage biometrics');
select tests.eq(app.has_permission(:'org_a', 'devices.manage'), true, 'HR can manage devices');
select tests.login('00000000-0000-0000-0000-00000000a003');
select tests.eq(app.has_permission(:'org_a', 'devices.manage'), false, 'manager cannot manage devices');
reset role;

-- Devices: written only by the server ----------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000a004');
select tests.expect_error(format($$ insert into public.employee_devices (organization_id, employee_id, key_thumbprint, public_key)
  values (%L, %L, repeat('a', 43), '{}') $$, :'org_a', :'emp1'), 'permission denied');
reset role;

select tests.as_service();
insert into public.employee_devices (organization_id, employee_id, key_thumbprint, public_key, label, status)
  values (:'org_a', :'emp1', repeat('A', 43), '{"kty":"EC"}', 'Chrome di Android', 'pending')
  returning id as dev1 \gset
insert into public.employee_devices (organization_id, employee_id, key_thumbprint, public_key, label, status)
  values (:'org_a', :'emp_late', repeat('B', 43), '{"kty":"EC"}', 'Safari di iOS', 'approved')
  returning id as dev_late \gset
reset role;

select tests.login('00000000-0000-0000-0000-00000000a004');
select tests.eq((select count(*)::int from public.employee_devices), 1, 'employee sees only own device');
select tests.login('00000000-0000-0000-0000-00000000a003');
select tests.eq((select count(*)::int from public.employee_devices where employee_id = :'emp1'), 1, 'manager sees team device');
select tests.eq((select count(*)::int from public.employee_devices where employee_id = :'emp_late'), 0, 'manager cannot see non-team device');
select tests.login('00000000-0000-0000-0000-00000000b001');
select tests.eq((select count(*)::int from public.employee_devices), 0, 'other tenant sees no devices');

-- Device decisions
select tests.login('00000000-0000-0000-0000-00000000a004');
select tests.expect_error(format($$ select public.set_device_status(%L, 'approved') $$, :'dev1'), 'DEV_FORBIDDEN');
select tests.login('00000000-0000-0000-0000-00000000a003');
select tests.expect_error(format($$ select public.set_device_status(%L, 'approved') $$, :'dev1'), 'DEV_FORBIDDEN');
select tests.login('00000000-0000-0000-0000-00000000a002');
select public.set_device_status(:'dev1', 'approved', 'cek ok');
reset role;
select tests.eq((select status::text from public.employee_devices where id = :'dev1'), 'approved', 'HR approves device');
select tests.eq((select actor_user_id from public.audit_logs where target_id = :'dev1' and action = 'employee_devices.update' order by created_at desc limit 1),
  '00000000-0000-0000-0000-00000000a002'::uuid, 'device decision audited with actor');
select tests.login('00000000-0000-0000-0000-00000000a004');
select public.set_device_status(:'dev1', 'revoked');
select tests.login('00000000-0000-0000-0000-00000000a002');
select tests.expect_error(format($$ select public.set_device_status(%L, 'approved') $$, :'dev1'), 'DEV_REVOKED');
reset role;
select tests.eq((select status::text from public.employee_devices where id = :'dev1'), 'revoked', 'employee revokes own device');

-- Consent + enrollment -----------------------------------------------------------------
select tests.as_service();
insert into public.biometric_consents (organization_id, employee_id, user_id, notice_version)
  values (:'org_a', :'emp1', '00000000-0000-0000-0000-00000000a004', 'test') returning id as consent1 \gset
select public.register_biometric_enrollment(jsonb_build_object(
  'organization_id', :'org_a', 'employee_id', :'emp1', 'consent_id', :'consent1', 'provider', 'test',
  'collection_id', 'col-a', 'provider_subject_id', 'face-1', 'status', 'pending',
  'liveness_confidence', 97.5, 'review_image_path', 'a/b.jpg')) as reg1 \gset
reset role;
select (:'reg1'::jsonb ->> 'enrollment_id') as enr1 \gset

select tests.login('00000000-0000-0000-0000-00000000a004');
select tests.expect_error(format($$ select public.register_biometric_enrollment(jsonb_build_object('employee_id', %L)) $$, :'emp1'), 'permission denied');
select tests.eq((select status::text from public.biometric_enrollments where id = :'enr1'), 'pending', 'employee sees own enrollment');
select tests.expect_error(format($$ select review_image_path from public.biometric_enrollments where id = %L $$, :'enr1'), 'permission denied');
select tests.expect_error(format($$ select public.decide_biometric_enrollment(%L, 'active') $$, :'enr1'), 'BIO_FORBIDDEN');
select tests.login('00000000-0000-0000-0000-00000000c001');
select tests.eq((select count(*)::int from public.biometric_enrollments), 0, 'colleague cannot see enrollment');
select tests.login('00000000-0000-0000-0000-00000000b001');
select tests.eq((select count(*)::int from public.biometric_enrollments), 0, 'other tenant cannot see enrollment');

select tests.login('00000000-0000-0000-0000-00000000a002');
select tests.expect_error(format($$ select public.decide_biometric_enrollment(%L, 'rejected', '') $$, :'enr1'), 'BIO_NOTE_REQUIRED');
select public.decide_biometric_enrollment(:'enr1', 'active') as dec1 \gset
reset role;
select tests.eq((:'dec1'::jsonb ->> 'delete_face')::boolean, false, 'approval keeps the face');
select tests.eq((:'dec1'::jsonb ->> 'review_image_path'), 'a/b.jpg', 'approval returns the review image to delete');
select tests.eq((select review_image_path from public.biometric_enrollments where id = :'enr1'), null::text, 'review image path cleared after decision');
select tests.login('00000000-0000-0000-0000-00000000a002');
select tests.expect_error(format($$ select public.decide_biometric_enrollment(%L, 'active') $$, :'enr1'), 'BIO_ALREADY_DECIDED');
reset role;

-- Re-enrollment replaces the live one atomically
select tests.as_service();
select public.register_biometric_enrollment(jsonb_build_object(
  'organization_id', :'org_a', 'employee_id', :'emp1', 'consent_id', :'consent1', 'provider', 'test',
  'collection_id', 'col-a', 'provider_subject_id', 'face-2', 'status', 'active')) as reg2 \gset
reset role;
select tests.eq((:'reg2'::jsonb -> 'replaced' -> 0 ->> 'provider_subject_id'), 'face-1', 'replaced face returned for deletion');
select tests.eq((select count(*)::int from public.biometric_enrollments where employee_id = :'emp1' and status in ('active', 'pending')), 1,
  'one live enrollment per employee');
select (:'reg2'::jsonb ->> 'enrollment_id') as enr2 \gset

-- Employee withdraws: face deleted, consent withdrawn
select tests.login('00000000-0000-0000-0000-00000000a004');
select public.decide_biometric_enrollment(:'enr2', 'revoked') as dec2 \gset
reset role;
select tests.eq((:'dec2'::jsonb ->> 'delete_face')::boolean, true, 'withdrawal deletes the face');
select tests.eq((select withdrawn_at is not null from public.biometric_consents where id = :'consent1'), true, 'consent withdrawn');

-- Exemption (non-biometric alternative)
select tests.login('00000000-0000-0000-0000-00000000a004');
select tests.expect_error(format($$ select public.set_biometric_exemption(%L, true, 'medis') $$, :'emp1'), 'BIO_FORBIDDEN');
select tests.login('00000000-0000-0000-0000-00000000a002');
select tests.expect_error(format($$ select public.set_biometric_exemption(%L, true, '') $$, :'emp1'), 'BIO_NOTE_REQUIRED');
select public.set_biometric_exemption(:'emp1', true, 'Kondisi medis');
reset role;
select tests.eq((select biometric_exempt from public.employees where id = :'emp1'), true, 'HR grants exemption');

-- Face check consumed by attendance ---------------------------------------------------------
select tests.as_service();
insert into public.liveness_sessions (organization_id, employee_id, user_id, provider, provider_session_id, purpose, expires_at)
  values (:'org_a', :'emp_late', '00000000-0000-0000-0000-00000000c001', 'test', 'ls-1', 'attendance', now() + interval '5 minutes')
  returning id as ls1 \gset
insert into public.biometric_verification_logs (organization_id, employee_id, liveness_session_id, purpose, provider, result,
  liveness_confidence, match_similarity, expires_at)
  values (:'org_a', :'emp_late', :'ls1', 'attendance', 'test', 'passed', 98, 99.1, now() + interval '5 minutes')
  returning id as ver1 \gset
insert into public.biometric_verification_logs (organization_id, employee_id, purpose, provider, result, expires_at)
  values (:'org_a', :'emp_late', 'attendance', 'test', 'passed', now() - interval '1 minute') returning id as ver_old \gset
insert into public.biometric_verification_logs (organization_id, employee_id, purpose, provider, result, expires_at)
  values (:'org_a', :'emp1', 'attendance', 'test', 'passed', now() + interval '5 minutes') returning id as ver_other \gset

select tests.expect_error(format($$ select public.record_attendance_event(jsonb_build_object(
  'organization_id', %L, 'employee_id', %L, 'event_type', 'check_in', 'work_mode', 'wfo', 'status', 'accepted',
  'client_event_id', gen_random_uuid(), 'work_date', current_date, 'biometric_verification_id', %L)) $$,
  :'org_a', :'emp_late', :'ver_old'), 'ATT_FACE_VERIFICATION_INVALID');
select tests.expect_error(format($$ select public.record_attendance_event(jsonb_build_object(
  'organization_id', %L, 'employee_id', %L, 'event_type', 'check_in', 'work_mode', 'wfo', 'status', 'accepted',
  'client_event_id', gen_random_uuid(), 'work_date', current_date, 'biometric_verification_id', %L)) $$,
  :'org_a', :'emp_late', :'ver_other'), 'ATT_FACE_VERIFICATION_INVALID');
select tests.expect_error(format($$ select public.record_attendance_event(jsonb_build_object(
  'organization_id', %L, 'employee_id', %L, 'event_type', 'check_in', 'work_mode', 'wfo', 'status', 'accepted',
  'client_event_id', gen_random_uuid(), 'work_date', current_date, 'verification_method', 'gps_face')) $$,
  :'org_a', :'emp_late'), 'ATT_FACE_VERIFICATION_INVALID');
select tests.expect_error(format($$ select public.record_attendance_event(jsonb_build_object(
  'organization_id', %L, 'employee_id', %L, 'event_type', 'check_in', 'work_mode', 'wfo', 'status', 'accepted',
  'client_event_id', gen_random_uuid(), 'work_date', current_date, 'device_id', %L)) $$,
  :'org_a', :'emp_late', :'dev1'), 'ATT_INVALID_PAYLOAD');

select public.record_attendance_event(jsonb_build_object(
  'organization_id', :'org_a', 'employee_id', :'emp_late', 'event_type', 'check_in', 'work_mode', 'wfo', 'status', 'accepted',
  'client_event_id', gen_random_uuid(), 'work_date', current_date, 'verification_method', 'gps_face',
  'biometric_verification_id', :'ver1', 'device_id', :'dev_late')) as r_face \gset
reset role;
select tests.eq((select verification_method::text from public.attendance_events where id = (:'r_face'::jsonb ->> 'event_id')::uuid),
  'gps_face', 'event records face verification');
select tests.eq((select device_id from public.attendance_events where id = (:'r_face'::jsonb ->> 'event_id')::uuid),
  :'dev_late'::uuid, 'event records signing device');
select tests.eq((select attendance_event_id from public.biometric_verification_logs where id = :'ver1'),
  (:'r_face'::jsonb ->> 'event_id')::uuid, 'face check consumed by the event');

select tests.as_service();
select tests.expect_error(format($$ select public.record_attendance_event(jsonb_build_object(
  'organization_id', %L, 'employee_id', %L, 'event_type', 'break_start', 'work_mode', 'wfo', 'status', 'accepted',
  'client_event_id', gen_random_uuid(), 'biometric_verification_id', %L)) $$,
  :'org_a', :'emp_late', :'ver1'), 'ATT_FACE_VERIFICATION_INVALID');
select tests.expect_error(format($$ update public.biometric_verification_logs set match_similarity = 50 where id = %L $$, :'ver1'), 'permission denied|append-only');
select tests.expect_error(format($$ update public.biometric_verification_logs set consumed_at = null where id = %L $$, :'ver1'), 'append-only');
select tests.expect_error(format($$ delete from public.biometric_verification_logs where id = %L $$, :'ver1'), 'permission denied|append-only');
reset role;
select tests.eq((select match_similarity from public.biometric_verification_logs where id = :'ver1'), 99.10::numeric(5,2), 'verification log unchanged');

-- Liveness sessions are invisible to users
select tests.login('00000000-0000-0000-0000-00000000c001');
select tests.expect_error($$ select count(*) from public.liveness_sessions $$, 'permission denied');
select tests.eq((select count(*)::int from public.biometric_verification_logs), 2, 'employee sees only own verification logs');
reset role;

\warn 'ALL DATABASE TESTS PASSED'
