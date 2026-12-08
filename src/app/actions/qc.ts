"use server";

import { recordQcFindings } from "@/lib/qc/findings";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";
import { DocsError, getDocsConnection, startDocsUpload } from "@/lib/documents/drive-docs";
import { driveFileInfo, ensureWipSubFolder, moveDriveFile, trashDriveFile } from "@/lib/tech-claims/drive";
import { cleanChecklist, unanswered, type Checklist } from "@/lib/qc/checklist";
import { newDraftMissing, type NewQcDraftData } from "@/lib/qc/drafts";
import { cleanOperator, fillMissingQcVins } from "@/lib/qc/fill-vins";
import { QC_MAX_FILES, QC_MAX_FILE_BYTES, QC_MODEL_BY_CODE, QC_PURPOSE_GROUPS, QC_REPAIR_TYPES, QC_WHYS, modelFromText, rcaMissing, type QcAssignee, type QcRca, type QcTechnician } from "@/lib/qc/constants";

const PATHS = ["/qc", "/admin/quality-control", "/audit/quality-control", "/workshop/quality-control"];
const revalidateAll = () => PATHS.forEach((p) => revalidatePath(p, "layout"));

const ALLOWED = /^(image\/|video\/|application\/pdf$)/;
const safeName = (n: string) => n.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").trim().slice(0, 200) || "file";
const driveError = (e: unknown) => (e instanceof DocsError ? e.message : "Could not reach Google Drive - please try again.");

export type QcFileMeta = { name: string; type: string; size: number };

/** The signed-in quality controller and his branch. */
async function controller() {
  const user = await requireRole("quality_controller");
  if (!user.branch_id) throw new DocsError("Your account has no branch - tell the warranty officer.");
  const { data: branch } = await createAdminClient().from("self_audit_branches").select("id, name, code").eq("id", user.branch_id).maybeSingle();
  if (!branch) throw new DocsError("Your branch was not found.");
  return { user, branch, name: user.full_name ?? user.email };
}

/** "12345", "HER-12345" or "her 12345" -> "HER-12345" (the branch code in front, as on the technician claims). A WIP number has 5 digits. */
function normalizeWip(input: string, code: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (!/^\d{5}$/.test(digits)) return null;
  return code ? `${code}-${digits}` : digits;
}

const qcFolderKey = (branchId: string, wip: string) => `qc:${branchId}:${wip}`;

async function qcFolder(branch: { id: string; name: string }, wip: string): Promise<string> {
  return ensureWipSubFolder({ branchId: branch.id, branchName: branch.name, wip, sub: `QC-${wip}`, key: qcFolderKey(branch.id, wip) });
}

function checkFile(f: QcFileMeta): string | null {
  if (!(f.size > 0)) return `"${f.name}" is empty.`;
  if (f.size > QC_MAX_FILE_BYTES) return `"${f.name}" is larger than 2 GB.`;
  if (!ALLOWED.test(f.type || "")) return `"${f.name}": only photos, videos and PDF files.`;
  return null;
}

export type QcFormOptions = { technicians: QcTechnician[]; models: string[]; teamLeaders: string[]; branchCode: string; /** Who a case closed as failed can be assigned to: the branch's team leaders and workshop supervisors. */ assignees: QcAssignee[] };

/** The accounts a closed case can be assigned to: the team leaders and workshop supervisors of the branch. */
async function branchAssignees(branchId: string): Promise<QcAssignee[]> {
  const { data } = await createAdminClient().from("self_audit_users").select("id, full_name, email, role").in("role", ["team_leader", "workshop_supervisor"]).eq("branch_id", branchId).order("full_name");
  return (data ?? []).map((u) => ({ id: u.id, name: u.full_name ?? u.email, role: u.role as QcAssignee["role"] }));
}

