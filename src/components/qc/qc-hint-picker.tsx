"use client";

import { useMemo, useState } from "react";
import { setQcHintPart, type QcHintCandidate } from "@/app/actions/qc-hints";

const PAGE = 100;

/** The claimed parts (most claimed first): tick to show to the controllers, with an optional text for them. */
export function QcHintPicker({ list: initial, readOnly }: { list: QcHintCandidate[]; readOnly: boolean }) {
  const [list, setList] = useState(initial);
  const [q, setQ] = useState("");
  const [model, setModel] = useState("");
  const [onlyPicked, setOnlyPicked] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const models = useMemo(() => [...new Set(initial.flatMap((p) => p.models))].sort(), [initial]);
  const rows = useMemo(() => {
    const words = q.trim().toUpperCase().split(/\s+/).filter(Boolean);
    return list.filter((p) => (!onlyPicked || p.picked) && (!model || p.models.includes(model)) && words.every((w) => p.part.includes(w) || p.label.toUpperCase().includes(w)));
  }, [list, q, model, onlyPicked]);
  const pickedCount = list.filter((p) => p.picked).length;

  async function save(p: QcHintCandidate, picked: boolean, label: string) {
    setBusy(p.part);
    setError(null);
    const r = await setQcHintPart(p.part, picked, label);
    setBusy(null);
    if (r.error) return setError(r.error);
    setList((l) => l.map((x) => (x.part === p.part ? { ...x, picked, label: picked ? label : "" } : x)));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => (setQ(e.target.value), setShown(PAGE))} placeholder="Search a part (e.g. MOUNT, A/C, STRG)" className="w-72 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm" />
        <select value={model} onChange={(e) => (setModel(e.target.value), setShown(PAGE))} className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
          <option value="">All models</option>
          {models.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-sm text-neutral-700">
          <input type="checkbox" checked={onlyPicked} onChange={(e) => setOnlyPicked(e.target.checked)} /> Ticked only
        </label>
        <span className="text-sm text-neutral-500">
          {pickedCount} ticked · {rows.length} part names
        </span>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="overflow-hidden rounded-xl border border-neutral-200/70 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
            <tr>
              <th className="w-14 px-3 py-2">Show</th>
              <th className="px-3 py-2">Part (claims batches)</th>
              <th className="px-3 py-2 text-right">Claims</th>
              <th className="px-3 py-2">Models</th>
              <th className="px-3 py-2">Text for the controller (optional)</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map((p) => (
              <Row key={p.part} p={p} busy={busy === p.part} readOnly={readOnly} onSave={save} />
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold ring-1 ring-neutral-300 hover:bg-neutral-50">
          Show more ({rows.length - shown} left)
        </button>
      )}
    </div>
  );
}

function Row({ p, busy, readOnly, onSave }: { p: QcHintCandidate; busy: boolean; readOnly: boolean; onSave: (p: QcHintCandidate, picked: boolean, label: string) => void }) {
  const [label, setLabel] = useState(p.label);
  return (
    <tr className={`border-t border-neutral-100 ${p.picked ? "bg-emerald-50/50" : ""}`}>
      <td className="px-3 py-1.5">
        <input type="checkbox" checked={p.picked} disabled={busy || readOnly} onChange={(e) => onSave(p, e.target.checked, label)} className="h-4 w-4" aria-label={`Show ${p.part}`} />
      </td>
      <td className="px-3 py-1.5 font-medium text-neutral-900">{p.part}</td>
      <td className="px-3 py-1.5 text-right tabular-nums text-neutral-600">{p.claims.toLocaleString()}</td>
      <td className="max-w-xs px-3 py-1.5 text-xs text-neutral-500">{p.models.join(", ")}</td>
      <td className="px-3 py-1.5">
        {p.picked ? (
          <input
            value={label}
            disabled={readOnly}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={() => label !== p.label && onSave(p, true, label)}
            placeholder={p.part}
            className="w-full rounded-md border border-neutral-300 px-2 py-1 text-sm"
          />
        ) : (
          <span className="text-xs text-neutral-400">Tick to show</span>
        )}
      </td>
    </tr>
  );
}
