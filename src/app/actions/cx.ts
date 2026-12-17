"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { requireAnyUser, requireRole, type CurrentUser } from "@/lib/auth";
import { DocsError, getDocsConnection, startDocsUpload } from "@/lib/documents/drive-docs";
import { driveFileInfo, ensureWipSubFolder, renameDriveFile, trashDriveFile } from "@/lib/tech-claims/drive";
import { siteOrigin } from "@/lib/site-origin";
import { CX_ALLOWED, CX_DUE_HOURS, CX_MAX_FILES, CX_MAX_FILE_BYTES, cleanWip, cxDocLabel, isCxDoc, type CxEvent, type CxRequest } from "@/lib/cx/constants";
import { NOT_APPLIED, canSee, cxDb, isTeam, notApplied, type CxCase } from "@/lib/cx/server";
import { mailAdvisor, mailTeam } from "@/lib/cx/mail";

// Complaint cases: the complaints team opens a case and asks a service advisor for documents per WIP; the advisor
// attaches them (Google Drive: Warranty Documents / <Branch> / <WIP> / Complaint-<no.>) and submits; the team closes or
// returns the case.

const clip = (s: unknown, n: number) => String(s ?? "").replace(/\u0000/g, "").trim().slice(0, n);
const driveError = (e: unknown) => (e instanceof DocsError ? e.message : "Could not reach Google Drive - please try again.");
const safeName = (n: string) => n.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").trim().slice(0, 180) || "file";
const nameOf = (u: CurrentUser) => u.full_name ?? u.email;
const event = (u: CurrentUser, kind: CxEvent["kind"], note?: string): CxEvent => ({ at: new Date().toISOString(), by: nameOf(u), kind, ...(note ? { note } : {}) });

export type CxAdvisorOption = { id: string; name: string; email: string; branchId: string | null };
export type CxOptions = { branches: { id: string; name: string; code: string | null }[]; advisors: CxAdvisorOption[] };

/** For the new-case form: the branches and the people a case can be sent to (advisors, queue advisors, service managers). */
export async function cxOptions(): Promise<CxOptions> {
  await requireRole("complaints_team");
  const db = cxDb();
  const [{ data: branches }, { data: users }] = await Promise.all([
    db.from("self_audit_branches").select("id, name, code").eq("active", true).order("name"),
    db.from("self_audit_users").select("id, full_name, email, role, queue_role, branch_id").in("role", ["service_advisor", "queue_user", "service_manager", "branch_admin"]).order("full_name"),
  ]);
  const advisors = ((users ?? []) as { id: string; full_name: string | null; email: string; role: string; queue_role: string | null; branch_id: string | null }[])
    .filter((u) => u.role !== "queue_user" || u.queue_role === "advisor" || u.queue_role === "manager")
    .map((u) => ({ id: u.id, name: u.full_name ?? u.email, email: u.email, branchId: u.branch_id }));
  return { branches: branches ?? [], advisors };
}

export type NewCxInput = {
  caseNo: string;
  ticketNo: string;
  title: string;
  description: string;
  branchId: string;
  branchText: string;
  advisorId: string;
  advisorText: string;
  vin: string;
  plate: string;
  model: string;
  modelYear: string;
  validity: string;
  requests: CxRequest[];
  teamNote: string;
};

function cleanRequests(list: unknown): CxRequest[] | string {
  const out: CxRequest[] = [];
  for (const r of Array.isArray(list) ? list : []) {
    const wip = cleanWip((r as CxRequest)?.wip);
    if (!wip) return `"${clip((r as CxRequest)?.wip, 20)}" is not a WIP number (4 to 8 digits).`;
    const docs = [...new Set(((r as CxRequest).docs ?? []).map(String).filter(isCxDoc))];
    if (!docs.length) return `Choose the documents needed for WIP ${wip}.`;
    if (out.some((x) => x.wip === wip)) return `WIP ${wip} is twice in the list.`;
    out.push({ wip, docs, ...(clip((r as CxRequest).note, 500) ? { note: clip((r as CxRequest).note, 500) } : {}) });
  }
  return out.slice(0, 10);
}

