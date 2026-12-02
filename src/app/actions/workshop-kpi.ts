"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { workshopScope } from "@/lib/workshop-kpi/scope";
import { importLatestTechMail, importTechFile, techDb, type TechImportResult } from "@/lib/workshop-kpi/import";
import { daysOf } from "@/lib/workshop-kpi/kpi";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function editor(branchId: string) {
  const u = await getCurrentUser();
  if (!u || !/^[0-9a-f-]{36}$/i.test(branchId) || !workshopScope(u).canEdit(branchId)) return null;
  return u;
}

const done = (r: TechImportResult): { error?: string; note?: string } =>
  r.status === "imported"
    ? { note: `Imported: ${r.periods.join(", ")} (${r.rows} rows).` }
    : r.status === "unchanged"
      ? { note: "The newest e-mail was already read." }
      : r.status === "not-found"
        ? { error: 'No "Daily Technician Report" e-mail with an Excel file in the last 20 days.' }
        : r.status === "not-connected"
          ? { error: "The report mailbox is not connected (Warranty Invoicing connects it)." }
          : { error: r.error };

/** A warranty officer uploads the DMS Technicians Activity Report (or the daily report's workbook). */
export async function uploadTechReport(formData: FormData): Promise<{ error?: string; note?: string }> {
  const u = await getCurrentUser();
  if (!u || !workshopScope(u).canImport) return { error: "Only warranty officers upload the report." };
  const file = formData.get("file");
  if (!(file instanceof File) || !/\.xlsx$/i.test(file.name)) return { error: "Choose the report as an .xlsx file." };
  if (file.size > 25 * 1024 * 1024) return { error: "The file is too large." };
  const r = done(await importTechFile(await file.arrayBuffer(), { source: "upload", fileName: file.name, by: { id: u.id, name: u.full_name || u.email } }));
  revalidatePath("/", "layout");
  return r;
}

export async function checkTechMail(): Promise<{ error?: string; note?: string }> {
  const u = await getCurrentUser();
  if (!u || !workshopScope(u).canImport) return { error: "Only warranty officers do this." };
  const r = done(await importLatestTechMail({ force: true }));
  revalidatePath("/", "layout");
  return r;
}

/** A technician's settings: counted or not, normal hours per weekday (Sunday first), first and last day. */
export async function saveTechnician(branchId: string, code: string, input: { counted: boolean; week: number[]; starts: string | null; ends: string | null }): Promise<{ error?: string }> {
  const u = await editor(branchId);
  if (!u) return { error: "Only the branch's workshop supervisor sets this." };
  const week = (input.week ?? []).slice(0, 7).map((h) => Math.round(Math.min(24, Math.max(0, Number(h) || 0)) * 100) / 100);
  if (week.length !== 7) return { error: "Give the hours of all 7 days." };
  const starts = input.starts && DATE.test(input.starts) ? input.starts : null;
  const ends = input.ends && DATE.test(input.ends) ? input.ends : null;
  if (starts && ends && ends < starts) return { error: "The last day is before the first day." };
  const { data, error } = await techDb("self_audit_technicians")
    .update({ counted: !!input.counted, week_hours: week, starts, ends, updated_by_name: u.full_name || u.email, updated_at: new Date().toISOString() })
    .eq("branch_id", branchId)
    .eq("tech_code", String(code).slice(0, 40))
    .select("tech_code");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Technician not found." };
  revalidatePath("/", "layout");
  return {};
}

/**
 * Days that differ from the normal hours, for some technicians: `hours` null = back to normal. From - to: at most 92 days.
 */
export async function setTechDays(branchId: string, codes: string[], from: string, to: string, hours: number | null, reason: string): Promise<{ error?: string; days?: number }> {
  const u = await editor(branchId);
  if (!u) return { error: "Only the branch's workshop supervisor sets this." };
  if (!DATE.test(from) || !DATE.test(to) || to < from) return { error: "Choose the days." };
  const days = daysOf(from, to);
  if (days.length > 92) return { error: "At most 3 months at a time." };
  const list = [...new Set((codes ?? []).map((c) => String(c).slice(0, 40)))].slice(0, 100);
  if (!list.length) return { error: "Choose the technicians." };
  const del = await techDb("self_audit_tech_day_hours").delete().eq("branch_id", branchId).in("tech_code", list).gte("day", from).lte("day", to);
  if (del.error) return { error: del.error.message };
  if (hours != null) {
    const h = Math.round(Math.min(24, Math.max(0, Number(hours) || 0)) * 100) / 100;
    const rows = list.flatMap((tech_code) => days.map((day) => ({ branch_id: branchId, tech_code, day, hours: h, reason: String(reason ?? "").trim().slice(0, 40) || null, set_by_name: u.full_name || u.email })));
    const { error } = await techDb("self_audit_tech_day_hours").insert(rows);
    if (error) return { error: error.message };
  }
  revalidatePath("/", "layout");
  return { days: days.length };
}
