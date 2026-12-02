import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayKsa } from "@/lib/courtesy/agreements";
import { workshopScope } from "@/lib/workshop-kpi/scope";
import { techDb } from "@/lib/workshop-kpi/import";
import { dayHours, kpis, latestDay, periodKpis, sumHours, technicians, type Hours } from "@/lib/workshop-kpi/kpi";
import { ImportBar } from "./import-bar";
import { HoursEditor } from "./hours-editor";

const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const hrs = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
const nice = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const lastMonth = (d: string) => {
  const x = new Date(`${d.slice(0, 7)}-01T00:00:00Z`);
  x.setUTCMonth(x.getUTCMonth() - 1);
  const from = x.toISOString().slice(0, 10);
  x.setUTCMonth(x.getUTCMonth() + 1);
  x.setUTCDate(0);
  return { from, to: x.toISOString().slice(0, 10) };
};

/** Green from the target up, amber a little under it, red well under. */
function tone(v: number | null, target: number) {
  if (v == null) return "text-neutral-400";
  return v >= target ? "text-emerald-700" : v >= target * 0.85 ? "text-amber-700" : "text-red-700";
}
const TARGET = { productivity: 0.85, efficiency: 1, utilization: 0.85 };

function Bar({ v, target }: { v: number | null; target: number }) {
  const w = Math.min(100, Math.round((v ?? 0) * 100 / 1.4));
  return (
    <div className="relative h-1.5 w-full rounded-full bg-neutral-900/[0.06]">
      <div className={`h-full rounded-full ${v == null ? "" : v >= target ? "bg-emerald-500" : v >= target * 0.85 ? "bg-amber-500" : "bg-red-500"}`} style={{ width: `${w}%` }} />
      <div className="absolute top-[-3px] h-[12px] w-px bg-neutral-500" style={{ left: `${Math.round((target * 100) / 1.4)}%` }} />
    </div>
  );
}

function Tiles({ h }: { h: Hours }) {
  const k = kpis(h);
  const tile = (label: string, ar: string, v: number | null, target: number, how: string) => (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
      <div className="flex items-baseline justify-between text-xs font-semibold uppercase tracking-wide text-neutral-500">
        <span>{label}</span>
        <span dir="rtl" className="normal-case">
          {ar}
        </span>
      </div>
      <div className={`mt-1 text-4xl font-bold tabular-nums ${tone(v, target)}`}>{pct(v)}</div>
      <div className="mt-2">
        <Bar v={v} target={target} />
      </div>
      <p className="mt-2 text-xs text-neutral-500">{how}</p>
    </div>
  );
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {tile("Productivity", "الإنتاجية", k.productivity, TARGET.productivity, `Invoiced ${hrs(h.invoiced)} h ÷ available ${hrs(h.available)} h`)}
      {tile("Efficiency", "الكفاءة", k.efficiency, TARGET.efficiency, `Invoiced ${hrs(h.invoiced)} h ÷ worked ${hrs(h.worked)} h`)}
      {tile("Utilization", "الاستغلال", k.utilization, TARGET.utilization, `Clocked on jobs ${hrs(h.clock)} h ÷ available ${hrs(h.available)} h`)}
    </div>
  );
}

type Params = { branch?: string; period?: string; tab?: string; month?: string };

