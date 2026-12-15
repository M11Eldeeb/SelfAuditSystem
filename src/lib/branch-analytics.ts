import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { computeOverallStandings } from "@/lib/standings";
import { selfAuditDepartmentScores } from "@/lib/self-audit-departments";
import { loadInternalAuditReport } from "@/lib/internal-audit-report-data";

type Client = SupabaseClient<Database>;

/** The last this-many audits of each kind count for the high and low points. */
export const POINTS_WINDOW = 3;
/** Internal audits read in full (their checkpoints and departments): the newest of the branch. */
const INTERNAL_READ = 8;
const SELF_TREND = 6;

export type ScorePoint = {
  /** YYYY-MM-DD */
  date: string;
  kind: "self" | "internal";
  historical: boolean;
  label: string;
  score: number;
  href: string | null;
};

export type DepartmentRow = { label: string; values: (number | null)[] };
export type DepartmentTrend = { columns: string[]; rows: DepartmentRow[] };

export type AuditPoint = {
  source: "Self audit" | "Internal audit";
  department: string;
  label: string;
  /** Average over the last POINTS_WINDOW audits of that kind. */
  pct: number;
  /** In the newest of them. */
  latest: number | null;
  audits: number;
  /** What the internal audit recommended for it (low points). */
  advice: string | null;
};

export type BranchAnalytics = {
  branch: { id: string; name: string; active: boolean };
  rank: number | null;
  ranked: number;
  average: number | null;
  auditCount: number;
  points: ScorePoint[];
  latest: ScorePoint | null;
  previous: ScorePoint | null;
  best: ScorePoint | null;
  worst: ScorePoint | null;
  /** Newest audit of either kind, by department, best and weakest first. */
  latestDepartments: { source: string; date: string; rows: { label: string; pct: number }[] } | null;
  selfDepartments: DepartmentTrend;
  internalDepartments: DepartmentTrend;
  lows: AuditPoint[];
  highs: AuditPoint[];
  perfect: number;
  checked: number;
  all: AuditPoint[];
};

const round1 = (n: number) => Math.round(n * 10) / 10;
const mean = (xs: number[]) => (xs.length ? round1(xs.reduce((s, x) => s + x, 0) / xs.length) : null);

