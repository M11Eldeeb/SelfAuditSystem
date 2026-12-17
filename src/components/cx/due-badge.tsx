"use client";

import { useEffect, useState } from "react";
import { dueText } from "@/lib/cx/constants";

/** The 24-hour timer of a case: time left (amber in the last 4 hours) or how late (red). Stopped when it is closed. */
export function DueBadge({ dueAt, doneAt, big = false }: { dueAt: string; doneAt?: string | null; big?: boolean }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const first = setTimeout(() => setNow(Date.now()), 0);
    const t = doneAt ? undefined : setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearTimeout(first);
      if (t) clearInterval(t);
    };
  }, [doneAt]);
  if (now === null) return <span className={big ? "text-sm" : "text-xs"}>&nbsp;</span>;
  const size = big ? "px-3 py-1.5 text-sm" : "px-2 py-0.5 text-xs";
  if (doneAt) {
    const late = new Date(doneAt).getTime() > new Date(dueAt).getTime();
    return <span className={`inline-block rounded-full font-semibold ${size} ${late ? "bg-red-50 text-red-700 ring-1 ring-red-200" : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"}`}>{late ? "Closed late" : "Closed in time"}</span>;
  }
  const d = dueText(dueAt, now);
  return (
    <span className={`inline-block rounded-full font-semibold tabular-nums ${size} ${d.late ? "bg-red-600 text-white" : d.soon ? "bg-amber-100 text-amber-900 ring-1 ring-amber-300" : "bg-neutral-100 text-neutral-700 ring-1 ring-neutral-200"}`}>
      ⏱ {d.text}
    </span>
  );
}
