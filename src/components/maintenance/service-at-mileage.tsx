"use client";

import { useMemo, useState } from "react";
import { dueAt, parseServiceRule, servicePoints, type MaintItem } from "@/lib/maintenance/specs";

/** The oil / fluid section a service item uses, for its specification and quantity. */
const FLUIDS: { test: RegExp; section: string }[] = [
  { test: /engine oil/i, section: "Engine oil" },
  { test: /brake (oil|fluid)/i, section: "Brake fluid" },
  { test: /coolant/i, section: "Coolant" },
  { test: /transmission|gear oil/i, section: "Transmission oil" },
  { test: /diff/i, section: "Axles" },
  { test: /transfer/i, section: "Transfer case" },
  { test: /power steering/i, section: "Power steering oil" },
];
const km = (n: number) => `${n.toLocaleString("en-US")} KM`;

/**
 * Enter the car's mileage: the service it is at (the nearest point of the model's service schedule) and what is
 * replaced and inspected there, with the part numbers and the oil to use.
 */
export function ServiceAtMileage({ items }: { items: MaintItem[] }) {
  const [text, setText] = useState("");
  const [point, setPoint] = useState<number | null>(null);

  const rules = useMemo(
    () =>
      items
        .filter((i) => i.section === "Service schedule")
        .map((i) => ({ item: i, rule: parseServiceRule(i.interval) })),
    [items],
  );
  const known = rules.filter((r): r is { item: MaintItem; rule: NonNullable<typeof r.rule> } => !!r.rule);
  const unknown = rules.filter((r) => !r.rule && (r.item.item || r.item.interval));
  if (!known.length) return null;

  const entered = Number(text.replace(/[^\d]/g, "")) || 0;
  const points = servicePoints(
    known.map((r) => r.rule),
    Math.max(entered, point ?? 0) + 200_000,
  );
  // The service the car is at: the nearest point (a tie goes to the next one).
  const nearest = entered ? points.reduce((best, p) => (Math.abs(p - entered) <= Math.abs(best - entered) ? p : best), points[0]) : null;
  const at = point ?? nearest;
  const idx = at == null ? -1 : points.indexOf(at);
  const due = at == null ? [] : known.filter((r) => dueAt(r.rule, at));
  const replace = due.filter((r) => r.rule.kind === "replace");
  const inspect = due.filter((r) => r.rule.kind === "inspect");
  const fluid = (name: string) => {
    const f = FLUIDS.find((x) => x.test.test(name));
    const row = f && items.find((i) => i.section === f.section);
    return row ? [row.spec, row.capacity && `capacity ${row.capacity}`].filter(Boolean).join(" · ") : "";
  };

  const list = (title: string, rows: typeof due, tone: string) =>
    rows.length ? (
      <div>
        <div className={`mb-1 text-[12px] font-bold uppercase tracking-wide ${tone}`}>{title}</div>
        <ul className="divide-y divide-neutral-100 rounded-xl bg-white ring-1 ring-neutral-200">
          {rows.map(({ item }, i) => (
            <li key={i} className="px-3 py-2">
              <div className="text-sm font-semibold text-neutral-900">{item.item}</div>
              {fluid(item.item) && <div className="text-[12px] text-neutral-600">{fluid(item.item)}</div>}
              {item.spec && (
                <div className="mt-0.5 whitespace-pre-line font-mono text-[11px] text-neutral-500" dir="ltr">
                  {item.spec}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    ) : null;

  return (
    <div className="space-y-3 border-b border-neutral-100 bg-neutral-50/60 px-5 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-bold text-neutral-900">🔧 What to do at this mileage</h3>
        <input
          inputMode="numeric"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPoint(null);
          }}
          placeholder="Mileage, e.g. 39,600"
          className="w-44 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-brand"
        />
        {at != null && (
          <div className="flex items-center gap-1">
            <button type="button" disabled={idx <= 0} onClick={() => setPoint(points[idx - 1])} className="rounded-lg px-2 py-1 text-sm font-semibold text-neutral-700 hover:bg-white disabled:opacity-30" aria-label="Previous service">
              ←
            </button>
            <span className="rounded-lg bg-brand px-3 py-1 text-sm font-bold text-white">{km(at)} service</span>
            <button type="button" disabled={idx < 0 || idx >= points.length - 1} onClick={() => setPoint(points[idx + 1])} className="rounded-lg px-2 py-1 text-sm font-semibold text-neutral-700 hover:bg-white disabled:opacity-30" aria-label="Next service">
              →
            </button>
          </div>
        )}
      </div>
      {at != null && entered > 0 && at !== entered && point == null && (
        <p className="text-[12px] text-neutral-500">
          {km(entered)} is nearest the {km(at)} service{at > entered ? ` (${km(at - entered)} to go)` : ` (${km(entered - at)} past it)`}.
        </p>
      )}
      {at != null && (
        <div className="grid gap-3 md:grid-cols-2">
          {list("Replace", replace, "text-red-700")}
          {list("Inspect (replace if needed)", inspect, "text-amber-700")}
          {!due.length && <p className="text-sm text-neutral-500">Nothing in the schedule at {km(at)}.</p>}
        </div>
      )}
      {at != null && (
        <p className="text-[11px] text-neutral-500">
          From the service schedule below, by mileage only: items with a time limit too (e.g. brake fluid every 2 years) can be due earlier on an older car.
          {unknown.length > 0 && ` Not worked out here (see the schedule): ${unknown.map((u) => u.item.item || u.item.interval).join(", ")}.`}
        </p>
      )}
    </div>
  );
}