/** The complaints team opens a case and sends it to the advisor (e-mail with the team member in Cc). */
export async function createCxCase(input: NewCxInput): Promise<{ id?: string; error?: string }> {
  const user = await requireRole("complaints_team");
  const requests = cleanRequests(input.requests);
  if (typeof requests === "string") return { error: requests };
  if (!requests.length) return { error: "Add at least one WIP and the documents needed." };
  const description = clip(input.description, 8000);
  if (!description) return { error: "Write (or paste) the complaint description." };
  const db = cxDb();
  const { data: adv } = await db.from("self_audit_users").select("id, full_name, email, branch_id").eq("id", input.advisorId).maybeSingle();
  if (!adv) return { error: "Choose the service advisor." };
  const branchId = input.branchId || adv.branch_id;
  if (!branchId) return { error: "Choose the branch." };
  const now = new Date();
  const row = {
    case_no: clip(input.caseNo, 40) || `CX-${now.getTime().toString(36).toUpperCase()}`,
    ticket_no: clip(input.ticketNo, 40) || null,
    title: clip(input.title, 300) || null,
    description,
    branch_id: branchId,
    branch_text: clip(input.branchText, 200) || null,
    advisor_id: adv.id,
    advisor_text: clip(input.advisorText, 200) || null,
    vin: clip(input.vin, 17).toUpperCase().replace(/[^A-Z0-9]/g, "") || null,
    plate: clip(input.plate, 40) || null,
    model: clip(input.model, 80) || null,
    model_year: clip(input.modelYear, 10) || null,
    validity: clip(input.validity, 60) || null,
    requests,
    team_note: clip(input.teamNote, 3000) || null,
    status: "with_advisor",
    events: [event(user, "created", clip(input.teamNote, 3000) || undefined)],
    created_by: user.id,
    created_by_name: nameOf(user),
    created_by_email: user.email,
    sent_at: now.toISOString(),
    due_at: new Date(now.getTime() + CX_DUE_HOURS * 3_600_000).toISOString(),
  };
  const { data, error } = await db.from("self_audit_cx_cases").insert(row).select("id").single();
  if (error) return { error: notApplied(error.message) ? NOT_APPLIED : error.message };
  const origin = await siteOrigin();
  const { data: branch } = await db.from("self_audit_branches").select("name").eq("id", branchId).maybeSingle();
  after(() =>
    mailAdvisor({ returned: false, c: { ...row, branchName: branch?.name ?? null }, to: adv.email, advisorName: adv.full_name ?? adv.email, cc: [user.email], note: row.team_note, link: `${origin}/complaint/${data.id}`, by: nameOf(user), userId: user.id }),
  );
  revalidatePath("/cx");
  return { id: data.id };
}

/** The case, if this person may work on it now: the team always; the advisor while it is with him. */
async function caseFor(id: string, forAdvisor: boolean): Promise<{ user: CurrentUser; c: CxCase } | { error: string }> {
  const user = await requireAnyUser();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Case not found." };
  const { data: c, error } = await cxDb().from("self_audit_cx_cases").select("*").eq("id", id).maybeSingle();
  if (error) return { error: notApplied(error.message) ? NOT_APPLIED : error.message };
  if (!c || !canSee(user, c)) return { error: "Case not found." };
  if (forAdvisor) {
    if (c.advisor_id !== user.id) return { error: "Only the service advisor of this case adds its documents." };
    if (c.status !== "with_advisor") return { error: c.status === "closed" ? "This case is closed." : "This case was already submitted - wait for the complaints team." };
  } else if (!isTeam(user)) return { error: "Only the complaints team does this." };
  return { user, c: c as CxCase };
}

async function caseFolder(c: CxCase, wip: string): Promise<string> {
  const { data: branch } = await cxDb().from("self_audit_branches").select("id, name").eq("id", c.branch_id).maybeSingle();
  if (!branch) throw new DocsError("The case's branch was not found.");
  const sub = `Complaint-${safeName(c.case_no)}`;
  return ensureWipSubFolder({ branchId: branch.id, branchName: branch.name, wip, sub, key: `cx:${c.id}:${wip}` });
}

export type CxFileMeta = { name: string; type: string; size: number };

