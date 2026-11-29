"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { closeReopening, reopenForBranch } from "./reopen-actions";

export type ReopenCycle = { id: string; label: string; branches: { id: string; name: string; missed: number; total: number; opsMissed: boolean; finalized: boolean }[] };
export type RunningReopening = { id: string; cycleId: string; cycleLabel: string; branchId: string; branchName: string; closesAt: string; openedBy: string | null };

const PRESETS = [1, 2, 4, 8, 24, 48];
const stamp = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" });
const field = "rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-brand focus:outline-none";

/** Reopen a cycle for one branch after the deadline, for a limited time, and the reopenings running now. */
export function ReopenCard({ cycles, running }: { cycles: ReopenCycle[]; running: RunningReopening[] }) {
  const router = useRouter();
  const [cycleId, setCycleId] = useState(cycles[0]?.id ?? "");
  const [branchId, setBranchId] = useState("");
  const [hours, setHours] = useState("4");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // The list follows the clock while a branch is open.
  useEffect(() => {
    if (!running.length) return;
    const t = setInterval(() => router.refresh(), 60_000);
    return () => clearInterval(t);
  }, [running.length, router]);

  const cycle = cycles.find((c) => c.id === cycleId) ?? cycles[0];
  const branch = cycle?.branches.find((b) => b.id === branchId);

  function open() {
    if (!cycle || !branch) return setError("Choose the branch.");
    const h = Number(hours);
    const note = branch.finalized ? `\n\nIts finalized result stays until the branch submits something and you finalize again.` : "";
    if (!window.confirm(`Reopen the ${cycle.label} self audit for ${branch.name} for ${h} hour${h === 1 ? "" : "s"}?${note}`)) return;
    setError(null);
    setDone(null);
    start(async () => {
      const r = await reopenForBranch(cycle.id, branch.id, h);
      if (r.error) return setError(r.error);
      setDone(`${branch.name} is open for ${h} hour${h === 1 ? "" : "s"}.`);
      setBranchId("");
      router.refresh();
    });
  }

  function close(r: RunningReopening) {
    if (!window.confirm(`Close the ${r.cycleLabel} self audit for ${r.branchName} now? What is not submitted is locked again.`)) return;
    setError(null);
    setDone(null);
    start(async () => {
      const res = await closeReopening(r.id);
      if (res.error) return setError(res.error);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4 rounded-xl border border-neutral-200/70 bg-white p-4 shadow-sm">
      <p className="text-sm text-neutral-600">After the deadline: let one branch submit the claims it missed, for a limited time. Claims already submitted stay as they are.</p>

      {running.length > 0 && (
        <ul className="space-y-2">
          {running.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 px-3 py-2 text-sm ring-1 ring-amber-200">
              <span className="text-amber-900">
                <b>{r.branchName}</b> · {r.cycleLabel} · open until <b>{stamp(r.closesAt)}</b>
                {r.openedBy && <span className="text-amber-700"> · by {r.openedBy}</span>}
              </span>
              <span className="flex gap-3">
                <Link href={`/admin/review/${r.cycleId}/${r.branchId}`} className="font-medium text-brand hover:underline">
                  Open
                </Link>
                <button type="button" onClick={() => close(r)} disabled={pending} className="font-medium text-red-600 hover:text-red-800 disabled:opacity-50">
                  Close now
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {cycles.length === 0 ? (
        <p className="text-sm text-neutral-400">No branch missed a claim in a cycle whose deadline has passed.</p>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-neutral-500">
            Cycle
            <select value={cycle?.id} onChange={(e) => { setCycleId(e.target.value); setBranchId(""); }} className={`mt-1 block ${field}`}>
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-neutral-500">
            Branch
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={`mt-1 block ${field}`}>
              <option value="">Select</option>
              {cycle?.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} - {b.missed} of {b.total} claims missed{b.opsMissed ? " + branch operations" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-neutral-500">
            Hours
            <input type="number" min={0.5} max={168} step={0.5} value={hours} onChange={(e) => setHours(e.target.value)} className={`mt-1 block w-24 ${field}`} />
          </label>
          <div className="flex flex-wrap gap-1">
            {PRESETS.map((p) => (
              <button key={p} type="button" aria-pressed={hours === String(p)} onClick={() => setHours(String(p))} className={`rounded-lg px-2.5 py-2 text-xs font-semibold ${hours === String(p) ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"}`}>
                {p} h
              </button>
            ))}
          </div>
          <button type="button" onClick={open} disabled={pending || !branchId} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:opacity-50">
            {pending ? "Working..." : "Reopen"}
          </button>
        </div>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {done && !error && <p className="text-sm text-emerald-700">{done}</p>}
    </div>
  );
}
