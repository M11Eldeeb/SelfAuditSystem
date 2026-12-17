"use server";

import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { requireAnyUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { DocsError, startDocsUpload } from "@/lib/documents/drive-docs";
import { driveFileInfo, trashDriveFile } from "@/lib/tech-claims/drive";
import { MANUAL_ROLES, MANUAL_TOOLS, seesStep, visibleBranches, whoList } from "@/lib/manual/roles";
import { MANUAL_BRANCH_DEPTH, MANUAL_MAX_BYTES, allManualMedia, manualFolder, manualRights, type ManualBranch, type ManualMedia } from "@/lib/manual/server";

/**
 * Warranty Manual (migration 0227): how-to guides for the warranty operations. Warranty officers write them; other roles
 * and people see them once the officers open the page to them on Page access ("View only" reads, "View & edit" also writes).
 * Photos, videos and files are kept in Google Drive (Warranty Documents / Warranty Manual) and shown through
 * /api/manual/file/<Drive id>.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const manuals = () => (createAdminClient() as any).from("self_audit_manuals");

export type { ManualBranch, ManualMedia };
/** A step; with `branches` it is a question / choice ("Is the car under warranty?" Yes / No, or scenarios). */
export type ManualStep = {
  id: string;
  title: string;
  body: string;
  media: ManualMedia[];
  branches?: ManualBranch[];
  /** Who does this step (a MANUAL_ROLES key), "" nobody in particular. */
  who?: string;
  /** Only these roles see the step's details (empty: everyone). Others see its title and who does it. */
  onlyFor?: string[];
  /** What the other roles see in the step instead of the details (e.g. "Email the data to the warranty team"). */
  othersText?: string;
  /** A calculator shown in the step (MANUAL_TOOLS key), e.g. "warranty_start". */
  tool?: string;
  /** Set by the server: the details are hidden from this reader. */
  hidden?: boolean;
};
export type Manual = {
  id: string;
  title: string;
  category: string;
  summary: string;
  requirements: string[];
  steps: ManualStep[];
  media: ManualMedia[];
  published: boolean;
  /** Who sees the guide (MANUAL_ROLES keys); empty: everyone the manual is open to. */
  onlyFor: string[];
  createdBy: string | null;
  updatedBy: string | null;
  updatedAt: string;
};
export type ManualListItem = Pick<Manual, "id" | "title" | "category" | "summary" | "published" | "updatedBy" | "updatedAt" | "onlyFor"> & { steps: number; videos: number; photos: number };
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
  only_for?: string[] | null;
  created_by_name: string | null;
  updated_by_name: string | null;
  updated_at: string;
};

async function rights() {
  const user = await requireAnyUser();
  return { user, ...manualRights(user) };
}

const missing = (m: string) => /relation|does not exist|schema cache/i.test(m);
// "Who sees this guide" needs migration 0235 (the only_for column).
const noAudience = (m: string) => /only_for/i.test(m);
const AUDIENCE_MSG = "Choosing who sees a guide needs migration 0235 first.";
const allMedia = allManualMedia;

export async function getManualList(): Promise<{ items: ManualListItem[]; canEdit: boolean; error?: string }> {
  const r = await rights();
  if (!r.view) return { items: [], canEdit: false, error: "The Warranty Manual is not open to you." };
  const { data, error } = await manuals().select("*").order("category").order("title");
  if (error) return { items: [], canEdit: r.edit, error: missing(error.message) ? "The Warranty Manual needs migration 0227 first." : error.message };
  const items = ((data ?? []) as Row[])
    // Drafts only for the people who write; a guide for some roles only, only for them.
    .filter((m) => (m.published || r.edit) && seesStep({ onlyFor: m.only_for }, r.user.role, r.edit))
    .map((m) => {
      const media = allMedia(m);
      return {
        id: m.id,
        title: m.title,
        category: m.category,
        summary: m.summary ?? "",
        published: m.published,
        onlyFor: m.only_for ?? [],
        updatedBy: m.updated_by_name,
        updatedAt: m.updated_at,
        steps: (m.steps ?? []).length,
        videos: media.filter((x) => x.kind === "video").length,
        photos: media.filter((x) => x.kind === "image").length,
      };
    });
  return { items, canEdit: r.edit };
}