/** The form's lists: the branch's technicians (accounts + names added before), the batch models, team leaders. */
export async function qcFormOptions(): Promise<QcFormOptions> {
  const { branch } = await controller();
  const admin = createAdminClient();
  const [{ data: techs }, { data: extra }, assignees] = await Promise.all([
    admin.from("self_audit_users").select("id, full_name, email, employee_no").eq("role", "technician").eq("branch_id", branch.id).order("full_name"),
    admin.from("self_audit_qc_extra_technicians").select("name").eq("branch_id", branch.id).order("name"),
    branchAssignees(branch.id),
  ]);
  const accounts: QcTechnician[] = (techs ?? []).map((t) => ({ id: t.id, name: `${t.full_name ?? t.email}${t.employee_no ? ` - ${t.employee_no}` : ""}` }));
  const taken = new Set(accounts.map((t) => t.name.toLowerCase()));
  const added: QcTechnician[] = (extra ?? []).filter((e) => !taken.has(e.name.toLowerCase())).map((e) => ({ id: null, name: e.name }));
  // The model names (MG RX5, not the batch code AS22). A fixed list: reading the codes from the claims batches took
  // seconds on every page.
  const names = [...new Set(Object.values(QC_MODEL_BY_CODE))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  // The team leaders are the team leader accounts of the controller's own branch ("Other" types a name not in the list).
  const teamLeaders = assignees.filter((a) => a.role === "team_leader").map((a) => a.name);
  return { technicians: [...accounts, ...added], models: names, teamLeaders, branchCode: branch.code ?? "", assignees };
}

/** Quality controller: a technician without an account, kept for his branch's next QCs. */
export async function addQcTechnician(name: string): Promise<{ technician?: QcTechnician; error?: string }> {
  const { branch } = await controller();
  const clean = name.replace(/\s+/g, " ").trim().slice(0, 120);
  if (clean.length < 2) return { error: "Write the technician's name." };
  const admin = createAdminClient();
  const { data: had } = await admin.from("self_audit_qc_extra_technicians").select("name").eq("branch_id", branch.id).ilike("name", clean).maybeSingle();
  if (!had) {
    const { error } = await admin.from("self_audit_qc_extra_technicians").insert({ branch_id: branch.id, name: clean });
    if (error) return { error: error.message };
  }
  return { technician: { id: null, name: had?.name ?? clean } };
}

export type QcWipInfo = { wip: string; vin: string | null; model: string | null; modelName: string | null; mileage: number | null; advisor: string | null; registration: string | null; earlier: { id: string; qcNo: string; status: string; purpose: string; attempts: number; createdAt: string }[] };

/** What the Open WIPs report and earlier QCs know about this WIP (to fill the form in). */
export async function lookupQcWip(input: string): Promise<{ info?: QcWipInfo; error?: string }> {
  const { branch } = await controller();
  const wip = normalizeWip(input, branch.code ?? "");
  if (!wip) return { error: "A WIP number has 5 digits." };
  const digits = wip.replace(/\D/g, "");
  const admin = createAdminClient();
  const [{ data: open }, { data: earlier }] = await Promise.all([
    admin.from("self_audit_open_wips").select("vin, model, mileage, operator, registration").eq("branch_id", branch.id).eq("wip_no", digits).limit(1).maybeSingle(),
    admin.from("self_audit_qc_checks").select("id, qc_no, status, purpose, attempts, created_at").eq("branch_id", branch.id).eq("wip_no", wip).order("created_at", { ascending: false }),
  ]);
  const mileage = open?.mileage ? Number(String(open.mileage).replace(/\D/g, "")) : NaN;
  // The service advisor is the owning operator of the WIP in the report (shown here; the QC takes it from the reports itself).
  const advisor = cleanOperator(open?.operator);
  return {
    info: {
      wip,
      vin: cleanVin(open?.vin),
      model: open?.model ?? null,
      modelName: modelFromText(open?.model),
      mileage: Number.isFinite(mileage) && mileage > 0 ? mileage : null,
      advisor,
      registration: open?.registration ?? null,
      earlier: (earlier ?? []).map((e) => ({ id: e.id, qcNo: e.qc_no, status: e.status, purpose: e.purpose, attempts: e.attempts, createdAt: e.created_at })),
    },
  };
}

const cleanVin = (v: string | null | undefined) => {
  const s = (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s || null;
};

/** A failed QC of the controller's branch (to test again). */
async function failedCheck(checkId: string, branchId: string) {
  const { data } = await createAdminClient().from("self_audit_qc_checks").select("*").eq("id", checkId).maybeSingle();
  if (!data || data.branch_id !== branchId) return null;
  return data;
}

/**
 * One upload session for a file added to the form, straight into Warranty Documents / <Branch> / <WIP> / QC-<WIP>.
 * A new QC names its WIP (`wip`); a test again names the QC (`checkId`).
 */
export async function prepareQcUpload(target: { wip?: string; checkId?: string }, file: QcFileMeta): Promise<{ session?: string; error?: string }> {
  const bad = checkFile(file);
  if (bad) return { error: bad };
  try {
    const { branch } = await controller();
    if (!(await getDocsConnection())) return { error: "Google Drive is not connected yet - tell the warranty officer." };
    let wip: string | null;
    if (target.checkId) {
      const c = await failedCheck(target.checkId, branch.id);
      if (!c) return { error: "QC not found." };
      wip = c.wip_no;
    } else wip = normalizeWip(target.wip ?? "", branch.code ?? "");
    if (!wip) return { error: "Enter the WIP number before attaching files." };
    const folder = await qcFolder(branch, wip);
    const origin = (await headers()).get("origin");
    if (!origin) return { error: "Please reload the page and try again." };
    return { session: await startDocsUpload({ parentId: folder, name: safeName(file.name), mimeType: file.type, size: file.size, origin }) };
  } catch (e) {
    return { error: driveError(e) };
  }
}

/** A file removed from the form before submitting goes to the Drive trash (only if it is in the QC folder). */
export async function discardQcUpload(target: { wip?: string; checkId?: string }, driveFileId: string): Promise<{ error?: string }> {
  try {
    const { branch } = await controller();
    let wip: string | null = null;
    if (target.checkId) wip = (await failedCheck(target.checkId, branch.id))?.wip_no ?? null;
    else wip = normalizeWip(target.wip ?? "", branch.code ?? "");
    if (!wip) return {};
    const { data: folder } = await createAdminClient().from("self_audit_drive_folders").select("drive_id").eq("key", qcFolderKey(branch.id, wip)).maybeSingle();
    const info = await driveFileInfo(driveFileId);
    if (folder && info && info.parents.includes(folder.drive_id)) await trashDriveFile(driveFileId);
    return {};
  } catch (e) {
    return { error: driveError(e) };
  }
}

/** The uploaded files that really are in this WIP's QC folder (checked with Google). */
async function verifiedFiles(folderId: string, ids: string[]) {
  const infos = await Promise.all([...new Set(ids)].slice(0, QC_MAX_FILES).map((id) => driveFileInfo(id)));
  return infos.filter((f): f is NonNullable<typeof f> => !!f && !f.trashed && f.parents.includes(folderId) && ALLOWED.test(f.mimeType) && f.size <= QC_MAX_FILE_BYTES);
}

/** "Closed" needs the database change (migration 0174): until then a friendly message instead of the database's. */
const notYet = (message: string | undefined) => (message && /check constraint/i.test(message) ? "This choice is not available yet - the database needs an update (ask the warranty officer)." : message);

/** Pass closes the case (passed); Closed closes it without a pass (justified); Fail keeps it open for a retest. */
const STATUS_OF = { pass: "passed", fail: "failed", close: "closed" } as const;

export type QcResultInput = { result: "pass" | "fail" | "close"; comment: string; finalOdometer: string; technicians: QcTechnician[]; driveFileIds: string[]; checklist?: unknown; draftId?: string; /** Required when the case is closed as failed. */ rca?: QcRca };

/** The inspection sheet of the repair type, every item answered (null when the repair type has no sheet). */
function checkedSheet(raw: unknown, repairType: string | null): { sheet: Checklist | null } | { error: string } {
  const sheet = cleanChecklist(raw, repairType ?? "");
  if (!sheet) return { sheet: null };
  const left = unanswered(sheet);
  if (left.length) return { error: `Answer every item of the inspection sheet (${left.length} left: ${left.slice(0, 3).join(", ")}${left.length > 3 ? "…" : ""}).` };
  return { sheet };
}

type TestInsert = Database["public"]["Tables"]["self_audit_qc_tests"]["Insert"];

/** Saves a test with its inspection sheet - without the sheet until the database has its column (migration 0175). */
async function insertTest(row: TestInsert, sheet: Checklist | null) {
  const admin = createAdminClient();
  const first = await admin.from("self_audit_qc_tests").insert({ ...row, ...(sheet ? { checklist: sheet } : {}) }).select("id").single();
  if (first.error && sheet && /checklist/i.test(first.error.message)) return admin.from("self_audit_qc_tests").insert(row).select("id").single();
  return first;
}
export type QcNewInput = QcResultInput & {
  wip: string;
  /** WIP numbers files were uploaded under before the WIP was corrected: those files move to the final WIP's folder. */
  uploadWips?: string[];
  vin: string;
  odometerIn: string;
  purpose: string;
  model: string;
  teamLeader: string;
  replacedParts: string;
  defectDescription: string;
  repairType: string;
};

const num = (s: string) => {
  const n = Number(String(s).replace(/[^\d]/g, ""));
  return String(s).trim() && Number.isFinite(n) ? n : null;
};

/** The pass / fail part (shared by a new QC and a test again). */
async function cleanResult(input: QcResultInput, branchId: string, odometerIn: number | null) {
  if (input.result !== "pass" && input.result !== "fail" && input.result !== "close") return { error: "Choose Pass, Rework or Close as Fail." };
  const comment = input.comment.trim().slice(0, 4000) || null;
  if (input.result === "fail" && !comment) return { error: "Write what must be reworked." };
  if (input.result === "close" && !comment) return { error: "Write why the case is closed as failed." };
  const finalOdometer = num(input.finalOdometer);
  if (finalOdometer == null) return { error: "Enter the current odometer." };
  if (finalOdometer != null && (finalOdometer > 3_000_000 || (odometerIn != null && finalOdometer < odometerIn))) return { error: "The current odometer must not be lower than the odometer in." };
  // Technicians: accounts of this branch (checked) or names typed in.
  const ids = input.technicians.map((t) => t.id).filter((x): x is string => !!x);
  const { data: accounts } = ids.length ? await createAdminClient().from("self_audit_users").select("id").in("id", ids).eq("role", "technician").eq("branch_id", branchId) : { data: [] };
  const ok = new Set((accounts ?? []).map((a) => a.id));
  const seen = new Set<string>();
  const technicians: QcTechnician[] = [];
  for (const t of input.technicians.slice(0, 10)) {
    const name = String(t.name ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    technicians.push({ id: t.id && ok.has(t.id) ? t.id : null, name });
  }
  if (!technicians.length) return { error: "Choose the technician." };
  // A case closed as failed carries its root cause analysis: the 5 Whys, root cause, solution and the person it is assigned to.
  let rca: CleanRca | null = null;
  if (input.result === "close") {
    const missing = rcaMissing(input.rca);
    if (missing || !input.rca) return { error: missing ?? "Fill in the root cause analysis." };
    const given = input.rca;
    const who = (await branchAssignees(branchId)).find((a) => a.id === given.assignedTo);
    if (!who) return { error: "Choose who the case is assigned to - a team leader or workshop supervisor of this branch." };
    // The database change (migration 0199) must be in before a case is closed: nothing is saved without it.
    const probe = await createAdminClient().from("self_audit_qc_checks").select("rca_root_cause").limit(1);
    if (probe.error) return { error: "Closing a case as failed is not available yet - the database needs an update (ask the warranty officer)." };
    rca = {
      rca_whys: given.whys.slice(0, QC_WHYS).map((w) => String(w).replace(/\s+/g, " ").trim().slice(0, 600)),
      rca_root_cause: given.rootCause.trim().slice(0, 3000),
      rca_solution: given.solution.trim().slice(0, 3000),
      rca_assigned_to: who.id,
      rca_assigned_name: who.name,
      rca_assigned_role: who.role,
    };
  }
  return { result: input.result, comment, finalOdometer, technicians, rca };
}
type CleanRca = { rca_whys: string[]; rca_root_cause: string; rca_solution: string; rca_assigned_to: string; rca_assigned_name: string; rca_assigned_role: string };

/** Quality controller: records a QC (its first test) with the files attached. */
export async function submitQc(input: QcNewInput): Promise<{ id?: string; error?: string }> {
  try {
    const { user, branch, name } = await controller();
    const wip = normalizeWip(input.wip, branch.code ?? "");
    if (!wip) return { error: "Enter the WIP number (5 digits)." };
    const odometerIn = num(input.odometerIn);
    if (odometerIn == null || odometerIn > 3_000_000) return { error: "Enter the odometer in." };
    if (!QC_PURPOSE_GROUPS.some((p) => p.key === input.purpose)) return { error: "Choose the purpose of the QC test." };
    if (!QC_REPAIR_TYPES.some((p) => p.key === input.repairType)) return { error: "Choose the repair type." };
    const model = input.model.trim().slice(0, 60);
    if (!model) return { error: "Choose the vehicle model." };
    const teamLeader = input.teamLeader.trim().slice(0, 120) || null;
    if (!teamLeader) return { error: "Choose the team leader." };
    const r = await cleanResult(input, branch.id, odometerIn);
    if ("error" in r) return { error: r.error };
    const sheetCheck = checkedSheet(input.checklist, input.repairType);
    if ("error" in sheetCheck) return { error: sheetCheck.error };

    // Files are optional: Google Drive is only reached when some were attached.
    const hasFiles = input.driveFileIds.length > 0;
    const folder = hasFiles ? await qcFolder(branch, wip) : null;
    const files = folder ? await verifiedFiles(folder, input.driveFileIds) : [];
    // Files uploaded while another WIP number was typed: found in that WIP's QC folder and moved to this one.
    for (const other of hasFiles ? [...new Set((input.uploadWips ?? []).map((w) => normalizeWip(w, branch.code ?? "")))] : []) {
      if (!other || other === wip || !folder) continue;
      const { data: known } = await createAdminClient().from("self_audit_drive_folders").select("drive_id").eq("key", qcFolderKey(branch.id, other)).maybeSingle();
      if (!known) continue;
      const stray = await verifiedFiles(known.drive_id, input.driveFileIds.filter((id) => !files.some((f) => f.id === id)));
      for (const f of stray) {
        await moveDriveFile(f.id, known.drive_id, folder);
        files.push(f);
      }
    }
    const now = new Date().toISOString();
    const admin = createAdminClient();
    // A submitted QC that was put back to Saved keeps its number.
    const number = input.draftId ? (await reopenedOf(input.draftId, branch.id))?.qcNo : undefined;
    const vin = input.vin.toUpperCase().replace(/\s+/g, "").slice(0, 60);
    const row: Database["public"]["Tables"]["self_audit_qc_checks"]["Insert"] = {
        branch_id: branch.id,
        wip_no: wip,
        model,
        odometer_in: odometerIn,
        purpose: input.purpose as never,
        repair_type: input.repairType as never,
        team_leader: teamLeader,
        replaced_parts: input.replacedParts.trim().slice(0, 4000) || null,
        defect_description: input.defectDescription.trim().slice(0, 4000) || null,
        status: STATUS_OF[r.result],
        attempts: 1,
        final_odometer: r.finalOdometer,
        passed_at: r.result === "pass" ? now : null,
        closed_at: r.result === "fail" ? null : now,
        drive_folder_id: folder,
        controller_id: user.id,
        controller_name: name,
        ...(number ? { qc_no: number } : {}),
        ...(r.rca ?? {}),
    };
    let { data: check, error } = await admin
      .from("self_audit_qc_checks")
      .insert({ ...row, ...(vin ? { vin } : {}) })
      .select("id")
      .single();
    // Until the "closed" database change (migration 0174) is in, the QC is saved without its closing time.
    if (error && /closed_at/i.test(error.message)) {
      const { closed_at: _closedAt, ...older } = row;
      void _closedAt;
      ({ data: check, error } = await admin.from("self_audit_qc_checks").insert({ ...older, ...(vin ? { vin } : {}) }).select("id").single());
    }
    if (error || !check) return { error: notYet(error?.message) ?? "Could not save the QC." };
    // The VIN and the service advisor (the owning operator) come from the reports (Open WIPs, then the invoicing labor lines); later once the WIP shows up there.
    await fillMissingQcVins([check.id]);
    const { data: test, error: testError } = await insertTest(
      { check_id: check.id, attempt_no: 1, result: r.result, comment: r.comment, technicians: r.technicians, final_odometer: r.finalOdometer, tested_by: user.id, tested_by_name: name },
      sheetCheck.sheet
    );
    if (testError || !test) return { id: check.id, error: testError?.message ?? "Could not save the test." };
    // The "Repair / Replace" items go to the WIP's service advisor, to agree with the customer.
    await recordQcFindings(check.id, sheetCheck.sheet);
    if (files.length) await admin.from("self_audit_qc_files").insert(files.map((f) => ({ check_id: check.id, test_id: test.id, drive_file_id: f.id, file_name: f.name.slice(0, 300), mime_type: f.mimeType, size_bytes: f.size, uploaded_by: user.id })));
    revalidateAll();
    if (input.draftId) await dropDraft({ id: input.draftId, branchId: branch.id });
    return { id: check.id };
  } catch (e) {
    return { error: driveError(e) };
  }
}

/** Quality controller: tests a failed vehicle again (after the workshop read his notes) - pass, or fail again. */
export async function retestQc(checkId: string, input: QcResultInput): Promise<{ error?: string }> {
  try {
    const { user, branch, name } = await controller();
    const check = await failedCheck(checkId, branch.id);
    if (!check) return { error: "QC not found." };
    if (check.status !== "failed") return { error: "This case is closed already." };
    const r = await cleanResult(input, branch.id, check.odometer_in);
    if ("error" in r) return { error: r.error };
    // Closing the case as failed (no retest) does not need the inspection sheet: what was answered is kept.
    const sheetCheck = input.result === "close" ? { sheet: cleanChecklist(input.checklist, check.repair_type ?? "") } : checkedSheet(input.checklist, check.repair_type);
    if ("error" in sheetCheck) return { error: sheetCheck.error };
    const admin = createAdminClient();
    const attempt = check.attempts + 1;
    const { data: test, error } = await insertTest(
      { check_id: check.id, attempt_no: attempt, result: r.result, comment: r.comment, technicians: r.technicians, final_odometer: r.finalOdometer, tested_by: user.id, tested_by_name: name },
      sheetCheck.sheet
    );
    if (error || !test) return { error: error?.code === "23505" ? "Someone tested this vehicle just now - reload the page." : (notYet(error?.message) ?? "Could not save the test.") };
    const now = new Date().toISOString();
    const update = { attempts: attempt, status: STATUS_OF[r.result], final_odometer: r.finalOdometer, passed_at: r.result === "pass" ? now : null, updated_at: now, ...(r.rca ?? {}) };
    const { error: updateError } = await admin.from("self_audit_qc_checks").update({ ...update, closed_at: r.result === "fail" ? null : now }).eq("id", check.id);
    if (updateError) await admin.from("self_audit_qc_checks").update(update).eq("id", check.id);
    const folder = input.driveFileIds.length ? (check.drive_folder_id ?? (await qcFolder(branch, check.wip_no))) : null;
    const files = folder ? await verifiedFiles(folder, input.driveFileIds) : [];
    if (files.length) await admin.from("self_audit_qc_files").insert(files.map((f) => ({ check_id: check.id, test_id: test.id, drive_file_id: f.id, file_name: f.name.slice(0, 300), mime_type: f.mimeType, size_bytes: f.size, uploaded_by: user.id })));
    await recordQcFindings(check.id, sheetCheck.sheet);
    await dropDraft({ checkId: check.id });
    revalidateAll();
    return {};
  } catch (e) {
    return { error: driveError(e) };
  }
}


// ---------------------------------------------------------------- drafts (save part-way, complete later)

type DraftDb = { from: (t: string) => ReturnType<ReturnType<typeof createAdminClient>["from"]> };
const draftsTable = () => (createAdminClient() as unknown as DraftDb).from("self_audit_qc_drafts");
const notReady = (m: string | undefined) => (m && /qc_drafts/i.test(m) ? "Save is not available yet - the database needs an update (ask the warranty officer)." : m);

/** Kept by the server only: a saved QC that had been submitted before (its number and the record as it was). */
type Reopened = { qcNo?: string; [k: string]: unknown };

async function reopenedOf(draftId: string, branchId: string): Promise<Reopened | null> {
  const { data } = await draftsTable().select("data").eq("id", draftId).eq("branch_id", branchId).maybeSingle();
  const r = (data as { data?: { reopened?: Reopened } } | null)?.data?.reopened;
  return r && /^QC-\d{6,}$/.test(String(r.qcNo ?? "")) ? r : null;
}

async function dropDraft(where: { id?: string; branchId?: string; checkId?: string }) {
  try {
    if (where.id && where.branchId) await draftsTable().delete().eq("id", where.id).eq("branch_id", where.branchId);
    else if (where.checkId) await draftsTable().delete().eq("check_id", where.checkId).eq("kind", "retest");
  } catch {
    // a draft left behind is harmless
  }
}

/**
 * Quality controller: keeps the form as it is (answers, sheet, the files already uploaded) to finish later. A new QC's
 * draft has its own id; a retest's draft is one per QC. Nothing is checked - it is not submitted.
 */
export async function saveQcDraft(input: { id?: string | null; kind: "new" | "retest"; checkId?: string | null; data: unknown }): Promise<{ id?: string; savedAt?: string; error?: string }> {
  try {
    const { user, branch } = await controller();
    const json = JSON.stringify(input.data ?? {});
    if (json.length > 300_000) return { error: "This draft is too large to save." };
    const data = JSON.parse(json) as Record<string, unknown>;
    // Never from the browser; kept from the saved one when it is saved again.
    delete data.reopened;
    const wip = typeof data.wip === "string" ? data.wip.replace(/\D/g, "").slice(0, 5) || null : null;
    if (input.kind === "new" && (!wip || wip.length !== 5)) return { error: "Enter the WIP number (5 digits) before saving." };
    const now = new Date().toISOString();
    if (input.kind === "retest") {
      const check = input.checkId ? await failedCheck(input.checkId, branch.id) : null;
      if (!check || check.status !== "failed") return { error: "QC not found." };
      // One saved retest per QC: update it when there is one, else add it.
      const { data: had } = await draftsTable().select("id").eq("check_id", check.id).eq("kind", "retest").maybeSingle();
      const { data: row, error } = had
        ? await draftsTable().update({ controller_id: user.id, data, updated_at: now } as never).eq("id", (had as { id: string }).id).select("id").single()
        : await draftsTable().insert({ branch_id: branch.id, controller_id: user.id, kind: "retest", check_id: check.id, wip: check.wip_no, data } as never).select("id").single();
      if (error || !row) return { error: notReady(error?.message) ?? "Could not save." };
      return { id: (row as { id: string }).id, savedAt: now };
    }
    if (input.id) {
      const reopened = await reopenedOf(input.id, branch.id);
      if (reopened) data.reopened = reopened;
      const { data: row, error } = await draftsTable().update({ data, wip, controller_id: user.id, updated_at: now } as never).eq("id", input.id).eq("branch_id", branch.id).select("id").maybeSingle();
      if (error) return { error: notReady(error.message) };
      if (row) return { id: (row as { id: string }).id, savedAt: now };
    }
    const { data: row, error } = await draftsTable().insert({ branch_id: branch.id, controller_id: user.id, kind: "new", wip, data } as never).select("id").single();
    if (error || !row) return { error: notReady(error?.message) ?? "Could not save." };
    revalidatePath("/qc");
    return { id: (row as { id: string }).id, savedAt: now };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save." };
  }
}

/** Quality controller: submits one saved QC as it is (the list submits several, one after another). */
export async function submitSavedQc(id: string): Promise<{ error?: string }> {
  const { branch } = await controller();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Saved QC not found." };
  const { data: row } = await draftsTable().select("data").eq("id", id).eq("branch_id", branch.id).eq("kind", "new").maybeSingle();
  if (!row) return { error: "Not found - it was submitted or deleted already." };
  const d = ((row as { data?: NewQcDraftData }).data ?? {}) as NewQcDraftData;
  const missing = newDraftMissing(d);
  if (missing) return { error: `Not finished: ${missing}. Press Continue to complete it.` };
  const files = d.files ?? [];
  const r = await submitQc({
    wip: d.wip ?? "",
    uploadWips: [...new Set(files.map((f) => f.wip).filter((w): w is string => !!w))],
    vin: d.vin ?? "",
    odometerIn: d.odometerIn ?? "",
    purpose: "quality_control", // the form no longer asks: a QC is always Quality Control
    model: d.model ?? "",
    teamLeader: d.teamLeader ?? "",
    replacedParts: d.replacedParts ?? "",
    defectDescription: d.defectDescription ?? "",
    repairType: d.repairType ?? "",
    result: d.result as "pass" | "fail" | "close",
    comment: d.comment ?? "",
    finalOdometer: d.finalOdometer ?? "",
    technicians: d.technicians ?? [],
    driveFileIds: files.map((f) => f.driveId),
    checklist: { ...d.checklist, repairType: d.repairType ?? "" },
    rca: d.result === "close" ? d.rca : undefined,
    draftId: id,
  });
  return { error: r.error };
}

/** Quality controller: throws a saved draft away (its uploaded files stay in the WIP's Drive folder). */
export async function deleteQcDraft(id: string): Promise<{ error?: string }> {
  const { branch } = await controller();
  await dropDraft({ id, branchId: branch.id });
  revalidatePath("/qc");
  return {};
}
