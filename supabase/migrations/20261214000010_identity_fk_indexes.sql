-- Covering indexes for the composite (organization_id, …) foreign keys added in 0009.
create index if not exists biometric_consents_org_employee_idx on public.biometric_consents (organization_id, employee_id);
create index if not exists biometric_enrollments_org_employee_idx on public.biometric_enrollments (organization_id, employee_id);
create index if not exists biometric_verification_org_employee_idx on public.biometric_verification_logs (organization_id, employee_id);
create index if not exists biometric_verification_org_liveness_idx on public.biometric_verification_logs (organization_id, liveness_session_id);
create index if not exists employee_devices_org_employee_idx on public.employee_devices (organization_id, employee_id);
