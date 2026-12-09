"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { deleteMaintModel, saveMaintModel } from "@/app/actions/maintenance";
import { MAINT_SECTIONS, MAINT_TITLE, emptyItem, groupByFamily, isIntervalSection, matchesModel, versionLabel, type MaintItem, type MaintModel } from "@/lib/maintenance/specs";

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
            <dt className="text-sm text-neutral-600">
              {r.item || "—"}
              {(r.spec || r.capacity) && (
                <span className="block text-xs text-neutral-500" dir="ltr">
                  {[r.spec, r.capacity].filter(Boolean).join(" · ")}
                </span>
              )}
            </dt>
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
  const fields: { key: keyof MaintItem; label: string }[] = interval
    ? [
        { key: "item", label: "Item" },
        { key: "spec", label: "Part number" },
        { key: "capacity", label: "Quantity" },
        { key: "interval", label: "Interval" },
      ]
    : COLS;
  const set = (i: number, key: keyof MaintItem, v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="flex items-start gap-2 rounded-xl bg-neutral-50 p-2 ring-1 ring-neutral-200">
          <div className={`grid flex-1 gap-2 sm:grid-cols-4`}>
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
  // The car picked is kept in the link (?model=...): back / reload / sharing open the same card.
  const linkedId = useSearchParams().get("model");
  const linked = (models ?? []).find((m) => m.id === linkedId) ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(linked?.id ?? null);
  const [family, setFamily] = useState<string | null>(linked ? (groupByFamily([linked])[0]?.family ?? null) : null);
  const [draft, setDraft] = useState<{ id: string | null; name: string; items: MaintItem[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const list = useMemo(() => (models ?? []).filter((m) => matchesModel(m.name, query)), [models, query]);
  const families = useMemo(() => groupByFamily(models ?? []), [models]);
  const selected = (models ?? []).find((m) => m.id === selectedId) ?? (list.length === 1 && query ? list[0] : null);
  const familyModels = families.find((f) => f.family === family)?.models ?? [];

  function pick(id: string | null, fam: string | null) {
    setSelectedId(id);
    setFamily(fam);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("model", id);
    else url.searchParams.delete("model");
    window.history.replaceState(null, "", url);
  }
  function pickFamily(fam: string) {
    const ms = families.find((f) => f.family === fam)?.models ?? [];
    pick(ms.length === 1 ? ms[0].id : null, fam);
  }

  if (!models) return <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">The data is not there yet: the database needs migration 0221 (ask the warranty officer).</p>;

  async function save() {
    if (!draft) return;
    setSaving(true);
    setError(null);
    const r = await saveMaintModel({ id: draft.id, name: draft.name, items: draft.items });
    setSaving(false);
    if (r.error) return setError(r.error);
    setDraft(null);
    if (r.id) pick(r.id, family);
    router.refresh();
  }
  async function remove() {
    if (!draft?.id || !confirm(`Delete ${draft.name}? This cannot be undone.`)) return;
    setSaving(true);
    const r = await deleteMaintModel(draft.id);
    setSaving(false);
    if (r.error) return setError(r.error);
    setDraft(null);
    pick(null, family);
    router.refresh();
  }

  const sectionsOf = (items: MaintItem[]) => MAINT_SECTIONS.map((s) => ({ section: s as string, rows: items.filter((i) => i.section === s) }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-neutral-900">{MAINT_TITLE}</h1>
          <p className="text-sm text-neutral-500">Choose the vehicle model to see its oils, capacities and service intervals.</p>
        </div>
        {canEdit && !draft && (
          <button type="button" onClick={() => setDraft({ id: null, name: "", items: [] })} className="rounded-xl bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800">
            + New model
          </button>
        )}
      </div>

      {!draft && (
        <div className="space-y-3">
          <div className="relative">
            <span className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-neutral-400" aria-hidden>
              🔍
            </span>
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (e.target.value) pick(null, null);
              }}
              placeholder="Search a model, e.g. RX5, ZS MCE, T60 diesel…"
              className="h-12 w-full rounded-2xl border border-neutral-200 bg-white ps-11 pe-10 text-base shadow-sm outline-none focus:border-brand"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} className="absolute end-3 top-1/2 -translate-y-1/2 rounded-full px-2 text-lg text-neutral-400 hover:text-neutral-700" aria-label="Clear">
                ✕
              </button>
            )}
          </div>

          {query ? (
            // Searching: the matching models in one list.
            <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-neutral-200">
              {list.map((m) => (
                <button key={m.id} type="button" onClick={() => pick(m.id, groupByFamily([m])[0]?.family ?? null)} className={`flex w-full items-center justify-between border-b border-neutral-100 px-4 py-3 text-start last:border-0 hover:bg-neutral-50 ${selected?.id === m.id ? "bg-brand/5" : ""}`}>
                  <span className="font-semibold text-neutral-900">{m.name}</span>
                  <span className="text-neutral-400">›</span>
                </button>
              ))}
              {!list.length && <p className="px-4 py-3 text-sm text-neutral-500">No model matches “{query}”.</p>}
            </div>
          ) : (
            <>
              {/* Step 1: the model family. */}
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
                {families.map((f) => (
                  <button
                    key={f.family}
                    type="button"
                    onClick={() => pickFamily(f.family)}
                    className={`flex min-h-16 flex-col items-center justify-center rounded-2xl px-2 py-2 text-center ring-1 transition ${family === f.family ? "bg-neutral-900 text-white ring-neutral-900 shadow-md" : "bg-white text-neutral-900 ring-neutral-200 hover:bg-neutral-50 hover:ring-neutral-300"}`}
                  >
                    <span className="text-base font-bold leading-tight">{f.family}</span>
                    <span className={`text-[11px] ${family === f.family ? "text-white/70" : "text-neutral-500"}`}>
                      {f.models.length} version{f.models.length > 1 ? "s" : ""}
                    </span>
                  </button>
                ))}
              </div>
              {/* Step 2: the version (engine, drive). */}
              {family && familyModels.length > 1 && (
                <div className="rounded-2xl bg-white p-3 ring-1 ring-neutral-200">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">{family} · choose the version</div>
                  <div className="flex flex-wrap gap-2">
                    {familyModels.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => pick(m.id, family)}
                        className={`rounded-xl px-4 py-2.5 text-sm font-semibold ring-1 ${selected?.id === m.id ? "bg-brand text-white ring-brand" : "bg-neutral-50 text-neutral-800 ring-neutral-200 hover:bg-neutral-100"}`}
                      >
                        {versionLabel(m.name, family)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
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
        <p className="rounded-2xl border border-dashed border-neutral-300 px-4 py-8 text-center text-sm text-neutral-500">{family ? `Choose the ${family} version above.` : "Choose the model above, or search it."}</p>
      )}
    </div>
  );
}
