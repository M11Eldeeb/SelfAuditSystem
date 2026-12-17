"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { addQcTechnician, discardQcUpload, lookupQcWip, prepareQcUpload, retestQc, saveQcDraft, submitQc, type QcFormOptions, type QcWipInfo } from "@/app/actions/qc";
import { ASSIGNEE_ROLE_LABEL, QC_MAX_FILES, QC_PURPOSE_GROUPS, QC_REPAIR_TYPES, emptyRca, purposeLabel, rcaMissing, type QcAssignee, type QcRca, type QcTechnician } from "@/lib/qc/constants";
import { fmtBytes, uploadToSession } from "@/components/tech-claims/upload";
import { qcHintsFor, type QcHint } from "@/app/actions/qc-hints";
import { emptyChecklist, sectionsFor, unanswered, type Checklist } from "@/lib/qc/checklist";
import type { NewQcDraftData, SavedFile } from "@/lib/qc/drafts";
import { ChecklistForm, flaggedItems } from "./checklist-form";

export type { NewQcDraftData, SavedFile };

// Built for a phone first: one column, big tap targets, 16px text in fields (a smaller size makes iPhones zoom in), and
// the Submit button always in reach at the bottom of the screen.

const field =
  "w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-3 text-base shadow-sm focus:border-brand focus:ring-2 focus:ring-brand/15 focus:outline-none sm:text-sm disabled:bg-neutral-100";

type Upload = { key: string; name: string; size: number; sent: number; driveId?: string; error?: string; wip?: string };

function Field({ title, children, hint }: { title: string; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="text-sm font-semibold text-neutral-800">{title}</div>
      {children}
      {hint && <div className="text-xs text-neutral-500">{hint}</div>}
    </div>
  );
}

