-- The risk row references attendance_events through (organization_id, event_id), but only
-- event_id was unique, so PostgREST embedded it as an array. A unique key matching the
-- foreign key columns makes the relationship one-to-one (embedded as an object).
alter table public.attendance_risk_assessments
  add constraint attendance_risk_assessments_org_event_key unique (organization_id, event_id);
