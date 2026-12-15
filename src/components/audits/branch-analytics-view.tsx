import Link from "next/link";
import { scoreBadgeClasses, scoreBarClasses } from "@/lib/score-color";
import { POINTS_WINDOW, type AuditPoint, type BranchAnalytics, type DepartmentTrend } from "@/lib/branch-analytics";
import { BranchTrendChart } from "@/components/audits/branch-trend-chart";
import { PrintButton } from "@/components/audits/print-button";

const dateLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function BranchAnalyticsView({ a }: { a: BranchAnalytics }) {
  const delta = a.latest && a.previous ? Math.round((a.latest.score - a.previous.score) * 10) / 10 : null;
  const depts = a.latestDepartments?.rows ?? [];
  const strongest = depts[0];
  const weakest = depts.length > 1 ? depts[depts.length - 1] : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/admin/audits" className="text-sm text-neutral-500 hover:text-neutral-800 print:hidden">
            &larr; Audits
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-neutral-900">{a.branch.name}</h1>
          <p className="text-sm text-neutral-600">Audit analytics: score trend, departments, and where the branch is strong and weak.</p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <a
            href={`/api/audits/branch/${a.branch.id}/excel`}
            className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white shadow-sm shadow-brand/25 transition hover:bg-brand-dark"
          >
            Export to Excel
          </a>
          <PrintButton />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Standing" value={a.rank ? `#${a.rank}` : "-"} note={a.rank ? `of ${a.ranked} branches` : "closed branch"} />
        <Tile label="All-time average" value={a.average != null ? `${a.average}%` : "-"} note={`${a.auditCount} audits`} score={a.average} />
        <Tile
          label="Latest"
          value={a.latest ? `${a.latest.score}%` : "-"}
          note={delta == null ? (a.latest ? dateLabel(a.latest.date) : "") : `${delta > 0 ? "+" : ""}${delta} pts vs previous`}
          noteClass={delta == null ? undefined : delta >= 0 ? "text-emerald-700" : "text-red-700"}
          score={a.latest?.score}
        />
        <Tile label="Best" value={a.best ? `${a.best.score}%` : "-"} note={a.best ? dateLabel(a.best.date) : ""} score={a.best?.score} />
        <Tile label="Lowest" value={a.worst ? `${a.worst.score}%` : "-"} note={a.worst ? dateLabel(a.worst.date) : ""} score={a.worst?.score} />
        <Tile
          label="Weakest department"
          value={weakest ? `${weakest.pct}%` : "-"}
          note={weakest ? `${weakest.label}${strongest ? ` (best: ${strongest.label} ${strongest.pct}%)` : ""}` : ""}
          score={weakest?.pct}
        />
      </div>

      <section className="space-y-2 rounded-xl border border-neutral-200/70 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold text-neutral-900">Score trend</h2>
        <BranchTrendChart points={a.points} />
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <PointsCard
          title="Low points"
          subtitle={`The weakest checkpoints, averaged over the last ${POINTS_WINDOW} audits of each kind.`}
          tone="low"
          items={a.lows}
          empty="Nothing below 100% in the recent audits."
        />
        <PointsCard
          title="High points"
          subtitle={
            a.perfect > 0
              ? `${a.perfect} of ${a.checked} checkpoints scored 100%. The strongest, over the last ${POINTS_WINDOW} audits of each kind:`
              : `The strongest checkpoints, over the last ${POINTS_WINDOW} audits of each kind.`
          }
          tone="high"
          items={a.highs}
          empty="No checkpoint is at 90% or more yet."
        />
      </div>

      {a.latestDepartments && (
        <section className="space-y-3 rounded-xl border border-neutral-200/70 bg-white p-4 shadow-sm">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">Departments in the newest audit</h2>
            <p className="text-xs text-neutral-500">
              {a.latestDepartments.source}, {dateLabel(a.latestDepartments.date)}. Best to weakest.
            </p>
          </div>
          <div className="space-y-2">
            {a.latestDepartments.rows.map((d) => (
              <div key={d.label} className="flex items-center gap-3">
                <span className="w-44 shrink-0 truncate text-sm text-neutral-900">{d.label}</span>
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-neutral-100">
                  <div className={`h-full rounded-full ${scoreBarClasses(d.pct)}`} style={{ width: `${Math.min(d.pct, 100)}%` }} />
                </div>
                <span className="w-14 text-right text-sm font-medium text-neutral-900">{d.pct}%</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Heat title="Departments - self audits" trend={a.selfDepartments} />
        <Heat title="Departments - internal audits" trend={a.internalDepartments} />
      </div>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-neutral-900">Audits</h2>
        <div className="overflow-hidden rounded-xl border border-neutral-200/70 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-left text-xs font-semibold tracking-wide text-neutral-500 uppercase">
              <tr>
                <th className="px-4 py-2">Date</th>
                <th className="px-4 py-2">Audit</th>
                <th className="px-4 py-2">Score</th>
                <th className="px-4 py-2 print:hidden" />
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {[...a.points].reverse().map((p, i) => (
                <tr key={`${p.date}-${p.kind}-${i}`}>
                  <td className="px-4 py-2 whitespace-nowrap text-neutral-900">{dateLabel(p.date)}</td>
                  <td className="px-4 py-2 text-neutral-600">
                    <span className={`mr-2 inline-block h-2 w-2 rounded-full ${p.kind === "self" ? "bg-blue-600" : "bg-brand"}`} />
                    {p.label}
                  </td>
                  <td className="px-4 py-2">
                    <span className={`inline-block rounded px-2 py-1 font-medium ${scoreBadgeClasses(p.score)}`}>{p.score}%</span>
                  </td>
                  <td className="px-4 py-2 text-right print:hidden">
                    {p.href && (
                      <Link href={p.href} className="text-sm text-brand hover:underline">
                        {p.kind === "self" ? "View detail" : "View report"}
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
              {a.points.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-neutral-400">
                    No finalized audits for this branch yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Tile({ label, value, note, noteClass, score }: { label: string; value: string; note?: string; noteClass?: string; score?: number | null }) {
  return (
    <div className="rounded-xl border border-neutral-200/70 bg-white p-3 shadow-sm">
      <p className="text-[11px] font-semibold tracking-wide text-neutral-500 uppercase">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${score == null ? "text-neutral-900" : score >= 90 ? "text-emerald-700" : score >= 75 ? "text-amber-700" : "text-red-700"}`}>{value}</p>
      {note && <p className={`mt-0.5 text-xs ${noteClass ?? "text-neutral-500"}`}>{note}</p>}
    </div>
  );
}

function PointsCard({ title, subtitle, tone, items, empty }: { title: string; subtitle: string; tone: "low" | "high"; items: AuditPoint[]; empty: string }) {
  return (
    <section className={`space-y-3 rounded-xl border bg-white p-4 shadow-sm ${tone === "low" ? "border-red-200" : "border-emerald-200"}`}>
      <div>
        <h2 className={`text-base font-semibold ${tone === "low" ? "text-red-800" : "text-emerald-800"}`}>{title}</h2>
        <p className="text-xs text-neutral-500">{subtitle}</p>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-neutral-500">{empty}</p>
      ) : (
        <ul className="divide-y divide-neutral-100">
          {items.map((p) => (
            <li key={`${p.source}-${p.label}`} className="flex items-start gap-3 py-2">
              <span className={`mt-0.5 inline-block w-14 shrink-0 rounded px-1.5 py-0.5 text-center text-xs font-semibold ${scoreBadgeClasses(p.pct)}`}>{p.pct}%</span>
              <div className="min-w-0">
                <p className="text-sm text-neutral-900">{p.label}</p>
                <p className="text-xs text-neutral-500">
                  {p.source} · {p.department}
                  {p.latest != null && p.audits > 1 ? ` · newest ${p.latest}%` : ""}
                </p>
                {tone === "low" && p.advice && <p className="mt-1 text-xs text-neutral-700">Recommendation: {p.advice}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Heat({ title, trend }: { title: string; trend: DepartmentTrend }) {
  return (
    <section className="space-y-2 rounded-xl border border-neutral-200/70 bg-white p-4 shadow-sm">
      <h2 className="text-base font-semibold text-neutral-900">{title}</h2>
      {trend.columns.length === 0 ? (
        <p className="text-sm text-neutral-500">No finalized audits of this kind yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-neutral-500">
              <tr>
                <th className="py-1 pr-3 font-medium">Department</th>
                {trend.columns.map((c) => (
                  <th key={c} className="px-1 py-1 text-center font-medium whitespace-nowrap">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {trend.rows.map((r) => (
                <tr key={r.label}>
                  <td className="py-1 pr-3 whitespace-nowrap text-neutral-900">{r.label}</td>
                  {r.values.map((v, i) => (
                    <td key={i} className="px-1 py-1 text-center">
                      {v == null ? <span className="text-neutral-300">-</span> : <span className={`inline-block min-w-12 rounded px-1.5 py-0.5 text-xs font-semibold ${scoreBadgeClasses(v)}`}>{v}</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
