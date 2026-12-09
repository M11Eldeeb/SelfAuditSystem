"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { ACCESS_ROLES, PAGES, type PageLevel } from "@/lib/page-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { USER_KEY, forgetPageAccess, pageAccessTable } from "@/lib/page-access-server";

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

/**
 * Exceptions for one person, on top of their role: page key -> level, or "role" to follow the role again. Warranty officers
 * only. A person can be given more than their role (e.g. View & edit where the role is hidden) or less.
 */
export async function saveUserPageAccess(userId: string, levels: Record<string, PageLevel | "role">): Promise<{ error?: string }> {
  const user = await requireRole("officer");
  if (user.managerKind || user.viewOnly) return { error: "Only the warranty officers set this." };
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return { error: "Unknown user." };
  const { data: target } = await createAdminClient().from("self_audit_users").select("id, role").eq("id", userId).maybeSingle();
  if (!target) return { error: "Unknown user." };
  if (target.role === "officer") return { error: "Warranty officers always have every page." };
  const keys = new Set(PAGES.map((p) => p.key));
  const key = `${USER_KEY}${userId}`;
  const entries = Object.entries(levels ?? {}).filter(([page]) => keys.has(page));
  const now = new Date().toISOString();
  const by = user.full_name || user.email;
  const set = entries.filter(([, l]) => LEVELS.includes(l as PageLevel)).map(([page, level]) => ({ role: key, page, level, updated_by_name: by, updated_at: now }));
  const clear = entries.filter(([, l]) => l === "role").map(([page]) => page);
  if (set.length) {
    const { error } = await pageAccessTable().upsert(set, { onConflict: "role,page" });
    if (error) return { error: error.message };
  }
  if (clear.length) {
    const { error } = await pageAccessTable().delete().eq("role", key).in("page", clear);
    if (error) return { error: error.message };
  }
  forgetPageAccess();
  revalidatePath("/", "layout");
  return {};
}
