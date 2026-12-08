"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { answerQcFinding, myQcFindings } from "@/app/actions/qc-findings";
import type { FindingStatus, QcFinding } from "@/lib/qc/finding-labels";

// On every page of a service advisor: the items QC found need repair / replace on his customers' vehicles, until he
// records the customer's answer (approved, rejected, comes later). Looked at again every 2 minutes and on each page.

const ANSWERS: { status: FindingStatus; label: string; cls: string }[] = [
  { status: "approved", label: "✓ Approved", cls: "bg-emerald-600 text-white hover:bg-emerald-700" },
  { status: "rejected", label: "✕ Rejected", cls: "bg-white text-red-700 ring-1 ring-red-200 hover:bg-red-50" },
  { status: "later", label: "Comes later", cls: "bg-white text-neutral-800 ring-1 ring-neutral-300 hover:bg-neutral-50" },
];

/** The findings of one WIP together. */
function byWip(list: QcFinding[]) {
  const m = new Map<string, QcFinding[]>();
  for (const f of list) m.set(f.checkId, [...(m.get(f.checkId) ?? []), f]);
  return [...m.values()];
}

export function QcFindingsAlert() {
  const pathname = usePathname();
  const [list, setList] = useState<QcFinding[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    myQcFindings().then(setList, () => undefined);
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, 120_000);
    return () => clearInterval(id);
  }, [load, pathname]);

  async function answer(f: QcFinding, status: FindingStatus) {
    setBusy(f.id);
    setError(null);
    const r = await answerQcFinding(f.id, status);
    setBusy(null);
    if (r.error) return setError(r.error);
    setList((l) => l.filter((x) => x.id !== f.id));
  }

  if (!list.length) return null;
  const groups = byWip(list);
  return (
    <div className="fixed bottom-5 start-5 z-50 print:hidden">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-2 rounded-full bg-amber-500 py-3 ps-3.5 pe-4 text-sm font-bold text-white shadow-lg shadow-black/20 ring-2 ring-white hover:bg-amber-600">
          <span aria-hidden>🔧</span>
          {list.length} QC item{list.length > 1 ? "s" : ""} to agree with the customer
        </button>
      ) : (
        <div className="flex max-h-[min(560px,calc(100vh-6rem))] w-[min(420px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl shadow-black/25 ring-1 ring-neutral-200">
          <div className="flex items-center justify-between gap-2 bg-amber-500 px-4 py-3 text-white">
            <div>
              <div className="font-bold">QC found items to repair / replace</div>
              <div className="text-xs opacity-90">Tell the customer, then record the answer.</div>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-2 py-1 text-lg font-bold hover:bg-white/20" aria-label="Close">
              ✕
            </button>
          </div>
          {error && <p className="bg-red-50 px-4 py-2 text-sm font-semibold text-red-700">{error}</p>}
          <div className="divide-y divide-neutral-100 overflow-y-auto">
            {groups.map((g) => (
              <div key={g[0].checkId} className="space-y-2 px-4 py-3">
                <div className="text-sm">
                  <span className="font-bold text-neutral-900">WIP {g[0].wip ?? "—"}</span>
                  {g[0].model && <span className="text-neutral-600"> · {g[0].model}</span>}
                  {g[0].qcNo && <span className="text-xs text-neutral-500"> · {g[0].qcNo}</span>}
                  {g[0].vin && (
                    <div className="font-mono text-[11px] text-neutral-500" dir="ltr">
                      {g[0].vin}
                    </div>
                  )}
                </div>
                {g.map((f) => (
                  <div key={f.id} className="rounded-xl bg-amber-50 p-2.5 ring-1 ring-amber-200">
                    <div className="text-sm font-semibold text-neutral-900">{f.item}</div>
                    {f.note && <div className="text-xs text-neutral-600">{f.note}</div>}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {ANSWERS.map((a) => (
                        <button key={a.status} type="button" disabled={busy === f.id} onClick={() => void answer(f, a.status)} className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50 ${a.cls}`}>
                          {a.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
