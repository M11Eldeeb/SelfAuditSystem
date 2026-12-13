import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { LIBRARIES } from "@/lib/documents/drive-docs";
import { MANUAL_PAGE } from "@/lib/page-access";
import { ensureFolder } from "@/lib/tech-claims/drive";

/** A photo, video or file of the Warranty Manual: a Google Drive file (Warranty Documents / Warranty Manual). */
export type ManualMedia = { id: string; kind: "image" | "video" | "file"; name: string; mime: string; url?: string };

export const MANUAL_MAX_BYTES = 500 * 1024 * 1024;

/** What this person may do with the manual: officers write; others as the officers set the page (hidden until opened). */
export function manualRights(user: CurrentUser): { view: boolean; edit: boolean } {
  const blocked = !!user.viewedBy || !!user.managerKind || !!user.viewOnly;
  if (user.role === "officer") return { view: true, edit: !blocked };
  const level = user.pageAccess?.[MANUAL_PAGE] ?? "edit";
  return { view: level !== "hidden", edit: level === "edit" && !blocked };
}

/** Warranty Documents / Warranty Manual in Google Drive (made the first time). */
export function manualFolder(): Promise<string> {
  return ensureFolder(LIBRARIES.warranty.rootId, "Warranty Manual", "manual:root");
}

/** A condition / scenario of a step: "Yes", "No", "Scenario A" ... with its own text, files and where to go next. */
export type ManualBranch = { id: string; label: string; body: string; media: ManualMedia[]; goto: string };

/** Every file of a guide: the guide's own, its steps' and their conditions'. */
export const allManualMedia = (r: { steps: { media?: ManualMedia[] | null; branches?: { media?: ManualMedia[] | null }[] | null }[] | null; media: ManualMedia[] | null }): ManualMedia[] => [
  ...(r.media ?? []),
  ...(r.steps ?? []).flatMap((s) => [...(s.media ?? []), ...(s.branches ?? []).flatMap((b) => b.media ?? [])]),
];
