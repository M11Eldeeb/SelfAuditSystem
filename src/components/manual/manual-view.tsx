"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  deleteManual,
  discardManualFiles,
  getManual,
  getManualList,
  manualUploadSession,
  saveManual,
  type Manual,
  type ManualInput,
  type ManualBranch,
  type ManualListItem,
  type ManualMedia,
  type ManualStep,
} from "@/app/actions/manual";
import { fmtBytes, uploadToSession } from "@/components/tech-claims/upload";
import { BoldButton, GuideRefsContext, LinkPicker, RichText, jumpTo } from "@/components/manual/rich-text";
import { MANUAL_ROLES, MANUAL_TOOLS, manualRoleLabel, warrantyStartDate, whoLabel, whoList } from "@/lib/manual/roles";

const MAX_MB = 500;

/** The list with item i moved one place up (-1) or down (+1). */
function moved<T>(list: T[], i: number, d: -1 | 1): T[] {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** ↑ ↓ buttons for one item of a list. */
function MoveButtons({ i, count, onMove, label }: { i: number; count: number; onMove: (d: -1 | 1) => void; label: string }) {
  if (count < 2) return null;
  const cls = "rounded-lg px-2 py-1 text-neutral-600 hover:bg-neutral-100 disabled:opacity-30";
  return (
    <>
      <button type="button" onClick={() => onMove(-1)} disabled={i === 0} className={cls} aria-label={`Move ${label} up`} title="Move up">
        ↑
      </button>
      <button type="button" onClick={() => onMove(1)} disabled={i === count - 1} className={cls} aria-label={`Move ${label} down`} title="Move down">
        ↓
      </button>
    </>
  );
}
/** Suggested categories (any other can be typed). */
const CATEGORIES = ["Claims", "Warranty start date", "Warranty parts & scrap", "Campaigns & recalls", "Goodwill", "Documents & reports", "General"];
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2));
const isHtml = (f: File) => f.type === "text/html" || /\.html?$/i.test(f.name);
const kindOf = (f: File): ManualMedia["kind"] => (f.type.startsWith("image/") ? "image" : f.type.startsWith("video/") ? "video" : isHtml(f) ? "html" : "file");

const EMPTY: ManualInput = { title: "", category: "Claims", summary: "", requirements: [""], steps: [{ id: "s1", title: "", body: "", media: [] }], media: [], published: false, onlyFor: [] };

