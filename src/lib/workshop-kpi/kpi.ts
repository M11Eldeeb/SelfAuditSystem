import "server-only";
import { techDb } from "./import";

// The figures: for each technician, in a period up to the newest report -
//   Available hours - the supervisor's hours (normal hours of each weekday, or the day's own: leave, half day ...)
//   Worked hours    - "Taken" in the DMS report
//   Invoiced hours  - "Sold"
//   Clock hours     - "To Jobs" (clocked on jobs)
//   Productivity = Invoiced / Available,  Efficiency = Invoiced / Worked,  Utilization = Clock hours / Available.

export const DEFAULT_WEEK = [8.5, 8.5, 8.5, 8.5, 5.5, 0, 8.5]; // Sunday first: Thursday 5.5, Friday off

export type Tech = { branch_id: string; tech_code: string; name: string; counted: boolean; week_hours: number[]; starts: string | null; ends: string | null; updated_by_name: string | null; updated_at: string };
export type DayHours = { branch_id: string; tech_code: string; day: string; hours: number; reason: string | null; set_by_name: string | null };
export type Hours = { available: number; worked: number; invoiced: number; clock: number };
export type TechKpi = Hours & { branchId: string; code: string; name: string; days: number };

export const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
export const kpis = (h: Hours) => ({ productivity: ratio(h.invoiced, h.available), efficiency: ratio(h.invoiced, h.worked), utilization: ratio(h.clock, h.available) });

const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
export function daysOf(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDay(d, 1)) out.push(d);
  return out;
}

/** A technician's available hours on a day: the day's own hours, else the normal hours of that weekday (none outside their dates). */
export function availableOn(t: Pick<Tech, "week_hours" | "starts" | "ends">, day: string, own?: DayHours): number {
  if (own) return Number(own.hours);
  if ((t.starts && day < t.starts) || (t.ends && day > t.ends)) return 0;
  return Number((t.week_hours?.length === 7 ? t.week_hours : DEFAULT_WEEK)[weekday(day)] ?? 0);
}

/** The newest day with a report (for these branches). */
export async function latestDay(branchIds: string[] | null): Promise<string | null> {
  let q = techDb("self_audit_tech_activity").select("period_to").order("period_to", { ascending: false }).limit(1);
  if (branchIds) q = q.in("branch_id", branchIds);
  const { data } = await q.maybeSingle();
  return data?.period_to ?? null;
}

export async function technicians(branchIds: string[] | null): Promise<Tech[]> {
  const data = await allRows<Tech>(() => {
    let q = techDb("self_audit_technicians").select("*").order("name").order("tech_code");
    if (branchIds) q = q.in("branch_id", branchIds);
    return q;
  });
  return data.map((t) => ({ ...t, week_hours: (t.week_hours ?? DEFAULT_WEEK).map(Number) }));
}

/** Every row of a query, 1,000 at a time (the database gives at most 1,000 at once). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function allRows<T>(make: () => any): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < 50_000; i += 1000) {
    const { data, error } = await make().range(i, i + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function dayHours(branchIds: string[] | null, from: string, to: string): Promise<DayHours[]> {
  return allRows<DayHours>(() => {
    let q = techDb("self_audit_tech_day_hours").select("*").gte("day", from).lte("day", to).order("day").order("tech_code");
    if (branchIds) q = q.in("branch_id", branchIds);
    return q;
  });
}

/**
 * Each counted technician's hours from `from` to `to`. Worked / invoiced / clock: the month-to-date report when one covers
 * exactly the period (the DMS's own totals), else the daily reports added up.
 */
export async function periodKpis(branchIds: string[] | null, from: string, to: string): Promise<{ techs: TechKpi[]; daily: { day: string; hours: Hours; reported: boolean }[] }> {
  const [list, own, acts] = await Promise.all([
    technicians(branchIds),
    dayHours(branchIds, from, to),
    allRows<Record<string, unknown>>(() => {
      let q = techDb("self_audit_tech_activity").select("branch_id, tech_code, tech_name, period_from, period_to, sold, taken, to_jobs").gte("period_from", from).lte("period_to", to).order("period_from").order("tech_code").order("branch_id");
      if (branchIds) q = q.in("branch_id", branchIds);
      return q;
    }),
  ]);
  type Act = { branch_id: string; tech_code: string; tech_name: string; period_from: string; period_to: string; sold: number; taken: number; to_jobs: number };
  const rows = acts as unknown as Act[];
  const key = (b: string, c: string) => `${b}|${c}`;
  const counted = list.filter((t) => t.counted);
  const ownOf = new Map(own.map((d) => [`${key(d.branch_id, d.tech_code)}|${d.day}`, d]));
  const whole = rows.filter((r) => r.period_from === from && r.period_to === to && from !== to);
  const daily = rows.filter((r) => r.period_from === r.period_to);
  const days = daysOf(from, to);
  const techs: TechKpi[] = counted.map((t) => {
    const k = key(t.branch_id, t.tech_code);
    const mine = whole.length ? whole.filter((r) => key(r.branch_id, r.tech_code) === k) : daily.filter((r) => key(r.branch_id, r.tech_code) === k);
    const sum = (f: "sold" | "taken" | "to_jobs") => mine.reduce((n, r) => n + Number(r[f] ?? 0), 0);
    const available = days.reduce((n, d) => n + availableOn(t, d, ownOf.get(`${k}|${d}`)), 0);
    return { branchId: t.branch_id, code: t.tech_code, name: t.name, available, worked: sum("taken"), invoiced: sum("sold"), clock: sum("to_jobs"), days: days.filter((d) => availableOn(t, d, ownOf.get(`${k}|${d}`)) > 0).length };
  });
  const countedKeys = new Set(counted.map((t) => key(t.branch_id, t.tech_code)));
  const byDay = days.map((d) => {
    const hours: Hours = { available: 0, worked: 0, invoiced: 0, clock: 0 };
    let reported = false;
    for (const t of counted) hours.available += availableOn(t, d, ownOf.get(`${key(t.branch_id, t.tech_code)}|${d}`));
    for (const r of daily) {
      if (r.period_from !== d || !countedKeys.has(key(r.branch_id, r.tech_code))) continue;
      reported = true;
      hours.worked += Number(r.taken);
      hours.invoiced += Number(r.sold);
      hours.clock += Number(r.to_jobs);
    }
    return { day: d, hours, reported };
  });
  return { techs, daily: byDay };
}

export const sumHours = (list: Hours[]): Hours => list.reduce((a, h) => ({ available: a.available + h.available, worked: a.worked + h.worked, invoiced: a.invoiced + h.invoiced, clock: a.clock + h.clock }), { available: 0, worked: 0, invoiced: 0, clock: 0 });
