"use client";

import { useEffect, useMemo, useState } from "react";
import { getThroughput, type ThroughputData } from "@/app/actions/throughput";
import { Panel, fmtDate, fmtInt } from "@/components/dashboard/ui";
import { Kpi } from "@/components/complaints/shared";

type Day = { day: string; received: number | null; released: number | null; cash: number; warranty: number; internal: number; inWorkshop: number | null };

/**
 * Cars received, released and in the workshop per day. Received is worked out per branch: in the workshop at the end of
 * the day - at the end of the previous imported day + released in between (a car in and out the same day counts both).
 */
function perDay(data: ThroughputData, branch: string): Day[] {
  const rows = data.days.filter((d) => branch === "all" || d.branch === branch);
  const branches = [...new Set(rows.map((r) => r.branch))];
  const days = new Map<string, Day>();
  const at = (day: string) => {
    let d = days.get(day);
    if (!d) {
      d = { day, received: null, released: 0, cash: 0, warranty: 0, internal: 0, inWorkshop: null };
      days.set(day, d);
    }
    return d;
  };
  for (const b of branches) {
    const list = rows.filter((r) => r.branch === b);
    let prev: number | null = null;
    let outSince = 0;
    for (const r of list) {
      const d = at(r.day);
      d.released = (d.released ?? 0) + r.released;
      d.cash += r.cash;
      d.warranty += r.warranty;
      d.internal += r.internal;
      outSince += r.released;
      if (r.inWorkshop == null) continue;
      d.inWorkshop = (d.inWorkshop ?? 0) + r.inWorkshop;
      // Only once invoices are there for the whole gap (before that "released" is unknown).
      if (prev != null && data.since && r.day > data.since && data.until && r.day <= data.until) d.received = (d.received ?? 0) + Math.max(0, r.inWorkshop - prev + outSince);
      prev = r.inWorkshop;
      outSince = 0;
    }
  }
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
        <Kpi label="Partly invoiced" value={fmtInt(partly)} sub="warranty / internal invoiced, cash still open - still in" />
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
                <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">Internal</th>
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
                  <td className="hidden py-1.5 pr-3 text-right text-[#6e6e73] sm:table-cell">{d.released == null ? "-" : fmtInt(d.internal)}</td>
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
        Released: a car is out on its cash invoice day (KH9 / MG5). With no cash part, on its last invoice once the WIP has left the open-WIP report. Received: in the workshop
        today − the day before + released today. &quot;-&quot;: the open-WIP report was not imported that day. Invoices {data.since ? fmtDate(data.since) : "-"} to {data.until ? fmtDate(data.until) : "-"} (the report comes the next morning).
      </p>
    </Panel>
  );
}