function Section({ n, title, children, id }: { n: number; title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="scroll-mt-24 space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70 sm:p-5">
      <h2 className="flex items-center gap-2.5 text-base font-bold text-neutral-900">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-sm text-white">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A row of big buttons to pick one value (no small radio circles or dropdowns on a phone). */
/** Common items to check on this model: the hidden parts the warranty officers picked, most claimed first. */
function QcHints({ model }: { model: string }) {
  const [hints, setHints] = useState<{ model: string; list: QcHint[]; error?: string } | null>(null);
  useEffect(() => {
    if (!model) return;
    let live = true;
    qcHintsFor(model)
      .then((r) => live && setHints({ model, list: r.hints ?? [], error: r.error }))
      .catch(() => live && setHints({ model, list: [], error: "Could not load the common items." }));
    return () => {
      live = false;
    };
  }, [model]);
  const loaded = !!hints && hints.model === model;
  const list = loaded ? hints.list : [];
  if (!model) return <p className="rounded-xl bg-amber-50/60 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">💡 Choose the vehicle model to see the common items to check.</p>;
  if (!loaded) return null;
  if (hints.error) return <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200">💡 {hints.error}</p>;
  if (!list.length) return <p className="rounded-xl bg-neutral-50 px-3 py-2 text-sm text-neutral-500 ring-1 ring-neutral-200">💡 No common items listed for the {model} yet.</p>;
  return (
    <div className="rounded-xl bg-amber-50 p-3 ring-1 ring-amber-200">
      <div className="text-sm font-bold text-amber-950">💡 Common items to check on the {model}</div>
      <ul className="mt-1.5 grid gap-1 text-sm text-amber-950 sm:grid-cols-2">
        {list.map((h) => (
          <li key={h.part} className="flex gap-1.5">
            <span aria-hidden>•</span>
            <span>{h.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Choice<T extends string>({ options, value, onChange, cols = 2 }: { options: { key: T; label: string }[]; value: T | ""; onChange: (v: T) => void; cols?: 1 | 2 | 3 }) {
  return (
    <div className={`grid gap-2 ${cols === 3 ? "grid-cols-1 sm:grid-cols-3" : cols === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          onClick={() => onChange(o.key)}
          aria-pressed={value === o.key}
          className={`min-h-12 rounded-xl px-3 py-2.5 text-sm font-semibold ring-1 transition active:scale-[0.98] ${
            value === o.key ? "bg-brand text-white ring-brand" : "bg-white text-neutral-800 ring-neutral-300 hover:bg-neutral-50"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const numberOnly = (s: string) => s.replace(/[^\d]/g, "");

/** The technicians who did the work: the branch's technicians, plus names typed in (kept for next time). */
function TechnicianPicker({ options, value, onChange }: { options: QcTechnician[]; value: QcTechnician[]; onChange: (v: QcTechnician[]) => void }) {
  const [list, setList] = useState(options);
  const [typing, setTyping] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const free = list.filter((t) => !value.some((v) => v.name === t.name));

  async function addNew() {
    setError(null);
    const r = await addQcTechnician(name);
    if (r.error || !r.technician) return setError(r.error ?? "Could not add the technician.");
    const t = r.technician;
    if (!list.some((x) => x.name === t.name)) setList([...list, t]);
    if (!value.some((x) => x.name === t.name)) onChange([...value, t]);
    setName("");
    setTyping(false);
  }

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map((t) => (
            <span key={t.name} className="inline-flex items-center gap-1.5 rounded-full bg-brand/10 py-1.5 pr-1.5 pl-3 text-sm font-medium text-brand">
              {t.name}
              <button type="button" onClick={() => onChange(value.filter((v) => v.name !== t.name))} aria-label={`Remove ${t.name}`} className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-brand/15">
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <select
        value=""
        onChange={(e) => {
          const t = free.find((x) => x.name === e.target.value);
          if (t) onChange([...value, t]);
        }}
        className={field}
      >
        <option value="">{value.length ? "+ Add another technician" : "Choose the technician"}</option>
        {free.map((t) => (
          <option key={t.name} value={t.name}>
            {t.name}
          </option>
        ))}
      </select>
      {typing ? (
        <div className="flex gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Technician’s name" className={field} autoFocus />
          <button type="button" onClick={addNew} className="rounded-xl bg-brand px-4 text-sm font-semibold text-white">
            Add
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setTyping(true)} className="text-sm font-semibold text-brand">
          + Technician not in the list
        </button>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

/** Pass / Fail, the current odometer (always), and the justification (fail) or comment (pass). */
function ResultFields({
  result,
  setResult,
  comment,
  setComment,
  finalOdometer,
  setFinalOdometer,
  rca,
  setRca,
  assignees,
}: {
  result: "pass" | "fail" | "close" | "";
  setResult: (r: "pass" | "fail" | "close") => void;
  comment: string;
  setComment: (s: string) => void;
  finalOdometer: string;
  setFinalOdometer: (s: string) => void;
  rca: QcRca;
  setRca: (r: QcRca) => void;
  assignees: QcAssignee[];
}) {
  const card = (r: "pass" | "fail" | "close", icon: string, title: string, sub: string, tone: { on: string; dot: string; text: string; radio: string }) => {
    const on = result === r;
    return (
      <button
        key={r}
        type="button"
        onClick={() => setResult(r)}
        aria-pressed={on}
        className={`relative flex w-full items-center gap-3 rounded-2xl p-3.5 text-left ring-2 transition active:scale-[0.99] ${on ? tone.on : "bg-white ring-neutral-200 hover:ring-neutral-300"}`}
      >
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg font-bold ${on ? "bg-white/20 text-white" : tone.dot}`}>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className={`block text-base leading-tight font-bold ${on ? "text-white" : tone.text}`}>{title}</span>
          <span className={`mt-0.5 block text-xs leading-snug ${on ? "text-white/85" : "text-neutral-500"}`}>{sub}</span>
        </span>
        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-2 ${on ? "bg-white ring-white" : "ring-neutral-300"}`}>
          {on && <span className={`h-2.5 w-2.5 rounded-full ${tone.radio}`} />}
        </span>
      </button>
    );
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-2.5 sm:grid-cols-2">
        {card("pass", "✓", "Pass", "Vehicle is OK - the case closes", { on: "bg-emerald-600 ring-emerald-600", dot: "bg-emerald-50 text-emerald-700", text: "text-emerald-800", radio: "bg-emerald-600" })}
        {card("fail", "↻", "Rework", "Back to the workshop - retest needed", { on: "bg-red-600 ring-red-600", dot: "bg-red-50 text-red-700", text: "text-red-800", radio: "bg-red-600" })}
      </div>
      <div className="flex items-center gap-3 text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">
        <span className="h-px flex-1 bg-neutral-200" />
        or
        <span className="h-px flex-1 bg-neutral-200" />
      </div>
      {card("close", "■", "Close as Fail", "End the case as failed - no retest", { on: "bg-slate-800 ring-slate-800", dot: "bg-slate-100 text-slate-700", text: "text-slate-800", radio: "bg-slate-800" })}
      {result === "close" && (
        <div className="flex gap-2.5 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <span aria-hidden="true">⚠</span>
          <span>The case will be closed as <b>failed</b> and cannot be tested again. Write the justification below.</span>
        </div>
      )}
      <Field title="Current odometer *">
        <input value={finalOdometer} onChange={(e) => setFinalOdometer(numberOnly(e.target.value))} inputMode="numeric" className={field} placeholder="km" />
      </Field>
      {result && (
        <Field
          title={result === "fail" ? "What must be reworked *" : result === "close" ? "Justification (why the case is closed as failed) *" : "Comment (optional)"}
        >
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={4} className={field} placeholder={result === "fail" ? "What the workshop must fix" : result === "close" ? "e.g. customer took the car before the retest" : ""} />
        </Field>
      )}
      {result === "close" && <RcaFields rca={rca} onChange={setRca} assignees={assignees} />}
    </div>
  );
}

/** A case closed as failed: the 5 Whys, the root cause, the solution and who it is assigned to (this branch's team leader or workshop supervisor). */
function RcaFields({ rca, onChange, assignees }: { rca: QcRca; onChange: (r: QcRca) => void; assignees: QcAssignee[] }) {
  return (
    <div className="space-y-4 rounded-2xl bg-neutral-50 p-3.5 ring-1 ring-neutral-200">
      <div>
        <div className="text-base font-bold text-neutral-900">Root cause analysis</div>
        <p className="text-xs text-neutral-500">Needed to close a case as failed.</p>
      </div>
      <Field title="5 Whys *" hint="Start with why the vehicle failed, then ask why again for each answer - five times.">
        <div className="space-y-2">
          {rca.whys.map((w, i) => (
            <div key={i} className="flex items-start gap-2">
              <span className="mt-3 w-5 shrink-0 text-sm font-bold text-neutral-500">{i + 1}</span>
              <textarea value={w} onChange={(e) => onChange({ ...rca, whys: rca.whys.map((x, j) => (j === i ? e.target.value : x)) })} rows={2} className={field} />
            </div>
          ))}
        </div>
      </Field>
      <Field title="Root cause of the issue *">
        <textarea value={rca.rootCause} onChange={(e) => onChange({ ...rca, rootCause: e.target.value })} rows={3} className={field} />
      </Field>
      <Field title="Solution *">
        <textarea value={rca.solution} onChange={(e) => onChange({ ...rca, solution: e.target.value })} rows={3} className={field} />
      </Field>
      <Field title="Assigned to *" hint="A team leader or workshop supervisor of this branch.">
        {assignees.length ? (
          <Choice options={assignees.map((a) => ({ key: a.id, label: `${a.name} · ${ASSIGNEE_ROLE_LABEL[a.role] ?? a.role}` }))} value={rca.assignedTo} onChange={(v) => onChange({ ...rca, assignedTo: v })} cols={1} />
        ) : (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">This branch has no team leader or workshop supervisor account yet - tell the warranty officer.</p>
        )}
      </Field>
    </div>
  );
}

/** Files go to Google Drive the moment they are added (into the WIP's QC folder). */
function useUploads(target: () => { wip?: string; checkId?: string } | null, initial: SavedFile[] = []) {
  const [uploads, setUploads] = useState<Upload[]>(() => initial.map((f, i) => ({ key: `s${i}`, name: f.name, size: f.size, sent: f.size, driveId: f.driveId, wip: f.wip })));
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const patch = (key: string, p: Partial<Upload>) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, ...p } : x)));

  async function add(files: FileList | File[] | null, explicit?: { wip?: string; checkId?: string }) {
    setError(null);
    if (!files?.length) return;
    const t = explicit ?? target();
    if (!t) return setError("Enter the WIP number before attaching files.");
    const room = QC_MAX_FILES - uploads.length;
    const list = [...files].slice(0, Math.max(0, room));
    if (files.length > list.length) setError(`Up to ${QC_MAX_FILES} files.`);
    const items = list.map((f) => ({ file: f, key: `u${++seq.current}` }));
    setUploads((u) => [...u, ...items.map(({ file, key }) => ({ key, name: file.name, size: file.size, sent: 0, wip: t.wip }))]);
    let next = 0;
    const worker = async () => {
      while (next < items.length) {
        const { file, key } = items[next++];
        try {
          const r = await prepareQcUpload(t, { name: file.name, type: file.type || "application/octet-stream", size: file.size });
          if (!r.session) throw new Error(r.error ?? "Could not start the upload.");
          const id = await uploadToSession(r.session, file, (sent) => patch(key, { sent }));
          patch(key, { driveId: id, sent: file.size });
        } catch (e) {
          patch(key, { error: e instanceof Error ? e.message : "Upload failed." });
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }

  function remove(key: string) {
    const u = uploads.find((x) => x.key === key);
    setUploads((list) => list.filter((x) => x.key !== key));
    const t = u?.wip ? { wip: u.wip } : target();
    if (u?.driveId && t) void discardQcUpload(t, u.driveId);
  }

  const busy = uploads.some((u) => !u.driveId && !u.error);
  const ids = uploads.filter((u) => u.driveId).map((u) => u.driveId!);
  // The WIP numbers the files were uploaded under (the WIP can still be changed afterwards: the server moves them).
  const wips = [...new Set(uploads.filter((u) => u.driveId && u.wip).map((u) => u.wip!))];
  const saved = uploads.filter((u) => u.driveId).map((u) => ({ driveId: u.driveId!, name: u.name, size: u.size, wip: u.wip }));
  return { uploads, add, remove, busy, ids, wips, saved, error };
}

/** Take a photo / video with the camera, or pick files (photos, videos, PDF). */
function FilesField({ files, onBeforeAdd }: { files: ReturnType<typeof useUploads>; onBeforeAdd?: () => void }) {
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const add = (l: FileList | null) => {
    onBeforeAdd?.();
    void files.add(l);
  };
  return (
    <div className="space-y-3">
      <input ref={camera} type="file" accept="image/*,video/*" capture="environment" className="hidden" onChange={(e) => (add(e.target.files), (e.target.value = ""))} />
      <input ref={picker} type="file" multiple accept="image/*,video/*,application/pdf" className="hidden" onChange={(e) => (add(e.target.files), (e.target.value = ""))} />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => camera.current?.click()} className="min-h-12 rounded-xl border border-neutral-300 bg-white px-3 text-sm font-semibold text-neutral-800 active:bg-neutral-50">
          📷 Camera
        </button>
        <button type="button" onClick={() => picker.current?.click()} className="min-h-12 rounded-xl border border-neutral-300 bg-white px-3 text-sm font-semibold text-neutral-800 active:bg-neutral-50">
          📎 Choose files
        </button>
      </div>
      <p className="text-xs text-neutral-500">Photos, videos or PDF - for your reference.</p>
      {files.error && <p className="text-sm text-red-600">{files.error}</p>}
      {files.uploads.length > 0 && (
        <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white text-sm">
          {files.uploads.map((u) => (
            <li key={u.key} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate">{u.name}</div>
                {u.error ? (
                  <div className="text-xs text-red-600">{u.error}</div>
                ) : u.driveId ? (
                  <div className="text-xs text-emerald-700">Uploaded · {fmtBytes(u.size)}</div>
                ) : (
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-100">
                    <div className="h-full bg-brand transition-all" style={{ width: `${Math.round((u.sent / Math.max(1, u.size)) * 100)}%` }} />
                  </div>
                )}
              </div>
              <button type="button" onClick={() => files.remove(u.key)} className="px-2 py-1 text-xs text-neutral-500 hover:text-red-600">
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A name from the list, or "Other" - which opens a box to type the name. */
function PersonChoice({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) {
  const [other, setOther] = useState(() => !!value && !options.includes(value));
  const OTHER = "__other";
  return (
    <div className="space-y-2">
      <Choice
        options={[...options.map((n) => ({ key: n, label: n })), { key: OTHER, label: "Other" }]}
        value={other ? OTHER : value}
        onChange={(v) => {
          if (v === OTHER) {
            setOther(true);
            onChange("");
          } else {
            setOther(false);
            onChange(v);
          }
        }}
      />
      {other && <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="Write the name" className={field} autoFocus />}
    </div>
  );
}

const fmtDate = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" });

/** The WIP number already has a QC: open the failed one to test it again, or start a new QC anyway. */
function DuplicateWipDialog({ info, onNew }: { info: QcWipInfo; onNew: () => void }) {
  const router = useRouter();
  const failed = info.earlier.filter((e) => e.status === "failed");
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Duplicate WIP number">
      <div className="w-full max-w-md space-y-4 rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-neutral-900">Duplicate WIP number</h2>
          <p className="text-sm text-neutral-600">
            WIP <b>{info.wip}</b> already has {info.earlier.length === 1 ? "a QC" : `${info.earlier.length} QCs`}
            {failed.length ? ", sent back for rework and waiting for a retest." : "."}
          </p>
        </div>
        <ul className="space-y-2">
          {info.earlier.map((e) => (
            <li key={e.id} className={`rounded-2xl p-3 ring-1 ${e.status === "failed" ? "bg-red-50 ring-red-200" : "bg-emerald-50 ring-emerald-200"}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-neutral-900">{e.qcNo}</span>
                <span className={`text-xs font-semibold ${e.status === "failed" ? "text-red-700" : "text-emerald-700"}`}>{e.status === "failed" ? "Rework - waiting for retest" : "Passed"}</span>
              </div>
              <div className="mt-0.5 text-xs text-neutral-600">
                {purposeLabel(e.purpose)} · {e.attempts} test{e.attempts > 1 ? "s" : ""} · {fmtDate(e.createdAt)}
              </div>
              <button
                type="button"
                onClick={() => router.push(`/qc/${e.id}`)}
                className={`mt-2.5 min-h-11 w-full rounded-xl text-sm font-bold ${e.status === "failed" ? "bg-red-600 text-white" : "bg-white text-neutral-800 ring-1 ring-neutral-300"}`}
              >
                {e.status === "failed" ? "Continue - test it again" : "View this QC"}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={onNew} className="min-h-12 w-full rounded-xl bg-neutral-900 text-sm font-bold text-white">
          Start a new QC for this WIP
        </button>
      </div>
    </div>
  );
}

/** Back to the QC main page; asks first when something was changed and not saved. Closing the tab asks too. */
function useLeave(current: string, busy: boolean) {
  const router = useRouter();
  const [first] = useState(current);
  const dirty = current !== first || busy;
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);
  return () => {
    if (dirty && !window.confirm("Go back without saving? What you changed here is lost.")) return;
    router.push("/qc");
  };
}

function BackTop({ onBack }: { onBack: () => void }) {
  return (
    <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-4 text-sm font-semibold text-neutral-800 shadow-sm hover:bg-neutral-50 active:scale-[0.99]">
      <span aria-hidden="true">‹</span> Back
    </button>
  );
}

/** Save (keep it to finish later) and Submit, kept at the bottom of the screen on a phone. */
function SubmitBar({
  label,
  busy,
  saving,
  error,
  onSave,
  draftSaving,
  savedAt,
  onBack,
}: {
  label: string;
  busy: boolean;
  saving: boolean;
  error: string | null;
  onSave: () => void;
  draftSaving: boolean;
  savedAt: string | null;
  onBack: () => void;
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 space-y-2 border-t border-neutral-200 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:pb-0">
      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200">{error}</p>}
      {savedAt && !error && (
        <p className="text-center text-xs text-emerald-700">
          ✓ Saved at {new Date(savedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" })} - open it again from QC records to finish.
        </p>
      )}
      <div className="grid grid-cols-[auto_1fr_2fr] gap-2">
        <button type="button" onClick={onBack} disabled={draftSaving || saving} aria-label="Back" className="min-h-13 rounded-2xl border-2 border-neutral-300 bg-white px-4 py-3 text-base font-bold text-neutral-800 active:scale-[0.99] disabled:opacity-50">
          <span aria-hidden="true">‹</span>
          <span className="hidden sm:inline"> Back</span>
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={draftSaving || saving || busy}
          className="min-h-13 rounded-2xl border-2 border-neutral-300 bg-white px-3 py-3 text-base font-bold text-neutral-800 active:scale-[0.99] disabled:opacity-50"
        >
          {draftSaving ? "Saving…" : "Save"}
        </button>
        <button disabled={saving || busy || draftSaving} className="min-h-13 rounded-2xl bg-brand px-4 py-3.5 text-base font-bold text-white shadow-sm active:scale-[0.99] disabled:opacity-50">
          {busy ? "Uploading files…" : saving ? "Submitting…" : label}
        </button>
      </div>
    </div>
  );
}

/** What a draft of the retest form keeps. */
export type RetestDraftData = { technicians?: QcTechnician[]; checklist?: Checklist; result?: "pass" | "fail" | "close" | ""; comment?: string; finalOdometer?: string; files?: SavedFile[]; rca?: QcRca };

/** Quality controller: a new QC for one vehicle (WIP). */
export function QcNewForm({ options, draft }: { options: QcFormOptions; draft?: { id: string; data: NewQcDraftData; savedAt: string } | null }) {
  const router = useRouter();
  const d = draft?.data ?? {};
  const [wip, setWip] = useState(d.wip ?? "");
  const [vin, setVin] = useState(d.vin ?? "");
  const [info, setInfo] = useState<QcWipInfo | null>(null);
  const [odometerIn, setOdometerIn] = useState(d.odometerIn ?? "");
  const [group, setGroup] = useState<string>(d.group ?? "");
  const [technicians, setTechnicians] = useState<QcTechnician[]>(d.technicians ?? []);
  const [teamLeader, setTeamLeader] = useState(d.teamLeader ?? "");
  const [model, setModel] = useState(d.model ?? "");
  const [repairType, setRepairType] = useState(d.repairType ?? "");
  const [checklist, setChecklist] = useState<Checklist>(d.checklist ?? emptyChecklist(""));
  const [replacedParts, setReplacedParts] = useState(d.replacedParts ?? "");
  const [defectDescription, setDefectDescription] = useState(d.defectDescription ?? "");
  const [result, setResult] = useState<"pass" | "fail" | "close" | "">(d.result ?? "");
  const [comment, setComment] = useState(d.comment ?? "");
  const [finalOdometer, setFinalOdometer] = useState(d.finalOdometer ?? "");
  const [rca, setRca] = useState<QcRca>(d.rca ?? emptyRca());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(draft?.id ?? null);
  const [draftSaving, setDraftSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(draft?.savedAt ?? null);
  const files = useUploads(() => (wip.length === 5 ? { wip } : null), d.files ?? []);

  const current: NewQcDraftData = { wip, vin, odometerIn, group, technicians, teamLeader, model, repairType, checklist: { ...checklist, repairType }, replacedParts, defectDescription, result, comment, finalOdometer, rca, files: files.saved };
  const leave = useLeave(JSON.stringify(current), files.busy);

  /** Save: keep everything as it is to finish later (nothing is checked). */
  async function saveDraft() {
    setError(null);
    if (wip.length !== 5) return setError("Enter the WIP number (5 digits) before saving.");
    setDraftSaving(true);
    const r = await saveQcDraft({ id: draftId, kind: "new", data: current });
    setDraftSaving(false);
    if (r.error || !r.id) return setError(r.error ?? "Could not save.");
    // Saved: back to the QC main page, where it waits on top under "Saved - not submitted yet".
    setDraftId(r.id);
    setSavedAt(r.savedAt ?? new Date().toISOString());
    router.push("/qc");
    router.refresh();
  }
  const purpose = group;

  const [dupOpen, setDupOpen] = useState(false);

  /** A WIP number has 5 digits: once the 5th is typed, the Open WIPs report and earlier QCs are checked on their own. */
  async function changeWip(raw: string) {
    const digits = raw.replace(/\D/g, "").slice(0, 5);
    setWip(digits);
    if (digits.length < 5) return setInfo(null);
    const r = await lookupQcWip(digits);
    if (!r.info) return;
    setInfo(r.info);
    if (r.info.vin) setVin((v) => v || r.info!.vin!);
    if (r.info.earlier.length) setDupOpen(true);
    if (r.info.mileage && !odometerIn) setOdometerIn(String(r.info.mileage));
    if (r.info.modelName && !model && options.models.includes(r.info.modelName)) setModel(r.info.modelName);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (wip.length !== 5) return setError("Enter the WIP number (5 digits).");
    if (!result) return setError("Choose Pass, Rework or Close as Fail.");
    const left = sectionsFor(repairType).length ? unanswered({ ...checklist, repairType }) : [];
    if (left.length) return setError(`Answer every item of the inspection sheet (${left.length} left).`);
    const rcaError = result === "close" ? rcaMissing(rca) : null;
    if (rcaError) return setError(rcaError);
    setSaving(true);
    const r = await submitQc({ rca: result === "close" ? rca : undefined, wip, uploadWips: files.wips, vin, odometerIn, purpose, model, teamLeader, replacedParts, defectDescription, repairType, result, comment, finalOdometer, technicians, driveFileIds: files.ids, checklist: { ...checklist, repairType }, draftId: draftId ?? undefined });
    setSaving(false);
    if (r.error) return setError(r.error);
    // Saved: back to the QC records (a pass or close closes the case; a fail waits for its retest).
    if (r.id) router.push(result === "fail" ? "/qc?status=failed" : "/qc?status=closed");
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <BackTop onBack={leave} />
      <Section n={1} title="Vehicle">
        <Field
          title="WIP number *"
          hint={
            wip.length > 0 && wip.length < 5
                ? `${5 - wip.length} more digit${wip.length === 4 ? "" : "s"}`
                : options.branchCode
                  ? `5 digits - saved as ${options.branchCode}-${wip.length === 5 ? wip : "…"}`
                  : "5 digits"
          }
        >
          <input value={wip} onChange={(e) => void changeWip(e.target.value)} inputMode="numeric" pattern="\d{5}" maxLength={5} enterKeyHint="next" className={`${field} tracking-widest`} placeholder="12345" />
        </Field>
        {dupOpen && info && info.earlier.length > 0 && <DuplicateWipDialog info={info} onNew={() => setDupOpen(false)} />}
        <Field title="VIN (optional)" hint={vin ? undefined : "Not in Open WIPs yet? Leave it empty - it is filled in by itself once the WIP shows in FF3 or KH9."}>
          <input value={vin} onChange={(e) => setVin(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" spellCheck={false} className={`${field} font-mono tracking-wider`} placeholder="VIN" />
        </Field>
        {info?.model && (
          <p className="rounded-xl bg-neutral-50 px-3 py-2 text-sm text-neutral-700 ring-1 ring-neutral-200">
            Open WIPs: <b>{info.model}</b>
            {info.registration ? ` · ${info.registration}` : ""}
            {info.advisor ? ` · Service advisor: ${info.advisor}` : ""}
          </p>
        )}
        {info && info.earlier.length > 0 && !dupOpen && (
          <button type="button" onClick={() => setDupOpen(true)} className="w-full rounded-xl bg-amber-50 px-3 py-2 text-left text-sm text-amber-900 ring-1 ring-amber-200">
            This WIP already has {info.earlier.length === 1 ? "a QC" : `${info.earlier.length} QCs`} - <span className="font-semibold underline">see it</span>
          </button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field title="Odometer IN *">
            <input value={odometerIn} onChange={(e) => setOdometerIn(numberOnly(e.target.value))} inputMode="numeric" className={field} placeholder="km" />
          </Field>
          <Field title="Vehicle model *">
            <select value={model} onChange={(e) => setModel(e.target.value)} className={field}>
              <option value="">Choose</option>
              {options.models.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </Field>
        </div>
        <QcHints model={model} />
      </Section>

      <Section n={2} title="QC type *">
        <Choice options={QC_PURPOSE_GROUPS.map((g) => ({ key: g.key as string, label: g.label }))} value={group} onChange={setGroup} cols={3} />
      </Section>

      <Section n={3} title="People">
        <Field title="Technician(s) *">
          <TechnicianPicker options={options.technicians} value={technicians} onChange={setTechnicians} />
        </Field>
        <Field title="Team leader *">
          <PersonChoice options={options.teamLeaders} value={teamLeader} onChange={setTeamLeader} />
        </Field>
      </Section>

      <Section n={4} title="Repair">
        <Field title="Repair type *">
          <Choice options={QC_REPAIR_TYPES.map((r) => ({ key: r.key as string, label: r.label }))} value={repairType} onChange={setRepairType} cols={3} />
        </Field>
        <Field title="Replaced parts (optional)">
          <textarea value={replacedParts} onChange={(e) => setReplacedParts(e.target.value)} rows={3} className={field} placeholder="Part numbers / names" />
        </Field>
        <Field title="Defect description of the replaced parts (optional)">
          <textarea value={defectDescription} onChange={(e) => setDefectDescription(e.target.value)} rows={3} className={field} />
        </Field>
      </Section>

      {sectionsFor(repairType).length > 0 && (
        <Section n={5} title="Inspection sheet">
          <ChecklistForm value={{ ...checklist, repairType }} onChange={setChecklist} />
        </Section>
      )}

      <Section n={sectionsFor(repairType).length ? 6 : 5} title="Result">
        <ResultFields result={result} setResult={setResult} comment={comment} setComment={setComment} finalOdometer={finalOdometer} setFinalOdometer={setFinalOdometer} rca={rca} setRca={setRca} assignees={options.assignees} />
      </Section>

      <Section n={sectionsFor(repairType).length ? 7 : 6} title="Files (optional)">
        <FilesField files={files} />
      </Section>

      <SubmitBar label="Submit" busy={files.busy} saving={saving} error={error} onSave={saveDraft} draftSaving={draftSaving} savedAt={savedAt} onBack={leave} />
    </form>
  );
}

/** Quality controller: test a failed vehicle again - the technicians may have changed (the workshop assigned another). */
export function QcRetestForm({
  checkId,
  options,
  lastTechnicians,
  repairType,
  lastChecklist,
  draft,
  model,
}: {
  checkId: string;
  /** The vehicle model of the QC (for the common items to check). */
  model?: string | null;
  options: QcFormOptions;
  lastTechnicians: QcTechnician[];
  repairType: string | null;
  /** The previous test's sheet: its answers are the starting point (only what changed needs a tap). */
  lastChecklist: Checklist | null;
  /** This retest saved part-way earlier. */
  draft?: { data: RetestDraftData; savedAt: string } | null;
}) {
  const d = draft?.data ?? {};
  // The last answers are kept, except the items marked Inspect / Repair: those start empty and must be checked again.
  const [checklist, setChecklist] = useState<Checklist>(() => {
    if (d.checklist) return { ...d.checklist, repairType: repairType ?? "" };
    if (!lastChecklist) return emptyChecklist(repairType ?? "");
    const recheck = new Set(flaggedItems(lastChecklist));
    return { ...lastChecklist, repairType: repairType ?? "", answers: Object.fromEntries(Object.entries(lastChecklist.answers).filter(([id]) => !recheck.has(id))), comments: {} };
  });
  const hasSheet = sectionsFor(repairType).length > 0;
  const router = useRouter();
  const [technicians, setTechnicians] = useState<QcTechnician[]>(d.technicians ?? lastTechnicians);
  const [result, setResult] = useState<"pass" | "fail" | "close" | "">(d.result ?? "");
  const [comment, setComment] = useState(d.comment ?? "");
  const [finalOdometer, setFinalOdometer] = useState(d.finalOdometer ?? "");
  const [rca, setRca] = useState<QcRca>(d.rca ?? emptyRca());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [draftSaving, setDraftSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(draft?.savedAt ?? null);
  const files = useUploads(() => ({ checkId }), d.files ?? []);
  const current: RetestDraftData = { technicians, checklist, result, comment, finalOdometer, rca, files: files.saved };
  const leave = useLeave(JSON.stringify(current), files.busy);

  async function saveDraft() {
    setError(null);
    setDraftSaving(true);
    const r = await saveQcDraft({ kind: "retest", checkId, data: current });
    setDraftSaving(false);
    if (r.error) return setError(r.error);
    setSavedAt(r.savedAt ?? new Date().toISOString());
    // Saved: back to the QC main page (the retest goes on from this QC's own page).
    router.push("/qc");
    router.refresh();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!result) return setError("Choose Pass, Rework or Close as Fail.");
    // Closing the case as failed does not need the inspection sheet (a retest does).
    const left = hasSheet && result !== "close" ? unanswered(checklist) : [];
    if (left.length) return setError(`Answer every item of the inspection sheet (${left.length} left).`);
    const rcaError = result === "close" ? rcaMissing(rca) : null;
    if (rcaError) return setError(rcaError);
    setSaving(true);
    const r = await retestQc(checkId, { result, comment, finalOdometer, technicians, driveFileIds: files.ids, checklist, rca: result === "close" ? rca : undefined });
    setSaving(false);
    if (r.error) return setError(r.error);
    router.push(result === "fail" ? "/qc?status=failed" : "/qc?status=closed");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {result !== "close" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
          <p className="min-w-0 flex-1 text-sm text-neutral-600">The vehicle cannot be tested again (the customer took it, no more repair)?</p>
          <button
            type="button"
            onClick={() => {
              setResult("close");
              setTimeout(() => document.getElementById("qc-result")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
            }}
            className="min-h-11 rounded-xl bg-slate-800 px-4 text-sm font-bold text-white active:scale-[0.98]"
          >
            ■ Close as failed
          </button>
        </div>
      )}
      <Section n={1} title="Test again">
        {model && <QcHints model={model} />}
        <Field title="Technician(s) who did the rework *" hint="Change it if the workshop gave the job to another technician.">
          <TechnicianPicker options={options.technicians} value={technicians} onChange={setTechnicians} />
        </Field>
      </Section>
      {hasSheet && (
        <Section n={2} title="Inspection sheet">
          <ChecklistForm value={checklist} onChange={setChecklist} previous={lastChecklist ? { ...lastChecklist, repairType: repairType ?? "" } : null} />
        </Section>
      )}
      <Section id="qc-result" n={hasSheet ? 3 : 2} title="Result">
        <ResultFields result={result} setResult={setResult} comment={comment} setComment={setComment} finalOdometer={finalOdometer} setFinalOdometer={setFinalOdometer} rca={rca} setRca={setRca} assignees={options.assignees} />
      </Section>
      <Section n={hasSheet ? 4 : 3} title="Files (optional)">
        <FilesField files={files} />
      </Section>
      <SubmitBar label="Submit" busy={files.busy} saving={saving} error={error} onSave={saveDraft} draftSaving={draftSaving} savedAt={savedAt} onBack={leave} />
    </form>
  );
}
