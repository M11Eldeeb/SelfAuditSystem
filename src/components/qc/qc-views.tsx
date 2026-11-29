import Link from "next/link";
import type { ReactNode } from "react";
import type { QcDetail, QcSummary } from "@/lib/qc/server";
import { ASSIGNEE_ROLE_LABEL, purposeLabel, repairTypeLabel } from "@/lib/qc/constants";
import { fmtDateTime } from "@/components/tech-claims/status";
import { TechClaimFileGallery } from "@/components/tech-claims/file-gallery";
import { ExportedPill } from "./qc-export";
import { BRAKE_MEASURES, MARK_LABEL, WHEELS, sectionsFor, sheetTitle, type Checklist, type Mark } from "@/lib/qc/checklist";

const MARK_TONE: Record<Mark, string> = { G: "text-emerald-700", I: "text-amber-700", R: "text-red-700 font-semibold", NA: "text-neutral-500" };

/** One test's inspection sheet, folded: the items not Good first, then everything section by section. */
function SheetAnswers({ sheet }: { sheet: Checklist }) {
  const sections = sectionsFor(sheet.repairType, sheet.version ?? 1);
  const all = sections.flatMap((s) => s.items);
  const flagged = all.filter((i) => sheet.answers[i.id] === "I" || sheet.answers[i.id] === "R");
  return (
    <details className="group mt-3 rounded-lg bg-neutral-50 p-2.5 ring-1 ring-neutral-200">
      <summary className="cursor-pointer text-xs font-semibold text-neutral-700 select-none">
        {sheetTitle(sheet.repairType)} · {all.length - flagged.length} good{flagged.length ? ` · ${flagged.length} to inspect / repair` : ""}
      </summary>
      <div className="mt-2 space-y-3 text-xs">
        {sections.map((s) => (
          <div key={s.id}>
            <div className="mb-1 font-semibold text-neutral-800">{s.title}</div>
            <ul className="space-y-0.5">
              {s.items.map((i) => {
                const m = sheet.answers[i.id];
                return (
                  <li key={i.id} className="flex justify-between gap-3">
                    <span className="text-neutral-700">{i.label}{sheet.clarify[i.id] ? ` - ${sheet.clarify[i.id]}` : ""}</span>
                    <span className={m ? MARK_TONE[m] : "text-neutral-400"}>{m ? MARK_LABEL[m] : "—"}</span>
                  </li>
                );
              })}
            </ul>
            {s.extra === "wheels" && sheet.wheelsOk && <div className="mt-1 text-emerald-700">Tire pressure & torque: all good</div>}
            {s.extra === "brakes" && sheet.brakesOk && <div className="mt-1 text-emerald-700">Brake pads & disks, tire date: all good</div>}
            {s.extra === "wheels" && Object.keys(sheet.wheels).length > 0 && (
              <div className="mt-1 text-neutral-600">{WHEELS.filter((w) => sheet.wheels[w]).map((w) => `${w}: ${sheet.wheels[w]?.pressure || "-"} psi / ${sheet.wheels[w]?.torque || "-"} Nm`).join(" · ")}</div>
            )}
            {s.extra === "brakes" && (Object.keys(sheet.brakes).length > 0 || sheet.tireDate) && (
              <div className="mt-1 text-neutral-600">
                {BRAKE_MEASURES.filter((b) => sheet.brakes[b.id]).map((b) => `${b.label} ${sheet.brakes[b.id]} mm`).join(" · ")}
                {sheet.tireDate ? ` · Tire date ${sheet.tireDate}` : ""}
              </div>
            )}
            {sheet.comments[s.id] && <div className="mt-1 text-neutral-600 italic">{sheet.comments[s.id]}</div>}
          </div>
        ))}
      </div>
    </details>
  );
}

export function QcStatusPill({ status, attempts }: { status: "failed" | "passed" | "closed"; attempts?: number }) {
  if (status === "closed") return <span className="inline-block rounded-full bg-neutral-200 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-neutral-700">Closed as failed</span>;
  return status === "passed" ? (
    <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-emerald-800">Passed · closed{attempts && attempts > 1 ? ` (test ${attempts})` : ""}</span>
  ) : (
    <span className="inline-block rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-red-700">Rework - waiting for retest</span>
  );
}

/** QC sub-tabs: records and analysis. */
/** Where each viewer's Quality Dashboard is: the Quality Dashboard tab of their dashboard; the quality controller has no dashboard, so his own page. */
const QUALITY_DASHBOARD: Record<string, string> = {
  "/admin/quality-control": "/admin/dashboard?tab=quality",
  "/audit/quality-control": "/audit/dashboard?tab=quality",
  "/workshop/quality-control": "/workshop/dashboard?tab=quality",
  "/qs/reports": "/qs",
};

export function QcTabs({ base, active, newHref }: { base: string; active: "list" | "analysis"; newHref?: string }) {
  const tab = (href: string, on: boolean, text: string) => (
    <Link href={href} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${on ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100"}`}>
      {text}
    </Link>
  );
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex gap-1">
        {tab(base, active === "list", "QC records")}
        {tab(QUALITY_DASHBOARD[base] ?? `${base}/analysis`, active === "analysis", "Quality Dashboard")}
      </div>
      {newHref && (
        <Link href={newHref} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
          + New QC
        </Link>
      )}
    </div>
  );
}

