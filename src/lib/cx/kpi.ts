import "server-only";
import { cxDb, NOT_APPLIED, notApplied } from "./server";
import type { CxEvent } from "./constants";

// Lead time KPIs of the complaint cases (complaints team): from sent to the advisor, to his first answer, to closed.

export type CxKpiRow = {
  key: string;
  label: string;
  cases: number;
  open: number;
  overdue: number; // open and past the 24 hours
  answered: number;
  closed: number;
  closedInTime: number; // closed within 24 hours of sending
  returns: number;
  avgAnswerH: number | null; // sent -> first answer of the advisor
  avgReviewH: number | null; // last answer -> closed (the team)
  avgCloseH: number | null; // sent -> closed
};
export type CxKpi = { total: CxKpiRow; branches: CxKpiRow[]; advisors: CxKpiRow[]; team: CxKpiRow[]; error?: string };

const H = 3_600_000;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

type Acc = Omit<CxKpiRow, "avgAnswerH" | "avgReviewH" | "avgCloseH"> & { answer: number[]; review: number[]; close: number[] };
const acc = (key: string, label: string): Acc => ({ key, label, cases: 0, open: 0, overdue: 0, answered: 0, closed: 0, closedInTime: 0, returns: 0, answer: [], review: [], close: [] });
const done = (a: Acc): CxKpiRow => {
  const { answer, review, close, ...rest } = a;
  return { ...rest, avgAnswerH: avg(answer), avgReviewH: avg(review), avgCloseH: avg(close) };
};

/** The cases opened from `from` to `to` (YYYY-MM-DD, Saudi days). */
export async function cxKpi(from: string, to: string): Promise<CxKpi> {
  const start = new Date(`${from}T00:00:00+03:00`).toISOString();
  const end = new Date(new Date(`${to}T00:00:00+03:00`).getTime() + 24 * H).toISOString();
  const db = cxDb();
  const rows: { status: string; sent_at: string; due_at: string; closed_at: string | null; returned_count: number; events: CxEvent[]; branch_id: string | null; advisor_id: string | null; created_by_name: string | null }[] = [];
  for (let off = 0; ; off += 1000) {
    const { data, error } = await db
      .from("self_audit_cx_cases")
      .select("status, sent_at, due_at, closed_at, returned_count, events, branch_id, advisor_id, created_by_name")
      .gte("sent_at", start)
      .lt("sent_at", end)
      .order("sent_at")
      .range(off, off + 999);
    if (error) return { total: done(acc("all", "All")), branches: [], advisors: [], team: [], error: notApplied(error.message) ? NOT_APPLIED : error.message };
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const [{ data: branches }, { data: users }] = await Promise.all([
    db.from("self_audit_branches").select("id, name"),
    db.from("self_audit_users").select("id, full_name, email").in("id", [...new Set(rows.map((r) => r.advisor_id).filter(Boolean))]),
  ]);
  const bName = new Map(((branches ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const uName = new Map(((users ?? []) as { id: string; full_name: string | null; email: string }[]).map((u) => [u.id, u.full_name ?? u.email]));

  const total = acc("all", "All");
  const byBranch = new Map<string, Acc>();
  const byAdvisor = new Map<string, Acc>();
  const byTeam = new Map<string, Acc>();
  const now = Date.now();
  for (const r of rows) {
    const b = r.branch_id ?? "-";
    const a = r.advisor_id ?? "-";
    const t = r.created_by_name ?? "-";
    if (!byBranch.has(b)) byBranch.set(b, acc(b, bName.get(b) ?? "No branch"));
    if (!byAdvisor.has(a)) byAdvisor.set(a, acc(a, uName.get(a) ?? "-"));
    if (!byTeam.has(t)) byTeam.set(t, acc(t, t));
    const sent = new Date(r.sent_at).getTime();
    const subs = (r.events ?? []).filter((e) => e.kind === "submitted").map((e) => new Date(e.at).getTime());
    const first = subs.length ? Math.min(...subs) : null;
    const last = subs.length ? Math.max(...subs) : null;
    const closed = r.status === "closed" && r.closed_at ? new Date(r.closed_at).getTime() : null;
    for (const x of [total, byBranch.get(b)!, byAdvisor.get(a)!, byTeam.get(t)!]) {
      x.cases++;
      x.returns += r.returned_count ?? 0;
      if (!closed) {
        x.open++;
        if (new Date(r.due_at).getTime() < now) x.overdue++;
      }
      if (first !== null) {
        x.answered++;
        x.answer.push((first - sent) / H);
      }
      if (closed !== null) {
        x.closed++;
        x.close.push((closed - sent) / H);
        if (closed <= new Date(r.due_at).getTime()) x.closedInTime++;
        if (last !== null && last <= closed) x.review.push((closed - last) / H);
      }
    }
  }
  const sort = (m: Map<string, Acc>) => [...m.values()].map(done).sort((x, y) => y.cases - x.cases || x.label.localeCompare(y.label));
  return { total: done(total), branches: sort(byBranch), advisors: sort(byAdvisor), team: sort(byTeam) };
}
