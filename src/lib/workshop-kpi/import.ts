import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchLatestMailSpreadsheet, getInvoicingConnection, InvoicingError } from "@/lib/invoicing/gmail-reader";
import { JIAD_DEALER_CODE_SUFFIX_MAP } from "@/lib/parse-claims";
import { parseTechReports, type TechReport } from "./parse";

// The technicians' hours: from the "Daily Technician Report" e-mail (read every morning) or a file uploaded by a warranty officer.

const SUBJECT = /daily\s+technician/i;
const QUERY = 'subject:("Daily Technician Report") has:attachment newer_than:20d';

// The tables are new (migration 0216): untyped handles until the generated types know them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const techDb = (t: string) => (createAdminClient() as any).from(t);

export type TechImportResult = { status: "imported"; periods: string[]; rows: number } | { status: "unchanged" } | { status: "not-found" } | { status: "not-connected" } | { status: "error"; error: string };

const prevDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Saves the reports of one file; a month-to-date report also fills a missing day from the one of the day before. */
async function save(reports: TechReport[]): Promise<{ periods: string[]; rows: number; error?: string }> {
  const { data: branches } = await createAdminClient().from("self_audit_branches").select("id, code");
  const idOf = new Map((branches ?? []).map((b) => [b.code, b.id]));
  const periods: string[] = [];
  let rows = 0;
  for (const rep of reports) {
    const list = rep.rows
      .map((r) => ({ r, branch_id: idOf.get(JIAD_DEALER_CODE_SUFFIX_MAP[r.dealer]) }))
      .filter((x): x is { r: (typeof rep.rows)[number]; branch_id: string } => !!x.branch_id)
      .map(({ r, branch_id }) => ({ branch_id, tech_code: r.code, period_from: rep.from, period_to: rep.to, tech_name: r.name, team: r.team, sold: r.sold, taken: r.taken, attended: r.attended, to_jobs: r.toJobs, to_idle: r.toIdle, derived: false, imported_at: new Date().toISOString() }));
    // The same technician twice in one report (two lines): added together.
    const merged = new Map<string, (typeof list)[number]>();
    for (const x of list) {
      const k = `${x.branch_id}|${x.tech_code}`;
      const m = merged.get(k);
      if (!m) merged.set(k, { ...x });
      else for (const f of ["sold", "taken", "attended", "to_jobs", "to_idle"] as const) m[f] += x[f];
    }
    const rowsOut = [...merged.values()];
    if (!rowsOut.length) continue;
    // A newer file for the same period replaces the older one (only for the branches in it).
    const branchIds = [...new Set(rowsOut.map((x) => x.branch_id))];
    await techDb("self_audit_tech_activity").delete().eq("period_from", rep.from).eq("period_to", rep.to).in("branch_id", branchIds);
    const { error } = await techDb("self_audit_tech_activity").insert(rowsOut);
    if (error) return { periods, rows, error: error.message };
    rows += rowsOut.length;
    periods.push(rep.from === rep.to ? rep.from : `${rep.from} - ${rep.to}`);
    // Month to date with no daily report for its last day: that day = this month to date - the one to the day before.
    const monthStart = rep.from.slice(8) === "01" && rep.to.slice(0, 7) === rep.from.slice(0, 7);
    if (monthStart && rep.from < rep.to && !reports.some((x) => x.from === rep.to && x.to === rep.to)) {
      const day = rep.to;
      const { data: hasDay } = await techDb("self_audit_tech_activity").select("tech_code").eq("period_from", day).eq("period_to", day).eq("derived", false).in("branch_id", branchIds).limit(1);
      if (!hasDay?.length) {
        const { data: before } = await techDb("self_audit_tech_activity").select("*").eq("period_from", rep.from).eq("period_to", prevDay(day)).in("branch_id", branchIds);
        if (before?.length) {
          const old = new Map((before as typeof rowsOut).map((b) => [`${b.branch_id}|${b.tech_code}`, b]));
          const diff = rowsOut.map((x) => {
            const b = old.get(`${x.branch_id}|${x.tech_code}`);
            const d = (f: "sold" | "taken" | "attended" | "to_jobs" | "to_idle") => Math.max(0, Math.round((x[f] - (b?.[f] ?? 0)) * 100) / 100);
            return { ...x, period_from: day, period_to: day, sold: d("sold"), taken: d("taken"), attended: d("attended"), to_jobs: d("to_jobs"), to_idle: d("to_idle"), derived: true };
          });
          await techDb("self_audit_tech_activity").delete().eq("period_from", day).eq("period_to", day).eq("derived", true).in("branch_id", branchIds);
          await techDb("self_audit_tech_activity").insert(diff);
        }
      }
    }
  }
  // New technicians join the supervisors' lists (counted, normal hours) - their names kept current.
  const seen = new Map<string, { branch_id: string; tech_code: string; name: string }>();
  for (const rep of reports)
    for (const r of rep.rows) {
      const branch_id = idOf.get(JIAD_DEALER_CODE_SUFFIX_MAP[r.dealer]);
      if (branch_id) seen.set(`${branch_id}|${r.code}`, { branch_id, tech_code: r.code, name: r.name });
    }
  if (seen.size) {
    const all = [...seen.values()];
    const { data: known } = await techDb("self_audit_technicians").select("branch_id, tech_code").in("branch_id", [...new Set(all.map((x) => x.branch_id))]);
    const have = new Set(((known ?? []) as { branch_id: string; tech_code: string }[]).map((k) => `${k.branch_id}|${k.tech_code}`));
    const fresh = all.filter((x) => !have.has(`${x.branch_id}|${x.tech_code}`));
    if (fresh.length) await techDb("self_audit_technicians").insert(fresh.map((x) => ({ ...x, updated_by_name: "From the DMS report" })));
  }
  return { periods, rows };
}

