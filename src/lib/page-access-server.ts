import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { PAGES, defaultLevelOf, type PageAccess, type PageLevel } from "./page-access";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const pageAccessTable = () => (createAdminClient() as any).from("self_audit_page_access");

// Every role's rules, read again at most every 30 seconds (each page and action asks).
let kept: { at: number; rules: Map<string, PageAccess> } | null = null;

export function forgetPageAccess() {
  kept = null;
}

async function allRules(): Promise<Map<string, PageAccess>> {
  if (kept && Date.now() - kept.at < 30_000) return kept.rules;
  const rules = new Map<string, PageAccess>();
  try {
    const { data, error } = await pageAccessTable().select("role, page, level");
    if (!error)
      for (const r of (data ?? []) as { role: string; page: string; level: PageLevel }[]) {
        // A role's "edit" is the default (left out); a person's "edit" is kept - it lifts their role's limit.
        if (r.level === "edit" && !r.role.startsWith(USER_KEY) && defaultLevelOf(r.page, r.role) === "edit") continue;
        rules.set(r.role, { ...(rules.get(r.role) ?? {}), [r.page]: r.level });
      }
  } catch {
    // before migration 0223: nothing set
  }
  kept = { at: Date.now(), rules };
  return rules;
}

/** Exceptions for one person are kept with the roles' rules, as the "role" `user:<their id>`. */
export const USER_KEY = "user:";

/** What the warranty officers set for this person: their role's rules, with their own exceptions on top (officers: nothing). */
export async function pageAccessFor(user: { id: string; role: string }): Promise<PageAccess> {
  if (user.role === "officer") return {};
  const rules = await allRules();
  // Pages that are hidden until opened (e.g. the Warranty Manual) start hidden.
  const defaults = Object.fromEntries(PAGES.filter((p) => defaultLevelOf(p.key, user.role) !== "edit").map((p) => [p.key, defaultLevelOf(p.key, user.role)]));
  const access = { ...defaults, ...(rules.get(user.role) ?? {}), ...(rules.get(`${USER_KEY}${user.id}`) ?? {}) };
  // Only what is not "edit" matters (no rule = "edit").
  return Object.fromEntries(Object.entries(access).filter(([, l]) => l !== "edit"));
}

/** The page this request is for (set by the proxy), or null (API routes, background work). */
export async function requestPath(): Promise<string | null> {
  try {
    return (await headers()).get("x-pathname");
  } catch {
    return null;
  }
}
