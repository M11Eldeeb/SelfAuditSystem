import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { docsFetch } from "@/lib/documents/drive-docs";
import { ensureFolder } from "@/lib/tech-claims/drive";
import type { CurrentUser } from "@/lib/auth";

// Warranty Activation (migration 0228): the customer's invoice and registration card go to the documents' Google
// account: My Drive / Warranty Activation / <YYYY-MM> / <ref - VIN> / <file>.

export type WaFile = { kind: "invoice" | "registration"; id: string; name: string; mime: string };

export type WaRow = {
  id: string;
  ref: string;
  created_at: string;
  lang: "ar" | "en";
  customer_name: string;
  phone: string;
  vin: string;
  purchase_date: string;
  from_jmm: boolean;
  showroom: string | null;
  model: string | null;
  mileage: string | null;
  region: string | null;
  has_comment: boolean;
  comment: string | null;
  branch_id: string;
  files: WaFile[];
  status: "new" | "activated" | "rejected";
  staff_note: string | null;
  handled_by: string | null;
  handled_at: string | null;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const waTable = () => (createAdminClient() as any).from("self_audit_warranty_activations");

/** Who sees the requests: warranty officers (and the view-only managers) every branch; a branch admin their branch. */
export function waScope(user: CurrentUser): { all: boolean; branchId: string | null } | null {
  if (user.role === "officer" || user.role === "manager" || user.role === "national_manager" || user.view_all) return { all: true, branchId: null };
  if (user.role === "branch_admin" || user.role === "service_manager") return user.branch_id ? { all: false, branchId: user.branch_id } : null;
  return null;
}

export async function activeBranches(): Promise<{ id: string; code: string; name: string; name_ar: string | null }[]> {
  const { data } = await createAdminClient().from("self_audit_branches").select("id, code, name, name_ar").eq("active", true).order("name");
  return (data ?? []) as { id: string; code: string; name: string; name_ar: string | null }[];
}

export async function uploadWaFile(ref: string, vin: string, name: string, mimeType: string, bytes: Buffer): Promise<string> {
  const root = await ensureFolder("root", "Warranty Activation", "wa:root");
  const month = await ensureFolder(root, new Date().toISOString().slice(0, 7), `wa:m:${new Date().toISOString().slice(0, 7)}`);
  const folder = await ensureFolder(month, `${ref} - ${vin}`, `wa:r:${ref}`);
  const boundary = `wa${Math.random().toString(36).slice(2)}`;
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folder] })}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    new Uint8Array(bytes),
    `\r\n--${boundary}--`,
  ]);
  const res = await docsFetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id", {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
  const json = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
  if (!res.ok || !json.id) throw new Error(json.error?.message ?? `Google Drive replied ${res.status}`);
  return json.id;
}
