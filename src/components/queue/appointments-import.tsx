"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkAppointmentsMail, uploadAppointments } from "@/app/actions/queue-appointments";

/**
 * Upload the DMS appointments sheet (`branch`: only that branch's rows), or (`mail`: officers) read the newest appointments
 * e-mail now. Officers choose the branch of a one-branch sheet (the Diary 7 Day Summary has no branch in it).
 */
export function AppointmentsImport({ mail, branch, branches = [] }: { mail: boolean; branch: string | null; branches?: { id: string; name: string }[] }) {
  const router = useRouter();
  const [sheetBranch, setSheetBranch] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [pending, start] = useTransition();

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
            if (sheetBranch) fd.set("branch", sheetBranch);
            const r = await uploadAppointments(fd);
            setMsg(r.error ? { text: r.error, bad: true } : { text: `${r.rows} appointments saved${r.skipped ? ` (${r.skipped} rows ${branch ? "of other branches" : "of an unknown branch"} or repeated skipped)` : ""}.` });
            if (!r.error) router.refresh();
          });
        }}
      />
      {!branch && branches.length > 0 && (
        <select
          value={sheetBranch}
          onChange={(e) => setSheetBranch(e.target.value)}
          aria-label="Branch of a one-branch sheet"
          title="For a branch's own sheet (Diary 7 Day Summary), which has no branch in it"
          className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-800"
        >
          <option value="">One-branch sheet: choose branch</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      )}
      <button type="button" disabled={pending} onClick={() => input.current?.click()} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
        {pending ? "Working…" : "Upload appointments sheet"}
      </button>
      {mail && (
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await checkAppointmentsMail();
            setMsg(
              r.status === "imported"
                ? { text: `Read "${r.fileName}": ${r.rows} appointments.` }
                : r.status === "unchanged"
                ? { text: "No new appointments e-mail since the last one read." }
                : r.status === "not-found"
                ? { text: "No e-mail with “Appointment” in the subject and an Excel file in the last 4 days.", bad: true }
                : r.status === "not-connected"
                ? { text: "The report mailbox (the one the Warranty Invoicing report is read from) is not connected.", bad: true }
                : { text: r.error, bad: true }
            );
          })
        }
        className="rounded-lg border border-neutral-200 bg-white px-4 py-2 text-sm font-semibold text-neutral-800 hover:border-brand disabled:opacity-50"
      >
        Check e-mail now
      </button>
      )}
      {msg && <span className={`text-sm ${msg.bad ? "text-red-600" : "text-emerald-700"}`}>{msg.text}</span>}
    </div>
  );
}
