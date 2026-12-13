"use server";

import { randomUUID } from "node:crypto";
import { requireAnyUser, type CurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { MANUAL_PAGE } from "@/lib/page-access";

/**
 * Warranty Manual (migration 0227): how-to guides for the warranty operations. Warranty officers write them; other roles
 * and people see them once the officers open the page to them on Page access ("View only" reads, "View & edit" also writes).
 */
const BUCKET = "warranty-manuals";
const MAX_BYTES = 50 * 1024 * 1024;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const manuals = () => (createAdminClient() as any).from("self_audit_manuals");

export type ManualMedia = { path: string; kind: "image" | "video" | "file"; name: string; url?: string };
export type ManualStep = { id: string; title: string; body: string; media: ManualMedia[] };
export type Manual = {
  id: string;
  title: string;
  category: string;
  summary: string;
  requirements: string[];
  steps: ManualStep[];
  media: ManualMedia[];
  published: boolean;
  createdBy: string | null;
  updatedBy: string | null;
  updatedAt: string;
};
export type ManualListItem = Pick<Manual, "id" | "title" | "category" | "summary" | "published" | "updatedBy" | "updatedAt"> & { steps: number; videos: number; photos: number };
export type ManualInput = Omit<Manual, "createdBy" | "updatedBy" | "updatedAt" | "id"> & { id?: string };

type Row = {
  id: string;
  title: string;
  category: string;
  summary: string | null;
  requirements: string[] | null;
  steps: ManualStep[] | null;
  media: ManualMedia[] | null;
  published: boolean;
  created_by_name: string | null;
  updated_by_name: string | null;
  updated_at: string;
};

/** What this person may do here: officers write; others as the officers set the page for them (hidden until opened). */
function rightsOf(user: CurrentUser): { view: boolean; edit: boolean } {
  const blocked = !!user.viewedBy || !!user.managerKind || !!user.viewOnly;
  if (user.role === "officer") return { view: true, edit: !blocked };
  const level = user.pageAccess?.[MANUAL_PAGE] ?? "edit";
  return { view: level !== "hidden", edit: level === "edit" && !blocked };
}

async function rights() {
  const user = await requireAnyUser();
  return { user, ...rightsOf(user) };
}

const missing = (m: string) => /relation|does not exist|schema cache/i.test(m);
const allMedia = (r: Pick<Row, "steps" | "media">) => [...(r.media ?? []), ...(r.steps ?? []).flatMap((s) => s.media ?? [])];

export async function getManualList(): Promise<{ items: ManualListItem[]; canEdit: boolean; error?: string }> {
  const r = await rights();
  if (!r.view) return { items: [], canEdit: false, error: "The Warranty Manual is not open to you." };
  const { data, error } = await manuals().select("*").order("category").order("title");
  if (error) return { items: [], canEdit: r.edit, error: missing(error.message) ? "The Warranty Manual needs migration 0227 first." : error.message };
  const items = ((data ?? []) as Row[])
    // Drafts only for the people who write.
    .filter((m) => m.published || r.edit)
    .map((m) => {
      const media = allMedia(m);
      return {
        id: m.id,
        title: m.title,
        category: m.category,
        summary: m.summary ?? "",
        published: m.published,
        updatedBy: m.updated_by_name,
        updatedAt: m.updated_at,
        steps: (m.steps ?? []).length,
        videos: media.filter((x) => x.kind === "video").length,
        photos: media.filter((x) => x.kind === "image").length,
      };
    });
  return { items, canEdit: r.edit };
}

/** One guide, with short-lived links (2 hours) to its photos, videos and files. */
export async function getManual(id: string): Promise<{ manual?: Manual; error?: string }> {
  const r = await rights();
  if (!r.view) return { error: "The Warranty Manual is not open to you." };
  const { data, error } = await manuals().select("*").eq("id", id).maybeSingle();
  if (error) return { error: error.message };
  const m = data as Row | null;
  if (!m || (!m.published && !r.edit)) return { error: "This guide is not there any more." };
  const paths = allMedia(m).map((x) => x.path);
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await createAdminClient().storage.from(BUCKET).createSignedUrls(paths, 7200);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }
  const withUrl = (list: ManualMedia[] | null) => (list ?? []).map((x) => ({ ...x, url: urls.get(x.path) }));
  return {
    manual: {
      id: m.id,
      title: m.title,
      category: m.category,
      summary: m.summary ?? "",
      requirements: m.requirements ?? [],
      steps: (m.steps ?? []).map((s) => ({ ...s, media: withUrl(s.media) })),
      media: withUrl(m.media),
      published: m.published,
      createdBy: m.created_by_name,
      updatedBy: m.updated_by_name,
      updatedAt: m.updated_at,
    },
  };
}

