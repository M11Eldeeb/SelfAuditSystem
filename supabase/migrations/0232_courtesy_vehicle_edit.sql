-- Courtesy cars: a warranty officer edits a car's plate / model / VIN. The old plates are kept (old_plate_keys) so the
-- courtesy cars sheet, which may still use the old plate, matches the same car instead of adding it again.
alter table self_audit_courtesy_vehicles add column if not exists old_plate_keys text[] not null default '{}';

alter table self_audit_courtesy_vehicle_events drop constraint if exists self_audit_courtesy_vehicle_events_kind_check;
alter table self_audit_courtesy_vehicle_events add constraint self_audit_courtesy_vehicle_events_kind_check
  check (kind in ('condition', 'service', 'km', 'loan_out', 'loan_in', 'transfer_requested', 'transfer_sent', 'transfer_received', 'transfer_cancelled', 'note', 'added', 'registration', 'extended', 'edited'));
