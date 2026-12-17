import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CxEvent, CxRequest } from "./constants";

// Complaint cases: reading them for the complaints team (every case) and the service advisor (his own cases).
// The tables are not in the generated types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const cxDb = () => createAdminClient() as any;

export type CxCase = {
  id: string;
  case_no: string;
  ticket_no: string | null;
  title: string | null;
  description: string;
  branch_id: string | null;
  branch_text: string | null;
  advisor_id: string | null;
  advisor_text: string | null;
  vin: string | null;
  plate: string | null;
  model: string | null;
  model_year: string | null;
  validity: string | null;
  requests: CxRequest[];
  team_note: string | null;
  advisor_note: string | null;
  status: "with_advisor" | "submitted" | "closed";
  returned_count: number;
  events: CxEvent[];
  created_by: string | null;
  created_by_name: string | null;
  created_by_email: string | null;
  created_at: string;
  sent_at: string;
  due_at: string;
  submitted_at: string | null;
  closed_at: string | null;
  closed_by_name: string | null;
};
export type CxFile = { id: string; case_id: string; wip: string; doc_key: string; drive_file_id: string; name: string; mime_type: string; size_bytes: number; uploaded_by_name: string | null; created_at: string };
export type CxCaseFull = CxCase & { branchName: string | null; advisorName: string | null; advisorEmail: string | null; files: CxFile[] };

export const NOT_APPLIED = "Complaint cases are not set up yet - apply migrations 0234a and 0234.";
export const notApplied = (msg: string) => /does not exist|Could not find|schema cache/i.test(msg);

export const isTeam = (u: CurrentUser) => u.role === "complaints_team";

/** May this person open the case? The complaints team: every case; anyone else: only the cases sent to them. */
export const canSee = (u: CurrentUser, c: { advisor_id: string | null }) => isTeam(u) || (!!c.advisor_id && c.advisor_id === u.id);

export async function getCase(user: CurrentUser, id: string): Promise<CxCaseFull | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = cxDb();
  const { data: c } = await db.from("self_audit_cx_cases").select("*").eq("id", id).maybeSingle();
  if (!c || !canSee(user, c)) return null;
  const [{ data: files }, { data: branch }, { data: adv }] = await Promise.all([
    db.from("self_audit_cx_files").select("*").eq("case_id", id).order("created_at"),
    c.branch_id ? db.from("self_audit_branches").select("name").eq("id", c.branch_id).maybeSingle() : Promise.resolve({ data: null }),
    c.advisor_id ? db.from("self_audit_users").select("full_name, email").eq("id", c.advisor_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return { ...(c as CxCase), files: (files ?? []) as CxFile[], branchName: branch?.name ?? null, advisorName: adv?.full_name ?? adv?.email ?? null, advisorEmail: adv?.email ?? null };
}

export type CxListRow = Pick<CxCase, "id" | "case_no" | "ticket_no" | "title" | "status" | "vin" | "plate" | "model" | "created_at" | "due_at" | "submitted_at" | "closed_at" | "returned_count" | "created_by_name" | "advisor_text"> & { branchName: string | null; advisorName: string | null; files: number };

export async function listCases(user: CurrentUser, opts: { status?: string; q?: string } = {}): Promise<{ rows: CxListRow[]; error?: string }> {
  const db = cxDb();
  let q = db
    .from("self_audit_cx_cases")
    .select("id, case_no, ticket_no, title, status, vin, plate, model, created_at, due_at, submitted_at, closed_at, returned_count, created_by_name, advisor_text, branch_id, advisor_id")
    .order("created_at", { ascending: false })
    .limit(500);
  if (!isTeam(user)) q = q.eq("advisor_id", user.id);
  if (opts.status && opts.status !== "all") q = q.eq("status", opts.status);
  const term = (opts.q ?? "").trim().replace(/[%,()]/g, "");
  if (term) q = q.or(`case_no.ilike.%${term}%,ticket_no.ilike.%${term}%,vin.ilike.%${term}%,plate.ilike.%${term}%,advisor_text.ilike.%${term}%`);
  const { data, error } = await q;
  if (error) return { rows: [], error: notApplied(error.message) ? NOT_APPLIED : error.message };
  const rows = (data ?? []) as (CxListRow & { branch_id: string | null; advisor_id: string | null })[];
  const ids = rows.map((r) => r.id);
  const [{ data: branches }, { data: users }, { data: files }] = await Promise.all([
    db.from("self_audit_branches").select("id, name"),
    db.from("self_audit_users").select("id, full_name, email").in("id", [...new Set(rows.map((r) => r.advisor_id).filter(Boolean))]),
    ids.length ? db.from("self_audit_cx_files").select("case_id").in("case_id", ids) : Promise.resolve({ data: [] }),
  ]);
  const bName = new Map(((branches ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const uName = new Map(((users ?? []) as { id: string; full_name: string | null; email: string }[]).map((u) => [u.id, u.full_name ?? u.email]));
  const count = new Map<string, number>();
  for (const f of (files ?? []) as { case_id: string }[]) count.set(f.case_id, (count.get(f.case_id) ?? 0) + 1);
  return {
    rows: rows.map((r) => ({ ...r, branchName: r.branch_id ? (bName.get(r.branch_id) ?? null) : null, advisorName: r.advisor_id ? (uName.get(r.advisor_id) ?? null) : null, files: count.get(r.id) ?? 0 })),
  };
}

/** A case's file, for the people who may see the case. */
export async function cxFileFor(user: CurrentUser, id: string): Promise<CxFile | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = cxDb();
  const { data: f } = await db.from("self_audit_cx_files").select("*").eq("id", id).maybeSingle();
  if (!f) return null;
  const { data: c } = await db.from("self_audit_cx_cases").select("advisor_id").eq("id", f.case_id).maybeSingle();
  return c && canSee(user, c) ? (f as CxFile) : null;
}
