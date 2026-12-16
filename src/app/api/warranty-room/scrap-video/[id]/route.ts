import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { DriveError, downloadFile } from "@/lib/google-drive";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A branch's scrap-evidence video from Google Drive, for warranty officers. Streams in ranges (the browser only
 * fetches what it plays); ?download=1 downloads it.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (user.role !== "officer") return NextResponse.json({ error: "Not found." }, { status: 404 });

  const { data: video } = await createAdminClient().from("self_audit_destroy_evidence_videos").select("drive_file_id, file_name, mime_type").eq("id", id).maybeSingle();
  if (!video) return NextResponse.json({ error: "Not found." }, { status: 404 });

  let upstream: Response;
  try {
    upstream = await downloadFile(video.drive_file_id, request.headers.get("range"));
  } catch (e) {
    return NextResponse.json({ error: e instanceof DriveError ? e.message : "Could not reach Google Drive." }, { status: 502 });
  }
  if (upstream.status === 404) return NextResponse.json({ error: "This video was removed from Google Drive." }, { status: 404 });
  if (!upstream.ok && upstream.status !== 206) return NextResponse.json({ error: "Could not read the video from Google Drive." }, { status: 502 });

  const inline = new URL(request.url).searchParams.get("download") !== "1" && /^video\//.test(video.mime_type);
  const headers = new Headers({
    "Content-Type": video.mime_type || "application/octet-stream",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(video.file_name)}`,
    "Cache-Control": "private, max-age=2592000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'; media-src 'self'",
    "Accept-Ranges": "bytes",
  });
  for (const h of ["Content-Length", "Content-Range"]) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new NextResponse(upstream.body, { status: upstream.status === 206 ? 206 : 200, headers });
}