export async function importTechFile(bytes: ArrayBuffer | Buffer, meta: { source: "mail" | "upload"; fileName: string; subject?: string; messageId?: string; receivedAt?: string; by?: { id: string; name: string } }): Promise<TechImportResult> {
  let reports: TechReport[];
  try {
    reports = await parseTechReports(bytes);
  } catch {
    return { status: "error", error: "The file could not be read - save it again as .xlsx." };
  }
  if (!reports.length) return { status: "error", error: 'No "Technicians Activity Report" (Code, Name, Sold, Taken ... and From / To) was found in this file.' };
  const r = await save(reports);
  if (r.error) return { status: "error", error: r.error };
  await techDb("self_audit_tech_imports").insert({ source: meta.source, gmail_message_id: meta.messageId ?? null, subject: meta.subject?.slice(0, 300) ?? null, file_name: meta.fileName.slice(0, 200), received_at: meta.receivedAt ?? null, periods: r.periods.join(", ").slice(0, 500), rows: r.rows, imported_by: meta.by?.id ?? null, imported_by_name: meta.by?.name ?? null });
  return { status: "imported", periods: r.periods, rows: r.rows };
}

/** The newest "Daily Technician Report" e-mail, when it was not read yet (or `force`). */
export async function importLatestTechMail(opts: { force?: boolean } = {}): Promise<TechImportResult> {
  if (!(await getInvoicingConnection())) return { status: "not-connected" };
  const { data: last } = await techDb("self_audit_tech_imports").select("gmail_message_id").eq("source", "mail").order("imported_at", { ascending: false }).limit(1).maybeSingle();
  try {
    const mail = await fetchLatestMailSpreadsheet(QUERY, opts.force ? null : last?.gmail_message_id, (s) => SUBJECT.test(s));
    if (mail === "unchanged") return { status: "unchanged" };
    if (!mail) return { status: "not-found" };
    return importTechFile(mail.bytes, { source: "mail", fileName: mail.fileName, subject: mail.subject, messageId: mail.messageId, receivedAt: mail.receivedAt });
  } catch (e) {
    return { status: "error", error: e instanceof InvoicingError || e instanceof Error ? e.message : "Import failed." };
  }
}
