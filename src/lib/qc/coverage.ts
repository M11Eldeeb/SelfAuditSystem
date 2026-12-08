import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { qcBranchScope } from "./server";
import { ksaDay, qcRangeStart, type QcRangeKey } from "./range";

// QC coverage: of the vehicles that went through the workshop in the period, how many had a QC. Counted two ways:
// - "queue": the service customers the advisors completed in the Customer Queue (each with its WIP number);
// - "wips": the WIPs received in the period, from the Open WIPs report (kept after they are invoiced, migration 0221).
// A vehicle had a QC when a QC of the same branch has its WIP number (whenever the QC was done).

export type CoverageSource = "queue" | "wips";
export type CoverageGroup = { name: string; total: number; withQc: number };
export type CoverageMissing = { wip: string; branch: string; day: string; who: string | null; model: string | null };
export type QcCoverage = {
  source: CoverageSource;
  /** False when the source has no data yet (the WIP history before migration 0221). */
  ready: boolean;
  total: number;
  withQc: number;
  /** Queue: completed service customers without a WIP number (before it was required) - not counted. */
  noWip: number;
  branches: CoverageGroup[];
  /** WIPs: by sale type (Retail, Warranty, Insurance ...). */
  saleTypes: CoverageGroup[];
  /** The latest vehicles without a QC (up to 100). */
  missing: CoverageMissing[];
};

/** Both counts (the page switches between them). */
export async function getQcCoverageBoth(user: CurrentUser, opts: { range: QcRangeKey; branchId?: string; branchIds?: string[] }): Promise<Record<CoverageSource, QcCoverage>> {
  const [queue, wips] = await Promise.all([getQcCoverage(user, { ...opts, source: "queue" }), getQcCoverage(user, { ...opts, source: "wips" })]);
  return { queue, wips };
}

const wipKey = (branchId: string | null, wip: string | null | undefined) => `${branchId ?? ""}|${String(wip ?? "").replace(/\D/g, "").replace(/^0+/, "")}`;

type Vehicle = { key: string; branchId: string | null; wip: string; day: string; who: string | null; model: string | null; saleType: string | null };

export async function getQcCoverage(user: CurrentUser, opts: { range: QcRangeKey; branchId?: string; branchIds?: string[]; source: CoverageSource }): Promise<QcCoverage> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const scope = qcBranchScope(user) ?? opts.branchId ?? null;
  const among = !scope && opts.branchIds?.length ? opts.branchIds : null;
  const start = qcRangeStart(opts.range);
  const empty: QcCoverage = { source: opts.source, ready: true, total: 0, withQc: 0, noWip: 0, branches: [], saleTypes: [], missing: [] };

  const vehicles = new Map<string, Vehicle>();
  let noWip = 0;
  for (let page = 0; ; page++) {
    let q =
      opts.source === "queue"
        ? admin.from("self_audit_queue_tickets").select("branch_id, wip_number, closed_at, advisor_name").eq("status", "completed").neq("service_mode", "spare_parts")
        : admin.from("self_audit_wip_history").select("branch_id, wip_no, received, first_seen, operator, model, sale_type");
    if (start) q = opts.source === "queue" ? q.gte("closed_at", start.toISOString()) : q.gte("received", ksaDay(start.getTime()));
    if (scope) q = q.eq("branch_id", scope);
    else if (among) q = q.in("branch_id", among);
    const { data, error } = await q.order(opts.source === "queue" ? "closed_at" : "received", { ascending: false }).range(page * 1000, page * 1000 + 999);
    if (error) return opts.source === "wips" ? { ...empty, ready: false } : empty;
    for (const r of (data ?? []) as Record<string, string | null>[]) {
      const wip = opts.source === "queue" ? r.wip_number : r.wip_no;
      if (!wip || !/\d/.test(wip)) {
        noWip++;
        continue;
      }
      const key = wipKey(r.branch_id, wip);
      if (vehicles.has(key)) continue;
      vehicles.set(key, {
        key,
        branchId: r.branch_id,
        wip: String(wip).trim(),
        day: opts.source === "queue" ? (r.closed_at ? ksaDay(Date.parse(r.closed_at)) : "") : (r.received ?? r.first_seen ?? ""),
        who: opts.source === "queue" ? r.advisor_name : r.operator,
        model: r.model ?? null,
        saleType: r.sale_type ?? null,
      });
    }
    if (!data || data.length < 1000) break;
  }

  // Which of these WIPs had a QC (any time) at the same branch.
  const checked = new Set<string>();
  const wips = [...new Set([...vehicles.values()].map((v) => v.wip))];
  for (let i = 0; i < wips.length; i += 300) {
    let q = admin.from("self_audit_qc_checks").select("branch_id, wip_no").in("wip_no", wips.slice(i, i + 300));
    if (scope) q = q.eq("branch_id", scope);
    const { data } = await q;
    for (const c of (data ?? []) as { branch_id: string | null; wip_no: string | null }[]) checked.add(wipKey(c.branch_id, c.wip_no));
  }

  const { data: branchRows } = await admin.from("self_audit_branches").select("id, name");
  const branchName = new Map<string, string>(((branchRows ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const group = (name: (v: Vehicle) => string) => {
    const m = new Map<string, CoverageGroup>();
    for (const v of vehicles.values()) {
      const n = name(v);
      const g = m.get(n) ?? { name: n, total: 0, withQc: 0 };
      g.total++;
      if (checked.has(v.key)) g.withQc++;
      m.set(n, g);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  };
  const all = [...vehicles.values()];
  return {
    source: opts.source,
    ready: true,
    total: all.length,
    withQc: all.filter((v) => checked.has(v.key)).length,
    noWip: opts.source === "queue" ? noWip : 0,
    branches: group((v) => branchName.get(v.branchId ?? "") ?? "No branch"),
    saleTypes: opts.source === "wips" ? group((v) => v.saleType || "Not given") : [],
    missing: all
      .filter((v) => !checked.has(v.key))
      .sort((a, b) => b.day.localeCompare(a.day))
      .slice(0, 100)
      .map((v) => ({ wip: v.wip, branch: branchName.get(v.branchId ?? "") ?? "—", day: v.day, who: v.who, model: v.model })),
  };
}
