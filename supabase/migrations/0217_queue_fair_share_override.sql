-- Customer queue: a Quick Service customer that was another advisor's turn (fair share), served by an advisor who said that
-- advisor is not available - who, for whom, why, when. Shown to the reception manager and the advisor whose turn it was.
alter table self_audit_queue_tickets add column if not exists out_of_turn_by_name text;
alter table self_audit_queue_tickets add column if not exists out_of_turn_for jsonb; -- [{ id, name }] whose turn it was
alter table self_audit_queue_tickets add column if not exists out_of_turn_note text;
alter table self_audit_queue_tickets add column if not exists out_of_turn_at timestamptz;
create index if not exists self_audit_queue_tickets_out_of_turn_idx on self_audit_queue_tickets (branch_id, out_of_turn_at) where out_of_turn_at is not null;
