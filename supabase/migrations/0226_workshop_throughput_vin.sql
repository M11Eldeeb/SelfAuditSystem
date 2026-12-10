-- Daily in / out, checked against Riyadh Al Saleh's gate passes for November 2026 (993 cars out; this gives 988): a car is
-- counted once (its VIN) on its first cash invoice day; a WIP with only warranty is out on its last invoice day once it has
-- left the open-WIP report; internal-only WIPs (no customer car) are left out. Replaces 0225's function.
drop function if exists public.workshop_throughput_invoices(date);

create or replace function public.workshop_throughput_wips(p_since date)
returns table (
  branch text,
  wip text,
  vin text,
  first_invoice date,
  last_invoice date,
  first_retail date,
  has_warranty boolean,
  has_customer boolean
)
language sql stable security definer set search_path = public
as $$
  select branch, wip,
         max(nullif(vin, '')),
         min(invoice_date),
         max(invoice_date),
         min(invoice_date) filter (where sales_type = 'Retail'),
         bool_or(sales_type = 'Warranty'),
         bool_or(sales_type in ('Retail', 'Warranty'))
  from self_audit_invoicing_detail
  where invoice_date >= p_since
    and wip <> ''
    and department not in ('Parts Counter', 'Wholesale', 'Affiliates')
  group by branch, wip
$$;
revoke all on function public.workshop_throughput_wips(date) from public, anon, authenticated;
grant execute on function public.workshop_throughput_wips(date) to service_role;

-- The Google Sheet writes its text dates month-first (12/9/2026) and the import read them day-first, so every received /
-- due-out date with a day of 12 or less was stored with day and month swapped (9 Dec kept as 12 Sep). The import now
-- detects the order; the dates already stored are turned back (every import so far came from the sheet).
update public.self_audit_open_wips
set received = case when extract(day from received) <= 12 then make_date(extract(year from received)::int, extract(day from received)::int, extract(month from received)::int) else received end,
    due_out = case when extract(day from due_out) <= 12 then make_date(extract(year from due_out)::int, extract(day from due_out)::int, extract(month from due_out)::int) else due_out end
where extract(day from received) <= 12 or extract(day from due_out) <= 12;
update public.self_audit_wip_history
set received = make_date(extract(year from received)::int, extract(day from received)::int, extract(month from received)::int)
where extract(day from received) <= 12;