const KINDS = new Set(["image", "video", "file"]);
const cleanMedia = (list: unknown): ManualMedia[] =>
  (Array.isArray(list) ? list : [])
    .filter((x): x is ManualMedia => !!x && typeof x.path === "string" && x.path.startsWith("manuals/") && KINDS.has(x.kind))
    .slice(0, 30)
    .map((x) => ({ path: x.path, kind: x.kind, name: String(x.name ?? "").slice(0, 200) }));

/** Uploads go straight from the browser to storage: a one-time upload link for one file. */
export async function manualUploadUrl(fileName: string, size: number): Promise<{ path?: string; token?: string; error?: string }> {
  const r = await rights();
  if (!r.edit) return { error: "Only the people who write the manual add files." };
  if (size > MAX_BYTES) return { error: "A file can be up to 50 MB - shorten or compress the video." };
  const ext = (fileName.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? "bin").toLowerCase();
  const path = `manuals/${randomUUID()}.${ext}`;
  const { data, error } = await createAdminClient().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { error: /bucket/i.test(error?.message ?? "") ? "The Warranty Manual needs migration 0227 first." : (error?.message ?? "Could not prepare the upload.") };
  return { path: data.path, token: data.token };
}

export async function saveManual(input: ManualInput): Promise<{ id?: string; error?: string }> {
  const r = await rights();
  if (!r.edit) return { error: "Only the people who write the manual change it." };
  const title = String(input.title ?? "").trim().slice(0, 200);
  if (!title) return { error: "Give the guide a subject." };
  const steps: ManualStep[] = (Array.isArray(input.steps) ? input.steps : []).slice(0, 60).map((s) => ({
    id: typeof s.id === "string" && s.id ? s.id.slice(0, 40) : randomUUID(),
    title: String(s.title ?? "").trim().slice(0, 300),
    body: String(s.body ?? "").trim().slice(0, 6000),
    media: cleanMedia(s.media),
  })).filter((s) => s.title || s.body || s.media.length);
  const row = {
    title,
    category: String(input.category ?? "").trim().slice(0, 80) || "General",
    summary: String(input.summary ?? "").trim().slice(0, 2000) || null,
    requirements: (Array.isArray(input.requirements) ? input.requirements : []).map((x) => String(x).trim().slice(0, 500)).filter(Boolean).slice(0, 40),
    steps,
    media: cleanMedia(input.media),
    published: !!input.published,
    updated_by_name: r.user.full_name || r.user.email,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { data: old } = await manuals().select("steps, media").eq("id", input.id).maybeSingle();
    if (!old) return { error: "This guide is not there any more." };
    const { error } = await manuals().update(row).eq("id", input.id);
    if (error) return { error: error.message };
    // Files taken out of the guide are deleted.
    const keep = new Set(allMedia(row).map((x) => x.path));
    const gone = allMedia(old as Row).map((x) => x.path).filter((p) => !keep.has(p));
    if (gone.length) await createAdminClient().storage.from(BUCKET).remove(gone);
    return { id: input.id };
  }
  const { data, error } = await manuals().insert({ ...row, created_by_name: row.updated_by_name }).select("id").single();
  if (error) return { error: missing(error.message) ? "The Warranty Manual needs migration 0227 first." : error.message };
  return { id: (data as { id: string }).id };
}

export async function deleteManual(id: string): Promise<{ error?: string }> {
  const r = await rights();
  if (!r.edit) return { error: "Only the people who write the manual delete guides." };
  const { data: old } = await manuals().select("steps, media").eq("id", id).maybeSingle();
  if (!old) return {};
  const { error } = await manuals().delete().eq("id", id);
  if (error) return { error: error.message };
  const paths = allMedia(old as Row).map((x) => x.path);
  if (paths.length) await createAdminClient().storage.from(BUCKET).remove(paths);
  return {};
}

/** A file uploaded in the editor and then taken out before saving: deleted (only files no saved guide uses). */
export async function discardManualFiles(paths: string[]): Promise<void> {
  const r = await rights();
  if (!r.edit) return;
  const asked = (paths ?? []).filter((p) => typeof p === "string" && p.startsWith("manuals/")).slice(0, 50);
  if (!asked.length) return;
  const { data } = await manuals().select("steps, media");
  const used = new Set(((data ?? []) as Row[]).flatMap((m) => allMedia(m).map((x) => x.path)));
  const gone = asked.filter((p) => !used.has(p));
  if (gone.length) await createAdminClient().storage.from(BUCKET).remove(gone);
}
