import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { LIBRARIES } from "@/lib/documents/drive-docs";
import { MANUAL_PAGE } from "@/lib/page-access";
import { ensureFolder } from "@/lib/tech-claims/drive";

/** A photo, video or file of the Warranty Manual: a Google Drive file (Warranty Documents / Warranty Manual). */
/** onlyFor: the manual roles that see this file (none: everyone who sees its step / case). */
export type ManualMedia = { id: string; kind: "image" | "video" | "file" | "html"; name: string; mime: string; url?: string; onlyFor?: string[] };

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
/** A case may hold its own cases (Yes → Scenario 1 / Scenario 2 ...): `branches`, up to MANUAL_BRANCH_DEPTH levels. */
export type ManualBranch = {
  id: string;
  label: string;
  body: string;
  media: ManualMedia[];
  goto: string;
  branches?: ManualBranch[];
  /** Who does this case (a MANUAL_ROLES key), "" nobody in particular. */
  who?: string;
  /** Only these roles see the case's details (empty: everyone); the others see its name and othersText. */
  onlyFor?: string[];
  othersText?: string;
  /** Set by the server: the details are hidden from this reader. */
  hidden?: boolean;
};
export const MANUAL_BRANCH_DEPTH = 4;

type WithMedia = { media?: ManualMedia[] | null; branches?: WithMedia[] | null };
const branchMedia = (list: WithMedia[] | null | undefined): ManualMedia[] => (list ?? []).flatMap((b) => [...(b.media ?? []), ...branchMedia(b.branches)]);

/** Every file of a guide: the guide's own, its steps' and their conditions' (at every level). */
export const allManualMedia = (r: { steps: WithMedia[] | null; media: ManualMedia[] | null }): ManualMedia[] => [...(r.media ?? []), ...branchMedia(r.steps)];
