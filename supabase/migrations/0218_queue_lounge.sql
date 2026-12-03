-- Customer queue: the advisor finishes with a customer who waits in the lounge for the car (the job is in the workshop).
-- The advisor (and the reception manager) see who is in the lounge and for how long, until the car is handed over.
alter table self_audit_queue_tickets add column if not exists lounge_at timestamptz;        -- sent to the lounge
alter table self_audit_queue_tickets add column if not exists lounge_left_at timestamptz;   -- car handed over / customer left
alter table self_audit_queue_tickets add column if not exists lounge_left_by_name text;
create index if not exists self_audit_queue_tickets_lounge_idx on self_audit_queue_tickets (branch_id, lounge_at) where lounge_at is not null and lounge_left_at is null;
