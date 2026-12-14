"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setWarrantyActivationStatus, type WaListRow } from "@/app/actions/warranty-activation";
import { WA_MILEAGE, WA_REGIONS, WA_STATUS, choiceLabel } from "@/lib/warranty-activation/options";

const fmt = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Riyadh", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** The staff list of Warranty Activation requests: filter, open one, mark it activated / rejected. */
export function ActivationsList({ rows, all, branches, origin, readOnly }: { rows: WaListRow[]; all: boolean; branches: { code: string; name: string }[]; origin: string; readOnly: boolean }) {
  const [status, setStatus] = useState<"" | "new" | "activated" | "rejected">("new");
  const [branch, setBranch] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c = { new: 0, activated: 0, rejected: 0 };
    for (const r of rows) c[r.status]++;
    return c;
  }, [rows]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => (!status || r.status === status) && (!branch || r.branch_name === branch) && (!s || [r.ref, r.vin, r.customer_name, r.phone].some((v) => v.toLowerCase().includes(s))));
  }, [rows, status, branch, q]);

  const link = (code?: string) => `${origin}/activate${code ? `?b=${code}` : ""}`;
  async function copy(text: string, key: string) {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1d1d1f]">Warranty Activations</h1>
          <p className="mt-1 text-sm text-[#6e6e73]">Requests from the customers&apos; Warranty Activation form. Activate the warranty, then mark the request as activated.</p>
        </div>
        <a href={link()} target="_blank" rel="noreferrer" className="rounded-xl bg-[#c4121a] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#a50f16]">
          Open the customer form ↗
        </a>
      </header>

      <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-black/5">
        <p className="text-sm font-semibold text-[#1d1d1f]">Customer links (share or print as a QR code)</p>
        <p className="mt-0.5 text-xs text-[#6e6e73]">A branch&apos;s link opens the form with that service center already chosen.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {[{ code: "", name: "General" }, ...branches].map((b) => (
            <button key={b.code || "all"} type="button" onClick={() => copy(link(b.code || undefined), b.code || "all")} className="rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-medium text-[#3a3a3c] hover:bg-neutral-200" title={link(b.code || undefined)}>
              {copied === (b.code || "all") ? "✓ Copied" : `🔗 ${b.name}`}
            </button>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        {([["new", "New"], ["activated", "Activated"], ["rejected", "Rejected"], ["", "All"]] as const).map(([v, l]) => (
          <button key={v || "all"} type="button" onClick={() => setStatus(v)} className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${status === v ? "bg-[#1d1d1f] text-white" : "bg-white text-[#3a3a3c] ring-1 ring-black/10 hover:bg-neutral-50"}`}>
            {l}
            {v && <span className="ms-1.5 opacity-70">{counts[v]}</span>}
          </button>
        ))}
        {all && (
          <select value={branch} onChange={(e) => setBranch(e.target.value)} className="rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-sm">
            <option value="">All branches</option>
            {[...new Set(rows.map((r) => r.branch_name))].sort().map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        )}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search VIN, name, mobile, reference" className="ms-auto w-full rounded-full border border-neutral-300 bg-white px-4 py-1.5 text-sm sm:w-72" />
      </div>

      <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5">
        {shown.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#6e6e73]">No requests.</p>
        ) : (
          <ul className="divide-y divide-black/5">
            {shown.map((r) => (
              <Row key={r.id} r={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} showBranch={all} readOnly={readOnly} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Row({ r, open, onToggle, showBranch, readOnly }: { r: WaListRow; open: boolean; onToggle: () => void; showBranch: boolean; readOnly: boolean }) {
  const router = useRouter();
  const [note, setNote] = useState(r.staff_note ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const st = WA_STATUS.find((s) => s.value === r.status)!;
  const set = (s: "new" | "activated" | "rejected") =>
    start(async () => {
      setErr(null);
      const res = await setWarrantyActivationStatus(r.id, s, note);
      if (res.error) setErr(res.error);
      else router.refresh();
    });
  const item = (k: string, v: React.ReactNode) => (
    <div>
      <dt className="text-xs text-[#6e6e73]">{k}</dt>
      <dd className="text-sm font-medium text-[#1d1d1f]">{v || "-"}</dd>
    </div>
  );
  return (
    <li>
      <button type="button" onClick={onToggle} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-start hover:bg-neutral-50">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.tone}`}>{st.label}</span>
        <span className="font-mono text-sm font-semibold text-[#1d1d1f]">{r.vin}</span>
        <span dir="auto" className="text-sm text-[#3a3a3c]">{r.customer_name}</span>
        {showBranch && <span className="text-xs text-[#6e6e73]">{r.branch_name}</span>}
        {!r.from_jmm && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-900">Other showroom</span>}
        {r.has_comment && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-medium text-orange-900">Has comments</span>}
        <span className="ms-auto text-xs text-[#6e6e73]">{fmt(r.created_at)}</span>
      </button>
      {open && (
        <div className="space-y-4 bg-neutral-50/60 px-4 pt-1 pb-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {item("Reference", <span className="font-mono">{r.ref}</span>)}
            {item("Mobile", <a href={`tel:${r.phone}`} className="text-[#c4121a] underline">{r.phone}</a>)}
            {item("Vehicle", r.model)}
            {item("Mileage", choiceLabel(WA_MILEAGE, r.mileage))}
            {item("Purchase date", r.purchase_date)}
            {item("Bought from Jiad Modern Motors", r.from_jmm ? "Yes" : "No")}
            {!r.from_jmm && item("Showroom", <span dir="auto">{r.showroom}</span>)}
            {item("Region", choiceLabel(WA_REGIONS, r.region))}
            {item("Service center", r.branch_name)}
            {item("Form language", r.lang === "ar" ? "Arabic" : "English")}
          </dl>
          {r.has_comment && (
            <div className="rounded-xl bg-orange-50 p-3 ring-1 ring-orange-200">
              <p className="text-xs font-semibold text-orange-900">Customer&apos;s comments on the vehicle at purchase</p>
              <p dir="auto" className="mt-1 text-sm whitespace-pre-wrap text-orange-950">{r.comment}</p>
            </div>
          )}
          {r.files.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {r.files.map((f) => (
                <a key={f.id} href={`/api/warranty-activation/file/${f.id}?r=${r.id}`} target="_blank" rel="noreferrer" className="rounded-xl bg-white px-3 py-2 text-sm font-medium text-[#1d1d1f] ring-1 ring-black/10 hover:bg-neutral-50">
                  📄 {f.kind === "invoice" ? "Purchase invoice" : "Registration card"}
                </a>
              ))}
            </div>
          )}
          {r.handled_at && (
            <p className="text-xs text-[#6e6e73]">
              {st.label} by {r.handled_by_name ?? "-"} on {fmt(r.handled_at)}
            </p>
          )}
          {!readOnly && (
            <div className="space-y-2">
              <textarea dir="auto" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional) - e.g. why it was rejected" className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm" />
              <div className="flex flex-wrap gap-2">
                {r.status !== "activated" && (
                  <button type="button" disabled={pending} onClick={() => set("activated")} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
                    ✓ Mark activated
                  </button>
                )}
                {r.status !== "rejected" && (
                  <button type="button" disabled={pending} onClick={() => set("rejected")} className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-[#3a3a3c] ring-1 ring-black/15 hover:bg-neutral-50 disabled:opacity-60">
                    Reject
                  </button>
                )}
                {r.status !== "new" && (
                  <button type="button" disabled={pending} onClick={() => set("new")} className="rounded-xl px-4 py-2 text-sm font-semibold text-[#6e6e73] hover:bg-black/5 disabled:opacity-60">
                    Back to new
                  </button>
                )}
              </div>
              {err && <p className="text-sm text-red-700">{err}</p>}
            </div>
          )}
          {readOnly && r.staff_note && <p className="text-sm text-[#3a3a3c]">Note: {r.staff_note}</p>}
        </div>
      )}
    </li>
  );
}
