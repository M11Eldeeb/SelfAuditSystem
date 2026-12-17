import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

/**
 * "View as": a warranty officer looks at the portal as another account. The officer stays signed in; an encrypted, httpOnly
 * cookie (one hour at most) holds whose pages are shown and a short database token of that account, so the pages read exactly
 * what that person may read. Nothing can be changed meanwhile: viewGuard refuses every write to the database, the sign-in
 * accounts and the file storage, and refuseWhileViewing the e-mails, alerts and Google Drive / Sheets changes.
 */
export const VIEW_COOKIE = "view-as";
/** Readable by the page (the banner, and the browser's own uploads): the name shown. Grants nothing. */
export const VIEW_LABEL_COOKIE = "viewing-as";
export const VIEW_MAX_SECONDS = 3600;
export const VIEW_REFUSED = "You are viewing as another user - nothing is changed. Press Exit first.";

export type ViewCookie = { target: string; officer: string; token: string; log: string; exp: number };

const URL_ = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const key = () => createHash("sha256").update(`view-as:${process.env.SUPABASE_SERVICE_ROLE_KEY!}`).digest();

export function sealView(v: ViewCookie): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(v), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}

export function openView(raw: string | undefined): ViewCookie | null {
  if (!raw) return null;
  try {
    const b = Buffer.from(raw, "base64url");
    const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    const v = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8")) as ViewCookie;
    return v.exp > Date.now() ? v : null;
  } catch {
    return null;
  }
}

/** The service role without the guard below: only for this feature itself (the log, the token, reading the account). */
export const unguardedAdmin = () => createSupabaseClient<Database>(URL_(), process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } });

/** The signed-in person's own client (their cookies), never the viewed account's. */
export async function createRealClient() {
  const store = await cookies();
  return createServerClient<Database>(URL_(), ANON(), {
    cookieOptions: { sameSite: "lax", secure: process.env.NODE_ENV === "production" },
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(list) {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Called from a Server Component - session refresh is handled by proxy.ts instead, so this can be safely ignored.
        }
      },
    },
  });
}

async function realUserId(): Promise<string | null> {
  const real = await createRealClient();
  const { data } = await real.auth.getClaims();
  return data?.claims?.sub ?? (await real.auth.getUser()).data.user?.id ?? null;
}

type Account = Database["public"]["Tables"]["self_audit_users"]["Row"];

/** The signed-in warranty officer (the real one, whatever is being viewed), or null. Not a manager or a view-only account. */
export async function realOfficer(): Promise<Account | null> {
  const id = await realUserId();
  if (!id) return null;
  const { data } = await unguardedAdmin().from("self_audit_users").select("*").eq("id", id).maybeSingle();
  return data?.role === "officer" && !data.must_change_password ? data : null;
}

/** May this account be viewed: anyone but another warranty officer. */
export const canBeViewed = (u: { role: string }) => u.role !== "officer";

/**
 * What is being viewed in this request: only while the same officer is signed in and still is one, and the account may be
 * viewed. Once per request.
 */
export const currentView = cache(async (): Promise<{ target: Account; officer: Account; cookie: ViewCookie } | null> => {
  const cookie = openView((await cookies()).get(VIEW_COOKIE)?.value);
  if (!cookie) return null;
  const officer = await realOfficer();
  if (!officer || officer.id !== cookie.officer) return null;
  const { data: target } = await unguardedAdmin().from("self_audit_users").select("*").eq("id", cookie.target).maybeSingle();
  return target && canBeViewed(target) ? { target, officer, cookie } : null;
});

/** Is a view cookie on this request. Outside a request (a cached read) there is none. */
async function viewing(): Promise<boolean> {
  let raw: string | undefined;
  try {
    raw = (await cookies()).get(VIEW_COOKIE)?.value;
  } catch {
    return false;
  }
  // Decided on the cookie alone: when in doubt, a write is refused.
  return !!openView(raw);
}

/** Database functions that only read (called with POST). */
const READS = new Set([
  "self_audit_qc_hints",
  "self_audit_qc_part_name_counts",
  "business_town",
  "claims_hash_manifest",
  "claims_main_part_names",
  "claims_month_series",
  "cycle_claim_pool",
  "feature_enabled",
  "get_already_scrapped_claims",
  "get_do_not_scrap_claims",
  "get_finalized_internal_audit_scores",
  "get_flagged_part_counts",
  "get_flagged_to_scrap_claims",
  "get_historical_internal_audit_scores",
  "get_historical_self_audit_scores",
  "get_reconciliation_summary",
  "get_settlement_order_totals",
  "get_settlement_orders",
  "get_sub_dealer_claim_ids",
  "get_upcoming_internal_audit_claims",
  "get_upcoming_internal_audits",
  "get_warranty_room_excluded_claim_ids",
  "invoicing_counts",
  "invoicing_monthly",
  "list_settlement_orders",
  "payment_order_breakdown",
  "pending_settlement_by_month",
  "self_audit_visit_stats",
]);

/** Does this Supabase request only read. Exported for the tests. */
export function isRead(url: string, method: string): boolean {
  const m = method.toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return true;
  if (m !== "POST") return false;
  const path = new URL(url).pathname;
  const rpc = path.match(/^\/rest\/v1\/rpc\/([a-z0-9_]+)$/)?.[1];
  if (rpc) return READS.has(rpc);
  // Signed links to look at a file (not /object/upload/sign, which lets one be written), and folder listings.
  return /^\/storage\/v1\/object\/(sign|list|list-v2)\//.test(path);
}

/** fetch for the Supabase clients: while viewing as someone, every request that would change something is refused. */
export const viewGuard: typeof fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET");
  if (!isRead(url, method) && (await viewing()))
    return new Response(JSON.stringify({ message: VIEW_REFUSED, msg: VIEW_REFUSED, error: "view_as", code: "view_as", statusCode: "403" }), { status: 403, headers: { "Content-Type": "application/json" } });
  return fetch(input, init);
};

/** Before anything outside the database that changes or sends something (e-mail, alert, Google Drive, Google Sheets). */
export async function refuseWhileViewing(method = "POST"): Promise<void> {
  if (/^(get|head)$/i.test(method)) return;
  if (await viewing()) throw new Error(VIEW_REFUSED);
}