/** Dashboard > Service > Workshop KPI (each area mounts it under its own address). */
export async function WorkshopKpiPage({ user, base, params }: { user: CurrentUser; base: string; params: Params }) {
  const scope = workshopScope(user);
  const { data: allBranches } = await createAdminClient().from("self_audit_branches").select("id, name").eq("active", true).order("name");
  const branches = (allBranches ?? []).filter((b) => scope.all || b.id === scope.branchId);
  const branchId = scope.all ? (branches.find((b) => b.id === params.branch)?.id ?? null) : scope.branchId;
  const ids = branchId ? [branchId] : scope.all ? null : [];
  const tab = params.tab === "hours" ? "hours" : "kpi";
  const href = (p: Partial<Params>) => {
    const q = new URLSearchParams();
    const all = { branch: branchId ?? undefined, period: params.period, tab, month: params.month, ...p };
    for (const [k, v] of Object.entries(all)) if (v && !(k === "tab" && v === "kpi")) q.set(k, v);
    return `${base}?${q}`;
  };

  const [latest, lastImport] = await Promise.all([latestDay(ids), techDb("self_audit_tech_imports").select("source, file_name, received_at, imported_at, imported_by_name, periods").order("imported_at", { ascending: false }).limit(1).maybeSingle()]);
  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
      <div>
        <h1 className="text-xl font-bold text-neutral-900">
          Workshop KPI <span className="ms-1 font-normal text-neutral-500">· مؤشرات الورشة</span>
        </h1>
        <p className="text-sm text-neutral-500">
          {latest ? `Data up to ${nice(latest)}` : "No technician report yet"}
          {lastImport.data && ` · last read ${new Date(lastImport.data.imported_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" })} (${lastImport.data.source === "mail" ? "e-mail" : `uploaded by ${lastImport.data.imported_by_name ?? "—"}`})`}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {scope.all && (
          <div className="flex flex-wrap gap-1 rounded-xl bg-neutral-100 p-1 text-sm">
            <Link href={href({ branch: undefined })} className={`rounded-lg px-3 py-1.5 font-semibold ${!branchId ? "bg-white shadow-sm" : "text-neutral-600"}`}>
              All branches
            </Link>
            {branches.map((b) => (
              <Link key={b.id} href={href({ branch: b.id })} className={`rounded-lg px-3 py-1.5 font-semibold ${branchId === b.id ? "bg-white shadow-sm" : "text-neutral-600"}`}>
                {b.name}
              </Link>
            ))}
          </div>
        )}
        {scope.canImport && <ImportBar />}
      </div>
    </div>
  );
  const tabs = (
    <div className="flex gap-1 rounded-xl bg-neutral-100 p-1 text-sm font-semibold w-fit">
      <Link href={href({ tab: "kpi" })} className={`rounded-lg px-4 py-2 ${tab === "kpi" ? "bg-white shadow-sm" : "text-neutral-600"}`}>
        KPI
      </Link>
      <Link href={href({ tab: "hours" })} className={`rounded-lg px-4 py-2 ${tab === "hours" ? "bg-white shadow-sm" : "text-neutral-600"}`}>
        Available hours {branchId && scope.canEdit(branchId) && "· set"}
      </Link>
    </div>
  );

  if (tab === "hours") {
    const month = /^\d{4}-\d{2}$/.test(params.month ?? "") ? params.month! : (latest ?? todayKsa()).slice(0, 7);
    const from = `${month}-01`;
    const end = new Date(`${from}T00:00:00Z`);
    end.setUTCMonth(end.getUTCMonth() + 1);
    end.setUTCDate(0);
    const to = end.toISOString().slice(0, 10);
    if (!branchId)
      return (
        <div className="space-y-4">
          {header}
          {tabs}
          <p className="rounded-2xl bg-white p-6 text-center text-neutral-600 shadow-sm ring-1 ring-neutral-200/70">Choose a branch above to see or set its technicians&apos; available hours.</p>
        </div>
      );
    const [techs, own] = await Promise.all([technicians([branchId]), dayHours([branchId], from, to)]);
    return (
      <div className="space-y-4">
        {header}
        {tabs}
        <HoursEditor key={`${branchId}-${month}`} branchId={branchId} month={month} techs={techs} days={own} canEdit={scope.canEdit(branchId)} monthHref={href({ month: "__M__" })} />
      </div>
    );
  }

  if (!latest)
    return (
      <div className="space-y-4">
        {header}
        {tabs}
        <p className="rounded-2xl bg-white p-6 text-center text-neutral-600 shadow-sm ring-1 ring-neutral-200/70">No technician report has been read yet.{scope.canImport && " Use “Check e-mail now” or upload the DMS report."}</p>
      </div>
    );

  const period = params.period === "last" ? "last" : params.period === "day" ? "day" : "mtd";
  const { from, to } = period === "day" ? { from: latest, to: latest } : period === "last" ? lastMonth(latest) : { from: monthStart(latest), to: latest };
  const { techs, daily } = await periodKpis(ids, from, to);
  const names = new Map(branches.map((b) => [b.id, b.name]));
  const total = sumHours(techs);
  const shown = techs.filter((t) => t.available > 0 || t.worked > 0 || t.invoiced > 0);
  const byBranch = [...new Set(shown.map((t) => t.branchId))].map((b) => ({ id: b, name: names.get(b) ?? "—", h: sumHours(shown.filter((t) => t.branchId === b)) }));
  const sorted = [...shown].sort((a, b) => (kpis(b).productivity ?? -1) - (kpis(a).productivity ?? -1));
  const maxDay = Math.max(0.01, ...daily.map((d) => kpis(d.hours).productivity ?? 0));

  return (
    <div className="space-y-4">
      {header}
      {tabs}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-xl bg-neutral-100 p-1 text-sm font-semibold">
          {[
            { id: "mtd", label: "This month" },
            { id: "day", label: "Latest day" },
            { id: "last", label: "Last month" },
          ].map((p) => (
            <Link key={p.id} href={href({ period: p.id === "mtd" ? undefined : p.id })} className={`rounded-lg px-3 py-1.5 ${period === p.id ? "bg-white shadow-sm" : "text-neutral-600"}`}>
              {p.label}
            </Link>
          ))}
        </div>
        <span className="text-sm text-neutral-500">
          {from === to ? nice(from) : `${nice(from)} - ${nice(to)}`}
          {branchId ? ` · ${names.get(branchId)}` : " · all branches"}
        </span>
      </div>

      <Tiles h={total} />

      {!branchId && byBranch.length > 1 && (
        <section className="overflow-x-auto rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
          <h2 className="mb-2 font-bold text-neutral-900">By branch</h2>
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-neutral-500">
              <tr>
                <th className="py-2">Branch</th>
                <th className="text-right">Available</th>
                <th className="text-right">Worked</th>
                <th className="text-right">Invoiced</th>
                <th className="text-right">Productivity</th>
                <th className="text-right">Efficiency</th>
                <th className="text-right">Utilization</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {byBranch
                .sort((a, b) => (kpis(b.h).productivity ?? -1) - (kpis(a.h).productivity ?? -1))
                .map((b) => {
                  const k = kpis(b.h);
                  return (
                    <tr key={b.id}>
                      <td className="py-2 font-semibold">
                        <Link href={href({ branch: b.id })} className="hover:text-brand">
                          {b.name}
                        </Link>
                      </td>
                      <td className="text-right tabular-nums">{hrs(b.h.available)}</td>
                      <td className="text-right tabular-nums">{hrs(b.h.worked)}</td>
                      <td className="text-right tabular-nums">{hrs(b.h.invoiced)}</td>
                      <td className={`text-right font-bold tabular-nums ${tone(k.productivity, TARGET.productivity)}`}>{pct(k.productivity)}</td>
                      <td className={`text-right font-bold tabular-nums ${tone(k.efficiency, TARGET.efficiency)}`}>{pct(k.efficiency)}</td>
                      <td className={`text-right font-bold tabular-nums ${tone(k.utilization, TARGET.utilization)}`}>{pct(k.utilization)}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </section>
      )}

      {period !== "day" && daily.filter((d) => d.reported).length > 1 && (
        <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
          <h2 className="mb-3 font-bold text-neutral-900">
            Productivity by day <span className="text-xs font-normal text-neutral-500">(days with a daily report)</span>
          </h2>
          <div className="flex h-40 items-end gap-1">
            {daily.map((d) => {
              const v = d.reported ? kpis(d.hours).productivity : null;
              return (
                <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={d.reported ? `${nice(d.day)}: ${pct(v)} (invoiced ${hrs(d.hours.invoiced)} h of ${hrs(d.hours.available)} h available)` : `${nice(d.day)}: no daily report`}>
                  <span className="text-[10px] tabular-nums text-neutral-500">{v == null ? "" : Math.round(v * 100)}</span>
                  <div className={`w-full rounded-t ${v == null ? "bg-neutral-100" : v >= TARGET.productivity ? "bg-emerald-500" : v >= TARGET.productivity * 0.85 ? "bg-amber-500" : "bg-red-500"}`} style={{ height: `${Math.max(2, ((v ?? 0) / maxDay) * 100)}%` }} />
                  <span className="text-[10px] text-neutral-400">{d.day.slice(8)}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="overflow-x-auto rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
        <h2 className="mb-2 font-bold text-neutral-900">Technicians ({sorted.length})</h2>
        <table className="w-full min-w-[820px] text-sm">
          <thead className="text-left text-xs text-neutral-500">
            <tr>
              <th className="py-2">Technician</th>
              {!branchId && <th>Branch</th>}
              <th className="text-right">Available</th>
              <th className="text-right">Worked</th>
              <th className="text-right">Invoiced</th>
              <th className="text-right">Clocked</th>
              <th className="w-36 text-right">Productivity</th>
              <th className="w-36 text-right">Efficiency</th>
              <th className="w-36 text-right">Utilization</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {sorted.map((t) => {
              const k = kpis(t);
              const cell = (v: number | null, target: number) => (
                <td className="py-2 ps-4 text-right">
                  <div className={`font-bold tabular-nums ${tone(v, target)}`}>{pct(v)}</div>
                  <Bar v={v} target={target} />
                </td>
              );
              return (
                <tr key={`${t.branchId}-${t.code}`}>
                  <td className="py-2 font-semibold text-neutral-900">{t.name}</td>
                  {!branchId && <td className="text-neutral-600">{names.get(t.branchId)}</td>}
                  <td className="text-right tabular-nums">{hrs(t.available)}</td>
                  <td className="text-right tabular-nums">{hrs(t.worked)}</td>
                  <td className="text-right tabular-nums">{hrs(t.invoiced)}</td>
                  <td className="text-right tabular-nums">{hrs(t.clock)}</td>
                  {cell(k.productivity, TARGET.productivity)}
                  {cell(k.efficiency, TARGET.efficiency)}
                  {cell(k.utilization, TARGET.utilization)}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-neutral-500">
          Productivity = invoiced ÷ available hours · Efficiency = invoiced ÷ worked hours · Utilization = hours clocked on jobs ÷ available hours. Worked, invoiced and clocked hours are the DMS
          Technicians Activity Report&apos;s Taken, Sold and To Jobs; available hours are set by the workshop supervisor. Line on the bars: target ({pct(TARGET.productivity)}, {pct(TARGET.efficiency)},{" "}
          {pct(TARGET.utilization)}).
        </p>
      </section>
    </div>
  );
}
