"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { deleteMaintModel, saveMaintModel } from "@/app/actions/maintenance";
import { MAINT_SECTIONS, MAINT_TITLE, emptyItem, isIntervalSection, matchesModel, type MaintItem, type MaintModel } from "@/lib/maintenance/specs";

// The Maintenance Schedule and Oil Specification page: type the model, pick it, read its card (oils and fluids with their
// specification, capacity and interval; the replacement intervals). Warranty officers and the technical team edit it.

const COLS: { key: keyof MaintItem; label: string }[] = [
  { key: "spec", label: "Specification" },
  { key: "capacity", label: "Capacity" },
  { key: "actual", label: "Actual quantity" },
  { key: "interval", label: "Interval" },
];

const ICON: Record<string, string> = {
  "Engine oil": "🛢️",
  "Transmission oil": "⚙️",
  Axles: "🔩",
  Coolant: "❄️",
  "Brake fluid": "🛑",
  "Transfer case": "🔀",
  "Power steering oil": "🎯",
  "Replacement intervals": "🗓️",
};

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Riyadh" });

function SectionView({ section, rows }: { section: string; rows: MaintItem[] }) {
  if (isIntervalSection(section)) {
    return (
      <dl className="grid gap-x-6 sm:grid-cols-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-baseline justify-between gap-3 border-b border-neutral-100 py-2 last:border-0">
            <dt className="text-sm text-neutral-600">{r.item || "—"}</dt>
            <dd className="whitespace-pre-line text-end text-sm font-semibold text-neutral-900">{r.interval || "—"}</dd>
          </div>
        ))}
      </dl>
    );
  }
  const cols = COLS.filter((c) => rows.some((r) => r[c.key]));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className={`grid gap-x-4 gap-y-2 ${cols.length > 2 ? "sm:grid-cols-4" : "sm:grid-cols-2"} ${i ? "border-t border-neutral-100 pt-2" : ""}`}>
          {cols.map((c) => (
            <div key={c.key} className={c.key === "spec" && cols.length > 2 ? "sm:col-span-1" : ""}>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">{c.label}</div>
              <div className="whitespace-pre-line text-sm font-semibold text-neutral-900">{r[c.key] || "—"}</div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

const input = "w-full rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-brand";

function SectionEdit({ section, rows, onChange }: { section: string; rows: MaintItem[]; onChange: (rows: MaintItem[]) => void }) {
  const interval = isIntervalSection(section);
  const fields: { key: keyof MaintItem; label: string }[] = interval ? [{ key: "item", label: "Item" }, { key: "interval", label: "Interval" }] : COLS;
  const set = (i: number, key: keyof MaintItem, v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="flex items-start gap-2 rounded-xl bg-neutral-50 p-2 ring-1 ring-neutral-200">
          <div className={`grid flex-1 gap-2 ${interval ? "sm:grid-cols-2" : "sm:grid-cols-4"}`}>
            {fields.map((f) => (
              <label key={f.key} className="block">
                <span className="text-[11px] font-semibold text-neutral-500">{f.label}</span>
                <textarea rows={1} value={r[f.key]} onChange={(e) => set(i, f.key, e.target.value)} className={`${input} min-h-9 resize-y`} />
              </label>
            ))}
          </div>
          <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} className="mt-5 rounded-lg px-2 py-1.5 text-sm text-red-600 hover:bg-red-50" aria-label="Remove row" title="Remove row">
            🗑
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, emptyItem(section)])} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-brand ring-1 ring-neutral-300 hover:bg-neutral-50">
        + Add {interval ? "item" : "row"}
      </button>
    </div>
  );
}