export async function loadBranchAnalytics(supabase: Client, branchId: string): Promise<BranchAnalytics | null> {
  const { data: branch } = await supabase.from("self_audit_branches").select("id, name, active").eq("id", branchId).maybeSingle();
  if (!branch) return null;

  const [
    { data: allResults },
    { data: branches },
    { data: cycles },
    { data: internal },
    { data: historical },
    { data: questions },
    { data: finalizedScores },
    { data: historicalInternalScores },
    { data: historicalSelfScores },
  ] = await Promise.all([
    supabase.from("self_audit_audit_results").select("*"),
    supabase.from("self_audit_branches").select("id, name, active").order("name"),
    supabase.from("self_audit_audit_cycles").select("id, cycle_month"),
    supabase
      .from("self_audit_internal_audits")
      .select("id, name, score_pct, finalized_at, audit_date, created_at")
      .eq("branch_id", branchId)
      .eq("status", "finalized"),
    supabase.from("self_audit_historical_audits").select("id, audit_type, period_month, score_pct").eq("branch_id", branchId),
    supabase.from("self_audit_audit_questions").select("id, text, department"),
    supabase.rpc("get_finalized_internal_audit_scores"),
    supabase.rpc("get_historical_internal_audit_scores"),
    supabase.rpc("get_historical_self_audit_scores"),
  ]);

  // Rank: the same all-time standings as the Audits page.
  const ranking = computeOverallStandings(
    allResults ?? [],
    (branches ?? []).filter((b) => b.active),
    [...(finalizedScores ?? []), ...(historicalInternalScores ?? []), ...(historicalSelfScores ?? [])]
  );
  const rankIndex = ranking.findIndex((e) => e.branchId === branchId);
  const average = rankIndex >= 0 ? ranking[rankIndex].avg : null;

  const cycleMonth = new Map((cycles ?? []).map((c) => [c.id, c.cycle_month]));
  const questionById = new Map((questions ?? []).map((q) => [q.id, q]));
  const questionDept = new Map((questions ?? []).map((q) => [q.id, q.department as string | null]));
  const DEPT_LABEL: Record<string, string> = { reception: "Reception", workshop: "Workshop", parts: "Parts", warrantyops: "Warranty Administrator", branchops: "Branch Operation" };

  // ---- the score history, all kinds on one timeline
  const mine = (allResults ?? []).filter((r) => r.branch_id === branchId);
  const selfLive = mine
    .map((r) => ({ r, month: cycleMonth.get(r.cycle_id) ?? r.finalized_at.slice(0, 10) }))
    .sort((a, b) => b.month.localeCompare(a.month));
  const points: ScorePoint[] = [
    ...selfLive.map(({ r, month }) => ({
      date: month.slice(0, 10),
      kind: "self" as const,
      historical: false,
      label: "Self audit",
      score: r.score_pct,
      href: `/admin/review/${r.cycle_id}/${branchId}`,
    })),
    ...(internal ?? [])
      .filter((a) => a.score_pct != null)
      .map((a) => ({
        date: String(a.audit_date ?? a.finalized_at ?? a.created_at).slice(0, 10),
        kind: "internal" as const,
        historical: false,
        label: a.name || "Internal audit",
        score: a.score_pct as number,
        href: `/admin/internal-audit/${a.id}/report`,
      })),
    ...(historical ?? []).map((h) => ({
      date: h.period_month.slice(0, 10),
      kind: h.audit_type === "internal_audit" ? ("internal" as const) : ("self" as const),
      historical: true,
      label: h.audit_type === "internal_audit" ? "Internal audit (historical)" : "Self audit (historical)",
      score: h.score_pct,
      href: null,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const newestFirst = [...points].reverse();
  const latest = newestFirst[0] ?? null;
  // Compared with the audit of the same kind before it (a self audit is not compared with an internal audit).
  const previous = latest ? (newestFirst.slice(1).find((p) => p.kind === latest.kind) ?? null) : null;
  const best = points.reduce<ScorePoint | null>((m, p) => (!m || p.score > m.score ? p : m), null);
  const worst = points.reduce<ScorePoint | null>((m, p) => (!m || p.score < m.score ? p : m), null);

  // ---- self audit departments and questions
  const selfRecent = selfLive.slice(0, SELF_TREND).reverse();
  const selfDeptScores = selfRecent.map(({ r }) => selfAuditDepartmentScores(r.per_question_breakdown, questionDept));
  const selfDepartments: DepartmentTrend = {
    columns: selfRecent.map(({ month }) => month.slice(0, 7)),
    rows: (selfDeptScores[0] ?? selfAuditDepartmentScores({}, questionDept)).map((d, i) => ({
      label: d.label,
      values: selfDeptScores.map((s) => s[i]?.pct ?? null),
    })),
  };

  const selfWindow = selfLive.slice(0, POINTS_WINDOW);
  const selfQuestionValues = new Map<string, number[]>();
  const selfQuestionLatest = new Map<string, number>();
  selfWindow.forEach(({ r }, idx) => {
    const b = (r.per_question_breakdown && typeof r.per_question_breakdown === "object" ? r.per_question_breakdown : {}) as Record<string, unknown>;
    for (const [qid, v] of Object.entries(b)) {
      const n = typeof v === "number" ? v : Number(v);
      if (!Number.isFinite(n) || !questionById.has(qid)) continue;
      selfQuestionValues.set(qid, [...(selfQuestionValues.get(qid) ?? []), n]);
      if (idx === 0) selfQuestionLatest.set(qid, n);
    }
  });

  // ---- internal audits: read the newest ones in full
  const internalNewest = [...(internal ?? [])]
    .sort((a, b) => String(b.audit_date ?? b.finalized_at ?? b.created_at).localeCompare(String(a.audit_date ?? a.finalized_at ?? a.created_at)))
    .slice(0, INTERNAL_READ);
  const reports = (await Promise.all(internalNewest.map((a) => loadInternalAuditReport(supabase, a.id)))).flatMap((r, i) =>
    r ? [{ report: r, date: String(internalNewest[i].audit_date ?? internalNewest[i].finalized_at ?? internalNewest[i].created_at).slice(0, 10) }] : []
  );
  const internalChrono = [...reports].reverse();
  const internalLabels = new Map<string, string>();
  internalChrono.forEach(({ report }) => report.departmentScores.forEach((d) => internalLabels.set(d.departmentId, d.label)));
  const internalDepartments: DepartmentTrend = {
    columns: internalChrono.map((x) => x.date.slice(0, 7)),
    rows: [...internalLabels.entries()].map(([id, label]) => ({
      label,
      values: internalChrono.map(({ report }) => report.departmentScores.find((d) => d.departmentId === id)?.pct ?? null),
    })),
  };

  const internalWindow = reports.slice(0, POINTS_WINDOW);
  const checkpointValues = new Map<string, { department: string; values: number[]; latest: number | null }>();
  internalWindow.forEach(({ report }, idx) => {
    for (const c of report.pdf.checkpointScores) {
      if (c.pct == null) continue;
      const cur = checkpointValues.get(c.label) ?? { department: c.departmentLabel, values: [], latest: null };
      cur.values.push(c.pct);
      if (idx === 0) cur.latest = c.pct;
      checkpointValues.set(c.label, cur);
    }
  });
  const advice = new Map<string, string>();
  for (const x of [...internalWindow].reverse()) for (const rec of x.report.recommendations) advice.set(rec.checkpoint, rec.text);

  const all: AuditPoint[] = [
    ...[...selfQuestionValues.entries()].map(([qid, values]) => ({
      source: "Self audit" as const,
      department: DEPT_LABEL[questionById.get(qid)?.department ?? ""] ?? "General",
      label: questionById.get(qid)?.text ?? qid,
      pct: mean(values) ?? 0,
      latest: selfQuestionLatest.get(qid) ?? null,
      audits: values.length,
      advice: null,
    })),
    ...[...checkpointValues.entries()].map(([label, c]) => ({
      source: "Internal audit" as const,
      department: c.department,
      label,
      pct: mean(c.values) ?? 0,
      latest: c.latest,
      audits: c.values.length,
      advice: advice.get(label) ?? null,
    })),
  ];
  const lows = all
    .filter((p) => p.pct < 100)
    .sort((a, b) => a.pct - b.pct || a.label.localeCompare(b.label))
    .slice(0, 10);
  const perfect = all.filter((p) => p.pct >= 99.95).length;
  const highs = all
    .filter((p) => p.pct >= 90)
    .sort((a, b) => b.pct - a.pct || b.audits - a.audits || a.label.localeCompare(b.label))
    .slice(0, 10);

  // ---- the newest audit by department (either kind)
  const newestSelf = selfLive[0];
  const newestInternal = reports[0];
  const selfDate = newestSelf?.month.slice(0, 10) ?? "";
  const internalDate = newestInternal?.date ?? "";
  let latestDepartments: BranchAnalytics["latestDepartments"] = null;
  if (newestInternal && (!newestSelf || internalDate >= selfDate)) {
    latestDepartments = {
      source: "Internal audit",
      date: internalDate,
      rows: newestInternal.report.departmentScores.flatMap((d) => (d.pct == null ? [] : [{ label: d.label, pct: d.pct }])),
    };
  } else if (newestSelf) {
    const d = selfAuditDepartmentScores(newestSelf.r.per_question_breakdown, questionDept);
    latestDepartments = { source: "Self audit", date: selfDate, rows: d.flatMap((x) => (x.pct == null ? [] : [{ label: x.label, pct: x.pct }])) };
  }
  latestDepartments?.rows.sort((a, b) => b.pct - a.pct);

  return {
    branch,
    rank: rankIndex >= 0 ? rankIndex + 1 : null,
    ranked: ranking.length,
    average,
    auditCount: points.length,
    points,
    latest,
    previous,
    best,
    worst,
    latestDepartments,
    selfDepartments,
    internalDepartments,
    lows,
    highs,
    perfect,
    checked: all.length,
    all: [...all].sort((a, b) => a.pct - b.pct || a.label.localeCompare(b.label)),
  };
}