/** One guide, with links to its photos, videos and files. */
export async function getManual(id: string): Promise<{ manual?: Manual; error?: string }> {
  const r = await rights();
  if (!r.view) return { error: "The Warranty Manual is not open to you." };
  const { data, error } = await manuals().select("*").eq("id", id).maybeSingle();
  if (error) return { error: error.message };
  const m = data as Row | null;
  if (!m || (!m.published && !r.edit) || !seesStep({ onlyFor: m.only_for }, r.user.role, r.edit)) return { error: "This guide is not there any more." };
  // A file for some roles only is left out for the others.
  const withUrl = (list: ManualMedia[] | null) => (list ?? []).filter((x) => seesStep(x, r.user.role, r.edit)).map((x) => ({ ...x, url: `/api/manual/file/${encodeURIComponent(x.id)}` }));
  // Cases for other roles only lose their details (every level).
  const urlBranches = (list: ManualBranch[] | undefined): ManualBranch[] => visibleBranches(list, r.user.role, r.edit).map(function url(b): ManualBranch {
    return { ...b, media: withUrl(b.media), branches: (b.branches ?? []).map(url) };
  });
  return {
    manual: {
      id: m.id,
      title: m.title,
      category: m.category,
      summary: m.summary ?? "",
      requirements: m.requirements ?? [],
      // A step for some roles only: the others see its title and who does it, not the details.
      steps: (m.steps ?? []).map((s) =>
        seesStep(s, r.user.role, r.edit) ? { ...s, media: withUrl(s.media), branches: urlBranches(s.branches) } : { id: s.id, title: s.title, body: "", media: [], branches: [], who: s.who, onlyFor: s.onlyFor, othersText: s.othersText ?? "", hidden: true },
      ),
      media: withUrl(m.media),
      published: m.published,
      onlyFor: m.only_for ?? [],
      createdBy: m.created_by_name,
      updatedBy: m.updated_by_name,
      updatedAt: m.updated_at,
    },
  };
}

const ROLE_KEYS = new Set(MANUAL_ROLES.map((r) => r.key));

/** A step's cases, and the cases inside a case, up to MANUAL_BRANCH_DEPTH levels. */
function cleanBranches(list: unknown, depth: number): ManualBranch[] {
  if (depth > MANUAL_BRANCH_DEPTH || !Array.isArray(list)) return [];
  return list.slice(0, 12).map((b) => ({
    id: typeof b?.id === "string" && b.id ? b.id.slice(0, 40) : randomUUID(),
    label: String(b?.label ?? "").trim().slice(0, 120) || "Option",
    body: String(b?.body ?? "").trim().slice(0, 6000),
    media: cleanMedia(b?.media),
    // "" next step, "end" end of the guide, or a step id.
    goto: String(b?.goto ?? "").slice(0, 40),
    branches: cleanBranches(b?.branches, depth + 1),
    who: [...new Set(whoList(String(b?.who ?? "")))].join(","),
    onlyFor: [...new Set((Array.isArray(b?.onlyFor) ? b.onlyFor : []).map(String).filter((k: string) => ROLE_KEYS.has(k)))] as string[],
    othersText: String(b?.othersText ?? "").trim().slice(0, 3000),
  }));
}

const KINDS = new Set(["image", "video", "file", "html"]);
const cleanMedia = (list: unknown): ManualMedia[] =>
  (Array.isArray(list) ? list : [])
    .filter((x): x is ManualMedia => !!x && typeof x.id === "string" && /^[\w-]{10,100}$/.test(x.id) && KINDS.has(x.kind))
    .slice(0, 30)
    .map((x) => {
      const onlyFor = Array.isArray(x.onlyFor) ? [...new Set(x.onlyFor.filter((k) => MANUAL_ROLES.some((r) => r.key === k)))] : [];
      return { id: x.id, kind: x.kind, name: String(x.name ?? "").slice(0, 200), mime: String(x.mime ?? "").slice(0, 120), ...(onlyFor.length ? { onlyFor } : {}) };
    });

/** Files new to a guide must be ones uploaded to the manual's Drive folder (not any Drive file by its id). */
async function onlyManualFiles(ids: string[]): Promise<string | null> {
  if (!ids.length) return null;
  const folder = await manualFolder();
  const infos = await Promise.all(ids.map((id) => driveFileInfo(id)));
  return infos.every((f) => f && !f.trashed && f.parents.includes(folder)) ? null : "A file is not in the manual's Google Drive folder - add it again.";
}