/** A Google upload session for one file of a WIP / document (the browser sends the bytes straight to Google). */
export async function prepareCxUpload(caseId: string, wip: string, docKey: string, file: CxFileMeta): Promise<{ session?: string; error?: string }> {
  const r = await caseFor(caseId, true);
  if ("error" in r) return r;
  if (!r.c.requests.some((q) => q.wip === wip) || !isCxDoc(docKey)) return { error: "Choose a WIP and a document of this case." };
  if (!(file.size > 0)) return { error: `"${file.name}" is empty.` };
  if (file.size > CX_MAX_FILE_BYTES) return { error: `"${file.name}" is larger than 500 MB.` };
  if (!CX_ALLOWED.test(file.type || "")) return { error: `"${file.name}": only photos, videos and PDF files.` };
  const { count } = await cxDb().from("self_audit_cx_files").select("id", { count: "exact", head: true }).eq("case_id", caseId);
  if ((count ?? 0) >= CX_MAX_FILES) return { error: `At most ${CX_MAX_FILES} files per case.` };
  try {
    if (!(await getDocsConnection())) return { error: "Google Drive is not connected yet - tell the warranty officer." };
    const folder = await caseFolder(r.c, wip);
    const origin = (await headers()).get("origin");
    if (!origin) return { error: "Please reload the page and try again." };
    const ext = (/\.([a-z0-9]{1,5})$/i.exec(file.name)?.[1] ?? "").toLowerCase();
    return { session: await startDocsUpload({ parentId: folder, name: safeName(`${wip} - ${cxDocLabel(docKey)}${ext ? `.${ext}` : ""}`), mimeType: file.type, size: file.size, origin }) };
  } catch (e) {
    return { error: driveError(e) };
  }
}

/** After the upload: the file is checked with Google (in this case's WIP folder), named "<WIP> - <document> (n)" and kept. */
export async function registerCxFile(caseId: string, wip: string, docKey: string, driveFileId: string): Promise<{ file?: { id: string; name: string; mime_type: string; size_bytes: number; created_at: string }; error?: string }> {
  const r = await caseFor(caseId, true);
  if ("error" in r) return r;
  if (!r.c.requests.some((q) => q.wip === wip) || !isCxDoc(docKey)) return { error: "Choose a WIP and a document of this case." };
  try {
    const folder = await caseFolder(r.c, wip);
    const info = await driveFileInfo(driveFileId);
    if (!info || info.trashed || !info.parents.includes(folder) || !CX_ALLOWED.test(info.mimeType) || info.size > CX_MAX_FILE_BYTES) return { error: "The upload could not be checked - please try again." };
    const db = cxDb();
    const { count } = await db.from("self_audit_cx_files").select("id", { count: "exact", head: true }).eq("case_id", caseId).eq("wip", wip).eq("doc_key", docKey);
    const ext = (/\.([a-z0-9]{1,5})$/i.exec(info.name)?.[1] ?? "").toLowerCase();
    const name = safeName(`${wip} - ${cxDocLabel(docKey)}${count ? ` (${count + 1})` : ""}${ext ? `.${ext}` : ""}`);
    if (name !== info.name) await renameDriveFile(driveFileId, name).catch(() => {});
    const { data, error } = await db
      .from("self_audit_cx_files")
      .insert({ case_id: caseId, wip, doc_key: docKey, drive_file_id: driveFileId, name, mime_type: info.mimeType, size_bytes: info.size, uploaded_by: r.user.id, uploaded_by_name: nameOf(r.user) })
      .select("id, name, mime_type, size_bytes, created_at")
      .single();
    if (error) return { error: error.message };
    return { file: data };
  } catch (e) {
    return { error: driveError(e) };
  }
}

/** The advisor removes a file before submitting (it goes to the Drive trash). */
export async function removeCxFile(fileId: string): Promise<{ error?: string }> {
  const db = cxDb();
  const { data: f } = await db.from("self_audit_cx_files").select("id, case_id, drive_file_id").eq("id", fileId).maybeSingle();
  if (!f) return {};
  const r = await caseFor(f.case_id, true);
  if ("error" in r) return r;
  await db.from("self_audit_cx_files").delete().eq("id", fileId);
  await trashDriveFile(f.drive_file_id).catch(() => {});
  revalidatePath(`/complaint/${f.case_id}`);
  return {};
}

