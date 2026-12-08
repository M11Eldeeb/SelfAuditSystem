import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CurrentUser } from "@/lib/auth";
import { cleanItems, type MaintModel } from "./specs";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const maintTable = () => (createAdminClient() as any).from("self_audit_maint_models");

/** Warranty officers and the technical team edit the data; everyone else reads it. */
export const canEditMaint = (u: CurrentUser) => !u.viewOnly && (u.role === "officer" || u.role === "technical");

/** Every model, in the sheet's order (new ones last), or null before migration 0221. */
export async function listMaintModels(): Promise<MaintModel[] | null> {
  const { data, error } = await maintTable().select("id, name, sort, items, updated_by_name, updated_at").order("sort").order("name");
  if (error) return null;
  return ((data ?? []) as { id: string; name: string; sort: number; items: unknown; updated_by_name: string | null; updated_at: string }[]).map((r) => ({
    id: r.id,
    name: r.name,
    sort: r.sort,
    items: cleanItems(r.items),
    updatedBy: r.updated_by_name,
    updatedAt: r.updated_at,
  }));
}
