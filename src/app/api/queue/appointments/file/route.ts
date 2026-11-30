import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getQueueAccess } from "@/lib/queue/server";
import { APPOINTMENT_BUCKET, canUploadAppointments } from "@/lib/queue/appointments";

export const dynamic = "force-dynamic";

/**
 * The latest appointments file kept (?id= of its import). A branch's managers: their branch's own file only (the file of
 * every branch holds the other branches' customers).
 */
export async function GET(request: Request) {
  const a = await getQueueAccess();
  if (!a || !canUploadAppointments(a)) return NextResponse.json({ error: "Not available for this account." }, { status: 403 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const admin = createAdminClient();
  const { data: row } = await admin.from("self_audit_queue_appointment_imports").select("file_name, storage_path, branch_id").eq("id", id).maybeSingle();
  if (!row?.storage_path || (!a.admin && row.branch_id !== a.branchId)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { data } = await admin.storage.from(APPOINTMENT_BUCKET).download(row.storage_path);
  if (!data) return NextResponse.json({ error: "The file is no longer kept." }, { status: 404 });
  return new NextResponse(data.stream(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(row.file_name || "Appointments.xlsx")}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