/** Uploads go straight from the browser to Google Drive: a resumable upload session for one file. */
export async function manualUploadSession(fileName: string, mimeType: string, size: number): Promise<{ url?: string; error?: string }> {
  const r = await rights();
  if (!r.edit) return { error: "Only the people who write the manual add files." };
  if (size > MANUAL_MAX_BYTES) return { error: "A file can be up to 500 MB - shorten or compress the video." };
  const origin = (await headers()).get("origin");
  if (!origin) return { error: "Please reload the page and try again." };
  try {
    const name = String(fileName).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").trim().slice(0, 150) || "file";
    const url = await startDocsUpload({ parentId: await manualFolder(), name, mimeType: mimeType || "application/octet-stream", size, origin });
    return { url };
  } catch (e) {
    return { error: e instanceof DocsError ? e.message : "Google Drive is not reachable - the documents' Google account may need connecting again." };
  }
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
    branches: cleanBranches(s.branches, 1),
    who: [...new Set(whoList(String(s.who ?? "")))].join(","),
    othersText: String(s.othersText ?? "").trim().slice(0, 3000),
    tool: MANUAL_TOOLS.some((t) => t.key === s.tool) ? String(s.tool) : "",
    onlyFor: [...new Set((Array.isArray(s.onlyFor) ? s.onlyFor : []).map(String).filter((k) => ROLE_KEYS.has(k)))],
  })).filter((s) => s.title || s.body || s.media.length || s.branches.length || s.tool);
  const row = {
    title,
    category: String(input.category ?? "").trim().slice(0, 80) || "General",
    summary: String(input.summary ?? "").trim().slice(0, 2000) || null,
    requirements: (Array.isArray(input.requirements) ? input.requirements : []).map((x) => String(x).trim().slice(0, 500)).filter(Boolean).slice(0, 40),
    steps,
    media: cleanMedia(input.media),
    published: !!input.published,
    only_for: [...new Set((Array.isArray(input.onlyFor) ? input.onlyFor : []).map(String).filter((k) => ROLE_KEYS.has(k)))],
    updated_by_name: r.user.full_name || r.user.email,
    updated_at: new Date().toISOString(),
  };

  let old: Row | null = null;
  if (input.id) {
    const { data } = await manuals().select("steps, media").eq("id", input.id).maybeSingle();
    if (!data) return { error: "This guide is not there any more." };
    old = data as Row;
  }
  const had = new Set(old ? allMedia(old).map((x) => x.id) : []);
  const bad = await onlyManualFiles(allMedia(row).map((x) => x.id).filter((id) => !had.has(id))).catch(() => "Google Drive is not reachable - please try again.");
  if (bad) return { error: bad };

  if (input.id && old) {
    const { error } = await manuals().update(row).eq("id", input.id);
    if (error) return { error: noAudience(error.message) ? AUDIENCE_MSG : error.message };
    // Files taken out of the guide go to the Drive trash (recoverable there for 30 days).
    const keep = new Set(allMedia(row).map((x) => x.id));
    await trash(allMedia(old).map((x) => x.id).filter((id) => !keep.has(id)));
    return { id: input.id };
  }
  const { data, error } = await manuals().insert({ ...row, created_by_name: row.updated_by_name }).select("id").single();
  if (error) return { error: noAudience(error.message) ? AUDIENCE_MSG : missing(error.message) ? "The Warranty Manual needs migration 0227 first." : error.message };
  return { id: (data as { id: string }).id };
}

export async function deleteManual(id: string): Promise<{ error?: string }> {
  const r = await rights();
  if (!r.edit) return { error: "Only the people who write the manual delete guides." };
  const { data: old } = await manuals().select("steps, media").eq("id", id).maybeSingle();
  if (!old) return {};
  const { error } = await manuals().delete().eq("id", id);
  if (error) return { error: error.message };
  await trash(allMedia(old as Row).map((x) => x.id));
  return {};
}

async function trash(ids: string[]) {
  await Promise.all(ids.map((id) => trashDriveFile(id).catch(() => undefined)));
}

/** Files uploaded in the editor and taken out before saving (or the editor left): to the Drive trash, if no guide uses them. */
export async function discardManualFiles(ids: string[]): Promise<void> {
  const r = await rights();
  if (!r.edit) return;
  const asked = (ids ?? []).filter((id) => typeof id === "string" && /^[\w-]{10,100}$/.test(id)).slice(0, 50);
  if (!asked.length) return;
  const { data } = await manuals().select("steps, media");
  const used = new Set(((data ?? []) as Row[]).flatMap((m) => allMedia(m).map((x) => x.id)));
  const folder = await manualFolder().catch(() => null);
  if (!folder) return;
  const infos = await Promise.all(asked.filter((id) => !used.has(id)).map((id) => driveFileInfo(id)));
  await trash(infos.filter((f) => f && f.parents.includes(folder)).map((f) => f!.id));
}
