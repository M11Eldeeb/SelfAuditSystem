import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { assigneeOf, type CxEvent, type CxRequest } from "./constants";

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
export type CxCaseFull = CxCase & { branchName: string | null; advisorName: string | null; advisorEmail: string | null; files: CxFile[]; names: Record<string, string> };

export const NOT_APPLIED = "Complaint cases are not set up yet - apply migrations 0234a and 0234.";
export const notApplied = (msg: string) => /does not exist|Could not find|schema cache/i.test(msg);

export const isTeam = (u: CurrentUser) => u.role === "complaints_team";

/** May this person open the case? The complaints team: every case; anyone else: the cases (or a WIP of them) sent to them. */
export const canSee = (u: CurrentUser, c: { advisor_id: string | null; requests?: CxRequest[] | null }) =>
  isTeam(u) || (!!c.advisor_id && c.advisor_id === u.id) || (c.requests ?? []).some((r) => r.advisorId === u.id);

/** The WIPs this person sends the documents of. */
export const myWips = (u: CurrentUser, c: { advisor_id: string | null; requests: CxRequest[] }) => c.requests.filter((r) => assigneeOf(c, r) === u.id);

/** The open complaints waiting for this person (for the menu badge / link). */
export async function myOpenCxCount(userId: string): Promise<number> {
  try {
    const db = cxDb();
    const [{ data: a }, { data: b }] = await Promise.all([
      db.from("self_audit_cx_cases").select("id").eq("advisor_id", userId).eq("status", "with_advisor").limit(200),
      db.from("self_audit_cx_cases").select("id").contains("requests", [{ advisorId: userId }]).eq("status", "with_advisor").limit(200),
    ]);
    return new Set([...(a ?? []), ...(b ?? [])].map((r: { id: string }) => r.id)).size;
  } catch {
    return 0;
  }
}

/** Has this person ever been sent a complaint? (Shows "Complaints" in their menu.) */
export async function hasCx(userId: string): Promise<boolean> {
  try {
    const db = cxDb();
    const [{ count: a }, { count: b }] = await Promise.all([
      db.from("self_audit_cx_cases").select("id", { count: "exact", head: true }).eq("advisor_id", userId),
      db.from("self_audit_cx_cases").select("id", { count: "exact", head: true }).contains("requests", [{ advisorId: userId }]),
    ]);
    return (a ?? 0) + (b ?? 0) > 0;
  } catch {
    return false;
  }
}

export async function getCase(user: CurrentUser, id: string): Promise<CxCaseFull | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = cxDb();
  const { data: c } = await db.from("self_audit_cx_cases").select("*").eq("id", id).maybeSingle();
  if (!c || !canSee(user, c)) return null;
  const ids = [...new Set([c.advisor_id, ...((c.requests ?? []) as CxRequest[]).map((r) => r.advisorId)].filter(Boolean))];
  const [{ data: files }, { data: branch }, { data: people }] = await Promise.all([
    db.from("self_audit_cx_files").select("*").eq("case_id", id).order("created_at"),
    c.branch_id ? db.from("self_audit_branches").select("name").eq("id", c.branch_id).maybeSingle() : Promise.resolve({ data: null }),
    ids.length ? db.from("self_audit_users").select("id, full_name, email, branch_id").in("id", ids) : Promise.resolve({ data: [] }),
  ]);
  const { data: branches } = await db.from("self_audit_branches").select("id, name");
  const bName = new Map(((branches ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const names: Record<string, string> = {};
  for (const p of (people ?? []) as { id: string; full_name: string | null; email: string; branch_id: string | null }[])
    names[p.id] = `${p.full_name ?? p.email}${p.branch_id && p.branch_id !== c.branch_id ? ` (${bName.get(p.branch_id) ?? "other branch"})` : ""}`;
  const adv = ((people ?? []) as { id: string; full_name: string | null; email: string }[]).find((p) => p.id === c.advisor_id);
  return { ...(c as CxCase), files: (files ?? []) as CxFile[], branchName: branch?.name ?? null, advisorName: adv?.full_name ?? adv?.email ?? null, advisorEmail: adv?.email ?? null, names };
}

export type CxListRow = Pick<CxCase, "id" | "case_no" | "ticket_no" | "title" | "status" | "vin" | "plate" | "model" | "created_at" | "due_at" | "submitted_at" | "closed_at" | "returned_count" | "created_by_name" | "advisor_text"> & { branchName: string | null; advisorName: string | null; files: number };

export async function listCases(user: CurrentUser, opts: { status?: string; q?: string } = {}): Promise<{ rows: CxListRow[]; error?: string }> {
  const db = cxDb();
  let q = db
    .from("self_audit_cx_cases")
    .select("id, case_no, ticket_no, title, status, vin, plate, model, created_at, due_at, submitted_at, closed_at, returned_count, created_by_name, advisor_text, branch_id, advisor_id")
    .order("created_at", { ascending: false })
    .limit(500);
  if (!isTeam(user)) {
    // His own cases and the cases with a WIP sent to him.
    const { data: extra } = await db.from("self_audit_cx_cases").select("id").contains("requests", [{ advisorId: user.id }]).limit(500);
    const ids = ((extra ?? []) as { id: string }[]).map((r) => r.id);
    q = ids.length ? q.or(`advisor_id.eq.${user.id},id.in.(${ids.join(",")})`) : q.eq("advisor_id", user.id);
  }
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
  const { data: c } = await db.from("self_audit_cx_cases").select("advisor_id, requests").eq("id", f.case_id).maybeSingle();
  return c && canSee(user, c) ? (f as CxFile) : null;
}
