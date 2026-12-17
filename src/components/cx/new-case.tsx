"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createCxCase, type CxOptions, type NewCxInput } from "@/app/actions/cx";
import { CX_DOCS, type CxRequest } from "@/lib/cx/constants";
import { parseComplaintText, readScreenshot, type ReadFields } from "./read-screenshot";

const field = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-[15px] focus:border-neutral-500 focus:outline-none";

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9؀-ۿ ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !["the", "mg"].includes(w));

/** Close enough: the same word, or one letter different ("ryiadh" ~ "riyadh"). */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || a.length < 4) return false;
  const sa = [...a].sort().join("");
  const sb = [...b].sort().join("");
  if (sa === sb) return true; // letters swapped
  let i = 0;
  let j = 0;
  let diff = 0;
  while (i < a.length && j < b.length) {
    if (a[i] !== b[j]) diff++;
    if (a[i] === b[j] || a.length === b.length) {
      i++;
      j++;
    } else if (a.length > b.length) i++;
    else j++;
  }
  return diff + (a.length - i) + (b.length - j) <= 1;
}

/** How many words of `name` are in `text` (spelling mistakes of one letter allowed). */
function score(name: string, text: string): number {
  const t = words(text);
  return words(name).filter((w) => w !== "al" && t.some((x) => near(w, x))).length;
}

type Shot = { id: string; url: string; state: "reading" | "done" | "failed" };

