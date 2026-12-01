import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

// One chunk of the claims upload (new and changed claims), written by the server. The browser used to write them
// itself as the signed-in officer, under that role's 8 s statement limit: on this project's small disk a busy moment
// made a chunk run past 8 s, the database cancelled it (throwing away all the work it had done) and the retry did it
// all again - the December 2026 upload, where a new export layout changed every one of 65,000 claims, never got
// through. The server's account may run a statement for up to 2 minutes (migration 0212), so a slow chunk finishes.
export const maxDuration = 180;

const MAX_ROWS = 500;

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (user.role !== "officer" || user.viewOnly) {
    return NextResponse.json({ error: "Only warranty officers can upload claims." }, { status: 403 });
  }

  let batchId: string;
  let rows: Record<string, unknown>[];
  try {
    const body = (await request.json()) as { batchId?: string; rows?: Record<string, unknown>[] };
    batchId = String(body.batchId ?? "");
    rows = Array.isArray(body.rows) ? body.rows : [];
  } catch {
    return NextResponse.json({ error: "Malformed chunk." }, { status: 400 });
  }
  if (!/^[0-9a-f-]{36}$/i.test(batchId) || rows.length === 0 || rows.length > MAX_ROWS) {
    return NextResponse.json({ error: "Malformed chunk." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: batch } = await admin.from("self_audit_upload_batches").select("id").eq("id", batchId).maybeSingle();
  if (!batch) return NextResponse.json({ error: "This upload batch no longer exists - start the upload again." }, { status: 404 });

  // The batch id always comes from the request, never from a row, and nothing but claim columns is written.
  const { error } = await admin
    .from("self_audit_claims")
    .upsert(
      rows.map((r) => {
        const { id: _id, upload_batch_id: _b, created_at: _c, ...claim } = r;
        void _id;
        void _b;
        void _c;
        return { ...claim, upload_batch_id: batchId };
      }) as never,
      { onConflict: "branch_id,claim_number" },
    );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, written: rows.length });
}
