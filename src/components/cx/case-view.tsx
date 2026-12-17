"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { closeCxCase, noteCxCase, prepareCxUpload, registerCxFile, removeCxFile, returnCxCase, submitCxCase } from "@/app/actions/cx";
import { CX_STATUS_LABEL, assigneeOf, cxDocLabel, fmtWhen } from "@/lib/cx/constants";
import type { CxCaseFull, CxFile } from "@/lib/cx/server";
import { TechClaimFileGallery } from "@/components/tech-claims/file-gallery";
import { fmtBytes, uploadToSession } from "@/components/tech-claims/upload";
import { startDownload } from "@/lib/downloads/manager";
import { DueBadge } from "./due-badge";
import { AuditDocumentsPanel, type AuditDoc } from "@/components/audit-documents-panel";

const BASE = "/api/cx/file";
const EVENT_LABEL: Record<string, string> = {
  created: "Opened and sent to the advisor",
  submitted: "Answered by the advisor",
  returned: "Returned to the advisor",
  reopened: "Reopened and returned to the advisor",
  closed: "Closed",
  note: "Note",
};

type Upload = {
  key: string;
  name: string;
  sent: number;
  size: number;
  error?: string;
};

/** One complaint case: for the complaints team (review, download, close / return) or the advisor (attach and submit). */
export function CxCaseView({ c, mode, me }: { c: CxCaseFull; mode: "team" | "advisor"; me: string }) {
  const router = useRouter();
  const [files, setFiles] = useState<CxFile[]>(c.files);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [reply, setReply] = useState(c.advisor_note ?? "");
  const [note, setNote] = useState("");
  // Documents the team marks for correction: "wip|doc" -> why.
  const [marks, setMarks] = useState<Record<string, string>>({});
  const markCount = Object.keys(marks).length;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  // The advisor works on his own WIPs until he submits them.
  const canEdit = (r: { advisorId?: string; submittedAt?: string }) => mode === "advisor" && c.status === "with_advisor" && assigneeOf(c, r) === me && !r.submittedAt;
  const editable = c.requests.some(canEdit);

  // Requested documents first, then any other document the advisor added.
  const wips = c.requests.map((r) => ({
    ...r,
    docs: [...r.docs, ...[...new Set(files.filter((f) => f.wip === r.wip && !r.docs.includes(f.doc_key)).map((f) => f.doc_key))]],
  }));

  async function upload(wip: string, doc: string, list: FileList | null) {
    if (!list?.length) return;
    setError(null);
    for (const file of [...list]) {
      const key = `u${++seq.current}`;
      setUploads((u) => [
        ...u,
        {
          key,
          name: `WIP ${wip} - ${cxDocLabel(doc)}`,
          sent: 0,
          size: file.size,
        },
      ]);
      const fail = (msg: string) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, error: msg } : x)));
      try {
        const p = await prepareCxUpload(c.id, wip, doc, {
          name: file.name,
          type: file.type,
          size: file.size,
        });
        if (!p.session) {
          fail(p.error ?? "Could not start the upload.");
          continue;
        }
        const driveId = await uploadToSession(p.session, file, (sent) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, sent } : x))));
        const r = await registerCxFile(c.id, wip, doc, driveId);
        if (!r.file) {
          fail(r.error ?? "Could not save the file.");
          continue;
        }
        const added = r.file;
        setFiles((fs) => [
          ...fs,
          {
            ...added,
            case_id: c.id,
            wip,
            doc_key: doc,
            drive_file_id: driveId,
            uploaded_by_name: null,
          },
        ]);
        setUploads((u) => u.filter((x) => x.key !== key));
      } catch (e) {
        fail(e instanceof Error ? e.message : "The upload failed.");
      }
    }
  }

  async function remove(f: CxFile) {
    if (!confirm(`Remove "${f.name}"?`)) return;
    const r = await removeCxFile(f.id);
    if (r.error) return setError(r.error);
    setFiles((fs) => fs.filter((x) => x.id !== f.id));
  }

  async function run(what: string, fn: () => Promise<{ error?: string }>, after?: () => void) {
    setBusy(what);
    setError(null);
    const r = await fn();
    setBusy(null);
    if (r.error) return setError(r.error);
    after?.();
    router.refresh();
  }

  const downloadAll = () =>
    startDownload(
      `Complaint ${c.case_no}`,
      `Complaint ${c.case_no}`,
      files.map((f) => ({ url: `${BASE}/${f.id}?download=1`, name: f.name })),
    );

  // The complaints team sees the documents as the officer does in the self audit: large, on the right, in order.
  const panelDocs: AuditDoc[] = wips.flatMap((w) =>
    w.docs.flatMap((d): AuditDoc[] => {
      const list = files.filter((f) => f.wip === w.wip && f.doc_key === d);
      const label = `WIP ${w.wip} · ${cxDocLabel(d)}`;
      if (!list.length) return [{ id: `${w.wip}-${d}`, label, status: "missing" as const }];
      return list.map((f, i) => ({
        id: f.id,
        label: list.length > 1 ? `${label} ${i + 1}` : label,
        sub: `${fmtWhen(f.created_at)}${w.fix?.[d] ? (new Date(f.created_at) > new Date(w.fix[d].at) ? " · corrected" : " · sent back for correction") : ""}`,
        status: "ok" as const,
        url: `${BASE}/${f.id}`,
        kind: f.mime_type.startsWith("image/") ? ("image" as const) : f.mime_type === "application/pdf" ? ("pdf" as const) : f.mime_type.startsWith("video/") ? ("video" as const) : ("other" as const),
      }));
    }),
  );

  const body = (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl bg-white p-5 ring-1 ring-black/[0.06]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Customer complaint</div>
            <h1 className="text-2xl font-bold tracking-tight text-neutral-900">
              {c.case_no}
              {c.ticket_no && <span className="ms-2 text-base font-normal text-neutral-500">#{c.ticket_no}</span>}
            </h1>
            <div className={`mt-1 text-sm font-semibold ${c.status === "submitted" ? "text-[#c4121a]" : "text-neutral-600"}`}>{CX_STATUS_LABEL[c.status]}</div>
          </div>
          <div className="text-end">
            <DueBadge dueAt={c.due_at} doneAt={c.closed_at} big />
            <div className="mt-1 text-xs text-neutral-500">Answer by {fmtWhen(c.due_at)}</div>
          </div>
        </div>
        {c.title && (
          <div dir="auto" className="font-semibold text-neutral-800">
            {c.title}
          </div>
        )}
        <div dir="auto" className="whitespace-pre-wrap rounded-xl bg-neutral-50 p-3 text-[15px] leading-relaxed text-neutral-800 ring-1 ring-black/[0.04]">
          {c.description}
        </div>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <Item k="VIN" v={c.vin} mono />
          <Item k="Plate" v={c.plate} />
          <Item k="Model" v={[c.model, c.model_year].filter(Boolean).join(" · ")} />
          <Item k="Branch" v={c.branchName ?? c.branch_text} />
          <Item k="Service advisor" v={c.advisorName ?? c.advisor_text} />
          <Item k="Validity" v={c.validity} />
          <Item k="Opened by" v={`${c.created_by_name ?? "-"} · ${fmtWhen(c.created_at)}`} />
        </dl>
        {c.team_note && (
          <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200">
            <div className="mb-1 text-xs font-bold uppercase tracking-wide">From the complaints team</div>
            <div dir="auto" className="whitespace-pre-wrap">
              {c.team_note}
            </div>
          </div>
        )}
      </section>

      {mode === "advisor" && c.status === "with_advisor" && c.returned_count > 0 && (
        <div className="rounded-xl bg-red-50 p-3 text-sm text-red-900 ring-1 ring-red-200">
          <div className="font-bold">Returned to you - see why in the history below, fix it and submit again.</div>
        </div>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-neutral-900">Documents</h2>
          {files.length > 0 && (
            <button type="button" onClick={downloadAll} className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold ring-1 ring-neutral-300 hover:bg-neutral-50">
              ⬇ Download all ({files.length})
            </button>
          )}
        </div>
        {wips.map((w) => {
          const mine = canEdit(w);
          const who = assigneeOf(c, w);
          return (
            <div key={w.wip} className={`space-y-3 rounded-2xl bg-white p-4 ring-1 ${mine ? "ring-[#c4121a]/40" : "ring-black/[0.06]"}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-base font-bold text-neutral-900">WIP {w.wip}</div>
                <div className="text-xs text-neutral-500">
                  {who ? (who === me ? "Your WIP" : (c.names[who] ?? "-")) : "-"}
                  {w.submittedAt ? (
                    <span className="ms-2 font-semibold text-emerald-700">✓ Submitted {fmtWhen(w.submittedAt)}</span>
                  ) : (
                    <span className="ms-2 font-semibold text-amber-700">Waiting</span>
                  )}
                </div>
              </div>
              {w.reply && mode === "team" && (
                <div dir="auto" className="whitespace-pre-wrap rounded-lg bg-neutral-50 px-3 py-2 text-sm text-neutral-700">
                  {w.reply}
                </div>
              )}
              {w.note && (
                <div dir="auto" className="text-sm text-neutral-600">
                  {w.note}
                </div>
              )}
              {w.docs.map((d) => {
                const list = files.filter((f) => f.wip === w.wip && f.doc_key === d);
                const fix = w.fix?.[d];
                const markKey = `${w.wip}|${d}`;
                const marked = markKey in marks;
                return (
                  <div key={d} className={`space-y-2 rounded-xl p-3 ring-1 ${fix || marked ? "bg-red-50/60 ring-red-200" : "bg-neutral-50 ring-black/[0.04]"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-neutral-800">
                        {list.length ? "✓ " : ""}
                        {cxDocLabel(d)}
                        <span className="ms-2 text-xs font-normal text-neutral-500">{list.length ? `${list.length} file${list.length === 1 ? "" : "s"}` : "nothing yet"}</span>
                      </div>
                      {mine && <AddButtons onFiles={(fl) => upload(w.wip, d, fl)} />}
                      {mode === "team" && (
                        <button
                          type="button"
                          onClick={() =>
                            setMarks((m) => {
                              const next = { ...m };
                              if (marked) delete next[markKey];
                              else next[markKey] = "";
                              return next;
                            })
                          }
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ring-1 ${marked ? "bg-red-600 text-white ring-red-600" : "bg-white text-red-700 ring-red-200 hover:bg-red-50"}`}
                        >
                          {marked ? "✓ Marked for correction" : "Needs correction"}
                        </button>
                      )}
                    </div>
                    {fix && (
                      <div className="rounded-lg bg-white px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
                        <b>{mode === "advisor" ? "Correct this document:" : "Sent back for correction:"}</b> <span dir="auto">{fix.reason}</span>
                        <span className="ms-1 text-xs text-red-600/80">({fmtWhen(fix.at)})</span>
                      </div>
                    )}
                    {marked && (
                      <input
                        autoFocus
                        dir="auto"
                        value={marks[markKey]}
                        onChange={(e) => setMarks((m) => ({ ...m, [markKey]: e.target.value }))}
                        placeholder="What is wrong / what to correct"
                        className="w-full rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm"
                      />
                    )}
                    {list.length > 0 && mode === "advisor" && (
                      <TechClaimFileGallery
                        files={list.map((f) => ({
                          id: f.id,
                          name: f.name,
                          mimeType: f.mime_type,
                          size: f.size_bytes,
                        }))}
                        base={BASE}
                      />
                    )}
                    {list.length > 0 && (
                      <ul className="space-y-0.5 text-xs text-neutral-500">
                        {list.map((f) => (
                          <li key={f.id} className="flex flex-wrap items-center gap-2">
                            <span>
                              {f.name} · {fmtBytes(f.size_bytes)} · {fmtWhen(f.created_at)}
                            </span>
                            <a href={`${BASE}/${f.id}?download=1`} className="font-semibold text-neutral-700 hover:underline">
                              Download
                            </a>
                            {mine && (
                              <button type="button" onClick={() => remove(f)} className="font-semibold text-red-600 hover:underline">
                                Remove
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
              {mine && (
                <details className="text-sm">
                  <summary className="cursor-pointer font-semibold text-neutral-600">+ Another document for WIP {w.wip}</summary>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="text-neutral-600">Other document:</span>
                    <AddButtons onFiles={(fl) => upload(w.wip, "other", fl)} />
                  </div>
                </details>
              )}
            </div>
          );
        })}
        {uploads.length > 0 && (
          <div className="space-y-1.5 rounded-xl bg-white p-3 ring-1 ring-black/[0.06]">
            {uploads.map((u) => (
              <div key={u.key} className="text-sm">
                <div className="flex justify-between gap-2">
                  <span>{u.name}</span>
                  {u.error ? (
                    <button type="button" onClick={() => setUploads((x) => x.filter((y) => y.key !== u.key))} className="text-xs font-semibold text-neutral-500 hover:underline">
                      Dismiss
                    </button>
                  ) : (
                    <span className="tabular-nums text-neutral-500">{Math.round((u.sent / Math.max(1, u.size)) * 100)}%</span>
                  )}
                </div>
                {u.error ? (
                  <div className="text-xs text-red-600">{u.error}</div>
                ) : (
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-100">
                    <div
                      className="h-full bg-[#c4121a]"
                      style={{
                        width: `${(u.sent / Math.max(1, u.size)) * 100}%`,
                      }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {editable ? (
        <section className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
          <label className="block text-sm font-semibold text-neutral-800" htmlFor="cx-reply">
            Your reply (optional - required if a document is missing)
          </label>
          <textarea
            id="cx-reply"
            dir="auto"
            rows={4}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-[15px]"
            placeholder="What happened with the customer, what was done"
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!!busy || uploads.some((u) => !u.error)}
              onClick={() => run("submit", () => submitCxCase(c.id, reply))}
              className="rounded-xl bg-[#c4121a] px-6 py-3 text-[15px] font-bold text-white hover:bg-[#a50f16] disabled:opacity-60"
            >
              {busy === "submit"
                ? "Submitting..."
                : `Submit WIP ${c.requests
                    .filter(canEdit)
                    .map((r) => r.wip)
                    .join(", ")}`}
            </button>
          </div>
        </section>
      ) : (
        c.advisor_note && (
          <section className="rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
            <div className="mb-1 text-sm font-bold text-neutral-800">The advisor&apos;s reply</div>
            <div dir="auto" className="whitespace-pre-wrap text-[15px] text-neutral-800">
              {c.advisor_note}
            </div>
          </section>
        )
      )}

      {mode === "team" && (
        <section className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
          <label className="block text-sm font-semibold text-neutral-800" htmlFor="cx-note">
            {c.status === "closed" ? "Reopen: why it goes back to the advisor" : markCount ? "Note to the advisor (optional - each marked document has its own reason)" : "Note (required to return all; optional to close). To send back only some documents, press Needs correction on them."}
          </label>
          <textarea id="cx-note" dir="auto" rows={3} value={note} onChange={(e) => setNote(e.target.value)} className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-[15px]" />
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={!!busy || !note.trim()}
              onClick={() =>
                run(
                  "note",
                  () => noteCxCase(c.id, note),
                  () => setNote(""),
                )
              }
              className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold ring-1 ring-neutral-300 hover:bg-neutral-50 disabled:opacity-50"
            >
              Add note only
            </button>
            <button
              type="button"
              disabled={!!busy || (markCount ? Object.values(marks).some((v) => !v.trim()) && !note.trim() : !note.trim())}
              onClick={() =>
                run(
                  "return",
                  () =>
                    returnCxCase(
                      c.id,
                      note,
                      Object.entries(marks).map(([k, reason]) => {
                        const [wip, doc] = k.split("|");
                        return { wip, doc, reason };
                      }),
                    ),
                  () => {
                    setNote("");
                    setMarks({});
                  },
                )
              }
              className="rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-600 disabled:opacity-50"
            >
              {busy === "return"
                ? "Returning..."
                : markCount
                  ? `Return ${markCount} document${markCount === 1 ? "" : "s"} for correction`
                  : c.status === "closed"
                    ? "Reopen and return all"
                    : "Return all to the advisor"}
            </button>
            {c.status !== "closed" && (
              <button
                type="button"
                disabled={!!busy}
                onClick={() =>
                  confirm("Close this complaint?") &&
                  run(
                    "close",
                    () => closeCxCase(c.id, note),
                    () => setNote(""),
                  )
                }
                className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy === "close" ? "Closing..." : "Close the complaint"}
              </button>
            )}
          </div>
        </section>
      )}

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200">{error}</p>}

      <section className="rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
        <h2 className="mb-2 text-sm font-bold text-neutral-800">History</h2>
        <ol className="space-y-2 border-s-2 border-neutral-200 ps-4">
          {[...c.events].reverse().map((e, i) => (
            <li key={i} className="text-sm">
              <div className="font-semibold text-neutral-800">{EVENT_LABEL[e.kind] ?? e.kind}</div>
              <div className="text-xs text-neutral-500">
                {fmtWhen(e.at)} · {e.by}
              </div>
              {e.note && (
                <div dir="auto" className="mt-0.5 whitespace-pre-wrap text-neutral-700">
                  {e.note}
                </div>
              )}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );

  if (mode !== "team") return body;
  return (
    <div className="relative left-1/2 grid w-[min(88rem,calc(100vw-var(--sidebar-w,0px)-2rem))] -translate-x-1/2 gap-6 lg:grid-cols-[minmax(0,1fr)_460px]">
      <div className="min-w-0">{body}</div>
      <div className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto lg:pr-1">
        <AuditDocumentsPanel docs={panelDocs} />
      </div>
    </div>
  );
}

function Item({ k, v, mono }: { k: string; v: string | null | undefined; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-neutral-500">{k}</dt>
      <dd dir="auto" className={`font-semibold text-neutral-900 ${mono ? "font-mono" : ""}`}>
        {v || "-"}
      </dd>
    </div>
  );
}

/** Camera (photo with the phone) and file (photos, videos, PDF) buttons. */
function AddButtons({ onFiles }: { onFiles: (f: FileList | null) => void }) {
  const cam = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  return (
    <div className="flex gap-1.5">
      <button type="button" onClick={() => cam.current?.click()} className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold ring-1 ring-neutral-300 hover:bg-neutral-100">
        📷 Camera
      </button>
      <button type="button" onClick={() => pick.current?.click()} className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold ring-1 ring-neutral-300 hover:bg-neutral-100">
        📎 Upload
      </button>
      <input
        ref={cam}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={pick}
        type="file"
        accept="image/*,video/*,application/pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
