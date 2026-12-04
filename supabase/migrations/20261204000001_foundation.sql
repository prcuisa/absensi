-- =============================================================================
-- Absensi by PRCUISA — 0001 Foundation
-- Enums, private helper schema, shared trigger functions.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- Private schema for helpers used by RLS policies and triggers.
-- It is NOT exposed through the Data API (PostgREST), so these functions
-- cannot be called directly from the browser.
create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.app_role as enum ('owner', 'hr_admin', 'manager', 'employee', 'auditor');

create type public.member_status as enum ('active', 'suspended');

create type public.employment_status as enum ('active', 'probation', 'inactive', 'terminated');

create type public.employment_type as enum ('permanent', 'contract', 'intern', 'freelance', 'daily');

create type public.attendance_event_type as enum ('check_in', 'check_out', 'break_start', 'break_end');

create type public.work_mode as enum ('wfo', 'wfh', 'wfa', 'field', 'business_trip');

-- accepted      : passed all checks
-- flagged       : recorded but needs HR review (medium/high risk)
-- pending_review: delayed offline submission, recorded but unverified
-- rejected      : not counted (critical risk / policy violation); kept for audit
create type public.attendance_status as enum ('accepted', 'flagged', 'pending_review', 'rejected');

create type public.risk_level as enum ('low', 'medium', 'high', 'critical');

create type public.review_status as enum ('not_required', 'pending', 'approved', 'rejected');

create type public.verification_method as enum ('gps', 'gps_face', 'qr', 'manual');

create type public.session_status as enum ('open', 'closed');

create type public.geofence_violation_action as enum ('flag', 'reject');

-- -----------------------------------------------------------------------------
-- Shared trigger: maintain updated_at
-- -----------------------------------------------------------------------------
create or replace function app.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Shared trigger: reject UPDATE / DELETE (append-only tables)
create or replace function app.prevent_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% on %.% is not allowed: table is append-only',
    tg_op, tg_table_schema, tg_table_name
    using errcode = 'insufficient_privilege';
end;
$$;
