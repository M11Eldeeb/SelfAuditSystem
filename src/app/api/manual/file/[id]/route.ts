import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { DocsError, downloadDoc } from "@/lib/documents/drive-docs";
import { allManualMedia, manualRights, type ManualMedia } from "@/lib/manual/server";
import { seesStep, visibleBranches } from "@/lib/manual/roles";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const INLINE = /^(application\/pdf|image\/(png|jpe?g|gif|webp|bmp|heic|heif)|video\/|text\/html)/;

/**
 * A Warranty Manual photo / video / file from Google Drive, for the people the manual is open to (drafts: only the people
 * who write it). Videos stream in ranges. ?download=1 downloads. An HTML page runs sandboxed without same-origin: its
 * scripts work but cannot reach the portal, the signed-in session or its cookies.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const rights = manualRights(user);
  if (!rights.view) return NextResponse.json({ error: "Not found." }, { status: 404 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (createAdminClient() as any).from("self_audit_manuals").select("*");
  let file: ManualMedia | undefined;
  type Case = { media?: ManualMedia[]; onlyFor?: string[]; body?: string; branches?: Case[] };
  for (const m of (data ?? []) as { steps: { media?: ManualMedia[]; onlyFor?: string[]; branches?: Case[] }[] | null; media: ManualMedia[] | null; published: boolean; only_for?: string[] | null }[]) {
    if (!m.published && !rights.edit) continue;
    // A guide for some roles only: the others can't open its files.
    if (!seesStep({ onlyFor: m.only_for }, user.role, rights.edit)) continue;
    // Files of a step or a case for other roles only are not shown to this person.
    const steps = (m.steps ?? []).filter((s) => seesStep(s, user.role, rights.edit)).map((s) => ({ ...s, branches: visibleBranches(s.branches, user.role, rights.edit) }));
    // A file for some roles only: the others can't open it.
    file = allManualMedia({ media: m.media, steps }).find((x) => x.id === id && seesStep(x, user.role, rights.edit));
    if (file) break;
  }
  if (!file) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const mime = file.mime || "application/octet-stream";

  try {
    const upstream = await downloadDoc(file.id, mime, request.headers.get("range"));
    if (upstream.status === 404) return NextResponse.json({ error: "This file was removed from Google Drive." }, { status: 404 });
    if (!upstream.ok && upstream.status !== 206) return NextResponse.json({ error: "Could not read the file from Google Drive." }, { status: 502 });
    const inline = new URL(request.url).searchParams.get("download") !== "1" && INLINE.test(mime);
    const headers = new Headers({
      "Content-Type": mime,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      "Accept-Ranges": "bytes",
    });
    if (mime === "text/html")
      headers.set("Content-Security-Policy", "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals; frame-ancestors 'self'");
    else if (mime !== "application/pdf") headers.set("Content-Security-Policy", "sandbox; default-src 'none'; media-src 'self'; img-src 'self'; style-src 'unsafe-inline'");
    for (const h of ["Content-Length", "Content-Range"]) {
      const v = upstream.headers.get(h);
      if (v) headers.set(h, v);
    }
    return new NextResponse(upstream.body, { status: upstream.status === 206 ? 206 : 200, headers });
  } catch (e) {
    return NextResponse.json({ error: e instanceof DocsError ? e.message : "Could not reach Google Drive." }, { status: 502 });
  }
}
