-- Daily data backup to Google Sheets (in the portal's Google Drive, folder "Portal data backup").
-- Every night after working hours the rows added or changed since the last backup are appended to one spreadsheet per
-- table; nothing in the sheets is ever replaced or deleted. A changed row is appended again (its newest copy is the
-- last one), a deleted row stays in the sheet as it was.
-- New or changed rows are found by the row's transaction id (xmin), so every table is covered, also the ones with no
-- created_at / updated_at column.

create table if not exists public.self_audit_backup_state (
  table_name text primary key,
  spreadsheet_id text,                 -- the spreadsheet rows are appended to now
  part int not null default 1,         -- a table moves to a new spreadsheet ("part 2") before Google's 10 million cell limit
  tab text,                            -- the tab rows are appended to (a new tab when the table's columns change)
  columns text[],
  cells bigint not null default 0,     -- cells used in the current spreadsheet
  since_xid bigint,                    -- rows changed after this transaction are still to back up (null = never backed up)
  pass_xid bigint,                     -- the night's pass in progress: its snapshot
  after_ctid text,                     -- and how far through the table it got
  pass_day date,                       -- the (UTC) day of the last pass
  rows_total bigint not null default 0,
  last_rows int not null default 0,    -- rows appended by the last finished pass
  last_run_at timestamptz,
  last_error text
);
alter table public.self_audit_backup_state enable row level security;
revoke all on public.self_audit_backup_state from anon, authenticated;

-- The tables to back up and their columns (in table order).
create or replace function public.backup_tables()
returns table (table_name text, columns text[])
language sql
security definer
set search_path = public
as $$
  select c.relname::text, array_agg(a.attname::text order by a.attnum)
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  where n.nspname = 'public' and c.relkind = 'r'
  group by c.relname
  order by c.relname;
$$;

-- The oldest transaction still running: rows written by it or any later one are not backed up yet.
create or replace function public.backup_snapshot_xid()
returns bigint
language sql
security definer
set search_path = public
as $$
  select (txid_snapshot_xmin(txid_current_snapshot()) % 4294967296)::bigint;
$$;

-- Up to p_limit rows of one table changed since p_since (all rows when null), after p_after in physical order.
-- Returned as one json value ({ "rows": [[ctid, row], ...] }) so the API's row limit does not cut it.
create or replace function public.backup_rows(p_table text, p_since bigint, p_after text, p_limit int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname = p_table) then
    raise exception 'unknown table %', p_table;
  end if;
  execute format(
    'select coalesce(jsonb_agg(jsonb_build_array(x.c, x.r) order by x.t), ''[]''::jsonb) from (
       select t.ctid as t, t.ctid::text as c, to_jsonb(t) as r from public.%I t
       where t.ctid > $2::tid
         and ($1 is null or (t.xmin::text::bigint >= 3 and ((t.xmin::text::bigint - $1 + 4294967296) %% 4294967296) < 2147483648))
       order by t.ctid
       limit $3) x', p_table)
    into v using p_since, coalesce(p_after, '(0,0)'), greatest(1, least(p_limit, 5000));
  return jsonb_build_object('rows', v);
end;
$$;

revoke all on function public.backup_tables() from public, anon, authenticated;
revoke all on function public.backup_snapshot_xid() from public, anon, authenticated;
revoke all on function public.backup_rows(text, bigint, text, int) from public, anon, authenticated;
grant execute on function public.backup_tables() to service_role;
grant execute on function public.backup_snapshot_xid() to service_role;
grant execute on function public.backup_rows(text, bigint, text, int) to service_role;

-- After working hours: 23:00 to 02:55 in Saudi Arabia (20:00-23:55 UTC), every 5 minutes. The first call of the
-- night starts the pass, the next ones carry on until every table is done (each call works under a minute); the
-- rest of the night's calls find nothing to do.
select cron.schedule('self-audit-data-backup', '*/5 20-23 * * *', $$select public.call_cron_route('/api/cron/data-backup')$$);
