"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkTechMail, uploadTechReport } from "@/app/actions/workshop-kpi";

/** Warranty officers: read the newest Daily Technician Report e-mail now, or upload the DMS report. */
export function ImportBar() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [pending, start] = useTransition();
  const show = (r: { error?: string; note?: string }) => {
    setMsg(r.error ? { text: r.error, bad: true } : { text: r.note ?? "Done." });
    if (!r.error) router.refresh();
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={input}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          start(async () => {
            const fd = new FormData();
            fd.set("file", f);
            show(await uploadTechReport(fd).catch(() => ({ error: "Could not upload - try again." })));
          });
        }}
      />
      <button type="button" disabled={pending} onClick={() => start(async () => show(await checkTechMail().catch(() => ({ error: "Could not read the e-mail - try again." }))))} className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm font-semibold text-neutral-800 hover:border-brand disabled:opacity-50">
        {pending ? "Working…" : "Check e-mail now"}
      </button>
      <button type="button" disabled={pending} onClick={() => input.current?.click()} className="rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
        Upload DMS report
      </button>
      {msg && <span className={`text-sm font-medium ${msg.bad ? "text-red-700" : "text-emerald-700"}`}>{msg.text}</span>}
    </div>
  );
}