export function QcList({
  base,
  rows,
  tabs,
  active,
  q,
  showBranch,
  extraParams = {},
  moreHref,
  exported,
}: {
  base: string;
  rows: QcSummary[];
  tabs: { key: string; label: string; count?: number }[];
  active: string;
  q?: string;
  showBranch?: boolean;
  extraParams?: Record<string, string>;
  /** Set when only the latest records are shown: the link that lists them all. */
  moreHref?: string;
  /** The quality supervisor's list: the reports exported already (id: who and when). */
  exported?: Record<string, string>;
}) {
  const href = (status: string) => {
    const p = new URLSearchParams({ ...extraParams, status });
    if (q) p.set("q", q);
    return `${base}?${p.toString()}`;
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Link key={t.key} href={href(t.key)} className={`rounded-full px-3 py-1.5 text-sm font-medium ${active === t.key ? "bg-brand text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-200 hover:bg-neutral-50"}`}>
            {t.label}
            {t.count != null && <span className="ms-1.5 opacity-80">{t.count}</span>}
          </Link>
        ))}
      </div>
      <form action={base} className="flex gap-2">
        {Object.entries({ ...extraParams, status: active }).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <input name="q" defaultValue={q} placeholder="Search WIP, QC no., VIN or model" className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-brand focus:outline-none" />
        <button className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">Search</button>
      </form>
      {rows.length === 0 ? (
        <p className="rounded-xl bg-white p-6 text-center text-sm text-neutral-500 shadow-sm ring-1 ring-neutral-200/70">No QC records.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`${base}/${r.id}`} className="block rounded-xl bg-white p-3 shadow-sm ring-1 ring-neutral-200/70 hover:ring-brand/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-neutral-900">{r.qcNo}</span>
                    <span className="text-sm text-neutral-600">WIP {r.wip}</span>
                    <span className="text-xs text-neutral-500">{purposeLabel(r.purpose)}</span>
                  </div>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {exported?.[r.id] && <ExportedPill title={exported[r.id]} />}
                    <QcStatusPill status={r.status} attempts={r.attempts} />
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500">
                  {r.model && <span>{r.model}</span>}
                  {r.technicians.length > 0 && <span>{r.technicians.join(", ")}</span>}
                  {showBranch && <span>{r.branch}</span>}
                  <span>{r.attempts} test{r.attempts > 1 ? "s" : ""}</span>
                  <span>{fmtDateTime(r.updatedAt)}</span>
                </div>
                {r.status === "failed" && r.lastComment && <p className="mt-2 line-clamp-2 rounded-lg bg-red-50/60 px-2.5 py-1.5 text-xs text-red-900">{r.lastComment}</p>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {moreHref && (
        <div className="flex items-center justify-center gap-3 pt-1">
          <span className="text-xs text-neutral-500">Showing the last {rows.length}</span>
          <Link href={moreHref} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand ring-1 ring-neutral-200 hover:bg-neutral-50">
            Show more
          </Link>
        </div>
      )}
      {rows.length >= 300 && <p className="text-xs text-neutral-500">Showing the latest 300 - search to find older ones.</p>}
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: ReactNode }) => (
  <div className="grid grid-cols-[9rem_1fr] gap-2 py-1.5 text-sm">
    <dt className="text-neutral-500">{k}</dt>
    <dd className="whitespace-pre-wrap text-neutral-900">{v || "—"}</dd>
  </div>
);

/** One QC: its tests (every comment, newest last), the details (folded), the files - and the retest form when given. */
export function QcDetailView({ qc, back, retest }: { qc: QcDetail; back: string; retest?: ReactNode }) {
  const filesOf = (testId: string | null) => qc.files.filter((f) => f.testId === testId);
  const loose = qc.files.filter((f) => !f.testId || !qc.tests.some((t) => t.id === f.testId));
  const last = qc.tests[qc.tests.length - 1];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Link href={back} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-4 text-sm font-semibold text-neutral-800 shadow-sm hover:bg-neutral-50">
          <span aria-hidden="true">‹</span> Back
        </Link>
        <a href={`/api/qc/report/${qc.id}`} target="_blank" rel="noreferrer" className="rounded-xl border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-800 shadow-sm hover:bg-neutral-50">
          Print report (PDF)
        </a>
      </div>
      <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              {qc.qc_no} · WIP {qc.wip_no}
            </h1>
            <p className="text-sm text-neutral-500">
              {purposeLabel(qc.purpose)} · {qc.model ?? "—"} · {qc.branch}
            </p>
          </div>
          <QcStatusPill status={qc.status} attempts={qc.attempts} />
        </div>
        {qc.status === "failed" && last?.comment && (
          <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900 ring-1 ring-red-200">
            <div className="text-xs font-semibold text-red-700">Last note to the workshop (test {last.attempt})</div>
            <p className="whitespace-pre-wrap">{last.comment}</p>
          </div>
        )}
        {qc.status === "closed" && (qc.rca_root_cause || qc.rca_whys?.length) && (
          <div className="mt-3 space-y-3 rounded-lg bg-neutral-50 px-3.5 py-3 text-sm ring-1 ring-neutral-200">
            <div className="text-xs font-bold tracking-wide text-neutral-600 uppercase">Root cause analysis</div>
            {qc.rca_whys && qc.rca_whys.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-semibold text-neutral-500">5 Whys</div>
                <ol className="space-y-1">
                  {qc.rca_whys.map((w, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="w-5 shrink-0 text-xs font-bold text-neutral-500">{i + 1}</span>
                      <span className="whitespace-pre-wrap text-neutral-900">{w}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            <div>
              <div className="text-xs font-semibold text-neutral-500">Root cause of the issue</div>
              <p className="whitespace-pre-wrap text-neutral-900">{qc.rca_root_cause || "—"}</p>
            </div>
            <div>
              <div className="text-xs font-semibold text-neutral-500">Solution</div>
              <p className="whitespace-pre-wrap text-neutral-900">{qc.rca_solution || "—"}</p>
            </div>
            <div>
              <div className="text-xs font-semibold text-neutral-500">Assigned to</div>
              <p className="text-neutral-900">
                {qc.rca_assigned_name ?? "—"}
                {qc.rca_assigned_role ? <span className="text-neutral-500"> · {ASSIGNEE_ROLE_LABEL[qc.rca_assigned_role] ?? qc.rca_assigned_role}</span> : null}
              </p>
            </div>
          </div>
        )}
        <details className="group mt-3">
          <summary className="cursor-pointer text-sm font-semibold text-brand select-none">
            <span className="group-open:hidden">Show details</span>
            <span className="hidden group-open:inline">Hide details</span>
          </summary>
          <dl className="mt-2 divide-y divide-neutral-100">
            <Row k="WIP number" v={qc.wip_no} />
            <Row k="VIN" v={qc.vin} />
            <Row k="Odometer IN" v={qc.odometer_in != null ? `${qc.odometer_in.toLocaleString("en-US")} km` : null} />
            <Row k="Current odometer" v={qc.final_odometer != null ? `${qc.final_odometer.toLocaleString("en-US")} km` : null} />
            <Row k="Purpose" v={purposeLabel(qc.purpose)} />
            <Row k="Vehicle model" v={qc.model} />
            <Row k="Repair type" v={repairTypeLabel(qc.repair_type)} />
            <Row k="Team leader" v={qc.team_leader} />
            <Row k="Service advisor" v={qc.service_advisor} />
            <Row k="Replaced parts" v={qc.replaced_parts} />
            <Row k="Defect description" v={qc.defect_description} />
            <Row k="Quality controller" v={qc.controller_name} />
            <Row k="Recorded" v={fmtDateTime(qc.created_at)} />
          </dl>
        </details>
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-bold text-neutral-900">History</h2>
        <ol className="relative space-y-3 border-s-2 border-neutral-200 ps-5">
          {qc.tests.map((t) => (
            <li key={t.id} className="relative">
              <span className={`absolute -start-[1.72rem] top-3 h-3.5 w-3.5 rounded-full ring-4 ring-white ${t.result === "pass" ? "bg-emerald-500" : t.result === "close" ? "bg-neutral-500" : "bg-red-500"}`} />
              <div className={`rounded-xl bg-white p-3.5 shadow-sm ring-1 ${t.result === "pass" ? "ring-emerald-200" : t.result === "close" ? "ring-neutral-300" : "ring-red-200"}`}>
                <div className="text-sm font-semibold text-neutral-900">
                  Test {t.attempt} · <span className={t.result === "pass" ? "text-emerald-700" : t.result === "close" ? "text-neutral-700" : "text-red-700"}>{t.result === "pass" ? "Pass - case closed" : t.result === "close" ? "Closed as failed" : "Rework"}</span>
                </div>
                {t.comment && <p className="mt-1.5 text-sm whitespace-pre-wrap text-neutral-800">{t.comment}</p>}
                <div className="mt-2 space-y-0.5 text-xs text-neutral-600">
                  <div>Technician(s): {t.technicians.map((x) => x.name).join(", ") || "—"}</div>
                  {t.finalOdometer != null && <div>Current odometer: {t.finalOdometer.toLocaleString("en-US")} km</div>}
                </div>
                {t.checklist && <SheetAnswers sheet={t.checklist} />}
                {filesOf(t.id).length > 0 && (
                  <div className="mt-3">
                    <TechClaimFileGallery base="/api/qc/file" files={filesOf(t.id).map((f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, size: f.size }))} />
                  </div>
                )}
                <div className="mt-3 border-t border-dashed border-neutral-200 pt-2 text-xs text-neutral-500">
                  Signed: <span className="font-semibold text-neutral-700">{t.by ?? "—"}</span> · {fmtDateTime(t.at)}
                </div>
              </div>
            </li>
          ))}
        </ol>
        {loose.length > 0 && <TechClaimFileGallery base="/api/qc/file" files={loose.map((f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, size: f.size }))} />}
      </div>
      {retest}
    </div>
  );
}
