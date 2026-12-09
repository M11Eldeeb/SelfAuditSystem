"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { ACCESS_ROLES, PAGES, type PageLevel } from "@/lib/page-access";
import { forgetPageAccess, pageAccessTable } from "@/lib/page-access-server";

const LEVELS: PageLevel[] = ["hidden", "view", "edit"];

/** One role's pages (page key -> level). Warranty officers only; "edit" rows are kept too (they show what was chosen). */
export async function savePageAccess(role: string, levels: Record<string, PageLevel>): Promise<{ error?: string }> {
  const user = await requireRole("officer");
  if (user.managerKind || user.viewOnly) return { error: "Only the warranty officers set this." };
  if (!ACCESS_ROLES.some((r) => r.role === role)) return { error: "Unknown role." };
  const keys = new Set(PAGES.map((p) => p.key));
  const by = user.full_name || user.email;
  const now = new Date().toISOString();
  const rows = Object.entries(levels ?? {})
    .filter(([page, level]) => keys.has(page) && LEVELS.includes(level))
    .map(([page, level]) => ({ role, page, level, updated_by_name: by, updated_at: now }));
  if (!rows.length) return {};
  const { error } = await pageAccessTable().upsert(rows, { onConflict: "role,page" });
  if (error) return { error: error.code === "42P01" ? "This needs migration 0223 first." : error.message };
  forgetPageAccess();
  revalidatePath("/", "layout");
  return {};
}
