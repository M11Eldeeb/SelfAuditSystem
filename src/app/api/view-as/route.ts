import { NextResponse } from "next/server";
import { homePathFor } from "@/lib/auth";
import { endView, startView } from "@/lib/view-as-session";

export const dynamic = "force-dynamic";

/**
 * A warranty officer starts (user = the account) or stops (no user) viewing as another account. Plain form posts, so the
 * whole page is loaded anew and nothing of the view before stays in the browser.
 */
export async function POST(request: Request) {
  const here = new URL(request.url);
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== (request.headers.get("host") ?? here.host)) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const form = await request.formData().catch(() => null);
  const user = String(form?.get("user") ?? "");
  const go = (path: string) => NextResponse.redirect(new URL(path, here), 303);
  if (!user) {
    await endView();
    return go("/admin/view-as");
  }
  const r = /^[0-9a-f-]{36}$/i.test(user) ? await startView(user) : { error: "This account cannot be viewed." };
  return go(r.role ? homePathFor(r.role) : `/admin/view-as?error=${encodeURIComponent(r.error ?? "Could not start.")}`);
}
