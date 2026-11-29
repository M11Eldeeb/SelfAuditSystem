"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { canSubmit } from "@/lib/reopenings";
import { runAiChecks } from "@/lib/ai-check";
import { claimDocsFolder, driveIdOf, isDrivePath, syncSelfAuditDocsToDrive } from "@/lib/self-audit-drive";
import { driveFileInfo } from "@/lib/tech-claims/drive";
import { MAX_MULTI_FILES, MULTI_PHOTO_TYPES } from "@/lib/photo-types";

export type SaveAuditState = { error?: string; success?: string } | undefined;

export async function saveAudit(
  assignmentId: string,
  _prev: SaveAuditState,
  formData: FormData
): Promise<SaveAuditState> {
  const user = await requireRole("branch_admin");
  const supabase = await createClient();

  const { data: assignment } = await supabase
    .from("self_audit_audit_assignments")
    .select("*")
    .eq("id", assignmentId)
    .single();

  if (!assignment || assignment.branch_id !== user.branch_id) {
    return { error: "Audit not found." };
  }
  if (assignment.status !== "not_started" && assignment.status !== "in_progress") {
    return { error: assignment.status === "expired" ? "The time to submit this claim is over." : "This audit has already been submitted and can no longer be edited." };
  }
  if (!(await canSubmit(assignment.cycle_id, assignment.branch_id))) {
    return { error: "The time to submit this claim is over." };
  }

  const [{ data: questions }, { data: photoTypes }, { data: existingAnswers }, { data: existingPhotos }] =
    await Promise.all([
      supabase.from("self_audit_audit_questions").select("*").eq("scope", "claim").order("sort_order"),
      supabase.from("self_audit_audit_photo_types").select("*").eq("scope", "claim").order("sort_order"),
      supabase.from("self_audit_audit_answers").select("*").eq("assignment_id", assignmentId),
      supabase.from("self_audit_audit_photos").select("*").eq("assignment_id", assignmentId),
    ]);

  const intent = String(formData.get("intent") ?? "draft");

  const answerRows = (questions ?? [])
    .map((q) => {
      const answerValue = formData.get(`answer_${q.id}`);
      const conditionalValue = formData.get(`conditional_${q.id}`);
      return {
        assignment_id: assignmentId,
        question_id: q.id,
        answer_value: answerValue ? String(answerValue) : null,
        conditional_value: conditionalValue ? String(conditionalValue) : null,
      };
    })
    .filter((r) => r.answer_value !== null);

  if (answerRows.length > 0) {
    const { error } = await supabase
      .from("self_audit_audit_answers")
      .upsert(answerRows, { onConflict: "assignment_id,question_id" });
    if (error) return { error: error.message };
  }

  const noteText = formData.get("note");
  if (noteText !== null) {
    await supabase
      .from("self_audit_audit_notes")
      .upsert(
        { assignment_id: assignmentId, note_text: String(noteText).trim() || null },
        { onConflict: "assignment_id" }
      );
  }

  // The file itself is already uploaded client-side (PhotoUploadField) straight to
  // Supabase Storage - Vercel hard-caps a serverless function's request body at
  // 4.5MB regardless of Next's bodySizeLimit config, which a scanned PDF or a
  // few phone photos can easily exceed. Only the resulting path arrives here.
  const uploadedPhotoTypeIds = new Set((existingPhotos ?? []).map((p) => p.photo_type_id));
  const savedRows = [...(existingPhotos ?? [])];
  for (const pt of photoTypes ?? []) {
    const multi = MULTI_PHOTO_TYPES.has(pt.id);
    // A single-file type takes the last file sent; a multi-file type takes them all (each once).
    const sent = formData.getAll(`photo_path_${pt.id}`).filter((v): v is string => typeof v === "string" && isDrivePath(v));
    const paths = multi ? [...new Set(sent)] : sent.slice(-1);
    for (const path of paths) {
      const driveId = driveIdOf(path);
      const row = savedRows.find((p) => p.photo_type_id === pt.id && (p.drive_file_id === driveId || (isDrivePath(p.storage_path) && driveIdOf(p.storage_path) === driveId)));
      if (row && !row.deleted_at) continue; // already saved (the page still holds it after a "Save draft")
      const [info, folder] = await Promise.all([driveFileInfo(driveId).catch(() => null), claimDocsFolder(assignmentId).catch(() => null)]);
      if (!info || !folder || !info.parents.includes(folder)) return { error: `"${pt.label}" did not reach Google Drive - please upload it again.` };
      if (multi) {
        const have = savedRows.filter((p) => p.photo_type_id === pt.id && !p.deleted_at).length;
        if (have >= MAX_MULTI_FILES) return { error: `"${pt.label}": up to ${MAX_MULTI_FILES} files.` };
        const { data: added, error: photoRowError } = await supabase
          .from("self_audit_audit_photos")
          .insert({ assignment_id: assignmentId, photo_type_id: pt.id, storage_path: path, drive_file_id: driveId })
          .select("*")
          .single();
        if (photoRowError || !added) return { error: photoRowError?.message ?? `"${pt.label}" could not be saved.` };
        savedRows.push(added);
      } else {
        // The type's one row: replaced by the new file (no ON CONFLICT - a multi-file type has no unique key).
        const current = savedRows.find((p) => p.photo_type_id === pt.id);
        const values = { storage_path: path, drive_file_id: driveId, deleted_at: null };
        if (current) {
          const { error: photoRowError } = await supabase.from("self_audit_audit_photos").update(values).eq("id", current.id);
          if (photoRowError) return { error: photoRowError.message };
          Object.assign(current, values);
        } else {
          const { data: added, error: photoRowError } = await supabase
            .from("self_audit_audit_photos")
            .insert({ assignment_id: assignmentId, photo_type_id: pt.id, ...values })
            .select("*")
            .single();
          if (photoRowError || !added) return { error: photoRowError?.message ?? `"${pt.label}" could not be saved.` };
          savedRows.push(added);
        }
      }
      uploadedPhotoTypeIds.add(pt.id);
    }
  }
  // A copy of the documents goes to Google Drive once the response is sent (Self Audit Documents / month / branch / claim).
  after(() => syncSelfAuditDocsToDrive({ assignmentId }).catch((err) => console.error("Drive copy failed", assignmentId, err)));

  let newStatus: "in_progress" | "submitted" = "in_progress";

  if (intent === "submit") {
    const finalAnswers = new Map<string, string | null>();
    (existingAnswers ?? []).forEach((a) => finalAnswers.set(a.question_id, a.answer_value));
    answerRows.forEach((a) => finalAnswers.set(a.question_id, a.answer_value));

    const missingQuestions = (questions ?? []).filter((q) => q.required && !finalAnswers.get(q.id));
    const missingPhotos = (photoTypes ?? []).filter((p) => p.required && !uploadedPhotoTypeIds.has(p.id));

    if (missingQuestions.length > 0 || missingPhotos.length > 0) {
      return {
        error: `Cannot submit yet - missing: ${[
          ...missingQuestions.map((q) => q.text),
          ...missingPhotos.map((p) => p.label),
        ].join("; ")}`,
      };
    }
    newStatus = "submitted";
  }

  await supabase
    .from("self_audit_audit_assignments")
    .update({
      status: newStatus,
      ...(newStatus === "submitted"
        ? { submitted_at: new Date().toISOString(), submitted_by: user.id }
        : {}),
    })
    .eq("id", assignmentId);

  revalidatePath(`/audit/${assignmentId}`);
  revalidatePath("/audit");

  if (newStatus === "submitted") {
    // Runs after the response is sent, so it doesn't block the branch admin's redirect,
    // while still keeping the serverless function alive until it finishes (see Next's `after`).
    after(() => runAiChecks(assignmentId).catch((err) => console.error("AI check failed", assignmentId, err)));
    redirect("/audit");
  }

  return { success: "Draft saved." };
}
