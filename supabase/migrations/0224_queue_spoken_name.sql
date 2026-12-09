-- Customer queue: the call (TV and the customer's phone) says the ticket number only, or with the advisor's name - the
-- reception manager chooses per branch (on until set, as before). The name is said in Arabic: queue_spoken_name is the
-- advisor's name as the call says it ("مصطفى"); empty = guessed from the English name.

alter table self_audit_queue_settings add column if not exists announce_advisor boolean not null default true;
alter table self_audit_users add column if not exists queue_spoken_name text;

-- Riyadh Al Saleh (C7): with the advisor's name.
insert into self_audit_queue_settings (branch_id, announce_advisor)
select id, true from self_audit_branches where code = 'RSS'
on conflict (branch_id) do update set announce_advisor = true;
