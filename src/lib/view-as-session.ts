import "server-only";
import { cookies } from "next/headers";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { VIEW_COOKIE, VIEW_LABEL_COOKIE, VIEW_MAX_SECONDS, canBeViewed, openView, realOfficer, sealView, unguardedAdmin } from "@/lib/view-as";

// Untyped handle: the table is not in the generated types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const logTable = () => (unguardedAdmin() as any).from("self_audit_view_as_log");

const cookieBase = { path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" } as const;

/** Stops viewing: the cookies go, the account's short session is closed, and the log says when. Never throws. */
export async function endView(): Promise<void> {
  const store = await cookies();
  const v = openView(store.get(VIEW_COOKIE)?.value);
  store.delete(VIEW_COOKIE);
  store.delete(VIEW_LABEL_COOKIE);
  if (!v) return;
  await unguardedAdmin().auth.admin.signOut(v.token, "local").catch(() => undefined);
  await Promise.resolve(logTable().update({ ended_at: new Date().toISOString() }).eq("id", v.log)).catch(() => undefined);
}

/** A warranty officer starts viewing as `targetId`, for an hour at most. Logged before it starts; not logged = not started. */
export async function startView(targetId: string): Promise<{ role?: Parameters<typeof import("@/lib/auth").homePathFor>[0]; error?: string }> {
  const officer = await realOfficer();
  if (!officer) return { error: "Only the warranty officers view as other users." };
  const admin = unguardedAdmin();
  const { data: target } = await admin.from("self_audit_users").select("id, email, full_name, role").eq("id", targetId).maybeSingle();
  if (!target || !canBeViewed(target)) return { error: "This account cannot be viewed." };
  await endView();

  const { data: log, error: logError } = await logTable()
    .insert({ officer_id: officer.id, officer_name: officer.full_name || officer.email, target_id: target.id, target_name: target.full_name || target.email, target_role: target.role })
    .select("id")
    .single();
  if (logError || !log) return { error: "Could not start (the log could not be written)." };

  // A short session of that account, made on the server: no e-mail is sent, and only its access token is kept (encrypted).
  const { data: account } = await admin.auth.admin.getUserById(target.id);
  const email = account.user?.email;
  const { data: link } = email ? await admin.auth.admin.generateLink({ type: "magiclink", email }) : { data: null };
  const hash = link?.properties?.hashed_token;
  if (!hash || link?.user?.id !== target.id) return { error: "This account could not be opened." };
  const anon = createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: opened } = await anon.auth.verifyOtp({ type: "magiclink", token_hash: hash });
  const session = opened.session;
  if (!session || session.user.id !== target.id) return { error: "This account could not be opened." };

  const exp = Math.min(Date.now() + VIEW_MAX_SECONDS * 1000, (session.expires_at ?? 0) * 1000);
  const maxAge = Math.max(1, Math.floor((exp - Date.now()) / 1000));
  const store = await cookies();
  store.set(VIEW_COOKIE, sealView({ target: target.id, officer: officer.id, token: session.access_token, log: log.id, exp }), { ...cookieBase, httpOnly: true, maxAge });
  store.set(VIEW_LABEL_COOKIE, JSON.stringify({ name: target.full_name || target.email, role: target.role, exp }), { ...cookieBase, maxAge });
  return { role: target.role };
}

export type ViewLogRow = { id: string; officer_name: string; target_name: string; target_role: string; started_at: string; ended_at: string | null };

export async function recentViews(limit = 20): Promise<ViewLogRow[]> {
  const { data } = await logTable().select("id, officer_name, target_name, target_role, started_at, ended_at").order("started_at", { ascending: false }).limit(limit);
  return (data ?? []) as ViewLogRow[];
}