/** The advisor submits: the team member who opened the case gets an e-mail. */
export async function submitCxCase(caseId: string, note: string): Promise<{ error?: string }> {
  const r = await caseFor(caseId, true);
  if ("error" in r) return r;
  const db = cxDb();
  const { data: files } = await db.from("self_audit_cx_files").select("wip, doc_key").eq("case_id", caseId);
  const list = (files ?? []) as { wip: string; doc_key: string }[];
  const reply = clip(note, 4000);
  if (!list.length && !reply) return { error: "Attach the documents (or write why they are not available) before submitting." };
  const missing = r.c.requests.flatMap((q) => q.docs.filter((d) => !list.some((f) => f.wip === q.wip && f.doc_key === d)).map((d) => `WIP ${q.wip}: ${cxDocLabel(d)}`));
  if (missing.length && !reply) return { error: `Missing: ${missing.join(", ")}. Attach them, or write in your reply why they are not available.` };
  const at = new Date().toISOString();
  const { error } = await db
    .from("self_audit_cx_cases")
    .update({ status: "submitted", advisor_note: reply || null, submitted_at: at, events: [...(r.c.events ?? []), event(r.user, "submitted", reply || undefined)] })
    .eq("id", caseId)
    .eq("status", "with_advisor");
  if (error) return { error: error.message };
  const origin = await siteOrigin();
  const { data: branch } = await db.from("self_audit_branches").select("name").eq("id", r.c.branch_id).maybeSingle();
  if (r.c.created_by_email)
    after(() => mailTeam({ c: { ...r.c, branchName: branch?.name ?? null }, to: r.c.created_by_email!, advisorName: nameOf(r.user), files: list.length, note: reply || null, link: `${origin}/cx/${caseId}`, userId: r.user.id }));
  revalidatePath(`/complaint/${caseId}`);
  revalidatePath("/cx");
  return {};
}

/** The team closes the case. */
export async function closeCxCase(caseId: string, note: string): Promise<{ error?: string }> {
  const r = await caseFor(caseId, false);
  if ("error" in r) return r;
  if (r.c.status === "closed") return { error: "Already closed." };
  const at = new Date().toISOString();
  const { error } = await cxDb()
    .from("self_audit_cx_cases")
    .update({ status: "closed", closed_at: at, closed_by_name: nameOf(r.user), events: [...(r.c.events ?? []), event(r.user, "closed", clip(note, 2000) || undefined)] })
    .eq("id", caseId);
  if (error) return { error: error.message };
  revalidatePath(`/cx/${caseId}`);
  revalidatePath("/cx");
  return {};
}

/** The team returns the case to the advisor with the reason (e-mail to him, the team member in Cc). */
export async function returnCxCase(caseId: string, note: string): Promise<{ error?: string }> {
  const r = await caseFor(caseId, false);
  if ("error" in r) return r;
  const why = clip(note, 2000);
  if (!why) return { error: "Write what is missing or wrong." };
  const db = cxDb();
  const { error } = await db
    .from("self_audit_cx_cases")
    .update({ status: "with_advisor", returned_count: (r.c.returned_count ?? 0) + 1, closed_at: null, closed_by_name: null, events: [...(r.c.events ?? []), event(r.user, r.c.status === "closed" ? "reopened" : "returned", why)] })
    .eq("id", caseId);
  if (error) return { error: error.message };
  const [{ data: adv }, { data: branch }] = await Promise.all([
    db.from("self_audit_users").select("full_name, email").eq("id", r.c.advisor_id).maybeSingle(),
    db.from("self_audit_branches").select("name").eq("id", r.c.branch_id).maybeSingle(),
  ]);
  const origin = await siteOrigin();
  if (adv?.email)
    after(() =>
      mailAdvisor({ returned: true, c: { ...r.c, branchName: branch?.name ?? null }, to: adv.email, advisorName: adv.full_name ?? adv.email, cc: [r.user.email, ...(r.c.created_by_email ? [r.c.created_by_email] : [])], note: why, link: `${origin}/complaint/${caseId}`, by: nameOf(r.user), userId: r.user.id }),
    );
  revalidatePath(`/cx/${caseId}`);
  revalidatePath("/cx");
  return {};
}

/** The team writes a note on the case (kept in its history). */
export async function noteCxCase(caseId: string, note: string): Promise<{ error?: string }> {
  const r = await caseFor(caseId, false);
  if ("error" in r) return r;
  const text = clip(note, 2000);
  if (!text) return {};
  const { error } = await cxDb().from("self_audit_cx_cases").update({ events: [...(r.c.events ?? []), event(r.user, "note", text)] }).eq("id", caseId);
  if (error) return { error: error.message };
  revalidatePath(`/cx/${caseId}`);
  return {};
}
