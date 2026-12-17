import { requireRole } from "@/lib/auth";
import { cxKpi, type CxKpiRow } from "@/lib/cx/kpi";
import { CX_DUE_HOURS } from "@/lib/cx/constants";

export const dynamic = "force-dynamic";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const riyadhDay = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
const hours = (h: number | null) => (h === null ? "-" : h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} d`);
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "-");
const tone = (h: number | null) => (h === null ? "" : h <= CX_DUE_HOURS ? "text-emerald-700" : "text-red-700");

/** Lead time KPIs of the complaint cases: how fast the advisors answer and the cases are closed (target 24 hours). */
export default async function CxKpiPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireRole("complaints_team");
  const sp = await searchParams;
  const today = riyadhDay(new Date());
  const to = sp.to && DAY.test(sp.to) ? sp.to : today;
  const from = sp.from && DAY.test(sp.from) ? sp.from : `${today.slice(0, 7)}-01`;
  const k = await cxKpi(from, to);
  const t = k.total;
  const tiles = [
    { label: "Complaints", value: String(t.cases), sub: `${t.open} open` },
    { label: "Closed within 24 h", value: pct(t.closedInTime, t.closed), sub: `${t.closedInTime} of ${t.closed} closed`, good: t.closed ? t.closedInTime / t.closed >= 0.9 : undefined },
    { label: "Overdue now", value: String(t.overdue), sub: "open, past 24 h", good: t.overdue === 0 },
    { label: "Advisor answer", value: hours(t.avgAnswerH), sub: "sent → first answer (average)", good: t.avgAnswerH === null ? undefined : t.avgAnswerH <= 12 },
    { label: "Team review", value: hours(t.avgReviewH), sub: "answer → closed (average)" },
    { label: "Lead time", value: hours(t.avgCloseH), sub: "sent → closed (average)", good: t.avgCloseH === null ? undefined : t.avgCloseH <= CX_DUE_HOURS },
    { label: "Returned", value: String(t.returns), sub: `${pct(t.returns, t.cases)} of the complaints` },
  ];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900">Complaints lead time</h1>
          <p className="text-sm text-neutral-500">Complaints sent to the advisors from {from} to {to}. Target: closed within {CX_DUE_HOURS} hours.</p>
        </div>
        <form className="flex flex-wrap items-end gap-2 text-sm">
          <label className="space-y-0.5">
            <span className="block text-xs text-neutral-500">From</span>
            <input type="date" name="from" defaultValue={from} className="rounded-lg border border-neutral-300 bg-white px-2 py-1.5" />
          </label>
          <label className="space-y-0.5">
            <span className="block text-xs text-neutral-500">To</span>
            <input type="date" name="to" defaultValue={to} className="rounded-lg border border-neutral-300 bg-white px-2 py-1.5" />
          </label>
          <button className="rounded-lg bg-neutral-900 px-3 py-1.5 font-semibold text-white">Show</button>
        </form>
      </div>
      {k.error && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">{k.error}</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {tiles.map((x) => (
          <div key={x.label} className="rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
            <div className="text-xs font-semibold text-neutral-500">{x.label}</div>
            <div className={`mt-1 text-2xl font-bold tabular-nums ${x.good === undefined ? "text-neutral-900" : x.good ? "text-emerald-700" : "text-red-700"}`}>{x.value}</div>
            <div className="mt-0.5 text-[11px] text-neutral-500">{x.sub}</div>
          </div>
        ))}
      </div>
      <Table title="By branch" rows={k.branches} />
      <Table title="By service advisor" rows={k.advisors} />
      <Table title="By complaints team member" rows={k.team} />
    </div>
  );
}

function Table({ title, rows }: { title: string; rows: CxKpiRow[] }) {
  return (
    <section className="overflow-x-auto rounded-2xl bg-white ring-1 ring-black/[0.06]">
      <h2 className="px-4 pt-3 text-sm font-bold text-neutral-800">{title}</h2>
      <table className="mt-2 w-full min-w-[760px] text-sm">
        <thead className="border-b border-neutral-200 text-left text-xs text-neutral-500">
          <tr>
            <th className="px-4 py-2 font-semibold"></th>
            <th className="px-2 py-2 text-right font-semibold">Complaints</th>
            <th className="px-2 py-2 text-right font-semibold">Open</th>
            <th className="px-2 py-2 text-right font-semibold">Overdue</th>
            <th className="px-2 py-2 text-right font-semibold">Answer time</th>
            <th className="px-2 py-2 text-right font-semibold">Review time</th>
            <th className="px-2 py-2 text-right font-semibold">Lead time</th>
            <th className="px-2 py-2 text-right font-semibold">Closed in 24 h</th>
            <th className="px-4 py-2 text-right font-semibold">Returned</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={9} className="px-4 py-6 text-center text-neutral-500">
                No complaints in these dates.
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-neutral-100 last:border-0">
              <td className="px-4 py-2 font-medium text-neutral-900">{r.label}</td>
              <td className="px-2 py-2 text-right tabular-nums">{r.cases}</td>
              <td className="px-2 py-2 text-right tabular-nums">{r.open}</td>
              <td className={`px-2 py-2 text-right tabular-nums ${r.overdue ? "font-bold text-red-700" : ""}`}>{r.overdue}</td>
              <td className={`px-2 py-2 text-right tabular-nums ${tone(r.avgAnswerH)}`}>{hours(r.avgAnswerH)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{hours(r.avgReviewH)}</td>
              <td className={`px-2 py-2 text-right tabular-nums ${tone(r.avgCloseH)}`}>{hours(r.avgCloseH)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{pct(r.closedInTime, r.closed)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{r.returns}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
