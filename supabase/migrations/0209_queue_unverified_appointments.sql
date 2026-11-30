-- Customer queue: a customer who says they have an appointment today that is not in the DMS sheet yet (it is updated once a
-- day) joins with the time and WIP they type; the advisor is told to verify it. It verifies itself when a later sheet has it.
alter table self_audit_queue_tickets add column if not exists appointment_unverified boolean not null default false;
alter table self_audit_queue_tickets add column if not exists appointment_checked_at timestamptz;
alter table self_audit_queue_tickets add column if not exists appointment_checked_by text; -- who verified / refused it, or "DMS sheet"
create index if not exists self_audit_queue_tickets_unverified_idx on self_audit_queue_tickets (branch_id, created_at) where appointment_unverified;
