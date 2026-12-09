import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PageAccess, PageLevel } from "./page-access";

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
        if (r.level === "edit") continue;
        rules.set(r.role, { ...(rules.get(r.role) ?? {}), [r.page]: r.level });
      }
  } catch {
    // before migration 0223: nothing set
  }
  kept = { at: Date.now(), rules };
  return rules;
}

/** What the warranty officers set for this role (officers: nothing - they have every page). */
export async function pageAccessFor(role: string): Promise<PageAccess> {
  if (role === "officer") return {};
  return (await allRules()).get(role) ?? {};
}

/** The page this request is for (set by the proxy), or null (API routes, background work). */
export async function requestPath(): Promise<string | null> {
  try {
    return (await headers()).get("x-pathname");
  } catch {
    return null;
  }
}
