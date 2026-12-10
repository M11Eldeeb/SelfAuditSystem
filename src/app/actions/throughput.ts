"use server";

import { refuseNonReception } from "@/lib/reception";
import { requireAnyViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { JIAD_DEALER_CODE_SUFFIX_MAP } from "@/lib/parse-claims";

const VIEWERS = ["officer", "branch_admin", "workshop_supervisor", "team_leader", "service_advisor", "queue_user"] as const;
const NO_BRANCH = "00000000-0000-0000-0000-000000000000";
const DAYS = 90;
const todayKsa = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);

export type ThroughputDay = {
  day: string;
  branch: string;
  /** Open WIPs at the day's last import; null when the report was not imported that day. */
  inWorkshop: number | null;
  /** Cars that left: cash invoice, or the WIP closed (fully invoiced) with no cash part. */
  released: number;
  cash: number;
  warranty: number;
  internal: number;
};
export type ThroughputData = {
  days: ThroughputDay[];
  /** Open WIPs already partly invoiced (warranty / internal) with the customer's cash part still open, per branch. */
  partly: { branch: string; count: number }[];
  /** The first day with invoice lines. */
  since: string | null;
  /** The newest invoice day (the report comes the next morning): later days have no released count yet. */
  until: string | null;
  today: string;
  error?: string;
};

type InvoiceRow = { branch: string; wip: string; first_invoice: string; last_invoice: string; last_retail: string | null; has_warranty: boolean; has_internal: boolean };

/**
 * Cars in and out per day and branch. In the workshop: the open-WIP report's count. Released: from the KH9 / MG5 invoice
 * lines - a WIP is out on its (last) cash invoice day; without a cash part, on its last invoice day once it has left the
 * open-WIP report (a warranty invoice alone while the WIP is still open is a partial invoice: the car is still in).
 * The page works out "received" from the two: in workshop today - yesterday + released today.
 */
export async function getThroughput(): Promise<ThroughputData> {
  const user = await requireAnyViewer([...VIEWERS]);
  refuseNonReception(user);
  const admin = createAdminClient();
  const own = user.role === "officer" ? null : (user.branch_id ?? NO_BRANCH);
  const today = todayKsa();
  const since = new Date(Date.parse(today) - DAYS * 86_400_000).toISOString().slice(0, 10);

  const { data: branches } = await admin.from("self_audit_branches").select("id, name, code");
  const byCode = new Map((branches ?? []).filter((b) => b.code).map((b) => [b.code!.toUpperCase(), b]));
  // Dealer code (A7) -> branch name; only branches the user may see.
  const nameOf = new Map<string, string>();
  for (const [dealer, code] of Object.entries(JIAD_DEALER_CODE_SUFFIX_MAP)) {
    const b = byCode.get(code);
    if (b && (!own || b.id === own)) nameOf.set(dealer, b.name);
  }
  const dealers = [...nameOf.keys()];
  if (!dealers.length) return { days: [], partly: [], since: null, until: null, today };

  const invoicesP = (async () => {
    const rows: InvoiceRow[] = [];
    for (let from = 0; ; from += 1000) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (admin as any).rpc("workshop_throughput_invoices", { p_since: since }).in("branch", dealers).range(from, from + 999);
      if (error) throw new Error(/function|does not exist|schema cache/i.test(error.message) ? "MIGRATION" : error.message);
      rows.push(...((data ?? []) as InvoiceRow[]));
      if ((data ?? []).length < 1000) break;
    }
    return rows;
  })();
  const openP = (async () => {
    const keys = new Set<string>();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from("self_audit_open_wips").select("key").in("dealer_code", dealers).range(from, from + 999);
      if (error) throw new Error(error.message);
      for (const r of data ?? []) keys.add(r.key);
      if ((data ?? []).length < 1000) break;
    }
    return keys;
  })();
  const dailyP = (async () => {
    const rows: { day: string; dealer_code: string; count: number }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from("self_audit_open_wip_daily").select("day, dealer_code, count").gte("day", since).in("dealer_code", dealers).order("day").range(from, from + 999);
      if (error) throw new Error(error.message);
      rows.push(...(data ?? []));
      if ((data ?? []).length < 1000) break;
    }
    return rows;
  })();

  let invoices: InvoiceRow[], open: Set<string>, daily: { day: string; dealer_code: string; count: number }[];
  try {
    [invoices, open, daily] = await Promise.all([invoicesP, openP, dailyP]);
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    return { days: [], partly: [], since: null, until: null, today, error: m === "MIGRATION" ? "The daily in / out needs migration 0225 first." : "Could not read the invoices." };
  }

  const key = (day: string, dealer: string) => `${day}|${dealer}`;
  const out = new Map<string, ThroughputDay>();
  const row = (day: string, dealer: string) => {
    const k = key(day, dealer);
    let r = out.get(k);
    if (!r) {
      r = { day, branch: nameOf.get(dealer) ?? dealer, inWorkshop: null, released: 0, cash: 0, warranty: 0, internal: 0 };
      out.set(k, r);
    }
    return r;
  };
  for (const d of daily) {
    const r = row(d.day, d.dealer_code);
    r.inWorkshop = (r.inWorkshop ?? 0) + d.count;
  }
  const partly = new Map<string, number>();
  let first: string | null = null;
  let last: string | null = null;
  for (const inv of invoices) {
    if (!first || inv.first_invoice < first) first = inv.first_invoice;
    if (!last || inv.last_invoice > last) last = inv.last_invoice;
    const stillOpen = open.has(`${inv.branch}|${inv.wip}`);
    let day: string | null = null;
    let kind: "cash" | "warranty" | "internal" = "internal";
    if (inv.last_retail) {
      // The customer pays when he collects the car.
      day = inv.last_retail;
      kind = "cash";
    } else if (!stillOpen) {
      day = inv.last_invoice;
      kind = inv.has_warranty ? "warranty" : "internal";
    } else {
      const name = nameOf.get(inv.branch) ?? inv.branch;
      partly.set(name, (partly.get(name) ?? 0) + 1);
    }
    if (!day || day > today) continue;
    const r = row(day, inv.branch);
    r.released++;
    r[kind]++;
  }

  return {
    days: [...out.values()].sort((a, b) => a.day.localeCompare(b.day) || a.branch.localeCompare(b.branch)),
    partly: [...partly.entries()].map(([branch, count]) => ({ branch, count })),
    since: first,
    until: last,
    today,
  };
}
