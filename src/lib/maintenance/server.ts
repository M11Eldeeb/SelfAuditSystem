import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CurrentUser } from "@/lib/auth";
import { MAINT_ACCESS_ROLES, cleanItems, isIntervalSection, type MaintAccess, type MaintModel, type MaintRights } from "./specs";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const maintTable = () => (createAdminClient() as any).from("self_audit_maint_models");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const accessTable = () => (createAdminClient() as any).from("self_audit_maint_access");
export const MAINT_PHOTO_BUCKET = "maintenance-photos";

/** The role the access is set for: a manager looking at another role's pages keeps their own (managerKind). */
export const accessRole = (u: CurrentUser) => (u.managerKind ?? u.role) as string;

/** Each role's access as the warranty officers set it (migration 0222); roles without a row have the defaults. */
export async function listMaintAccess(): Promise<MaintAccess[]> {
  const { data } = await accessTable().select("role, can_view, see_parts, can_edit");
  const set = new Map<string, { can_view: boolean; see_parts: boolean; can_edit: boolean }>(((data ?? []) as { role: string; can_view: boolean; see_parts: boolean; can_edit: boolean }[]).map((r) => [r.role, r]));
  return MAINT_ACCESS_ROLES.map(({ role }) => {
    const r = set.get(role);
    return { role, canView: r?.can_view ?? true, seeParts: r?.see_parts ?? true, canEdit: r?.can_edit ?? role === "technical" };
  });
}

/** What this person may do on the page. Warranty officers: everything (and they set the others' access). */
export async function maintRights(u: CurrentUser): Promise<MaintRights> {
  const role = accessRole(u);
  if (role === "officer") return { view: true, parts: true, edit: !u.viewOnly, manage: !u.viewOnly };
  const a = (await listMaintAccess()).find((x) => x.role === role) ?? { canView: true, seeParts: true, canEdit: false };
  return { view: a.canView, parts: a.canView && a.seeParts, edit: a.canView && a.canEdit && !u.viewOnly, manage: false };
}

/** Every model, in the sheet's order (new ones last), or null before migration 0221. Part numbers left out when not allowed. */
export async function listMaintModels(opts: { parts: boolean } = { parts: true }): Promise<MaintModel[] | null> {
  let res = await maintTable().select("id, name, sort, items, photo_path, updated_by_name, updated_at").order("sort").order("name");
  if (res.error) res = await maintTable().select("id, name, sort, items, updated_by_name, updated_at").order("sort").order("name"); // before migration 0222
  if (res.error) return null;
  const rows = (res.data ?? []) as { id: string; name: string; sort: number; items: unknown; photo_path?: string | null; updated_by_name: string | null; updated_at: string }[];
  const paths = rows.map((r) => r.photo_path).filter((p): p is string => !!p);
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data } = await createAdminClient().storage.from(MAINT_PHOTO_BUCKET).createSignedUrls(paths, 3600);
    for (const d of data ?? []) if (d.path && d.signedUrl) urls.set(d.path, d.signedUrl);
  }
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    sort: r.sort,
    items: cleanItems(r.items).map((i) => (opts.parts || !isIntervalSection(i.section) ? i : { ...i, spec: "", capacity: "" })),
    photoUrl: r.photo_path ? (urls.get(r.photo_path) ?? null) : null,
    updatedBy: r.updated_by_name,
    updatedAt: r.updated_at,
  }));
}
