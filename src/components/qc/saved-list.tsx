"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { submitSavedQc } from "@/app/actions/qc";
import { DeleteDraftButton } from "./delete-draft-button";

export type SavedQc = { id: string; wip: string | null; when: string; result: "pass" | "fail" | "close" | ""; missing: string | null; qcNo: string | null; model?: string | null; find?: string };

const RESULT = {
  pass: { label: "Pass", tone: "bg-emerald-50 text-emerald-800" },
  fail: { label: "Rework", tone: "bg-red-50 text-red-700" },
  close: { label: "Close as Fail", tone: "bg-slate-100 text-slate-700" },
} as const;

/** The QCs saved and not submitted yet: continue one, or tick the finished ones and submit them together. */
export function SavedQcList({ items }: { items: SavedQc[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sent, setSent] = useState(0);
  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = words.length ? items.filter((i) => words.every((w) => (i.find ?? `${i.wip ?? ""} ${i.qcNo ?? ""}`.toLowerCase()).includes(w))) : items;

  const ready = items.filter((i) => !i.missing);
  const chosen = ready.filter((i) => picked.has(i.id));
  const busy = progress !== null;
  // "Select all" picks the ready ones the search shows.
  const readyShown = shown.filter((i) => !i.missing);
  const all = readyShown.length > 0 && readyShown.every((i) => picked.has(i.id));

  function toggle(id: string) {
    setPicked((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  }

  async function submit() {
    const list = chosen;
    if (!list.length || busy) return;
    const count = (r: SavedQc["result"]) => list.filter((i) => i.result === r).length;
    const parts = (["pass", "fail", "close"] as const).filter((r) => count(r)).map((r) => `${count(r)} ${RESULT[r].label}`);
    if (!window.confirm(`Submit ${list.length} saved QC${list.length === 1 ? "" : "s"}?\n\n${parts.join(", ")}`)) return;
    setErrors({});
    setSent(0);
    setProgress({ done: 0, total: list.length });
    let ok = 0;
    const failed: Record<string, string> = {};
    // One after another: each is checked and saved on its own, so one that is refused does not stop the others.
    for (const [n, i] of list.entries()) {
      try {
        const r = await submitSavedQc(i.id);
        if (r.error) failed[i.id] = r.error;
        else ok++;
      } catch {
        failed[i.id] = "No connection - check whether it was submitted, then try again.";
      }
      setProgress({ done: n + 1, total: list.length });
    }
    setErrors(failed);
    setSent(ok);
    setPicked(new Set(Object.keys(failed)));
    setProgress(null);
    router.refresh();
  }

  if (!items.length && !sent) return null;
  return (
    <section className="space-y-3 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-amber-900">Saved - not submitted yet ({items.length})</h2>
        {readyShown.length > 1 && (
          <label className="flex min-h-10 items-center gap-2 text-sm font-semibold text-amber-900">
            <input type="checkbox" checked={all} disabled={busy} onChange={() => setPicked(all ? new Set() : new Set(readyShown.map((i) => i.id)))} className="h-5 w-5 accent-[#c4121a]" />
            Select all ready ({readyShown.length})
          </label>
        )}
      </div>
      {items.length > 3 && (
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search saved: WIP, QC no., VIN, model or technician"
          className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-brand focus:outline-none"
        />
      )}
      {words.length > 0 && <p className="text-xs text-amber-900">{shown.length} of {items.length} match</p>}
      {sent > 0 && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200">✓ {sent} submitted.</p>}
      <ul className="space-y-2">
        {shown.map((d) => (
          <li key={d.id} className="rounded-xl bg-white px-3 py-2.5 ring-1 ring-amber-200">
            <div className="flex items-center justify-between gap-3">
              <label className="flex min-w-0 flex-1 items-center gap-3">
                <input
                  type="checkbox"
                  checked={!d.missing && picked.has(d.id)}
                  disabled={busy || !!d.missing}
                  onChange={() => toggle(d.id)}
                  aria-label={`Select WIP ${d.wip ?? ""}`}
                  className="h-5 w-5 shrink-0 accent-[#c4121a] disabled:opacity-30"
                />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-neutral-900">{d.wip ? `WIP ${d.wip}` : "No WIP yet"}</span>
                    {d.qcNo && <span className="text-xs text-neutral-500">{d.qcNo}</span>}
                    {d.model && <span className="text-xs text-neutral-500">{d.model}</span>}
                    {d.result && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${RESULT[d.result].tone}`}>{RESULT[d.result].label}</span>}
                  </span>
                  <span className="block text-xs text-neutral-500">
                    Saved {d.when}
                    {d.missing && <span className="text-amber-800"> · Missing: {d.missing}</span>}
                  </span>
                </span>
              </label>
              <span className="flex shrink-0 items-center gap-2">
                <DeleteDraftButton id={d.id} />
                <Link href={`/qc/new?draft=${d.id}`} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white">
                  Continue
                </Link>
              </span>
            </div>
            {errors[d.id] && <p className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-sm text-red-700">{errors[d.id]}</p>}
          </li>
        ))}
      </ul>
      {ready.length > 0 && (
        <button type="button" onClick={() => void submit()} disabled={busy || chosen.length === 0} className="min-h-12 w-full rounded-xl bg-neutral-900 px-4 text-base font-bold text-white active:scale-[0.99] disabled:opacity-40">
          {progress ? `Submitting ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…` : chosen.length ? `Submit ${chosen.length} selected` : "Select the cases to submit"}
        </button>
      )}
    </section>
  );
}