export function MaintenanceView({ models, canEdit }: { models: MaintModel[] | null; canEdit: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ id: string | null; name: string; items: MaintItem[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const list = useMemo(() => (models ?? []).filter((m) => matchesModel(m.name, query)), [models, query]);
  const selected = (models ?? []).find((m) => m.id === selectedId) ?? (list.length === 1 && query ? list[0] : null);

  if (!models) return <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">The data is not there yet: the database needs migration 0221 (ask the warranty officer).</p>;

  async function save() {
    if (!draft) return;
    setSaving(true);
    setError(null);
    const r = await saveMaintModel({ id: draft.id, name: draft.name, items: draft.items });
    setSaving(false);
    if (r.error) return setError(r.error);
    setSelectedId(r.id ?? null);
    setDraft(null);
    router.refresh();
  }
  async function remove() {
    if (!draft?.id || !confirm(`Delete ${draft.name}? This cannot be undone.`)) return;
    setSaving(true);
    const r = await deleteMaintModel(draft.id);
    setSaving(false);
    if (r.error) return setError(r.error);
    setDraft(null);
    setSelectedId(null);
    router.refresh();
  }

  const sectionsOf = (items: MaintItem[]) => MAINT_SECTIONS.map((s) => ({ section: s as string, rows: items.filter((i) => i.section === s) }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-neutral-900">{MAINT_TITLE}</h1>
          <p className="text-sm text-neutral-500">Type the vehicle model to see its oils, capacities and service intervals.</p>
        </div>
        {canEdit && !draft && (
          <button type="button" onClick={() => setDraft({ id: null, name: "", items: [] })} className="rounded-xl bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800">
            + New model
          </button>
        )}
      </div>

      {!draft && (
        <>
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedId(null);
            }}
            placeholder="Vehicle model, e.g. RX5, ZS, T60 diesel…"
            className="h-12 w-full rounded-2xl border border-neutral-200 bg-white px-4 text-base shadow-sm outline-none focus:border-brand"
            autoFocus
          />
          <div className="flex flex-wrap gap-2">
            {list.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedId(m.id)}
                className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ${selected?.id === m.id ? "bg-brand text-white ring-brand" : "bg-white text-neutral-800 ring-neutral-200 hover:bg-neutral-50"}`}
              >
                {m.name}
              </button>
            ))}
            {!list.length && <p className="text-sm text-neutral-500">No model matches “{query}”.</p>}
          </div>
        </>
      )}

      {error && <p className="rounded-xl bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 ring-1 ring-red-200">{error}</p>}

      {draft ? (
        <div className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200">
          <label className="block">
            <span className="text-sm font-semibold text-neutral-800">Model name</span>
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={`${input} mt-1 h-11 text-base`} placeholder="e.g. MG ZS 1.5" />
          </label>
          {sectionsOf(draft.items).map(({ section, rows }) => (
            <div key={section} className="space-y-2">
              <h3 className="text-sm font-bold text-neutral-900">
                {ICON[section]} {section}
              </h3>
              <SectionEdit section={section} rows={rows} onChange={(next) => setDraft({ ...draft, items: [...draft.items.filter((i) => i.section !== section), ...next] })} />
            </div>
          ))}
          <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-neutral-100 bg-white pt-3">
            <button type="button" disabled={saving} onClick={() => void save()} className="rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">
              {saving ? "Saving…" : "Save"}
            </button>
            <button type="button" disabled={saving} onClick={() => setDraft(null)} className="rounded-xl px-5 py-2.5 text-sm font-semibold text-neutral-800 ring-1 ring-neutral-300">
              Cancel
            </button>
            {draft.id && (
              <button type="button" disabled={saving} onClick={() => void remove()} className="ms-auto rounded-xl px-4 py-2.5 text-sm font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50">
                Delete model
              </button>
            )}
          </div>
        </div>
      ) : selected ? (
        <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-neutral-200">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-neutral-900 px-5 py-4 text-white">
            <div>
              <h2 className="text-lg font-bold">{selected.name}</h2>
              <p className="text-xs opacity-70">
                Updated {fmtDate(selected.updatedAt)}
                {selected.updatedBy && ` · ${selected.updatedBy}`}
              </p>
            </div>
            {canEdit && (
              <div className="flex gap-2">
                <button type="button" onClick={() => setDraft({ id: selected.id, name: selected.name, items: selected.items })} className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-neutral-900 hover:bg-neutral-200">
                  Edit
                </button>
                <button type="button" onClick={() => setDraft({ id: null, name: `${selected.name} (copy)`, items: selected.items })} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm font-semibold text-white hover:bg-white/20">
                  Copy as new model
                </button>
              </div>
            )}
          </div>
          <div className="divide-y divide-neutral-100">
            {sectionsOf(selected.items)
              .filter((s) => s.rows.length)
              .map(({ section, rows }) => (
                <div key={section} className="px-5 py-4">
                  <h3 className="mb-2 text-sm font-bold text-neutral-900">
                    {ICON[section]} {section}
                  </h3>
                  <SectionView section={section} rows={rows} />
                </div>
              ))}
            {!selected.items.length && <p className="px-5 py-4 text-sm text-neutral-500">No data for this model yet.</p>}
          </div>
        </div>
      ) : (
        list.length > 0 && <p className="text-sm text-neutral-500">Pick a model above.</p>
      )}
    </div>
  );
}
