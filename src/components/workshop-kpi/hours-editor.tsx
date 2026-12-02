"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { saveTechnician, setTechDays } from "@/app/actions/workshop-kpi";

type Tech = { branch_id: string; tech_code: string; name: string; counted: boolean; week_hours: number[]; starts: string | null; ends: string | null };
type Day = { tech_code: string; day: string; hours: number; reason: string | null; set_by_name: string | null };

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const REASONS: { id: string; label: string; ar: string; hours: number | null; cls: string }[] = [
  { id: "Leave", label: "Leave", ar: "إجازة", hours: 0, cls: "bg-red-100 text-red-800" },
  { id: "Sick", label: "Sick", ar: "مرضية", hours: 0, cls: "bg-orange-100 text-orange-800" },
  { id: "Training", label: "Training", ar: "تدريب", hours: 0, cls: "bg-sky-100 text-sky-800" },
  { id: "Absent", label: "Absent", ar: "غياب", hours: 0, cls: "bg-neutral-800 text-white" },
  { id: "Half day", label: "Half day", ar: "نصف يوم", hours: null, cls: "bg-amber-100 text-amber-800" },
];
const iso = (d: Date) => d.toISOString().slice(0, 10);
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));

function monthDays(month: string) {
  const out: string[] = [];
  const d = new Date(`${month}-01T00:00:00Z`);
  while (iso(d).startsWith(month)) {
    out.push(iso(d));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
const shiftMonth = (month: string, n: number) => {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return iso(d).slice(0, 7);
};

/** The workshop supervisor's month: each technician's hours per day (normal hours unless a day was set), set in a click. */
export function HoursEditor({ branchId, month, techs, days, canEdit, monthHref }: { branchId: string; month: string; techs: Tech[]; days: Day[]; canEdit: boolean; monthHref: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [cell, setCell] = useState<{ code: string; day: string } | null>(null);
  const [custom, setCustom] = useState("");
  const [range, setRange] = useState<{ codes: string[]; from: string; to: string; reason: string; hours: string }>({ codes: [], from: `${month}-01`, to: `${month}-01`, reason: "Leave", hours: "0" });
  const [editing, setEditing] = useState<Tech | null>(null);
  const list = monthDays(month);
  const own = useMemo(() => new Map(days.map((d) => [`${d.tech_code}|${d.day}`, d])), [days]);
  const normal = (t: Tech, day: string) => {
    if ((t.starts && day < t.starts) || (t.ends && day > t.ends)) return 0;
    return Number(t.week_hours[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? 0);
  };
  const run = (fn: () => Promise<{ error?: string }>, ok: string) =>
    start(async () => {
      const r = await fn().catch(() => ({ error: "Could not save - try again." }));
      setMsg(r.error ? { text: r.error, bad: true } : { text: ok });
      if (!r.error) router.refresh();
    });
  const counted = techs.filter((t) => t.counted);
  const monthTotal = (t: Tech) => list.reduce((n, d) => n + (own.get(`${t.tech_code}|${d}`)?.hours ?? normal(t, d)), 0);
  const tagOf = (reason: string | null) => REASONS.find((r) => r.id === reason);

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
        <div className="flex items-center gap-2">
          <Link href={monthHref.replace("__M__", shiftMonth(month, -1))} className="rounded-lg border border-neutral-200 px-3 py-1.5 font-bold" aria-label="Previous month">
            ‹
          </Link>
          <span className="min-w-36 text-center text-lg font-bold">{new Date(`${month}-01T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</span>
          <Link href={monthHref.replace("__M__", shiftMonth(month, 1))} className="rounded-lg border border-neutral-200 px-3 py-1.5 font-bold" aria-label="Next month">
            ›
          </Link>
        </div>
        <p className="max-w-xl text-sm text-neutral-600">
          Every technician has normal hours (Sat–Wed 8.5, Thu 5.5, Fri off unless changed). {canEdit ? "Click a day to set leave, sickness, training or other hours; or set several days at once below." : "Set by the workshop supervisor."}
        </p>
      </section>

      {canEdit && (
        <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
          <h2 className="mb-3 font-bold text-neutral-900">
            Set several days <span className="font-normal text-neutral-500">· أيام متعددة</span>
          </h2>
          <div className="flex flex-wrap items-end gap-3 text-sm">
            <label className="min-w-56 flex-1">
              <span className="mb-1 block text-xs font-semibold text-neutral-500">Technicians</span>
              <select
                multiple
                value={range.codes}
                onChange={(e) => setRange((r) => ({ ...r, codes: [...e.target.selectedOptions].map((o) => o.value) }))}
                className="h-24 w-full rounded-lg border border-neutral-200 px-2 py-1"
              >
                {counted.map((t) => (
                  <option key={t.tech_code} value={t.tech_code}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-neutral-500">From</span>
              <input type="date" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value, to: r.to < e.target.value ? e.target.value : r.to }))} className="h-10 rounded-lg border border-neutral-200 px-2" />
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-neutral-500">To</span>
              <input type="date" value={range.to} min={range.from} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} className="h-10 rounded-lg border border-neutral-200 px-2" />
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-neutral-500">What</span>
              <select value={range.reason} onChange={(e) => setRange((r) => ({ ...r, reason: e.target.value, hours: e.target.value === "Half day" ? "4.25" : e.target.value === "Other hours" ? r.hours : "0" }))} className="h-10 rounded-lg border border-neutral-200 px-2">
                {REASONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} · {r.ar}
                  </option>
                ))}
                <option value="Other hours">Other hours · ساعات أخرى</option>
                <option value="Normal">Back to normal hours · الوضع الطبيعي</option>
              </select>
            </label>
            {(range.reason === "Half day" || range.reason === "Other hours") && (
              <label>
                <span className="mb-1 block text-xs font-semibold text-neutral-500">Hours a day</span>
                <input inputMode="decimal" value={range.hours} onChange={(e) => setRange((r) => ({ ...r, hours: e.target.value.replace(/[^\d.]/g, "") }))} className="h-10 w-20 rounded-lg border border-neutral-200 px-2" />
              </label>
            )}
            <button
              type="button"
              disabled={pending || !range.codes.length}
              onClick={() =>
                run(
                  () => setTechDays(branchId, range.codes, range.from, range.to, range.reason === "Normal" ? null : Number(range.hours || 0), range.reason === "Normal" ? "" : range.reason),
                  "Saved.",
                )
              }
              className="h-10 rounded-lg bg-brand px-4 font-semibold text-white disabled:opacity-50"
            >
              {pending ? "Saving…" : "Save"}
            </button>
          </div>
          <p className="mt-2 text-xs text-neutral-500">Hold Ctrl to choose several technicians.</p>
        </section>
      )}

      <section className="overflow-x-auto rounded-2xl bg-white p-2 shadow-sm ring-1 ring-neutral-200/70">
        <table className="w-full border-separate border-spacing-0 text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 min-w-48 bg-white p-2 text-left text-sm">Technician</th>
              {list.map((d) => {
                const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
                return (
                  <th key={d} className={`min-w-9 p-1 text-center font-semibold ${wd === 5 ? "text-neutral-300" : "text-neutral-500"}`}>
                    <div>{WEEK[wd].slice(0, 2)}</div>
                    <div className="text-sm text-neutral-800">{Number(d.slice(8))}</div>
                  </th>
                );
              })}
              <th className="p-2 text-right text-sm">Total</th>
            </tr>
          </thead>
          <tbody>
            {techs.map((t) => (
              <tr key={t.tech_code} className={t.counted ? "" : "opacity-40"}>
                <td className="sticky left-0 z-10 border-t border-neutral-100 bg-white p-2">
                  <div className="font-semibold text-neutral-900">{t.name}</div>
                  <div className="flex gap-2 text-[11px] text-neutral-500">
                    <span>{t.tech_code}</span>
                    {!t.counted && <span>· not counted</span>}
                    {canEdit && (
                      <button type="button" onClick={() => setEditing(t)} className="font-semibold text-brand hover:underline">
                        Normal hours…
                      </button>
                    )}
                  </div>
                </td>
                {list.map((d) => {
                  const set = own.get(`${t.tech_code}|${d}`);
                  const h = set ? Number(set.hours) : normal(t, d);
                  const tag = tagOf(set?.reason ?? null);
                  const open = cell?.code === t.tech_code && cell.day === d;
                  return (
                    <td key={d} className="relative border-t border-neutral-100 p-0.5 text-center">
                      <button
                        type="button"
                        disabled={!canEdit}
                        title={set ? `${set.reason ?? "Set"}: ${fmt(h)} h${set.set_by_name ? ` (by ${set.set_by_name})` : ""}` : `Normal: ${fmt(h)} h`}
                        onClick={() => {
                          setCell(open ? null : { code: t.tech_code, day: d });
                          setCustom("");
                        }}
                        className={`h-8 w-full rounded-md font-semibold tabular-nums ${set && set.reason !== "From the Excel sheet" && set.reason !== "Not on the sheet" ? (tag?.cls ?? "bg-violet-100 text-violet-800") : h ? "bg-neutral-50 text-neutral-700" : "text-neutral-300"} ${canEdit ? "hover:ring-2 hover:ring-brand" : ""}`}
                      >
                        {set && tag && !set.hours ? tag.label.slice(0, 1) : fmt(h)}
                      </button>
                      {open && canEdit && (
                        <div className="absolute top-9 left-1/2 z-30 w-56 -translate-x-1/2 space-y-2 rounded-xl bg-white p-3 text-left shadow-xl ring-1 ring-neutral-200">
                          <p className="text-xs font-semibold text-neutral-500">
                            {t.name} · {new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
                          </p>
                          <div className="grid grid-cols-2 gap-1.5">
                            {REASONS.filter((r) => r.hours === 0).map((r) => (
                              <button key={r.id} type="button" onClick={() => (setCell(null), run(() => setTechDays(branchId, [t.tech_code], d, d, 0, r.id), `${r.label} saved.`))} className={`rounded-lg px-2 py-1.5 text-xs font-semibold ${r.cls}`}>
                                {r.label}
                              </button>
                            ))}
                            <button type="button" onClick={() => (setCell(null), run(() => setTechDays(branchId, [t.tech_code], d, d, Math.round(normal(t, d) * 50) / 100 || 4.25, "Half day"), "Half day saved."))} className="rounded-lg bg-amber-100 px-2 py-1.5 text-xs font-semibold text-amber-800">
                              Half day
                            </button>
                            <button type="button" disabled={!set} onClick={() => (setCell(null), run(() => setTechDays(branchId, [t.tech_code], d, d, null, ""), "Back to normal."))} className="rounded-lg bg-neutral-100 px-2 py-1.5 text-xs font-semibold text-neutral-700 disabled:opacity-40">
                              Normal ({fmt(normal(t, d))})
                            </button>
                          </div>
                          <div className="flex gap-1.5">
                            <input value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="Hours" className="h-8 w-20 rounded-lg border border-neutral-200 px-2 text-xs" />
                            <button type="button" disabled={!custom} onClick={() => (setCell(null), run(() => setTechDays(branchId, [t.tech_code], d, d, Number(custom), "Other hours"), "Saved."))} className="flex-1 rounded-lg bg-brand text-xs font-semibold text-white disabled:opacity-40">
                              Set hours
                            </button>
                          </div>
                        </div>
                      )}
                    </td>
                  );
                })}
                <td className="border-t border-neutral-100 p-2 text-right font-bold tabular-nums">{fmt(monthTotal(t))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {techs.length === 0 && <p className="p-6 text-center text-neutral-500">The technicians appear here from the first DMS report read for this branch.</p>}
      </section>
      <div className="flex flex-wrap gap-2 text-xs">
        {REASONS.map((r) => (
          <span key={r.id} className={`rounded-full px-2 py-0.5 font-semibold ${r.cls}`}>
            {r.label.slice(0, 1)} = {r.label}
          </span>
        ))}
        <span className="rounded-full bg-violet-100 px-2 py-0.5 font-semibold text-violet-800">Other hours</span>
      </div>

      {editing && <NormalHours t={editing} pending={pending} onCancel={() => setEditing(null)} onSave={(v) => (setEditing(null), run(() => saveTechnician(branchId, editing.tech_code, v), "Saved."))} />}
      {msg && (
        <div className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-sm font-medium text-white shadow-lg ${msg.bad ? "bg-red-600" : "bg-neutral-900"}`} role="status" onClick={() => setMsg(null)}>
          {msg.text}
        </div>
      )}
    </div>
  );
}

function NormalHours({ t, pending, onCancel, onSave }: { t: Tech; pending: boolean; onCancel: () => void; onSave: (v: { counted: boolean; week: number[]; starts: string | null; ends: string | null }) => void }) {
  const [week, setWeek] = useState(t.week_hours.map((h) => String(h)));
  const [counted, setCounted] = useState(t.counted);
  const [starts, setStarts] = useState(t.starts ?? "");
  const [ends, setEnds] = useState(t.ends ?? "");
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={`Normal hours of ${t.name}`}>
      <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-xl">
        <h2 className="text-lg font-semibold text-neutral-900">{t.name}</h2>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={counted} onChange={(e) => setCounted(e.target.checked)} className="h-4 w-4" />
          Counts in the workshop KPI (a technician)
        </label>
        <div>
          <p className="mb-2 text-sm font-semibold text-neutral-800">Normal hours a day</p>
          <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
            {[6, 0, 1, 2, 3, 4, 5].map((i) => (
              <label key={i}>
                <span className="mb-1 block font-semibold text-neutral-500">{WEEK[i]}</span>
                <input value={week[i]} inputMode="decimal" onChange={(e) => setWeek((w) => w.map((x, k) => (k === i ? e.target.value.replace(/[^\d.]/g, "") : x)))} className="h-9 w-full rounded-lg border border-neutral-200 text-center" />
              </label>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <label>
            <span className="mb-1 block text-xs font-semibold text-neutral-500">First day (joined)</span>
            <input type="date" value={starts} onChange={(e) => setStarts(e.target.value)} className="h-10 w-full rounded-lg border border-neutral-200 px-2" />
          </label>
          <label>
            <span className="mb-1 block text-xs font-semibold text-neutral-500">Last day (left)</span>
            <input type="date" value={ends} onChange={(e) => setEnds(e.target.value)} className="h-10 w-full rounded-lg border border-neutral-200 px-2" />
          </label>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="flex-1 rounded-lg border border-neutral-200 py-2 font-semibold">
            Cancel
          </button>
          <button type="button" disabled={pending} onClick={() => onSave({ counted, week: week.map((x) => Number(x || 0)), starts: starts || null, ends: ends || null })} className="flex-1 rounded-lg bg-brand py-2 font-semibold text-white disabled:opacity-50">
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
