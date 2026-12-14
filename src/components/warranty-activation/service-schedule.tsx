"use client";

import { useMemo } from "react";
import { dueAt, parseServiceRule, servicePoints } from "@/lib/maintenance/specs";
import type { WaLang } from "@/lib/warranty-activation/options";

export type WaScheduleItem = { item: string; interval: string };

// The service items' Arabic names (the schedule is kept in English on Maintenance Schedule and Oil Specification).
const AR: [RegExp, string][] = [
  [/^a\/?c filter/i, "تغيير فلتر المكيف"],
  [/^air filter check/i, "فحص وتنظيف فلتر الهواء"],
  [/^air filter/i, "تغيير فلتر الهواء"],
  [/^brake (oil|fluid)/i, "تغيير زيت الفرامل"],
  [/^coolant/i, "تغيير سائل التبريد"],
  [/^drive belt/i, "تغيير سير المحرك"],
  [/^engine oil/i, "تغيير زيت المحرك والفلتر"],
  [/^fuel filter/i, "تغيير فلتر الوقود"],
  [/^service operation/i, "فحص وضبط عام"],
  [/^spark plug/i, "تغيير البواجي"],
  [/^transmission/i, "تغيير زيت ناقل الحركة"],
  [/^sunroof/i, "صيانة فتحة السقف"],
  [/^(front |rear )?diff/i, "تغيير زيت الدفرنس"],
  [/^transfer/i, "تغيير زيت علبة التوزيع"],
  [/^power steering/i, "تغيير زيت الدركسون"],
];
const arName = (s: string) => AR.find(([r]) => r.test(s))?.[1] ?? s;
const k = (n: number) => (n % 1000 === 0 ? `${n / 1000}K` : n.toLocaleString("en-US"));

/** The chosen model's periodic maintenance: every service item against the mileages (R / I/R / I/L), up to 200,000 km. */
export function ServiceSchedule({ model, items, lang }: { model: string; items: WaScheduleItem[]; lang: WaLang }) {
  const ar = lang === "ar";
  const rows = useMemo(() => items.map((i) => ({ ...i, rule: parseServiceRule(i.interval) })).filter((r): r is WaScheduleItem & { rule: NonNullable<ReturnType<typeof parseServiceRule>> } => !!r.rule), [items]);
  const points = useMemo(() => servicePoints(rows.map((r) => r.rule), 200_000), [rows]);
  if (!rows.length || !points.length) return null;
  const mark = (r: (typeof rows)[number]) => (r.rule.kind === "replace" ? "R" : /lubric/i.test(r.interval) ? "I/L" : "I/R");
  const tone = (m: string) => (m === "R" ? "bg-[#c4121a] text-white" : m === "I/L" ? "bg-sky-100 text-sky-900" : "bg-amber-100 text-amber-900");

  return (
    <div className="overflow-hidden rounded-xl ring-1 ring-neutral-200">
      <div className="bg-[#1d1d1f] px-3 py-2.5 text-white">
        <p className="text-sm font-bold">{ar ? "جدول الصيانة الدورية" : "Periodic maintenance schedule"}</p>
        <p dir="ltr" className={`text-xs text-white/70 ${ar ? "text-end" : ""}`}>{model}</p>
      </div>
      <div className="overflow-x-auto bg-white" dir="ltr">
        <table className="border-collapse text-[11px]">
          <thead>
            <tr className="bg-neutral-100 text-neutral-700">
              <th className="sticky left-0 z-10 min-w-36 bg-neutral-100 px-2 py-1.5 text-left font-semibold">{ar ? "البند / كم" : "Item / KM"}</th>
              {points.map((p) => (
                <th key={p} className="px-1.5 py-1.5 text-center font-semibold whitespace-nowrap">
                  {k(p)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const m = mark(r);
              return (
                <tr key={r.item} className="border-t border-neutral-100">
                  <td dir={ar ? "rtl" : "ltr"} className="sticky left-0 z-10 bg-white px-2 py-1.5 font-medium text-neutral-800">
                    {ar ? arName(r.item) : r.item}
                  </td>
                  {points.map((p) => (
                    <td key={p} className="px-1 py-1 text-center">
                      {dueAt(r.rule, p) && <span className={`inline-block min-w-7 rounded px-1 py-0.5 text-[10px] font-bold ${tone(m)}`}>{m}</span>}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="space-y-1 bg-neutral-50 px-3 py-2 text-[11px] text-neutral-600">
        <p>
          <b className="text-[#c4121a]">R</b> {ar ? "استبدال" : "Replace"} · <b className="text-amber-800">I/R</b> {ar ? "فحص واستبدال عند الحاجة" : "Inspect & replace if required"} · <b className="text-sky-800">I/L</b> {ar ? "فحص / تشحيم" : "Inspection / lubrication"}
        </p>
        <p>{ar ? "للاسترشاد فقط - يرجى الرجوع دائماً إلى دليل الضمان والصيانة الخاص بمركبتك." : "Guidance only - always refer to your vehicle's warranty and maintenance manual."}</p>
      </div>
    </div>
  );
}
