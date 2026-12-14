import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { DocsError, downloadDoc } from "@/lib/documents/drive-docs";
import { waScope, waTable, type WaFile } from "@/lib/warranty-activation/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** A Warranty Activation file (invoice / registration card) from Google Drive, for the people who see the request. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const scope = waScope(user);
  const req = new URL(request.url).searchParams.get("r") ?? "";
  if (!scope || !/^[0-9a-f-]{36}$/i.test(req)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { data: row } = await waTable().select("branch_id, files").eq("id", req).maybeSingle();
  const file = ((row?.files ?? []) as WaFile[]).find((f) => f.id === id);
  if (!row || !file || (!scope.all && row.branch_id !== scope.branchId)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  try {
    const upstream = await downloadDoc(file.id, file.mime, null);
    if (!upstream.ok) return NextResponse.json({ error: "Could not read the file from Google Drive." }, { status: 502 });
    const inline = new URL(request.url).searchParams.get("download") !== "1";
    return new NextResponse(upstream.body, {
      headers: {
        "Content-Type": file.mime,
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof DocsError ? e.message : "Could not reach Google Drive." }, { status: 502 });
  }
}
