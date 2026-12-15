"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { answerQcFinding, myAnsweredQcFindings, myQcFindings } from "@/app/actions/qc-findings";
import { FINDING_STATUS_LABEL, type FindingStatus, type QcFinding } from "@/lib/qc/finding-labels";

// On every page of a service advisor: the items QC found need repair / replace on his customers' vehicles, until he
// records the customer's answer (approved, rejected, comes later). Looked at again every 2 minutes and on each page.
// "Answered" lists the ones he already answered (last 60 days) to look at again or change the answer.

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
  const [answered, setAnswered] = useState<QcFinding[] | null>(null);
  const [tab, setTab] = useState<"pending" | "answered">("pending");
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

  const loadAnswered = useCallback(() => {
    myAnsweredQcFindings().then(setAnswered, () => setAnswered([]));
  }, []);

  async function answer(f: QcFinding, status: FindingStatus) {
    setBusy(f.id);
    setError(null);
    const r = await answerQcFinding(f.id, status);
    setBusy(null);
    if (r.error) return setError(r.error);
    const now = new Date().toISOString();
    if (status === "pending") {
      setAnswered((a) => (a ?? []).filter((x) => x.id !== f.id));
      setList((l) => [{ ...f, status, statusAt: now }, ...l.filter((x) => x.id !== f.id)]);
    } else {
      setList((l) => l.filter((x) => x.id !== f.id));
      setAnswered((a) => [{ ...f, status, statusAt: now }, ...(a ?? []).filter((x) => x.id !== f.id)]);
    }
  }

  const showTab = (t: "pending" | "answered") => {
    setTab(t);
    if (t === "answered") loadAnswered();
  };
  const shown = tab === "pending" ? list : (answered ?? []);
  const groups = byWip(shown);
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Riyadh", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
  return (
    <div className="fixed bottom-5 start-5 z-50 print:hidden">
      {!open ? (
        list.length ? (
          <button type="button" onClick={() => (setOpen(true), showTab("pending"))} className="flex items-center gap-2 rounded-full bg-amber-500 py-3 ps-3.5 pe-4 text-sm font-bold text-white shadow-lg shadow-black/20 ring-2 ring-white hover:bg-amber-600">
            <span aria-hidden>🔧</span>
            {list.length} QC item{list.length > 1 ? "s" : ""} to agree with the customer
          </button>
        ) : (
          // Nothing waiting: a small button to see the QC items already answered.
          <button type="button" onClick={() => (setOpen(true), showTab("answered"))} title="QC items you answered" aria-label="QC items you answered" className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-lg shadow-lg shadow-black/15 ring-1 ring-neutral-200 hover:bg-neutral-50">
            🔧
          </button>
        )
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
          <div className="flex border-b border-neutral-200 bg-neutral-50 text-sm font-semibold">
            {(
              [
                ["pending", `Waiting (${list.length})`],
                ["answered", "Answered"],
              ] as const
            ).map(([t, l]) => (
              <button key={t} type="button" onClick={() => showTab(t)} className={`flex-1 px-3 py-2 ${tab === t ? "border-b-2 border-amber-500 text-neutral-900" : "text-neutral-500 hover:text-neutral-800"}`}>
                {l}
              </button>
            ))}
          </div>
          {error && <p className="bg-red-50 px-4 py-2 text-sm font-semibold text-red-700">{error}</p>}
          {tab === "answered" && answered === null && <p className="px-4 py-6 text-center text-sm text-neutral-500">Loading…</p>}
          {!groups.length && (tab === "pending" || answered !== null) && (
            <p className="px-4 py-6 text-center text-sm text-neutral-500">{tab === "pending" ? "Nothing waiting." : "No answered QC items in the last 60 days."}</p>
          )}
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
                  <div key={f.id} className={`rounded-xl p-2.5 ring-1 ${f.status === "pending" ? "bg-amber-50 ring-amber-200" : "bg-neutral-50 ring-neutral-200"}`}>
                    <div className="text-sm font-semibold text-neutral-900">{f.item}</div>
                    {f.note && <div className="text-xs text-neutral-600">{f.note}</div>}
                    {f.status !== "pending" && (
                      <div className="mt-1 text-xs">
                        <span className={`rounded-full px-2 py-0.5 font-semibold ${f.status === "approved" ? "bg-emerald-100 text-emerald-800" : f.status === "rejected" ? "bg-red-100 text-red-800" : "bg-neutral-200 text-neutral-700"}`}>{FINDING_STATUS_LABEL[f.status]}</span>
                        <span className="ms-1.5 text-neutral-500">{when(f.statusAt)}</span>
                      </div>
                    )}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {f.status !== "pending" && (
                        <button type="button" disabled={busy === f.id} onClick={() => void answer(f, "pending")} className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-300 hover:bg-amber-50 disabled:opacity-50">
                          ↺ Back to waiting
                        </button>
                      )}
                      {ANSWERS.filter((a) => a.status !== f.status).map((a) => (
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