export function NewCxCase({ options }: { options: CxOptions }) {
  const router = useRouter();
  const [shots, setShots] = useState<Shot[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [pastedText, setPastedText] = useState(false);
  const [f, setF] = useState<NewCxInput>({ caseNo: "", ticketNo: "", title: "", description: "", branchId: "", branchText: "", advisorId: "", advisorText: "", vin: "", plate: "", model: "", modelYear: "", validity: "", requests: [{ wip: "", docs: [] }], teamNote: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Fields the team typed in are never replaced by what is read later.
  const touched = useRef(new Set<string>());
  const set = (p: Partial<NewCxInput>) => {
    for (const k of Object.keys(p)) touched.current.add(k);
    setF((x) => ({ ...x, ...p }));
  };

  /**
   * Fills the fields from what was read and matches the branch and the advisor. Copied text is exact: it replaces what a
   * screenshot gave. A screenshot fills empty fields only (the description: the longest one read).
   */
  const apply = useCallback(
    (r: ReadFields, exact: boolean) =>
      setF((x) => {
        const next = { ...x };
        const fill = (k: keyof NewCxInput, v?: string) => {
          if (!v || touched.current.has(k)) return;
          const cur = String(next[k] ?? "").trim();
          if (exact || !cur || (k === "description" && v.length > cur.length)) (next as Record<string, unknown>)[k] = v;
        };
        fill("caseNo", r.caseNo);
        fill("ticketNo", r.ticketNo);
        fill("title", r.title);
        fill("description", r.description);
        fill("vin", r.vin);
        fill("plate", r.plate);
        fill("model", r.model);
        fill("modelYear", r.modelYear);
        fill("validity", r.validity);
        fill("branchText", r.branch);
        fill("advisorText", r.advisor);
        if (!next.branchId && next.branchText) {
          const best = options.branches.map((b) => ({ b, s: score(b.name, next.branchText) + (b.code && next.branchText.toUpperCase().includes(b.code) ? 2 : 0) })).sort((a, b) => b.s - a.s)[0];
          if (best && best.s > 0) next.branchId = best.b.id;
        }
        if (!next.advisorId && next.advisorText) {
          const best = options.advisors
            .map((a) => ({ a, s: score(a.name, next.advisorText) * 2 + (next.branchId && a.branchId === next.branchId ? 1 : 0) }))
            .sort((a, b) => b.s - a.s)[0];
          if (best && best.s >= 3) {
            next.advisorId = best.a.id;
            if (!next.branchId && best.a.branchId) next.branchId = best.a.branchId;
          }
        }
        return next;
      }),
    [options],
  );

  const addImage = useCallback(
    async (file: Blob) => {
      const id = Math.random().toString(36).slice(2);
      const url = URL.createObjectURL(file);
      setShots((s) => [...s, { id, url, state: "reading" }]);
      try {
        const text = await readScreenshot(url, setProgress);
        apply(parseComplaintText(text), false);
        setShots((s) => s.map((x) => (x.id === id ? { ...x, state: "done" } : x)));
      } catch {
        setShots((s) => s.map((x) => (x.id === id ? { ...x, state: "failed" } : x)));
      } finally {
        setProgress(null);
      }
    },
    [apply],
  );

  // Ctrl+V anywhere on the page (outside a field): a screenshot is read, copied text is taken as it is.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = [...(e.clipboardData?.items ?? [])].filter((i) => i.type.startsWith("image/"));
      const target = e.target as HTMLElement | null;
      if (!items.length) {
        const inField = !!target?.closest("input, textarea, select, [contenteditable]");
        const text = e.clipboardData?.getData("text/plain") ?? "";
        if (inField || !text.trim()) return;
        e.preventDefault();
        apply(parseComplaintText(text), true);
        setPastedText(true);
        return;
      }
      e.preventDefault();
      for (const i of items) {
        const file = i.getAsFile();
        if (file) addImage(file);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addImage, apply]);

  const advisors = useMemo(() => {
    const list = f.branchId ? options.advisors.filter((a) => a.branchId === f.branchId) : options.advisors;
    return f.advisorId && !list.some((a) => a.id === f.advisorId) ? [...list, ...options.advisors.filter((a) => a.id === f.advisorId)] : list;
  }, [options.advisors, f.branchId, f.advisorId]);

  // Everyone a WIP can be sent to, by branch (a WIP may be from another branch).
  const byBranch = useMemo(
    () =>
      [...options.branches.map((b) => ({ label: b.name, people: options.advisors.filter((a) => a.branchId === b.id) })), { label: "No branch", people: options.advisors.filter((a) => !a.branchId) }].filter((g) => g.people.length),
    [options],
  );

  const setReq = (i: number, p: Partial<CxRequest>) => set({ requests: f.requests.map((r, j) => (j === i ? { ...r, ...p } : r)) });

  async function submit() {
    setBusy(true);
    setError(null);
    const r = await createCxCase({ ...f, requests: f.requests.filter((q) => q.wip.trim() || q.docs.length) });
    setBusy(false);
    if (r.error) return setError(r.error);
    router.push(`/cx/${r.id}`);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <section
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          [...e.dataTransfer.files].filter((x) => x.type.startsWith("image/")).forEach(addImage);
        }}
        className="rounded-2xl border-2 border-dashed border-neutral-300 bg-white p-5 text-center"
      >
        <div className="text-[15px] font-semibold text-neutral-900">1 · Paste the complaint here (Ctrl + V)</div>
        <p className="mt-1 text-sm text-neutral-700">
          <b>Most accurate:</b> on the complaint page of the system press <b>Ctrl + A</b>, <b>Ctrl + C</b>, then click here and press <b>Ctrl + V</b> - the text is taken exactly.
        </p>
        {pastedText && <p className="mt-1 text-sm font-semibold text-emerald-700">✓ Text pasted - check the fields below.</p>}
        <p className="mt-1 text-sm text-neutral-500">
          Or paste a screenshot (read automatically - Arabic may have mistakes), drop it here, or{" "}
          <button type="button" onClick={() => fileRef.current?.click()} className="font-semibold text-[#c4121a] underline">
            choose an image
          </button>
          . You can add several screenshots (details + description). The fields below are filled from them - check each one.
        </p>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            [...(e.target.files ?? [])].forEach(addImage);
            e.target.value = "";
          }}
        />
        {progress !== null && (
          <div className="mx-auto mt-3 h-2 max-w-sm overflow-hidden rounded-full bg-neutral-100">
            <div className="h-full bg-[#c4121a] transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        )}
        {progress !== null && <p className="mt-1 text-xs text-neutral-500">Reading the screenshot... (the first time takes longer: the Arabic reader loads)</p>}
        {shots.length > 0 && (
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {shots.map((s) => (
              <a key={s.id} href={s.url} target="_blank" rel="noreferrer" className="relative block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.url} alt="Screenshot" className="h-24 rounded-lg object-cover ring-1 ring-black/10" />
                <span className={`absolute bottom-1 left-1 rounded px-1.5 text-[10px] font-bold text-white ${s.state === "done" ? "bg-emerald-600" : s.state === "failed" ? "bg-red-600" : "bg-neutral-700"}`}>
                  {s.state === "done" ? "Read" : s.state === "failed" ? "Could not read" : "Reading..."}
                </span>
              </a>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-2xl bg-white p-5 ring-1 ring-black/[0.06]">
        <div className="text-[15px] font-semibold text-neutral-900">2 · Check the complaint</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <L t="Complaint no. (system)">
            <input value={f.caseNo} onChange={(e) => set({ caseNo: e.target.value })} className={field} placeholder="e.g. 114590966" />
          </L>
          <L t="Ticket no.">
            <input value={f.ticketNo} onChange={(e) => set({ ticketNo: e.target.value })} className={field} placeholder="e.g. 81341" />
          </L>
          <L t="Complaint validity">
            <select value={f.validity} onChange={(e) => set({ validity: e.target.value })} className={field}>
              <option value="">-</option>
              <option>Valid</option>
              <option>Not Valid</option>
              <option>Not Specified</option>
              {f.validity && !["Valid", "Not Valid", "Not Specified"].includes(f.validity) && <option>{f.validity}</option>}
            </select>
          </L>
        </div>
        <L t="Subject / category">
          <input dir="auto" value={f.title} onChange={(e) => set({ title: e.target.value })} className={field} />
        </L>
        <L t="Complaint description *">
          <textarea dir="auto" rows={6} value={f.description} onChange={(e) => set({ description: e.target.value })} className={field} placeholder="Read from the screenshot - correct it, or paste the text" />
        </L>
        <div className="grid gap-3 sm:grid-cols-4">
          <L t="VIN (chassis no.)">
            <input value={f.vin} onChange={(e) => set({ vin: e.target.value.toUpperCase() })} className={`${field} font-mono`} maxLength={17} />
          </L>
          <L t="Plate">
            <input dir="auto" value={f.plate} onChange={(e) => set({ plate: e.target.value })} className={field} />
          </L>
          <L t="Model">
            <input value={f.model} onChange={(e) => set({ model: e.target.value })} className={field} />
          </L>
          <L t="Model year">
            <input value={f.modelYear} onChange={(e) => set({ modelYear: e.target.value })} className={field} inputMode="numeric" />
          </L>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <L t="Branch *" hint={f.branchText ? `In the system: ${f.branchText}` : undefined}>
            <select value={f.branchId} onChange={(e) => set({ branchId: e.target.value })} className={field}>
              <option value="">Choose</option>
              {options.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </L>
          <L t="Service advisor * (gets the e-mail)" hint={f.advisorText ? `In the system: ${f.advisorText}` : undefined}>
            <select value={f.advisorId} onChange={(e) => set({ advisorId: e.target.value })} className={field}>
              <option value="">Choose</option>
              {advisors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </L>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl bg-white p-5 ring-1 ring-black/[0.06]">
        <div className="text-[15px] font-semibold text-neutral-900">3 · What the advisor must send</div>
        {f.requests.map((r, i) => (
          <div key={i} className="space-y-2 rounded-xl bg-neutral-50 p-3 ring-1 ring-black/[0.05]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-neutral-700">WIP</span>
              <input value={r.wip} onChange={(e) => setReq(i, { wip: e.target.value.replace(/\D/g, "").slice(0, 5) })} inputMode="numeric" maxLength={5} placeholder="5 digits" className={`w-28 rounded-lg border bg-white px-3 py-1.5 text-[15px] ${r.wip && r.wip.length !== 5 ? "border-red-400" : "border-neutral-300"}`} />
              <span className="text-sm text-neutral-600">sent by</span>
              <select value={r.advisorId ?? ""} onChange={(e) => setReq(i, { advisorId: e.target.value || undefined })} className="min-w-0 max-w-xs flex-1 rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm">
                <option value="">The service advisor above</option>
                {byBranch.map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.people.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {f.requests.length > 1 && (
                <button type="button" onClick={() => set({ requests: f.requests.filter((_, j) => j !== i) })} className="ms-auto text-sm font-semibold text-red-600 hover:underline">
                  Remove
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CX_DOCS.map((d) => {
                const on = r.docs.includes(d.key);
                return (
                  <button key={d.key} type="button" onClick={() => setReq(i, { docs: on ? r.docs.filter((k) => k !== d.key) : [...r.docs, d.key] })} className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ${on ? "bg-[#c4121a] text-white ring-[#c4121a]" : "bg-white text-neutral-700 ring-neutral-300 hover:bg-neutral-100"}`}>
                    {on ? "✓ " : ""}
                    {d.label}
                  </button>
                );
              })}
            </div>
            <input value={r.note ?? ""} onChange={(e) => setReq(i, { note: e.target.value })} placeholder="Note for this WIP (optional)" className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm" />
          </div>
        ))}
        <button type="button" onClick={() => set({ requests: [...f.requests, { wip: "", docs: [] }] })} className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold ring-1 ring-neutral-300 hover:bg-neutral-50">
          + Another WIP
        </button>
        <L t="Message to the advisor (optional)">
          <textarea dir="auto" rows={3} value={f.teamNote} onChange={(e) => set({ teamNote: e.target.value })} className={field} placeholder="What you need to know from him" />
        </L>
      </section>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200">{error}</p>}
      <div className="flex justify-end">
        <button type="button" disabled={busy} onClick={submit} className="rounded-xl bg-[#c4121a] px-6 py-3 text-[15px] font-bold text-white hover:bg-[#a50f16] disabled:opacity-60">
          {busy ? "Sending..." : "Send to the service advisor"}
        </button>
      </div>
    </div>
  );
}

function L({ t, hint, children }: { t: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-[13px] font-semibold text-neutral-700">{t}</span>
      {children}
      {hint && <span dir="auto" className="block text-xs text-neutral-500">{hint}</span>}
    </label>
  );
}
