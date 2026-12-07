-- Readable data backup (beside 0219's exact copy): the same rows, but every reference to another record (branch, user,
-- claim, QC, vehicle...) is written as that record's name / number instead of its internal id, so the sheets can be used
-- as plain Excel files if the portal is ever down. Same nightly rhythm, its own folder "Portal data backup (readable)".

-- How a record of a table is named, as an expression over the alias x: its name, number or title (a few tables are
-- named from what they belong to), else the referenced key itself.
create or replace function public.backup_label_expr(p_table oid, p_ref_col text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case p_table::regclass::text
    when 'self_audit_audit_assignments' then '(select c.claim_number from public.self_audit_claims c where c.id = x.claim_id)'
    when 'self_audit_internal_audit_claims' then '(select c.claim_number from public.self_audit_claims c where c.id = x.claim_id)'
    when 'self_audit_audit_cycles' then 'to_char(x.cycle_month, ''Mon YYYY'')'
    when 'self_audit_warranty_room_cycles' then 'to_char(x.cycle_month, ''Mon YYYY'')'
    when 'self_audit_courtesy_terms' then '''Version '' || x.version'
    when 'self_audit_part_returns' then '''Request '' || x.request_no'
    when 'self_audit_qc_tests' then '(select q.qc_no from public.self_audit_qc_checks q where q.id = x.check_id) || '' attempt '' || x.attempt_no'
    when 'self_audit_supplier_collections' then '''Collection '' || x.collection_date'
    else coalesce(
      (select format('x.%I::text', a.attname)
         from unnest(array['full_name','name','title','label','subject','claim_number','claim_no','qc_no','ticket_number','plate','plate_no','wip_no','work_order_no','payment_order','source_filename','question','text','code','email','file_name']) with ordinality p(col, n)
         join pg_attribute a on a.attrelid = p_table and a.attname = p.col and not a.attisdropped
        order by p.n limit 1),
      format('x.%I::text', p_ref_col))
  end;
$$;

-- Like backup_rows, with each reference column holding the referenced record's label.
create or replace function public.backup_readable_rows(p_table text, p_since bigint, p_after text, p_limit int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_oid oid;
  v_sel text := '';
  r record;
  v jsonb;
begin
  select c.oid into v_oid from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname = p_table;
  if v_oid is null then
    raise exception 'unknown table %', p_table;
  end if;
  for r in
    select a.attname, f.confrelid, (select pa.attname from pg_attribute pa where pa.attrelid = f.confrelid and pa.attnum = f.confkey[1]) as ref_col
    from pg_attribute a
    left join lateral (
      select k.confrelid, k.confkey from pg_constraint k
      join pg_class rc on rc.oid = k.confrelid
      join pg_namespace rn on rn.oid = rc.relnamespace and rn.nspname = 'public'
      where k.conrelid = v_oid and k.contype = 'f' and k.conkey = array[a.attnum]
      limit 1
    ) f on true
    where a.attrelid = v_oid and a.attnum > 0 and not a.attisdropped
    order by a.attnum
  loop
    v_sel := v_sel || ', ' || case
      when r.confrelid is null then format('t.%I', r.attname)
      else format('(select %s from %s x where x.%I = t.%I) as %I', public.backup_label_expr(r.confrelid, r.ref_col), r.confrelid::regclass, r.ref_col, r.attname, r.attname)
    end;
  end loop;
  execute format(
    'select coalesce(jsonb_agg(jsonb_build_array(q.__c, to_jsonb(q) - ''__t'' - ''__c'') order by q.__t), ''[]''::jsonb) from (
       select t.ctid as __t, t.ctid::text as __c%s from public.%I t
       where t.ctid > $2::tid
         and ($1 is null or (t.xmin::text::bigint >= 3 and ((t.xmin::text::bigint - $1 + 4294967296) %% 4294967296) < 2147483648))
       order by t.ctid
       limit $3) q', v_sel, p_table)
    into v using p_since, coalesce(p_after, '(0,0)'), greatest(1, least(p_limit, 5000));
  return jsonb_build_object('rows', v);
end;
$$;

revoke all on function public.backup_label_expr(oid, text) from public, anon, authenticated;
revoke all on function public.backup_readable_rows(text, bigint, text, int) from public, anon, authenticated;
grant execute on function public.backup_label_expr(oid, text) to service_role;
grant execute on function public.backup_readable_rows(text, bigint, text, int) to service_role;

-- Same window as the exact copy (23:00-02:55 Saudi time), two minutes after it, so the two never run at the same moment.
select cron.schedule('self-audit-data-backup-readable', '2-59/5 20-23 * * *', $$select public.call_cron_route('/api/cron/data-backup-readable')$$);
