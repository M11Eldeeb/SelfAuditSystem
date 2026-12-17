"use client";

import { useMemo, useState } from "react";
import { setQcHintPart, setQcHintParts, type QcHintCandidate } from "@/app/actions/qc-hints";
import { hintKind, isSafety, type HintKind } from "@/lib/qc/hint-kinds";

const PAGE = 100;
const TABS: { key: HintKind | "safety" | "picked" | "all"; label: string; note: string }[] = [
  { key: "safety", label: "⚠ Safety critical", note: "Brakes and ABS, steering, suspension and wheel ends, drive shafts, engine / gearbox mounts, fuel leaks, airbags and seat belts, tyres, parking brake - a failure can cause loss of control, a fire or an injury. Most claimed first." },
  { key: "hidden", label: "Hard to trace (suggested)", note: "Mounts, bushings, bearings, seals, hoses, valves, sensors, pumps, drive shafts, turbo / EVAP / cooling parts - things a controller finds only by looking for them." },
  { key: "picked", label: "Ticked", note: "What the controllers can see." },
  { key: "other", label: "Not sorted", note: "Major units and modules (engine, gearbox, compressor, ECU...) and names the first sort did not recognise - check them yourself." },
  { key: "easy", label: "Easy to see", note: "Steering, lamps, door seals, trim, mirrors, screens, switches... - easy catches, normally not ticked." },
  { key: "all", label: "All", note: "" },
];

/** The claimed parts (most claimed first): tick to show to the controllers, with an optional text for them. */
export function QcHintPicker({ list: initial, readOnly }: { list: QcHintCandidate[]; readOnly: boolean }) {
  const [list, setList] = useState(initial);
  const [q, setQ] = useState("");
  const [model, setModel] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("safety");
  const [min, setMin] = useState(20);
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const safety = useMemo(() => new Set(initial.filter((p) => isSafety(p.part)).map((p) => p.part)), [initial]);
  const kinds = useMemo(() => new Map(initial.map((p) => [p.part, hintKind(p.part)])), [initial]);
  const models = useMemo(() => [...new Set(initial.flatMap((p) => p.models))].sort(), [initial]);
  const rows = useMemo(() => {
    const words = q.trim().toUpperCase().split(/\s+/).filter(Boolean);
    return list.filter(
      (p) =>
        (tab === "all" || (tab === "picked" ? p.picked : tab === "safety" ? safety.has(p.part) : kinds.get(p.part) === tab)) &&
        (tab === "picked" || p.claims >= min) &&
        (!model || p.models.includes(model)) &&
        words.every((w) => p.part.includes(w) || p.label.toUpperCase().includes(w)),
    );
  }, [list, q, model, tab, min, kinds, safety]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { safety: 0, hidden: 0, easy: 0, other: 0, all: 0, picked: 0 };
    for (const p of list) {
      if (p.picked) c.picked++;
      if (p.claims < min) continue;
      c.all++;
      if (safety.has(p.part)) c.safety++;
      c[kinds.get(p.part) ?? "other"]++;
    }
    return c;
  }, [list, min, kinds, safety]);
  const pickedCount = list.filter((p) => p.picked).length;

  async function save(p: QcHintCandidate, picked: boolean, label: string) {
    setBusy(p.part);
    setError(null);
    const r = await setQcHintPart(p.part, picked, label);
    setBusy(null);
    if (r.error) return setError(r.error);
    setList((l) => l.map((x) => (x.part === p.part ? { ...x, picked, label: picked ? label : "" } : x)));
  }

  async function bulk(show: boolean) {
    const names = rows.filter((p) => p.picked !== show).map((p) => p.part);
    if (!names.length) return;
    if (!confirm(`${show ? "Show" : "Stop showing"} ${names.length} part${names.length === 1 ? "" : "s"} ${show ? "to" : "for"} the quality controllers?`)) return;
    setBusy("*");
    setError(null);
    const r = await setQcHintParts(names, show);
    setBusy(null);
    if (r.error) return setError(r.error);
    const set = new Set(names);
    setList((l) => l.map((x) => (set.has(x.part) ? { ...x, picked: show, label: show ? x.label : "" } : x)));
  }

  const note = TABS.find((t) => t.key === tab)?.note;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => (setTab(t.key), setShown(PAGE))}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ${tab === t.key ? "bg-neutral-900 text-white ring-neutral-900" : "bg-white text-neutral-700 ring-neutral-300 hover:bg-neutral-50"}`}
          >
            {t.label} <span className="opacity-70">({counts[t.key]})</span>
          </button>
        ))}
      </div>
      {note && <p className="text-sm text-neutral-600">{note}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => (setQ(e.target.value), setShown(PAGE))} placeholder="Search a part (e.g. MOUNT, A/C, STRG)" className="w-72 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm" />
        <select value={model} onChange={(e) => (setModel(e.target.value), setShown(PAGE))} className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
          <option value="">All models</option>
          {models.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-sm text-neutral-700">
          Claimed at least
          <select value={min} onChange={(e) => (setMin(Number(e.target.value)), setShown(PAGE))} className="rounded-lg border border-neutral-300 bg-white px-2 py-2 text-sm">
            {[1, 5, 10, 20, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n}×
              </option>
            ))}
          </select>
        </label>
        <span className="text-sm text-neutral-500">
          {pickedCount} ticked · {rows.length} shown
        </span>
        {!readOnly && rows.length > 0 && (
          <span className="ms-auto flex gap-1.5">
            <button type="button" disabled={!!busy} onClick={() => bulk(true)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
              Tick all shown
            </button>
            <button type="button" disabled={!!busy} onClick={() => bulk(false)} className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-neutral-700 ring-1 ring-neutral-300 hover:bg-neutral-50 disabled:opacity-50">
              Untick all shown
            </button>
          </span>
        )}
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
      <td className="px-3 py-1.5 font-medium text-neutral-900">
        {isSafety(p.part) && (
          <span className="me-1.5 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700" title="Safety critical">
            ⚠ SAFETY
          </span>
        )}
        {p.part}
      </td>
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
