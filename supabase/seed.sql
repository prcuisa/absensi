-- =============================================================================
-- Absensi by PRCUISA — DEVELOPMENT SEED (local Supabase only: `supabase db reset`)
-- NEVER run against production: it creates accounts with a known password.
--
-- Demo accounts (password for all: Absensi123!)
--   owner@demo.prcuisa.test    Owner
--   hr@demo.prcuisa.test       HR Admin
--   manager@demo.prcuisa.test  Manager (supervises Rina & Budi)
--   rina@demo.prcuisa.test     Employee
--   budi@demo.prcuisa.test     Employee
--   sari@demo.prcuisa.test     Employee (Surabaya branch)
--   audit@demo.prcuisa.test    Auditor
-- =============================================================================

do $$
declare
  v_users jsonb := '[
    ["10000000-0000-4000-8000-000000000001","owner@demo.prcuisa.test","Putri Anggraini"],
    ["10000000-0000-4000-8000-000000000002","hr@demo.prcuisa.test","Hendra Wijaya"],
    ["10000000-0000-4000-8000-000000000003","manager@demo.prcuisa.test","Maya Kusuma"],
    ["10000000-0000-4000-8000-000000000004","rina@demo.prcuisa.test","Rina Lestari"],
    ["10000000-0000-4000-8000-000000000005","budi@demo.prcuisa.test","Budi Santoso"],
    ["10000000-0000-4000-8000-000000000006","sari@demo.prcuisa.test","Sari Dewi"],
    ["10000000-0000-4000-8000-000000000007","audit@demo.prcuisa.test","Agus Pratama"]
  ]';
  u jsonb;
begin
  for u in select * from jsonb_array_elements(v_users) loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
    values (
      '00000000-0000-0000-0000-000000000000', (u->>0)::uuid, 'authenticated', 'authenticated', u->>1,
      extensions.crypt('Absensi123!', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u->>2), now(), now(),
      '', '', '', '')
    on conflict (id) do nothing;

    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values ((u->>0), (u->>0)::uuid, jsonb_build_object('sub', u->>0, 'email', u->>1, 'email_verified', true), 'email', now(), now(), now())
    on conflict do nothing;
  end loop;
end $$;

-- Owner creates the organization through the same RPC the app uses.
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', false);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', false);

do $$
declare
  v_org uuid;
  v_jkt uuid; v_sby uuid;
  v_ops uuid; v_fin uuid; v_it uuid;
  v_reg uuid; v_night uuid;
  v_mgr uuid;
begin
  v_org := public.create_organization('PT Demo Nusantara', 'demo-nusantara', 'Asia/Jakarta', 'Putri Anggraini');

  insert into public.branches (organization_id, name, code, address) values
    (v_org, 'Kantor Pusat Jakarta', 'JKT', 'Jl. Medan Merdeka, Jakarta Pusat') returning id into v_jkt;
  insert into public.branches (organization_id, name, code, address) values
    (v_org, 'Cabang Surabaya', 'SBY', 'Jl. Pemuda, Surabaya') returning id into v_sby;

  insert into public.departments (organization_id, name, code) values (v_org, 'Operasional', 'OPS') returning id into v_ops;
  insert into public.departments (organization_id, name, code) values (v_org, 'Keuangan', 'FIN') returning id into v_fin;
  insert into public.departments (organization_id, name, code) values (v_org, 'Teknologi', 'IT') returning id into v_it;

  select id into v_reg from public.shifts where organization_id = v_org and name = 'Reguler';
  insert into public.shifts (organization_id, name, start_time, end_time, break_minutes, grace_minutes, working_days, overtime_eligible)
    values (v_org, 'Malam Gudang', '22:00', '06:00', 30, 10, '{1,2,3,4,5,6}', true) returning id into v_night;

  insert into public.geofences (organization_id, branch_id, name, address, latitude, longitude, radius_m, allowed_work_modes) values
    (v_org, v_jkt, 'Gedung Kantor Pusat', 'Jakarta Pusat', -6.175392, 106.827153, 120, '{wfo}'),
    (v_org, v_sby, 'Kantor Surabaya', 'Surabaya', -7.265232, 112.743073, 150, '{wfo}');

  update public.employees set branch_id = v_jkt, department_id = v_ops, position = 'Direktur'
   where organization_id = v_org and employee_code = 'EMP-0001';

  insert into public.employees (organization_id, employee_code, full_name, email, position, branch_id, department_id, shift_id, invited_role, join_date) values
    (v_org, 'EMP-0002', 'Hendra Wijaya', 'hr@demo.prcuisa.test', 'HR Manager', v_jkt, v_ops, v_reg, 'hr_admin', '2024-03-01'),
    (v_org, 'EMP-0003', 'Maya Kusuma', 'manager@demo.prcuisa.test', 'Kepala Operasional', v_jkt, v_ops, v_reg, 'manager', '2023-07-17'),
    (v_org, 'EMP-0007', 'Agus Pratama', 'audit@demo.prcuisa.test', 'Internal Auditor', v_jkt, v_fin, v_reg, 'auditor', '2025-01-06');
  select id into v_mgr from public.employees where organization_id = v_org and employee_code = 'EMP-0003';

  insert into public.employees (organization_id, employee_code, full_name, email, position, branch_id, department_id, shift_id, supervisor_id, join_date, employment_type) values
    (v_org, 'EMP-0004', 'Rina Lestari', 'rina@demo.prcuisa.test', 'Staf Operasional', v_jkt, v_ops, v_reg, v_mgr, '2025-02-10', 'permanent'),
    (v_org, 'EMP-0005', 'Budi Santoso', 'budi@demo.prcuisa.test', 'Staf Gudang', v_jkt, v_ops, v_night, v_mgr, '2025-05-19', 'contract'),
    (v_org, 'EMP-0006', 'Sari Dewi', 'sari@demo.prcuisa.test', 'Staf Keuangan', v_sby, v_fin, v_reg, null, '2024-11-04', 'permanent'),
    -- not yet registered: shows the "waiting for signup" state
    (v_org, 'EMP-0008', 'Dimas Saputra', 'dimas@demo.prcuisa.test', 'Developer', v_jkt, v_it, v_reg, null, '2026-11-24', 'intern');
