"use client";

import { useEffect, useMemo, useState } from "react";
import { getThroughput, type ThroughputData } from "@/app/actions/throughput";
import { Panel, fmtDate, fmtInt } from "@/components/dashboard/ui";
import { Kpi } from "@/components/complaints/shared";

type Day = { day: string; received: number | null; released: number | null; cash: number; warranty: number; inWorkshop: number | null };

/** The branches' days added up (all branches, or the one picked). */
function perDay(data: ThroughputData, branch: string): Day[] {
  const days = new Map<string, Day>();
  for (const r of data.days) {
    if (branch !== "all" && r.branch !== branch) continue;
    let d = days.get(r.day);
    if (!d) {
      d = { day: r.day, received: null, released: 0, cash: 0, warranty: 0, inWorkshop: null };
      days.set(r.day, d);
    }
    d.released = (d.released ?? 0) + r.released;
    d.cash += r.cash;
    d.warranty += r.warranty;
    if (r.received != null) d.received = (d.received ?? 0) + r.received;
    if (r.inWorkshop != null) d.inWorkshop = (d.inWorkshop ?? 0) + r.inWorkshop;
  }
  // The invoice report comes the next morning: no released count yet after its newest day.
  for (const d of days.values()) if (!data.until || d.day > data.until) d.released = null;
  return [...days.values()].filter((d) => !data.since || d.day >= data.since).sort((a, b) => b.day.localeCompare(a.day));
}

const avg = (l: (number | null)[]) => {
  const v = l.filter((x): x is number => x != null);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
};

export function ThroughputPanel({ branch }: { branch: string }) {
  const [data, setData] = useState<ThroughputData | null>(null);
  const [failed, setFailed] = useState(false);
  const [range, setRange] = useState(14);
  useEffect(() => {
    getThroughput()
      .then(setData)
      .catch(() => setFailed(true));
  }, []);
  const days = useMemo(() => (data ? perDay(data, branch) : []), [data, branch]);

  const title = "Daily in / out";
  const subtitle = `${branch === "all" ? "All branches" : branch} - received, released and in the workshop each day`;
  if (failed || data?.error)
    return (
      <Panel title={title} subtitle={subtitle}>
        <p className="text-sm text-[#6e6e73]">{data?.error ?? "Could not load the daily in / out."}</p>
      </Panel>
    );
  if (!data)
    return (
      <Panel title={title} subtitle={subtitle}>
        <p className="py-6 text-center text-sm text-[#6e6e73]">Loading…</p>
      </Panel>
    );

  const shown = days.filter((d) => Date.parse(d.day) > Date.parse(data.today) - range * 86_400_000);
  const max = Math.max(1, ...shown.map((d) => Math.max(d.received ?? 0, d.released ?? 0)));
  const now = days.find((d) => d.inWorkshop != null)?.inWorkshop ?? null;
  const partly = data.partly.filter((p) => branch === "all" || p.branch === branch).reduce((s, p) => s + p.count, 0);
  // Fridays and days without work pull the average down: only days with cars moving count.
  const working = shown.filter((d) => (d.released ?? 0) > 0 || (d.received ?? 0) > 0);
  const inAvg = avg(working.map((d) => d.received));
  const outAvg = avg(working.map((d) => d.released));

  return (
    <Panel
      title={title}
      subtitle={subtitle}
      action={
        <div className="inline-flex rounded-lg bg-neutral-900/[0.05] p-0.5 text-[12px] font-medium">
          {[7, 14, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setRange(d)}
              className={`rounded-md px-2.5 py-1 ${range === d ? "bg-white shadow-sm" : "text-neutral-600"}`}
            >
              {d} days
            </button>
          ))}
        </div>
      }
    >
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Received a day" value={inAvg == null ? "-" : inAvg.toFixed(1)} sub={`average of ${working.length} working days`} />
        <Kpi label="Released a day" value={outAvg == null ? "-" : outAvg.toFixed(1)} sub="cash invoice, or the WIP closed" />
        <Kpi label="In the workshop now" value={now == null ? "-" : fmtInt(now)} sub="open WIPs at the last import" />
        <Kpi label="Partly invoiced" value={fmtInt(partly)} sub="warranty invoiced, cash still open - still in" />
      </div>
      {!shown.length ? (
        <p className="py-6 text-center text-sm text-[#6e6e73]">No days in this range.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-neutral-200 text-left text-[12px] text-[#6e6e73]">
                <th className="py-2 pr-3 font-medium">Day</th>
                <th className="py-2 pr-3 text-right font-medium">Received</th>
                <th className="py-2 pr-3 text-right font-medium">Released</th>
                <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">Cash</th>
                <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">Warranty</th>
                <th className="py-2 pr-3 text-right font-medium">In workshop</th>
                <th className="w-[30%] py-2 font-medium">
                  <span className="text-[#1d1d1f]">■</span> in <span className="text-[#c4121a]">■</span> out
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((d) => (
                <tr key={d.day} className="border-b border-neutral-100 tabular-nums">
                  <td className="py-1.5 pr-3 whitespace-nowrap">
                    {new Date(d.day).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })} {fmtDate(d.day)}
                  </td>
                  <td className="py-1.5 pr-3 text-right font-semibold">{d.received == null ? "-" : fmtInt(d.received)}</td>
                  <td className="py-1.5 pr-3 text-right font-semibold">{d.released == null ? "-" : fmtInt(d.released)}</td>
                  <td className="hidden py-1.5 pr-3 text-right text-[#6e6e73] sm:table-cell">{d.released == null ? "-" : fmtInt(d.cash)}</td>
                  <td className="hidden py-1.5 pr-3 text-right text-[#6e6e73] sm:table-cell">{d.released == null ? "-" : fmtInt(d.warranty)}</td>
                  <td className="py-1.5 pr-3 text-right">{d.inWorkshop == null ? "-" : fmtInt(d.inWorkshop)}</td>
                  <td className="py-1.5">
                    <div className="space-y-0.5">
                      <div className="h-1.5 rounded-full bg-[#1d1d1f]" style={{ width: `${((d.received ?? 0) / max) * 100}%` }} />
                      <div className="h-1.5 rounded-full bg-[#c4121a]" style={{ width: `${((d.released ?? 0) / max) * 100}%` }} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-[12px] text-[#6e6e73]">
        Each car counted once a day (VIN); internal WIPs left out. Released: the first cash invoice (KH9 / MG5); a warranty WIP with no cash part on its last invoice
        once it has left the open-WIP report - checked against Riyadh Al Saleh&apos;s gate passes for November (993 out, 988 here; a day can differ when the car
        is invoiced one day and collected the next). Received: the WIP&apos;s received date in the open-WIP report, from {fmtDate(data.receivedFrom)}. Invoices{" "}
        {data.since ? fmtDate(data.since) : "-"} to {data.until ? fmtDate(data.until) : "-"} (the report comes the next morning).
      </p>
    </Panel>
  );
}
