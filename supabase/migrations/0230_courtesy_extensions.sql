-- Courtesy cars: the advisor can extend an open agreement (a new expiry). Every extension is kept on the agreement
-- (extensions: [{from, to, reason, by_id, by_name, at}]) and in the car's history (event kind 'extended').

alter table public.self_audit_courtesy_agreements
  add column if not exists extensions jsonb not null default '[]'::jsonb;

alter table self_audit_courtesy_vehicle_events drop constraint if exists self_audit_courtesy_vehicle_events_kind_check;
alter table self_audit_courtesy_vehicle_events add constraint self_audit_courtesy_vehicle_events_kind_check
  check (kind in ('condition', 'service', 'km', 'loan_out', 'loan_in', 'transfer_requested', 'transfer_sent', 'transfer_received', 'transfer_cancelled', 'note', 'added', 'registration', 'extended'));
