"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { MAINT_PHOTO_BUCKET, maintRights, maintTable } from "@/lib/maintenance/server";
import { MAINT_ACCESS_ROLES, cleanItems, type MaintAccess, type MaintItem } from "@/lib/maintenance/specs";

const UUID = /^[0-9a-f-]{36}$/i;

/** Saves one model (new when there is no id): its name and rows. Those the warranty officers allow (officers and, by default, the technical team). */
export async function saveMaintModel(input: { id?: string | null; name: string; items: MaintItem[] }): Promise<{ id?: string; error?: string }> {
  const user = await getCurrentUser();
  if (!user || !(await maintRights(user)).edit) return { error: "You are not allowed to edit this - ask the warranty officer." };
  const name = String(input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!name) return { error: "Type the model name." };
  const values = { name, items: cleanItems(input.items), updated_by_name: user.full_name || user.email, updated_at: new Date().toISOString() };
  let result;
  if (input.id) {
    if (!UUID.test(input.id)) return { error: "Not found." };
    result = await maintTable().update(values).eq("id", input.id).select("id").maybeSingle();
  } else {
    const { data: last } = await maintTable().select("sort").order("sort", { ascending: false }).limit(1).maybeSingle();
    result = await maintTable().insert({ ...values, sort: ((last?.sort as number | undefined) ?? 0) + 1 }).select("id").single();
  }
  if (result.error) return { error: result.error.code === "23505" ? "A model with this name is there already." : result.error.message };
  if (!result.data) return { error: "Not found - reload the page." };
  revalidatePath("/", "layout");
  return { id: result.data.id as string };
}

export async function deleteMaintModel(id: string): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user || !(await maintRights(user)).edit) return { error: "You are not allowed to edit this - ask the warranty officer." };
  if (!UUID.test(id)) return { error: "Not found." };
  const { error } = await maintTable().delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return {};
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const admin = () => createAdminClient() as any;

/** The model's photo (a JPEG made smaller in the browser), in place of the one before. Those who may edit. */
export async function saveMaintPhoto(id: string, base64: string, mime: string): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user || !(await maintRights(user)).edit) return { error: "You are not allowed to add photos - ask the warranty officer." };
  if (!UUID.test(id)) return { error: "Not found." };
  if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) return { error: "A JPG, PNG or WebP photo, please." };
  const bytes = Buffer.from(String(base64 ?? ""), "base64");
  if (!bytes.length || bytes.length > 5 * 1024 * 1024) return { error: "The photo is too big (5 MB at most)." };
  const { data: row, error: readError } = await maintTable().select("photo_path").eq("id", id).maybeSingle();
  if (readError) return { error: "Photos need migration 0222 first." };
  if (!row) return { error: "Not found - reload the page." };
  const path = `${id}/${Date.now()}.${mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg"}`;
  const { error } = await admin().storage.from(MAINT_PHOTO_BUCKET).upload(path, bytes, { contentType: mime });
  if (error) return { error: error.message };
  const saved = await maintTable().update({ photo_path: path, updated_by_name: user.full_name || user.email, updated_at: new Date().toISOString() }).eq("id", id);
  if (saved.error) return { error: saved.error.message };
  if (row.photo_path) await admin().storage.from(MAINT_PHOTO_BUCKET).remove([row.photo_path]);
  revalidatePath("/", "layout");
  return {};
}

export async function removeMaintPhoto(id: string): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user || !(await maintRights(user)).edit) return { error: "You are not allowed to change photos." };
  if (!UUID.test(id)) return { error: "Not found." };
  const { data: row } = await maintTable().select("photo_path").eq("id", id).maybeSingle();
  if (!row?.photo_path) return {};
  await maintTable().update({ photo_path: null }).eq("id", id);
  await admin().storage.from(MAINT_PHOTO_BUCKET).remove([row.photo_path]);
  revalidatePath("/", "layout");
  return {};
}

/** Who sees the page, who sees the part numbers and who edits, per role. Warranty officers only. */
export async function saveMaintAccess(rows: MaintAccess[]): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user || !(await maintRights(user)).manage) return { error: "Only the warranty officers set this." };
  const known = new Set(MAINT_ACCESS_ROLES.map((r) => r.role));
  const by = user.full_name || user.email;
  const now = new Date().toISOString();
  const values = (rows ?? []).filter((r) => known.has(r.role)).map((r) => ({ role: r.role, can_view: !!r.canView, see_parts: !!r.seeParts, can_edit: !!r.canEdit, updated_by_name: by, updated_at: now }));
  const { error } = await admin().from("self_audit_maint_access").upsert(values, { onConflict: "role" });
  if (error) return { error: error.code === "42P01" ? "This needs migration 0222 first." : error.message };
  revalidatePath("/", "layout");
  return {};
}