/** The Warranty Manual: guides by category, a reader, and (for the people who write it) an editor. */
export function ManualView() {
  const [list, setList] = useState<{ items: ManualListItem[]; canEdit: boolean; error?: string } | null>(null);
  const [open, setOpen] = useState<Manual | null>(null);
  const [editing, setEditing] = useState<ManualInput | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    getManualList()
      .then(setList)
      .catch(() => setList({ items: [], canEdit: false, error: "Could not load the manual." }));
  }, []);
  useEffect(() => {
    queueMicrotask(load);
  }, [load]);

  async function show(id: string) {
    setBusy(true);
    setError(null);
    const r = await getManual(id);
    setBusy(false);
    if (r.error || !r.manual) return setError(r.error ?? "Could not open the guide.");
    setOpen(r.manual);
    window.scrollTo({ top: 0 });
  }

  const items = useMemo(() => list?.items ?? [], [list]);
  const cats = useMemo(() => [...new Set(items.map((i) => i.category))].sort(), [items]);
  const shown = items.filter((i) => (cat === "all" || i.category === cat) && (!q.trim() || `${i.title} ${i.summary} ${i.category}`.toLowerCase().includes(q.trim().toLowerCase())));

  if (editing)
    return (
      <Editor
        initial={editing}
        categories={[...new Set([...CATEGORIES, ...cats])]}
        onClose={async (savedId) => {
          setEditing(null);
          load();
          if (savedId) await show(savedId);
        }}
      />
    );

  if (open)
    return (
      <Reader
        manual={open}
        canEdit={!!list?.canEdit}
        onBack={() => setOpen(null)}
        onEdit={() => {
          // Signed links are not saved; the editor keeps them only to show the files.
          setEditing({ ...open });
          setOpen(null);
        }}
      />
    );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1d1d1f]">Warranty Manual</h1>
          <p className="mt-0.5 text-[14px] text-[#6e6e73]">How the warranty operations are done, step by step: what to have ready, each step with photos or a video.</p>
        </div>
        {list?.canEdit && (
          <button type="button" onClick={() => setEditing({ ...EMPTY, steps: [{ id: newId(), title: "", body: "", media: [] }] })} className="rounded-xl bg-brand px-4 py-2 text-sm font-bold text-white">
            + New guide
          </button>
        )}
      </div>
      {(error || list?.error) && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error ?? list?.error}</p>}
      {!list ? (
        <p className="py-10 text-center text-sm text-[#6e6e73]">Loading…</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the manual…" className="w-full max-w-xs rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-[13px]" />
            {["all", ...cats].map((c) => (
              <button key={c} type="button" onClick={() => setCat(c)} className={`rounded-full px-3 py-1 text-[12px] font-semibold ring-1 ${cat === c ? "bg-neutral-900 text-white ring-neutral-900" : "bg-white text-neutral-700 ring-neutral-200 hover:bg-neutral-50"}`}>
                {c === "all" ? `All (${items.length})` : `${c} (${items.filter((i) => i.category === c).length})`}
              </button>
            ))}
          </div>
          {!shown.length ? (
            <p className="rounded-2xl bg-white px-5 py-10 text-center text-[14px] text-[#6e6e73] ring-1 ring-black/[0.05]">
              {items.length ? "No guide matches." : list.canEdit ? 'No guides yet. Press "+ New guide" to write the first one.' : "No guides yet."}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((i) => (
                <button key={i.id} type="button" disabled={busy} onClick={() => void show(i.id)} className="flex flex-col rounded-2xl bg-white p-4 text-start ring-1 ring-black/[0.06] transition hover:shadow-md hover:ring-black/10">
                  <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[#c4121a]">
                    {i.category}
                    {!i.published && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900 normal-case">Draft</span>}
                    {list.canEdit && i.onlyFor?.length > 0 && <span title={`Only ${i.onlyFor.map(manualRoleLabel).join(", ")}`} className="rounded bg-[#c4121a] px-1.5 py-0.5 text-white normal-case">🔒 {i.onlyFor.length === 1 ? manualRoleLabel(i.onlyFor[0]) : `${i.onlyFor.length} roles`}</span>}
                  </div>
                  <div dir="auto" className="mt-1 text-[15px] font-semibold text-[#1d1d1f]">{i.title}</div>
                  {i.summary && <p dir="auto" className="mt-1 line-clamp-2 text-[13px] text-[#6e6e73]">{i.summary}</p>}
                  <div className="mt-auto pt-3 text-[12px] text-[#8e8e93]">
                    {i.steps} step{i.steps === 1 ? "" : "s"}
                    {i.videos ? ` · ${i.videos} video${i.videos === 1 ? "" : "s"}` : ""}
                    {i.photos ? ` · ${i.photos} photo${i.photos === 1 ? "" : "s"}` : ""} · updated {fmtDay(i.updatedAt)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * An HTML page attached to the manual, shown in the guide. It runs walled off (sandbox without same-origin: it cannot
 * reach the portal, the signed-in session or its data); "Open full screen" opens it on its own.
 */
function HtmlFrame({ m }: { m: ManualMedia }) {
  const [tall, setTall] = useState(false);
  return (
    <div className="overflow-hidden rounded-xl ring-1 ring-black/10 sm:col-span-2">
      <div className="flex items-center justify-between gap-2 bg-neutral-50 px-3 py-1.5 text-[12px] print:hidden">
        <span className="truncate font-medium text-[#1d1d1f]">🌐 {m.name}</span>
        <span className="flex shrink-0 gap-3 font-semibold">
          <button type="button" onClick={() => setTall((t) => !t)} className="text-[#6e6e73] hover:text-[#1d1d1f]">
            {tall ? "Smaller" : "Taller"}
          </button>
          <a href={m.url} target="_blank" rel="noreferrer" className="text-[#c4121a] hover:underline">
            Open full screen ↗
          </a>
        </span>
      </div>
      <iframe src={m.url} title={m.name} sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals" referrerPolicy="no-referrer" loading="lazy" className={`block w-full border-0 bg-white ${tall ? "h-[85vh]" : "h-[480px]"}`} />
    </div>
  );
}

/** The file's type for its badge: PDF, Excel, Word, or the extension. */
function fileType(m: ManualMedia): { tag: string; cls: string; pdf: boolean } {
  const ext = (/\.([a-z0-9]{1,5})$/i.exec(m.name)?.[1] ?? "").toLowerCase();
  if (m.mime === "application/pdf" || ext === "pdf") return { tag: "PDF", cls: "bg-[#c4121a] text-white", pdf: true };
  if (/^xls/.test(ext) || /spreadsheet|excel/.test(m.mime)) return { tag: "XLS", cls: "bg-emerald-600 text-white", pdf: false };
  if (/^doc/.test(ext) || /word/.test(m.mime)) return { tag: "DOC", cls: "bg-sky-600 text-white", pdf: false };
  return { tag: (ext || "FILE").toUpperCase(), cls: "bg-neutral-600 text-white", pdf: false };
}

/**
 * A PDF / document attached to the guide: its full name, a type badge, and View here (a PDF opens inside the guide),
 * Open (new tab) and Download.
 */
function FileCard({ m }: { m: ManualMedia }) {
  const [open, setOpen] = useState(false);
  const t = fileType(m);
  const name = m.name.replace(/\.[a-z0-9]{1,5}$/i, "");
  const btn = "rounded-lg px-2.5 py-1 text-[12px] font-semibold ring-1";
  return (
    <div className={`overflow-hidden rounded-xl bg-white ring-1 ring-black/10 ${open ? "sm:col-span-2" : ""}`}>
      <div className="flex items-start gap-3 p-3">
        <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[11px] font-black tracking-wide ${t.cls}`}>{t.tag}</span>
        <div className="min-w-0 flex-1">
          <div dir="auto" className="text-[14px] leading-snug font-semibold break-words text-[#1d1d1f]">
            {name}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5 print:hidden">
            {t.pdf && (
              <button type="button" onClick={() => setOpen((o) => !o)} className={`${btn} ${open ? "bg-neutral-900 text-white ring-neutral-900" : "bg-white text-[#1d1d1f] ring-neutral-300 hover:bg-neutral-50"}`}>
                {open ? "Hide" : "View here"}
              </button>
            )}
            <a href={m.url} target="_blank" rel="noreferrer" className={`${btn} bg-white text-[#1d1d1f] ring-neutral-300 hover:bg-neutral-50`}>
              Open ↗
            </a>
            <a href={`${m.url}${m.url?.includes("?") ? "&" : "?"}download=1`} className={`${btn} bg-white text-[#1d1d1f] ring-neutral-300 hover:bg-neutral-50`}>
              Download
            </a>
          </div>
        </div>
      </div>
      {open && t.pdf && <iframe src={`${m.url}#view=FitH`} title={name} className="block h-[80vh] w-full border-0 border-t border-neutral-200 bg-neutral-100 print:hidden" />}
    </div>
  );
}

/** Who sees a file kept for some roles (shown to the people who write the manual; the others don't get the file). */
function MediaLock({ m }: { m: ManualMedia }) {
  if (!m.onlyFor?.length) return null;
  return <div className="mb-1 inline-block rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-600">🔒 Only {m.onlyFor.map(manualRoleLabel).join(", ")}</div>;
}

function MediaGrid({ list }: { list: ManualMedia[] }) {
  if (!list.length) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {list.map((m) =>
        m.onlyFor?.length ? (
          <div key={m.id} className={`min-w-0 ${m.kind === "html" ? "sm:col-span-2" : ""}`}>
            <MediaLock m={m} />
            <MediaItem m={m} />
          </div>
        ) : (
          <MediaItem key={m.id} m={m} />
        ),
      )}
    </div>
  );
}

function MediaItem({ m }: { m: ManualMedia }) {
  if (m.kind === "image")
    return (
      <a href={m.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl ring-1 ring-black/10">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={m.url} alt={m.name} className="max-h-80 w-full bg-neutral-50 object-contain" />
      </a>
    );
  if (m.kind === "video") return <video src={m.url} controls preload="metadata" playsInline className="max-h-80 w-full rounded-xl bg-black" />;
  if (m.kind === "html") return <HtmlFrame m={m} />;
  return <FileCard m={m} />;
}

function Reader({ manual: m, canEdit, onBack, onEdit }: { manual: Manual; canEdit: boolean; onBack: () => void; onEdit: () => void }) {
  // Show one role's steps only ("" every step).
  const [only, setOnly] = useState("");
  const roles = MANUAL_ROLES.filter((r) => m.steps.some((s) => whoList(s.who).includes(r.key)));
  // "step 7" and case codes ("1A - ...") in the text link back to that step / case.
  const refs = useMemo(() => {
    const cases = new Map<string, string>();
    const walk = (list: ManualBranch[] | undefined) =>
      (list ?? []).forEach((b) => {
        const code = /^\s*([1-9][A-Z])\b/.exec(b.label)?.[1];
        if (code && !cases.has(code)) cases.set(code, b.id);
        walk(b.branches);
      });
    m.steps.forEach((s) => walk(s.branches));
    return { stepIds: m.steps.map((s) => s.id), cases };
  }, [m.steps]);
  return (
    <GuideRefsContext.Provider value={refs}>
    <article className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <button type="button" onClick={onBack} className="text-sm font-semibold text-[#6e6e73] hover:text-[#1d1d1f]">
          ← All guides
        </button>
        <div className="flex gap-2">
          <button type="button" onClick={() => window.print()} className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-[13px] font-medium text-neutral-700 hover:bg-neutral-50">
            Print / PDF
          </button>
          {canEdit && (
            <button type="button" onClick={onEdit} className="rounded-lg bg-neutral-900 px-3 py-1.5 text-[13px] font-semibold text-white">
              Edit
            </button>
          )}
        </div>
      </div>
      <header>
        <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-[#c4121a]">
          {m.category}
          {!m.published && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900 normal-case">Draft - only the people who write the manual see it</span>}
          {m.onlyFor?.length > 0 && <span className="rounded bg-[#c4121a] px-1.5 py-0.5 text-white normal-case">🔒 Only {m.onlyFor.map(manualRoleLabel).join(", ")}</span>}
        </div>
        <h1 dir="auto" className="mt-1 text-2xl font-bold tracking-tight text-[#1d1d1f]">{m.title}</h1>
        {m.summary && <p dir="auto" className="mt-2 whitespace-pre-wrap text-[15px] text-[#3a3a3c]"><RichText text={m.summary} /></p>}
        <p className="mt-2 text-[12px] text-[#8e8e93]">
          Updated {fmtDay(m.updatedAt)}
          {m.updatedBy ? ` by ${m.updatedBy}` : ""}
        </p>
      </header>

      {m.requirements.length > 0 && (
        <section className="rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200">
          <h2 className="text-[15px] font-semibold text-amber-950">Before you start - have ready</h2>
          <ul className="mt-2 space-y-1">
            {m.requirements.map((r, i) => (
              <li key={i} dir="auto" className="flex gap-2 text-[14px] text-amber-950">
                <span aria-hidden>☐</span>
                <span>
                  <RichText text={r} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {m.media.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[15px] font-semibold text-[#1d1d1f]">Overview</h2>
          <MediaGrid list={m.media} />
        </section>
      )}

      {roles.length > 0 && (
        <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
          <h2 className="text-[15px] font-semibold text-[#1d1d1f]">Who does what</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {roles.map((r) => (
              <div key={r.key} className="rounded-xl bg-neutral-50 p-3 ring-1 ring-black/[0.04]">
                <div className="text-[13px] font-bold text-[#c4121a]">{r.label}</div>
                <ul className="mt-1 space-y-0.5 text-[13px] text-[#3a3a3c]">
                  {m.steps.map((s, i) =>
                    whoList(s.who).includes(r.key) ? (
                      <li key={s.id}>
                        <a href={`#step-${s.id}`} className="hover:underline">
                          {i + 1}. {s.title || "Step"}
                        </a>
                      </li>
                    ) : null,
                  )}
                </ul>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <span className="text-[12px] font-semibold text-[#6e6e73]">Show:</span>
            {[{ key: "", label: "All steps" }, ...roles].map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => setOnly(r.key)}
                className={`rounded-full px-3 py-1 text-[12px] font-semibold ring-1 ${only === r.key ? "bg-neutral-900 text-white ring-neutral-900" : "bg-white text-neutral-700 ring-neutral-300 hover:bg-neutral-100"}`}
              >
                {r.key ? `${r.label}'s steps` : r.label}
              </button>
            ))}
          </div>
        </section>
      )}

      <ol className="space-y-4">
        {m.steps.map((s, i) => (
          <li key={s.id} id={`step-${s.id}`} className={`scroll-mt-20 break-inside-avoid rounded-2xl bg-white p-4 ring-1 ring-black/[0.06] ${only && !whoList(s.who).includes(only) ? "hidden" : ""}`}>
            <div className="flex gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#c4121a] text-sm font-bold text-white">{i + 1}</span>
              <div className="min-w-0 flex-1 space-y-2">
                {s.title && <h3 dir="auto" className="pt-1 text-[15px] font-semibold text-[#1d1d1f]">{s.title}</h3>}
                {(s.who || !!s.onlyFor?.length) && (
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                    {s.who && <span className="rounded-full bg-[#c4121a]/10 px-2 py-0.5 text-[#c4121a]">👤 {whoLabel(s.who)}</span>}
                    {!!s.onlyFor?.length && <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-600">🔒 Details for {s.onlyFor.map(manualRoleLabel).join(", ")} only</span>}
                  </div>
                )}
                {s.hidden &&
                  (s.othersText ? (
                    <p dir="auto" className="whitespace-pre-wrap rounded-xl bg-sky-50 p-3 text-[14px] leading-relaxed text-sky-950 ring-1 ring-sky-200"><RichText text={s.othersText} /></p>
                  ) : (
                    <p className="text-[13px] italic text-[#8e8e93]">The details of this step are for {s.onlyFor?.map(manualRoleLabel).join(", ")} only.</p>
                  ))}
                {!s.hidden && !!s.onlyFor?.length && s.othersText && (
                  <div className="rounded-xl bg-sky-50 p-3 ring-1 ring-sky-200">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-sky-800">The others see</div>
                    <p dir="auto" className="whitespace-pre-wrap text-[14px] leading-relaxed text-sky-950"><RichText text={s.othersText} /></p>
                  </div>
                )}
                {s.body && <p dir="auto" className="whitespace-pre-wrap text-[14px] leading-relaxed text-[#3a3a3c]"><RichText text={s.body} /></p>}
                <MediaGrid list={s.media} />
                {s.tool === "warranty_start" && <WarrantyStartTool />}
                {!!s.branches?.length && <Choices branches={s.branches} index={i} steps={m.steps} />}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </article>
    </GuideRefsContext.Provider>
  );
}

/** Type the ATA and the invoice date: the corrected warranty start date. */
function WarrantyStartTool() {
  const [ata, setAta] = useState("");
  const [inv, setInv] = useState("");
  const r = ata && inv ? warrantyStartDate(ata, inv) : null;
  const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
  const input = "h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-[14px] outline-none focus:border-[#c4121a]";
  return (
    <div className="space-y-3 rounded-xl bg-emerald-50/60 p-3 ring-1 ring-emerald-200 print:hidden">
      <div className="text-[13px] font-bold text-emerald-900">🧮 Warranty start date calculator</div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block space-y-1 text-[12px] font-semibold text-[#3a3a3c]">
          ATA (arrival date)
          <input type="date" value={ata} onChange={(e) => setAta(e.target.value)} className={input} />
        </label>
        <label className="block space-y-1 text-[12px] font-semibold text-[#3a3a3c]">
          Invoice date (sale)
          <input type="date" value={inv} onChange={(e) => setInv(e.target.value)} className={input} />
        </label>
      </div>
      {r &&
        (inv < ata ? (
          <p className="text-[13px] font-medium text-red-700">The invoice date is before the ATA - check the dates.</p>
        ) : (
          <div className="rounded-lg bg-white p-3 ring-1 ring-emerald-200">
            <div className="text-[12px] text-[#6e6e73]">Warranty start date after correction</div>
            <div className="text-xl font-bold text-emerald-900">
              {day(r.start)} <span className="text-[13px] font-medium text-[#6e6e73]">({r.start})</span>
            </div>
            <p className="mt-1 text-[12px] text-[#3a3a3c]">
              {r.within
                ? `Sold within 12 months of the ATA (before ${day(r.limit)}): the warranty starts on the invoice date.`
                : `Sold more than 12 months after the ATA: the warranty starts 12 months after the ATA (${day(r.limit)}).`}
            </p>
          </div>
        ))}
    </div>
  );
}

/** Where a condition leads: the next step, a chosen step, or the end of the guide. */
function gotoLabel(goto: string, index: number, steps: ManualStep[]): { text: string; target: string | null } {
  if (goto === "end") return { text: "Close - end of the guide", target: null };
  const at = goto ? steps.findIndex((s) => s.id === goto) : index + 1;
  const step = steps[at];
  if (!step) return { text: "Close - end of the guide", target: null };
  return { text: `Go to step ${at + 1}${step.title ? ` - ${step.title}` : ""}`, target: step.id };
}

/** A step's conditions / scenarios: pick the one that fits to see what to do (all of them when printed). */
/** Is the case `id` this case or inside it? */
const holds = (b: ManualBranch, id: string): boolean => b.id === id || (b.branches ?? []).some((x) => holds(x, id));

function Choices({ branches, index, steps }: { branches: ManualBranch[]; index: number; steps: ManualStep[] }) {
  const [pick, setPick] = useState<string | null>(null);
  // A link to a case ("1A") opens it here, or the case that holds it.
  useEffect(() => {
    const open = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const b = branches.find((x) => holds(x, id));
      if (b) setPick(b.id);
    };
    window.addEventListener("manual-open-case", open);
    return () => window.removeEventListener("manual-open-case", open);
  }, [branches]);
  return (
    <div className="space-y-3 rounded-2xl bg-amber-50/60 p-3 ring-1 ring-amber-200">
      <div className="flex items-center gap-2 text-[14px] font-bold text-amber-950 print:hidden">
        <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-500 text-[13px] text-white">?</span>
        {pick ? "Your case - tap another to change" : `Choose the case that fits (${branches.length} options)`}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 print:hidden" role="radiogroup">
        {branches.map((b, k) => {
          const on = pick === b.id;
          return (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setPick(on ? null : b.id)}
              className={`flex items-center gap-3 rounded-xl px-3.5 py-3 text-start transition ${on ? "bg-white shadow-sm ring-2 ring-[#c4121a]" : pick ? "bg-white/60 text-neutral-500 ring-1 ring-neutral-200 hover:bg-white hover:text-neutral-900" : "bg-white ring-1 ring-neutral-300 hover:ring-2 hover:ring-[#c4121a]/50"}`}
            >
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${on ? "bg-[#c4121a] text-white" : "bg-neutral-100 text-neutral-600 ring-1 ring-neutral-300"}`}>{on ? "✓" : String.fromCharCode(65 + k)}</span>
              <span dir="auto" className="text-[14px] leading-snug font-semibold">
                {b.label}
              </span>
            </button>
          );
        })}
      </div>
      {!pick && <p className="text-[12px] font-medium text-amber-900 print:hidden">👆 Tap the one that matches your case to see what to do.</p>}
      {branches.map((b) => {
        const next = gotoLabel(b.goto, index, steps);
        return (
          <div key={b.id} id={`case-${b.id}`} className={`scroll-mt-24 space-y-2 rounded-xl border-s-4 border-[#c4121a] bg-white p-3 ring-1 ring-black/[0.06] ${pick === b.id ? "" : "hidden print:block"}`}>
            <div className="text-[14px] font-bold text-[#c4121a]">{b.label}</div>
            {(b.who || !!b.onlyFor?.length) && (
              <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                {b.who && <span className="rounded-full bg-[#c4121a]/10 px-2 py-0.5 text-[#c4121a]">👤 {whoLabel(b.who)}</span>}
                {!!b.onlyFor?.length && <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-600">🔒 Details for {b.onlyFor.map(manualRoleLabel).join(", ")} only</span>}
              </div>
            )}
            {b.hidden && (
              <p dir="auto" className="whitespace-pre-wrap rounded-xl bg-sky-50 p-3 text-[14px] leading-relaxed text-sky-950 ring-1 ring-sky-200">
                {b.othersText ? <RichText text={b.othersText} /> : `This case is done by ${b.onlyFor?.map(manualRoleLabel).join(", ") || "another team"}.`}
              </p>
            )}
            {b.body && <p dir="auto" className="whitespace-pre-wrap text-[14px] leading-relaxed text-[#3a3a3c]"><RichText text={b.body} /></p>}
            <MediaGrid list={b.media} />
            {b.branches?.length ? (
              <Choices branches={b.branches} index={index} steps={steps} />
            ) : next.target ? (
              <button type="button" onClick={() => jumpTo({ stepId: next.target! })} className="inline-block rounded-lg bg-[#c4121a] px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-[#a50f16]">
                → {next.text}
              </button>
            ) : (
              <div className="text-[13px] font-semibold text-[#6e6e73]">■ {next.text}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Upload files straight to storage (one-time links from the server); adds them to the list as they finish. */
function Uploader({ onAdd, onUploaded }: { onAdd: (m: ManualMedia) => void; onUploaded: (id: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<string | null>(null);
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    for (const [n, f] of [...files].entries()) {
      if (f.size > MAX_MB * 1024 * 1024) {
        setState(`${f.name} is over ${MAX_MB} MB - shorten or compress it.`);
        continue;
      }
      const label = `Uploading ${files.length > 1 ? `${n + 1} of ${files.length}: ` : ""}${f.name}`;
      setState(`${label}…`);
      const mime = isHtml(f) ? "text/html" : f.type;
      const r = await manualUploadSession(f.name, mime, f.size);
      if (r.error || !r.url) {
        setState(r.error ?? "Could not upload.");
        return;
      }
      try {
        const id = await uploadToSession(r.url, f, (sent) => setState(`${label} - ${fmtBytes(sent)} of ${fmtBytes(f.size)}`));
        onUploaded(id);
        onAdd({ id, kind: kindOf(f), name: f.name, mime: mime || "application/octet-stream", url: URL.createObjectURL(f) });
      } catch (e) {
        setState(e instanceof Error ? e.message : `Could not upload ${f.name}.`);
        return;
      }
    }
    setState(null);
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept="image/*,video/*,.pdf,.xlsx,.xls,.docx,.doc,.html,.htm,text/html"
        onChange={(e) => {
          void upload(e.target.files);
          e.target.value = "";
        }}
      />
      <button type="button" onClick={() => input.current?.click()} disabled={!!state && state.startsWith("Uploading")} className="rounded-lg border border-dashed border-neutral-400 bg-white px-3 py-1.5 text-[12px] font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">
        + Photo / video / file / HTML
      </button>
      {state && <span className="text-[12px] text-[#6e6e73]">{state}</span>}
    </div>
  );
}

function MediaEdit({ list, onChange, onUploaded }: { list: ManualMedia[]; onChange: (l: ManualMedia[]) => void; onUploaded: (id: string) => void }) {
  return (
    <div className="space-y-2">
      {list.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {list.map((m, k) => (
            <div key={m.id} className="relative">
              {m.kind === "image" && m.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.url} alt={m.name} className="h-20 w-28 rounded-lg object-cover ring-1 ring-black/10" />
              ) : m.kind === "video" && m.url ? (
                <video src={m.url} muted preload="metadata" className="h-20 w-28 rounded-lg bg-black object-cover" />
              ) : (
                <div className="flex h-20 w-28 items-center justify-center rounded-lg bg-neutral-100 p-1 text-center text-[11px] text-neutral-600 ring-1 ring-black/10">
                  {m.kind === "video" ? "🎬 " : m.kind === "html" ? "🌐 " : "📄 "}
                  {m.name}
                </div>
              )}
              {list.length > 1 && (
                <div className="mt-1 flex justify-center gap-1">
                  <button type="button" onClick={() => onChange(moved(list, k, -1))} disabled={k === 0} className="rounded px-1.5 text-[12px] text-neutral-600 hover:bg-neutral-100 disabled:opacity-30" aria-label={`Move ${m.name} earlier`} title="Move earlier">
                    ←
                  </button>
                  <button type="button" onClick={() => onChange(moved(list, k, 1))} disabled={k === list.length - 1} className="rounded px-1.5 text-[12px] text-neutral-600 hover:bg-neutral-100 disabled:opacity-30" aria-label={`Move ${m.name} later`} title="Move later">
                    →
                  </button>
                </div>
              )}
              <MediaAccess m={m} onChange={(onlyFor) => onChange(list.map((x) => (x.id === m.id ? { ...x, onlyFor } : x)))} />
              <button type="button" onClick={() => onChange(list.filter((x) => x.id !== m.id))} className="absolute -right-1.5 -top-1.5 h-5 w-5 rounded-full bg-red-600 text-[11px] font-bold text-white" aria-label={`Remove ${m.name}`}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      <Uploader onAdd={(m) => onChange([...list, m])} onUploaded={onUploaded} />
    </div>
  );
}

/** Who sees one file: everyone who sees its step / case, or only the roles picked. */
function MediaAccess({ m, onChange }: { m: ManualMedia; onChange: (onlyFor: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const only = m.onlyFor ?? [];
  return (
    <div className="mt-1 w-28">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title={only.length ? `Only ${only.map(manualRoleLabel).join(", ")}` : "Everyone who sees this step"}
        className={`w-full truncate rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ${only.length ? "bg-[#c4121a] text-white ring-[#c4121a]" : "bg-white text-neutral-600 ring-neutral-300 hover:bg-neutral-50"}`}
      >
        {only.length ? `🔒 ${only.length === 1 ? manualRoleLabel(only[0]) : `${only.length} roles`}` : "👁 Everyone"}
      </button>
      {open && (
        <div className="absolute z-20 mt-1 w-60 space-y-1.5 rounded-xl bg-white p-2 text-[11px] shadow-lg ring-1 ring-black/10">
          <div className="font-semibold text-[#3a3a3c]">Who sees this file?</div>
          <div className="flex flex-wrap gap-1">
            <button type="button" onClick={() => onChange([])} className={`rounded-full px-2 py-0.5 font-semibold ring-1 ${!only.length ? "bg-neutral-900 text-white ring-neutral-900" : "bg-white text-neutral-700 ring-neutral-300"}`}>
              Everyone
            </button>
            {MANUAL_ROLES.map((r) => {
              const on = only.includes(r.key);
              return (
                <button key={r.key} type="button" onClick={() => onChange(on ? only.filter((k) => k !== r.key) : [...only, r.key])} className={`rounded-full px-2 py-0.5 font-semibold ring-1 ${on ? "bg-[#c4121a] text-white ring-[#c4121a]" : "bg-white text-neutral-700 ring-neutral-300"}`}>
                  {r.label}
                </button>
              );
            })}
          </div>
          <p className="text-neutral-500">The others don&apos;t see the file and can&apos;t open it.</p>
          <button type="button" onClick={() => setOpen(false)} className="rounded-md bg-neutral-900 px-2 py-0.5 font-semibold text-white">
            Done
          </button>
        </div>
      )}
    </div>
  );
}

const MAX_DEPTH = 4; // as the server (MANUAL_BRANCH_DEPTH)
const branchFiles = (list: ManualBranch[] | undefined): ManualMedia[] => (list ?? []).flatMap((b) => [...b.media, ...branchFiles(b.branches)]);

/** A step's conditions (Yes / No) or scenarios: each with its text, files and the step it leads to. */
/** "Done by": one or more roles (kept as "a,b"); the button opens the list to tick. */
function WhoPicker({ who, onChange }: { who: string; onChange: (who: string) => void }) {
  const [open, setOpen] = useState(false);
  const list = whoList(who);
  return (
    <span className="relative inline-block">
      <button type="button" onClick={() => setOpen((o) => !o)} className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ring-1 ${list.length ? "bg-[#c4121a]/10 text-[#c4121a] ring-[#c4121a]/30" : "bg-white text-neutral-600 ring-neutral-300"}`}>
        {list.length ? `👤 ${whoLabel(who)}` : "Anyone / not set"} ▾
      </button>
      {open && (
        <span className="absolute z-20 mt-1 block w-64 space-y-1.5 rounded-xl bg-white p-2 text-[11px] font-normal shadow-lg ring-1 ring-black/10">
          <span className="block font-semibold text-[#3a3a3c]">Done by (tick one or more)</span>
          <span className="flex flex-wrap gap-1">
            {MANUAL_ROLES.map((r) => {
              const on = list.includes(r.key);
              return (
                <button key={r.key} type="button" onClick={() => onChange((on ? list.filter((k) => k !== r.key) : [...list, r.key]).join(","))} className={`rounded-full px-2 py-0.5 font-semibold ring-1 ${on ? "bg-[#c4121a] text-white ring-[#c4121a]" : "bg-white text-neutral-700 ring-neutral-300"}`}>
                  {on ? "✓ " : ""}
                  {r.label}
                </button>
              );
            })}
          </span>
          <span className="flex gap-1">
            <button type="button" onClick={() => onChange("")} className="rounded-md px-2 py-0.5 font-semibold text-neutral-600 ring-1 ring-neutral-300">
              Clear
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-md bg-neutral-900 px-2 py-0.5 font-semibold text-white">
              Done
            </button>
          </span>
        </span>
      )}
    </span>
  );
}

/** Who does a case and who sees its details (as for a step); the others see its name and the text written for them. */
function RoleFields({ who, onlyFor, othersText, field, onChange }: { who: string; onlyFor: string[]; othersText: string; field: string; onChange: (p: { who?: string; onlyFor?: string[]; othersText?: string }) => void }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <label className="flex items-center gap-1.5 font-semibold text-[#3a3a3c]">
          Done by
          <WhoPicker who={who} onChange={(v) => onChange({ who: v })} />
        </label>
        <span className="ms-1 font-semibold text-[#3a3a3c]">Visible to:</span>
        <button type="button" onClick={() => onChange({ onlyFor: [] })} className={`rounded-full px-2 py-0.5 font-semibold ring-1 ${!onlyFor.length ? "bg-neutral-900 text-white ring-neutral-900" : "bg-white text-neutral-700 ring-neutral-300"}`}>
          Everyone
        </button>
        {MANUAL_ROLES.map((r) => {
          const on = onlyFor.includes(r.key);
          return (
            <button key={r.key} type="button" onClick={() => onChange({ onlyFor: on ? onlyFor.filter((k) => k !== r.key) : [...onlyFor, r.key] })} className={`rounded-full px-2 py-0.5 font-semibold ring-1 ${on ? "bg-[#c4121a] text-white ring-[#c4121a]" : "bg-white text-neutral-700 ring-neutral-300"}`}>
              {r.label}
            </button>
          );
        })}
      </div>
      {onlyFor.length > 0 && (
        <div className="space-y-1 rounded-lg bg-sky-50 p-2 ring-1 ring-sky-200">
          <textarea data-rich-box dir="auto" rows={2} value={othersText} onChange={(e) => onChange({ othersText: e.target.value })} placeholder="What the others see in this case instead (optional)" className={field} />
          <span data-rich className="flex items-center gap-2 text-[11px] text-sky-900">
            <BoldButton value={othersText} onChange={(v) => onChange({ othersText: v })} />
            They see the case&apos;s name and this text - not its details, files or inner cases.
          </span>
        </div>
      )}
    </div>
  );
}

function BranchEdit({
  list,
  depth,
  index,
  steps,
  field,
  onChange,
  onUploaded,
}: {
  list: ManualBranch[];
  depth: number;
  index: number;
  steps: ManualStep[];
  field: string;
  onChange: (b: ManualBranch[]) => void;
  onUploaded: (id: string) => void;
}) {
  const add = (labels: string[]) => onChange([...list, ...labels.map((label) => ({ id: newId(), label, body: "", media: [], goto: "" }))]);
  const setB = (j: number, patch: Partial<ManualBranch>) => onChange(list.map((b, k) => (k === j ? { ...b, ...patch } : b)));
  return (
    <div className="space-y-2">
      {list.length > 0 && (
        <div className="space-y-2 rounded-xl bg-neutral-50 p-3 ring-1 ring-black/[0.05]">
          <div className="text-[12px] font-semibold text-[#6e6e73]">
            {depth === 1 ? "Conditions / scenarios - the reader picks the one that fits (write the question in the step above)." : "Inside this case - the reader picks the one that fits (write the question in the case's text above)."}
          </div>
          {list.map((b, j) => (
            <div key={b.id} className="space-y-2 rounded-lg bg-white p-3 ring-1 ring-black/[0.06]">
              <div className="flex items-center gap-2">
                <input dir="auto" value={b.label} onChange={(e) => setB(j, { label: e.target.value })} placeholder="e.g. Yes / No / Scenario A" className={`${field} max-w-xs font-semibold`} />
                {!b.branches?.length && (
                <select value={b.goto} onChange={(e) => setB(j, { goto: e.target.value })} className={`${field} max-w-xs`} aria-label="Then">
                  <option value="">Then: continue with the next step</option>
                  {steps.map((s, k) =>
                    k === index ? null : (
                      <option key={s.id} value={s.id}>
                        Then: go to step {k + 1}
                        {s.title ? ` - ${s.title.slice(0, 40)}` : ""}
                      </option>
                    ),
                  )}
                  <option value="end">Then: close (end of the guide)</option>
                </select>
                )}
                <span className="ms-auto flex shrink-0 items-center">
                  <MoveButtons i={j} count={list.length} onMove={(d) => onChange(moved(list, j, d))} label={b.label || "case"} />
                </span>
                <button type="button" onClick={() => onChange(list.filter((_, k) => k !== j))} className="rounded-lg px-2 text-red-600 hover:bg-red-50" aria-label={`Remove ${b.label}`}>
                  ×
                </button>
              </div>
              <RoleFields who={b.who ?? ""} onlyFor={b.onlyFor ?? []} othersText={b.othersText ?? ""} field={field} onChange={(patch) => setB(j, patch)} />
              <textarea data-rich-box dir="auto" rows={2} value={b.body} onChange={(e) => setB(j, { body: e.target.value })} placeholder="What to do in this case" className={field} />
              <LinkPicker value={b.body} onChange={(body) => setB(j, { body })} onPick={(t) => setB(j, { body: `${b.body}${b.body && !b.body.endsWith(" ") ? " " : ""}${t}` })} />
              <MediaEdit list={b.media} onChange={(media) => setB(j, { media })} onUploaded={onUploaded} />
              {depth < MAX_DEPTH && (
                <div className="border-s-2 border-neutral-200 ps-3">
                  <BranchEdit list={b.branches ?? []} depth={depth + 1} index={index} steps={steps} field={field} onChange={(branches) => setB(j, { branches })} onUploaded={onUploaded} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {!list.length && (
          <button type="button" onClick={() => add(["Yes", "No"])} className="rounded-lg border border-dashed border-neutral-400 bg-white px-3 py-1.5 text-[12px] font-semibold text-neutral-700 hover:bg-neutral-50">
            + Condition (Yes / No)
          </button>
        )}
        <button type="button" onClick={() => add([`Scenario ${list.length + 1}`])} className="rounded-lg border border-dashed border-neutral-400 bg-white px-3 py-1.5 text-[12px] font-semibold text-neutral-700 hover:bg-neutral-50">
          + {list.length ? "Another case" : depth === 1 ? "Scenarios" : "Scenarios in this case"}
        </button>
      </div>
    </div>
  );
}

function Editor({ initial, categories, onClose }: { initial: ManualInput; categories: string[]; onClose: (savedId?: string) => void }) {
  const [m, setM] = useState<ManualInput>(initial);
  const [otherCat, setOtherCat] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Files uploaded in this editor: the ones not in the guide when leaving are deleted.
  const uploaded = useRef<string[]>([]);
  const set = (patch: Partial<ManualInput>) => setM((c) => ({ ...c, ...patch }));
  const setStep = (i: number, patch: Partial<ManualInput["steps"][number]>) => set({ steps: m.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const move = (i: number, d: -1 | 1) => set({ steps: moved(m.steps, i, d) });
  const usedPaths = (x: ManualInput) => new Set([...x.media, ...x.steps.flatMap((s) => [...s.media, ...branchFiles(s.branches)])].map((f) => f.id));
  const leftOver = (x: ManualInput) => uploaded.current.filter((p) => !usedPaths(x).has(p));

  async function save() {
    setBusy(true);
    setError(null);
    const strip = (l: ManualMedia[]) => l.map((x) => ({ id: x.id, kind: x.kind, name: x.name, mime: x.mime, ...(x.onlyFor?.length ? { onlyFor: x.onlyFor } : {}) }));
    const stripBranches = (l: ManualBranch[] | undefined): ManualBranch[] => (l ?? []).map((b) => ({ ...b, media: strip(b.media), branches: stripBranches(b.branches) }));
    const r = await saveManual({
      ...m,
      requirements: m.requirements.filter((x) => x.trim()),
      media: strip(m.media),
      steps: m.steps.map((s) => ({ ...s, media: strip(s.media), branches: stripBranches(s.branches) })),
    });
    setBusy(false);
    if (r.error) return setError(r.error);
    const extra = leftOver(m);
    if (extra.length) void discardManualFiles(extra);
    onClose(r.id);
  }
  async function cancel() {
    if (uploaded.current.length) void discardManualFiles(uploaded.current);
    onClose(initial.id);
  }
  async function remove() {
    if (!initial.id || !confirm(`Delete "${initial.title}" with its photos and videos? This cannot be undone.`)) return;
    setBusy(true);
    const r = await deleteManual(initial.id);
    setBusy(false);
    if (r.error) return setError(r.error);
    if (uploaded.current.length) void discardManualFiles(uploaded.current);
    onClose();
  }
  const field = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-[14px]";
  const onUploaded = (p: string) => uploaded.current.push(p);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-[#1d1d1f]">{initial.id ? "Edit guide" : "New guide"}</h1>
        <button type="button" onClick={() => void cancel()} className="text-sm font-semibold text-[#6e6e73] hover:text-[#1d1d1f]">
          Cancel
        </button>
      </div>

      <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
        <label className="block space-y-1">
          <span className="text-[13px] font-semibold text-[#1d1d1f]">Subject</span>
          <input dir="auto" value={m.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. How to submit a warranty claim" className={field} />
        </label>
        <label className="block space-y-1">
          <span className="text-[13px] font-semibold text-[#1d1d1f]">Category</span>
          {/* Every category to pick from; "Other…" types a new one (it is in the list from then on). */}
          <select
            value={otherCat ? "__other" : m.category}
            onChange={(e) => {
              const other = e.target.value === "__other";
              setOtherCat(other);
              set({ category: other ? "" : e.target.value });
            }}
            className={field}
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
            <option value="__other">Other… (type a new category)</option>
          </select>
          {otherCat && <input dir="auto" autoFocus value={m.category} onChange={(e) => set({ category: e.target.value })} placeholder="New category" className={field} />}
        </label>
        <label className="block space-y-1">
          <span className="text-[13px] font-semibold text-[#1d1d1f]">When / why (short)</span>
          <textarea data-rich-box dir="auto" rows={3} value={m.summary} onChange={(e) => set({ summary: e.target.value })} placeholder="e.g. Every warranty repair is claimed within 30 days of the repair date." className={field} />
          <span data-rich className="flex items-center gap-2 text-[11px] text-[#6e6e73]">
            <BoldButton value={m.summary} onChange={(summary) => set({ summary })} />
            select words and click B, or write <code className="rounded bg-neutral-100 px-1">**words**</code>
          </span>
        </label>
      </section>

      <section className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
        <h2 className="text-[15px] font-semibold text-[#1d1d1f]">Requirements - what to have ready</h2>
        {m.requirements.map((r, i) => (
          <div key={i} className="flex gap-2">
            <input dir="auto" value={r} onChange={(e) => set({ requirements: m.requirements.map((x, j) => (j === i ? e.target.value : x)) })} placeholder="e.g. The VIN and the mileage photo" className={field} />
            <MoveButtons i={i} count={m.requirements.length} onMove={(d) => set({ requirements: moved(m.requirements, i, d) })} label="requirement" />
            <button type="button" onClick={() => set({ requirements: m.requirements.filter((_, j) => j !== i) })} className="rounded-lg px-2 text-red-600 hover:bg-red-50" aria-label="Remove">
              ×
            </button>
          </div>
        ))}
        <button type="button" onClick={() => set({ requirements: [...m.requirements, ""] })} className="text-[13px] font-semibold text-[#c4121a]">
          + Add requirement
        </button>
      </section>

      <section className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
        <h2 className="text-[15px] font-semibold text-[#1d1d1f]">Photos, videos or files for the whole guide</h2>
        <p className="text-[12px] text-[#6e6e73]">E.g. a full screen recording of the process, a form to fill. Kept in Google Drive (Warranty Documents / Warranty Manual). Up to {MAX_MB} MB a file.</p>
        <MediaEdit list={m.media} onChange={(media) => set({ media })} onUploaded={onUploaded} />
      </section>

      <section className="space-y-3">
        <h2 className="text-[15px] font-semibold text-[#1d1d1f]">Steps</h2>
        {m.steps.map((s, i) => (
          <div key={s.id} className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#c4121a] text-[13px] font-bold text-white">{i + 1}</span>
              <input dir="auto" value={s.title} onChange={(e) => setStep(i, { title: e.target.value })} placeholder="Step title, e.g. Open the claim in AMS" className={field} />
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded-lg px-2 text-neutral-600 hover:bg-neutral-100 disabled:opacity-30" aria-label="Move up">
                ↑
              </button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === m.steps.length - 1} className="rounded-lg px-2 text-neutral-600 hover:bg-neutral-100 disabled:opacity-30" aria-label="Move down">
                ↓
              </button>
              <button type="button" onClick={() => set({ steps: m.steps.filter((_, j) => j !== i) })} className="rounded-lg px-2 text-red-600 hover:bg-red-50" aria-label="Remove step">
                ×
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <label className="flex items-center gap-1.5 font-semibold text-[#3a3a3c]">
                Done by
                <WhoPicker who={s.who ?? ""} onChange={(v) => setStep(i, { who: v })} />
              </label>
              <label className="flex items-center gap-1.5 font-semibold text-[#3a3a3c]">
                Calculator
                <select value={s.tool ?? ""} onChange={(e) => setStep(i, { tool: e.target.value })} className="rounded-lg border border-neutral-300 bg-white px-2 py-1 text-[12px]">
                  <option value="">None</option>
                  {MANUAL_TOOLS.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <span className="ms-2 font-semibold text-[#3a3a3c]">Details visible to:</span>
              <button
                type="button"
                onClick={() => setStep(i, { onlyFor: [] })}
                className={`rounded-full px-2.5 py-0.5 font-semibold ring-1 ${!s.onlyFor?.length ? "bg-neutral-900 text-white ring-neutral-900" : "bg-white text-neutral-700 ring-neutral-300"}`}
              >
                Everyone
              </button>
              {MANUAL_ROLES.map((r) => {
                const on = !!s.onlyFor?.includes(r.key);
                return (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => setStep(i, { onlyFor: on ? (s.onlyFor ?? []).filter((k) => k !== r.key) : [...(s.onlyFor ?? []), r.key] })}
                    className={`rounded-full px-2.5 py-0.5 font-semibold ring-1 ${on ? "bg-[#c4121a] text-white ring-[#c4121a]" : "bg-white text-neutral-700 ring-neutral-300"}`}
                  >
                    {r.label}
                  </button>
                );
              })}
            </div>
            {!!s.onlyFor?.length && (
              <div className="space-y-1 rounded-xl bg-sky-50 p-3 ring-1 ring-sky-200">
                <label className="block text-[12px] font-semibold text-sky-950" htmlFor={`others-${s.id}`}>
                  What the others see in this step instead
                </label>
                <textarea
                  data-rich-box
                  id={`others-${s.id}`}
                  dir="auto"
                  rows={2}
                  value={s.othersText ?? ""}
                  onChange={(e) => setStep(i, { othersText: e.target.value })}
                  placeholder="e.g. Send the registration card, invoice and VIN by email to the warranty team."
                  className={field}
                />
                <span data-rich className="flex items-center gap-2 text-[11px] text-sky-900">
                  <BoldButton value={s.othersText ?? ""} onChange={(othersText) => setStep(i, { othersText })} />
                  bold: select words and click B
                </span>
                <p className="text-[11px] text-sky-900">They see the step&apos;s title, who does it and this text - not the details, files or cases. The people who write the manual see everything.</p>
              </div>
            )}
            <textarea data-rich-box dir="auto" rows={3} value={s.body} onChange={(e) => setStep(i, { body: e.target.value })} placeholder="What to do in this step" className={field} />
            <LinkPicker value={s.body} onChange={(body) => setStep(i, { body })} onPick={(t) => setStep(i, { body: `${s.body}${s.body && !s.body.endsWith(" ") ? " " : ""}${t}` })} />
            <MediaEdit list={s.media} onChange={(media) => setStep(i, { media })} onUploaded={onUploaded} />
            <BranchEdit list={s.branches ?? []} depth={1} index={i} steps={m.steps} field={field} onChange={(branches) => setStep(i, { branches })} onUploaded={onUploaded} />
          </div>
        ))}
        <button type="button" onClick={() => set({ steps: [...m.steps, { id: newId(), title: "", body: "", media: [] }] })} className="rounded-xl border border-dashed border-neutral-400 px-4 py-2 text-[13px] font-semibold text-neutral-700 hover:bg-white">
          + Add step
        </button>
      </section>

      <section className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
        <div className="text-[14px] font-semibold text-[#1d1d1f]">Who sees this guide</div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => set({ onlyFor: [] })} className={`rounded-full px-3 py-1 text-[12px] font-semibold ring-1 ${!(m.onlyFor ?? []).length ? "bg-neutral-900 text-white ring-neutral-900" : "bg-white text-neutral-700 ring-neutral-300 hover:bg-neutral-50"}`}>
            Everyone the manual is open to
          </button>
          {MANUAL_ROLES.map((r) => {
            const only = m.onlyFor ?? [];
            const on = only.includes(r.key);
            return (
              <button key={r.key} type="button" onClick={() => set({ onlyFor: on ? only.filter((k) => k !== r.key) : [...only, r.key] })} className={`rounded-full px-3 py-1 text-[12px] font-semibold ring-1 ${on ? "bg-[#c4121a] text-white ring-[#c4121a]" : "bg-white text-neutral-700 ring-neutral-300 hover:bg-neutral-50"}`}>
                {on ? "✓ " : ""}
                {r.label}
              </button>
            );
          })}
        </div>
        <p className="text-[12px] text-[#6e6e73]">
          {(m.onlyFor ?? []).length ? "Only the roles picked see this guide in the list and can open it (the warranty officers always see every guide)." : "Everyone who has the Warranty Manual (Page access) sees this guide."}
        </p>
      </section>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-2xl bg-white/95 p-3 ring-1 ring-black/[0.08] backdrop-blur">
        <label className="flex items-center gap-2 text-[13px] font-medium">
          <input type="checkbox" checked={m.published} onChange={(e) => set({ published: e.target.checked })} />
          Published (unticked: a draft only the people who write the manual see)
        </label>
        <div className="ms-auto flex items-center gap-2">
          {error && <span className="text-[13px] font-semibold text-red-700">{error}</span>}
          {initial.id && (
            <button type="button" disabled={busy} onClick={() => void remove()} className="rounded-xl px-3 py-2 text-[13px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
              Delete
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => void save()} className="rounded-xl bg-brand px-5 py-2 text-sm font-bold text-white disabled:opacity-50">
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