end $$;

-- Historical attendance for the last 10 working days (direct inserts: seed only).
do $$
declare
  v_org uuid := (select id from public.organizations where slug = 'demo-nusantara');
  e record;
  d date;
  v_start timestamptz;
  v_in timestamptz;
  v_out timestamptz;
  v_session uuid;
  v_event uuid;
  v_late int;
  v_lat double precision;
  v_lng double precision;
begin
  for e in
    select emp.id, emp.employee_code, emp.branch_id, s.start_time, s.end_time, s.grace_minutes, s.id as shift_id, s.working_days
    from public.employees emp join public.shifts s on s.id = emp.shift_id
    where emp.organization_id = v_org and emp.user_id is not null and s.end_time > s.start_time
  loop
    for d in select gs::date from generate_series(current_date - 14, current_date - 1, interval '1 day') gs loop
      continue when not (extract(isodow from d)::smallint = any (e.working_days));
      continue when random() < 0.08; -- occasional absence

      v_start := (d + e.start_time) at time zone 'Asia/Jakarta';
      v_in := v_start + make_interval(mins => (floor(random() * 40) - 20)::int);
      v_out := ((d + e.end_time) at time zone 'Asia/Jakarta') + make_interval(mins => floor(random() * 45)::int);
      v_late := greatest(0, floor(extract(epoch from (v_in - v_start)) / 60)::int);
      if v_late <= e.grace_minutes then v_late := 0; end if;

      select latitude + (random() - 0.5) * 0.0008, longitude + (random() - 0.5) * 0.0008 into v_lat, v_lng
        from public.geofences where organization_id = v_org and branch_id = e.branch_id limit 1;

      insert into public.attendance_sessions (organization_id, employee_id, work_date, shift_id, scheduled_start, scheduled_end,
        work_mode, status, check_in_at, check_out_at, break_seconds, late_minutes)
      values (v_org, e.id, d, e.shift_id, v_start, (d + e.end_time) at time zone 'Asia/Jakarta',
        'wfo', 'closed', v_in, v_out, 3600, v_late)
      returning id into v_session;

      insert into public.attendance_events (organization_id, employee_id, session_id, event_type, work_mode, status, occurred_at,
        client_event_id, client_captured_at, latitude, longitude, accuracy_m, location_captured_at,
        geofence_id, distance_m, within_geofence)
      select v_org, e.id, v_session, t.kind::public.attendance_event_type, 'wfo', 'accepted', t.at, gen_random_uuid(), t.at,
             v_lat, v_lng, 8 + random() * 25, t.at, g.id, 15 + random() * 50, true
        from (values ('check_in', v_in), ('check_out', v_out)) as t(kind, at)
        cross join lateral (select id from public.geofences where organization_id = v_org and branch_id = e.branch_id limit 1) g;

      insert into public.attendance_risk_assessments (organization_id, event_id, employee_id, score, level, engine_version)
      select v_org, ae.id, e.id, 0, 'low', 'seed' from public.attendance_events ae where ae.session_id = v_session;

      update public.attendance_sessions s set
        check_in_event_id = (select id from public.attendance_events where session_id = v_session and event_type = 'check_in'),
        check_out_event_id = (select id from public.attendance_events where session_id = v_session and event_type = 'check_out')
      where s.id = v_session;
    end loop;
  end loop;
end $$;

select set_config('request.jwt.claim.sub', '', false);
select set_config('request.jwt.claims', '', false);
