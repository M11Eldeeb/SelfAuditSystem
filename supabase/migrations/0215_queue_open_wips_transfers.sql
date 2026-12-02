-- Customer queue: the customer's open WIPs found when they join (and the advisor of them, who then serves them), and a
-- customer handed from one advisor to another (by whom, when, why).
alter table self_audit_queue_tickets add column if not exists open_wips jsonb; -- [{ wip, advisor, advisor_id }] when the customer joined
alter table self_audit_queue_tickets add column if not exists transferred_from_id uuid references self_audit_users (id) on delete set null;
alter table self_audit_queue_tickets add column if not exists transferred_from_name text;
alter table self_audit_queue_tickets add column if not exists transferred_at timestamptz;
alter table self_audit_queue_tickets add column if not exists transfer_note text;
