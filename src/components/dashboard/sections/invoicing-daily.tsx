"use client";

import { useEffect, useState } from "react";
import { getBatchDaily, type BatchDaily } from "@/app/admin/dashboard/invoicing-actions";
import { Panel } from "@/components/dashboard/ui";
import { Sar } from "@/components/dashboard/riyal";
import { WORK_CALENDARS, daysText, workingDays, type WorkCalendar } from "@/lib/invoicing/working-days";
import { INV, MoneyLine } from "./invoicing-charts";

/** Head office or branch working days, for every daily average on the page. */
export function WorkCalendarPicker({ value, onChange }: { value: WorkCalendar; onChange: (c: WorkCalendar) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold" role="group" aria-label="Working days for the daily average">
      {WORK_CALENDARS.map((c) => (
        <button key={c.id} type="button" aria-pressed={value === c.id} title={c.detail} onClick={() => onChange(c.id)} className={`rounded-md px-2.5 py-1.5 ${value === c.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
          {c.label} days
        </button>
      ))}
    </div>
  );
}

/** Three averages side by side: labor, parts, total per working day. */
export function DailyAverages({ labor, parts, total, days, until }: { labor: number; parts: number; total: number; days: number; until: string }) {
  return (
    <div className="mb-3 grid grid-cols-3 gap-2">
      {(
        [
          ["Average total / working day", total, INV.total],
          ["Average labor / working day", labor, INV.labor],
          ["Average parts / working day", parts, INV.parts],
        ] as const
      ).map(([label, v, color]) => (
        <div key={label} className="rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
            {label}
          </div>
          <div className="font-display text-lg font-bold text-slate-900 tabular-nums">{days ? <Sar value={v} /> : "—"}</div>
        </div>
      ))}
      <p className="col-span-3 text-xs text-slate-500">
        {daysText(days)} working days until {until}. What was invoiced on other days is in the amount, but those days are not counted.
      </p>
    </div>
  );
}

const monthLong = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const monthShort = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
const dayText = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** A month the data covers less of than this (the batch was uploaded in its first days) says nothing about a day. */
const MIN_DAYS = 5;

/** The claims batch as money per working day, by month of repair end, next to the warranty invoicing per working day. */
export function BatchDailyPanel({ branch, calendar, onCalendar }: { branch: string; calendar: WorkCalendar; onCalendar: (c: WorkCalendar) => void }) {
  const [state, setState] = useState<{ branch: string; data: BatchDaily | null } | null>(null);
  useEffect(() => {
    let live = true;
    getBatchDaily(branch).then(
      (data) => live && setState({ branch, data }),
      () => live && setState({ branch, data: null })
    );
    return () => {
      live = false;
    };
  }, [branch]);

  const ready = state?.branch === branch ? state : null;
  const holidays = new Set(ready?.data?.holidays ?? []);
  const rows = (ready?.data?.months ?? []).map((m) => {
    const days = m.batchUntil ? workingDays(`${m.month}-01`, m.batchUntil, calendar, holidays) : 0;
    const invDays = m.invoicedUntil ? workingDays(`${m.month}-01`, m.invoicedUntil, calendar, holidays) : 0;
    const per = (v: number, d: number) => (d >= MIN_DAYS ? v / d : null);
    return { ...m, days, invDays, total: per(m.total, days), labor: per(m.labor, days), parts: per(m.parts, days), inv: m.invoiced == null ? null : per(m.invoiced, invDays) };
  });
  const shown = rows.filter((r) => r.total != null || r.inv != null);
  const last = [...rows].reverse().find((r) => r.total != null);

  return (
    <Panel
      title="Average daily amount by claims batch"
      subtitle={`Warranty only${branch ? ` · ${branch}` : " · all branches"} - the claims of the uploaded batch by month of repair end, per working day, next to the warranty invoicing report`}
      action={<WorkCalendarPicker value={calendar} onChange={onCalendar} />}
    >
      {!ready ? (
        <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
      ) : !ready.data ? (
        <p className="py-10 text-center text-sm text-red-700">Could not load the claims batch.</p>
      ) : shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500">No claims for this branch.</p>
      ) : (
        <>
          <MoneyLine
            labels={shown.map((r) => ({ key: r.month, short: monthShort(r.month), long: `${monthLong(r.month)} · ${daysText(r.days >= MIN_DAYS ? r.days : r.invDays)} working days` }))}
            series={[
              { name: "Batch total", color: INV.total, values: shown.map((r) => r.total) },
              { name: "Batch labor", color: INV.labor, values: shown.map((r) => r.labor) },
              { name: "Batch parts", color: INV.parts, values: shown.map((r) => r.parts) },
              { name: "Warranty invoiced (report)", color: "#0f766e", values: shown.map((r) => r.inv), dashed: true },
            ]}
          />
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="py-1.5 pr-3">Month</th>
                  <th className="py-1.5 pr-3 text-right">Working days</th>
                  <th className="py-1.5 pr-3 text-right">Batch claims</th>
                  <th className="py-1.5 pr-3 text-right">Labor / day</th>
                  <th className="py-1.5 pr-3 text-right">Parts / day</th>
                  <th className="py-1.5 pr-3 text-right">Batch total / day</th>
                  <th className="py-1.5 text-right">Invoiced / day</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...shown].reverse().map((r) => (
                  <tr key={r.month}>
                    <td className="py-1.5 pr-3 font-medium text-slate-900">{monthLong(r.month)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{daysText(r.days >= MIN_DAYS ? r.days : r.invDays)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{r.claims.toLocaleString("en-US")}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{r.labor == null ? "—" : <Sar value={r.labor} />}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{r.parts == null ? "—" : <Sar value={r.parts} />}</td>
                    <td className="py-1.5 pr-3 text-right font-semibold tabular-nums">{r.total == null ? "—" : <Sar value={r.total} />}</td>
                    <td className="py-1.5 text-right tabular-nums">{r.inv == null ? "—" : <Sar value={r.inv} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Claim amounts in SAR at 3.75; the total includes sublet. The batch holds repairs until {ready.data.batchUntil ? dayText(ready.data.batchUntil) : "—"}
            {last && rows.at(-1) && last.month !== rows.at(-1)!.month ? `; a month with fewer than ${MIN_DAYS} working days in it is left out` : ""}. A recent month still grows as its claims are submitted.
            The sales type, account and operator filters do not apply here.
          </p>
        </>
      )}
    </Panel>
  );
}
