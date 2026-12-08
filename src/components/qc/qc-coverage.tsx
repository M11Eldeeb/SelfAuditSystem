"use client";

import { use, useState } from "react";
import type { CoverageGroup, CoverageMissing, CoverageSource, QcCoverage } from "@/lib/qc/coverage";
import { downloadXlsx } from "@/components/dashboard/sections/invoicing-export";
import { Glyph } from "@/components/ui/glyph";

export type QcCoverageBoth = Record<CoverageSource, QcCoverage>;

// QC coverage on the QC Analysis page: vehicles with a QC out of the vehicles through the workshop, from the Customer Queue
// or from the Open WIPs report (switch with the two buttons; the period and branch stay).

const pctOf = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");
const tone = (n: number, d: number) => (!d ? "bg-neutral-300" : n / d >= 0.9 ? "bg-emerald-500" : n / d >= 0.6 ? "bg-amber-500" : "bg-red-500");

function Bar({ n, d }: { n: number; d: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-neutral-100">
        <div className={`h-full ${tone(n, d)}`} style={{ width: d ? `${Math.round((n / d) * 100)}%` : 0 }} />
      </div>
      <span className="tabular-nums">{pctOf(n, d)}</span>
    </div>
  );
}

function Groups({ title, rows }: { title: string; rows: CoverageGroup[] }) {
  if (rows.length < 2) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-neutral-500">
          <tr className="text-left">
            <th className="px-4 py-2 font-medium">{title}</th>
            <th className="px-2 py-2 text-right font-medium">Vehicles</th>
            <th className="px-2 py-2 text-right font-medium">With QC</th>
            <th className="px-4 py-2 font-medium">Coverage</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {rows.map((r) => (
            <tr key={r.name}>
              <td className="px-4 py-2 font-medium text-neutral-900">{r.name}</td>
              <td className="px-2 py-2 text-right tabular-nums">{r.total}</td>
              <td className="px-2 py-2 text-right tabular-nums">{r.withQc}</td>
              <td className="px-4 py-2">
                <Bar n={r.withQc} d={r.total} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The dashboard's Quality tab: the numbers come as a promise (the tab streams in). */
export function QcCoverageAsync({ data }: { data: Promise<QcCoverageBoth> }) {
  return <QcCoverageView data={use(data)} />;
}

export function QcCoverageView({ data }: { data: QcCoverageBoth }) {
  const [source, setSource] = useState<CoverageSource>("queue");
  const c = data[source];
  const tab = (key: CoverageSource, label: string) => (
    <button type="button" onClick={() => setSource(key)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${c.source === key ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"}`}>
      {label}
    </button>
  );
  return (
    <div id="coverage" className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-neutral-200/70">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-4 py-2.5">
        <span className="text-sm font-bold text-neutral-900">QC coverage · vehicles with a QC vs throughput</span>
        <div className="flex gap-1.5">
          {tab("queue", "Customer Queue")}
          {tab("wips", "Open WIPs")}
        </div>
      </div>
      {!c.ready ? (
        <p className="px-4 py-4 text-sm text-neutral-500">The Open WIPs history starts once migration 0221 is applied: WIPs are counted from then on.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-x-8 gap-y-2 px-4 py-4">
            <div>
              <div className={`text-3xl font-bold tabular-nums ${!c.total ? "text-neutral-400" : c.withQc / c.total >= 0.9 ? "text-emerald-600" : c.withQc / c.total >= 0.6 ? "text-amber-600" : "text-red-600"}`}>{pctOf(c.withQc, c.total)}</div>
              <div className="text-xs text-neutral-500">of the vehicles had a QC</div>
            </div>
            <div className="text-sm text-neutral-700">
              <b className="tabular-nums">{c.withQc}</b> with QC · <b className="tabular-nums">{c.total - c.withQc}</b> without · <b className="tabular-nums">{c.total}</b> vehicles
            </div>
          </div>
          <p className="px-4 pb-3 text-xs text-neutral-500">
            {c.source === "queue"
              ? "Throughput: the service customers completed in the Customer Queue in the period (one per WIP number)."
              : "Throughput: the WIPs received in the period, from the Open WIPs report, plus the WIPs with a QC that were invoiced before the report's WIPs were kept."}
            {" A vehicle had a QC when a QC of the branch has its WIP number. Each branch counts from the day of its first QC."}
            {c.noQcBranches.length > 0 && ` Not counted (no QC yet): ${c.noQcBranches.join(", ")}.`}
            {c.noWip > 0 && ` ${c.noWip} completed customer${c.noWip > 1 ? "s" : ""} without a WIP number (before it was required) are not counted.`}
          </p>
          <Groups title="Branch" rows={c.branches} />
          <Groups title="Sale type" rows={c.saleTypes} />
          {c.missing.length > 0 && (
            <details className="border-t border-neutral-100">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm font-semibold text-neutral-800">
                <span>
                  Vehicles without a QC ({c.total - c.withQc}
                  {c.missing.length > 100 ? ", latest 100 shown" : ""})
                </span>
                <ExportMissing c={c} />
              </summary>
              <div className="max-h-96 overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-white text-xs text-neutral-500">
                    <tr className="text-left">
                      <th className="px-4 py-2 font-medium">WIP</th>
                      <th className="px-2 py-2 font-medium">Branch</th>
                      <th className="px-2 py-2 font-medium">{c.source === "queue" ? "Completed" : "Received"}</th>
                      <th className="px-2 py-2 font-medium">Advisor</th>
                      {c.source === "wips" && <th className="px-4 py-2 font-medium">Model</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {c.missing.slice(0, 100).map((m) => (
                      <tr key={`${m.branch}|${m.wip}`}>
                        <td className="px-4 py-1.5 font-mono tabular-nums">{m.wip}</td>
                        <td className="px-2 py-1.5">{m.branch}</td>
                        <td className="px-2 py-1.5 tabular-nums">{m.day}</td>
                        <td className="px-2 py-1.5">{m.who ?? "—"}</td>
                        {c.source === "wips" && <td className="px-4 py-1.5">{m.model ?? "—"}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}

/** The vehicles without a QC, all of them, in an Excel file. */
function ExportMissing({ c }: { c: QcCoverage }) {
  const [busy, setBusy] = useState(false);
  async function run(e: React.MouseEvent) {
    e.preventDefault(); // inside <summary>: do not open / close the list
    setBusy(true);
    try {
      const from = c.source === "queue" ? "Customer Queue" : "Open WIPs";
      await downloadXlsx(`Vehicles without QC - ${from} ${new Date().toISOString().slice(0, 10)}.xlsx`, "Without QC", [
        { header: "WIP", value: (m: CoverageMissing) => m.wip, width: 12 },
        { header: "Branch", value: (m) => m.branch, width: 20 },
        { header: c.source === "queue" ? "Completed" : "Received", value: (m) => m.day, width: 13 },
        { header: "Advisor", value: (m) => m.who ?? "", width: 28 },
        ...(c.source === "wips" ? [{ header: "Model", value: (m: CoverageMissing) => m.model ?? "", width: 24 }] : []),
      ], c.missing);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" disabled={busy} onClick={(e) => void run(e)} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 shadow-sm hover:bg-neutral-50 disabled:opacity-50">
      <Glyph name="download" />
      {busy ? "Preparing…" : "Export (Excel)"}
    </button>
  );
}
