"use server";

import { revalidatePath } from "next/cache";
import { requireAnyRole, requireAnyViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendMail } from "@/lib/gmail";
import { loadPeople, VALID_EMAIL } from "@/lib/mail/people";
import { siteOrigin } from "@/lib/site-origin";
import { activeBranches, uploadWaFile, waModels, waScope, waTable, type WaFile, type WaRow } from "@/lib/warranty-activation/server";
import { WA_FILE_TYPES, WA_MAX_FILE, WA_MILEAGE, WA_MODELS, WA_PHONE_RE, WA_REGIONS, WA_T, WA_VIN_RE, choiceLabel, type WaLang } from "@/lib/warranty-activation/options";

type FileIn = { base64: string; mimeType: string; name: string } | null;

export type WaInput = {
  lang: WaLang;
  name: string;
  phone: string;
  vin: string;
  purchaseDate: string;
  fromJmm: boolean | null;
  branchCode: string;
  model: string;
  mileage: string;
  region: string;
  showroom: string;
  invoice: FileIn;
  registration: FileIn;
  hasComment: boolean | null;
  comment: string;
};

const todayKsa = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
const digits = (v: string) => v.replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).replace(/\D/g, "");
const okFile = (f: FileIn) => !!f && WA_FILE_TYPES.test(f.mimeType) && f.base64.length > 0 && f.base64.length * 0.75 <= WA_MAX_FILE;
const extOf = (mime: string) => (mime === "application/pdf" ? "pdf" : mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg");

function newRef(): string {
  const d = todayKsa().slice(2).replace(/-/g, "");
  const tail = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
  return `WA-${d}-${tail}`;
}

/**
 * The customer's Warranty Activation request (public page /activate, no sign-in): checked, the invoice and
 * registration card saved in Google Drive, the request saved, and the branch's warranty admins e-mailed.
 */
export async function submitWarrantyActivation(input: WaInput): Promise<{ ref?: string; error?: string }> {
  const lang: WaLang = input.lang === "en" ? "en" : "ar";
  const t = WA_T[lang];
  const fail = (error: string) => ({ error });
  const name = String(input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const phone = digits(String(input.phone ?? ""));
  const vin = String(input.vin ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const purchaseDate = String(input.purchaseDate ?? "");
  if (name.length < 3) return fail(t.errName);
  if (!WA_PHONE_RE.test(phone)) return fail(t.errPhone);
  if (!WA_VIN_RE.test(vin)) return fail(t.errVin);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate) || purchaseDate > todayKsa() || purchaseDate < "2015-01-01") return fail(t.errDate);
  if (typeof input.fromJmm !== "boolean") return fail(t.errFromJmm);
  const branch = (await activeBranches()).find((b) => b.code === input.branchCode);
  if (!branch) return fail(t.errBranch);
  const known = (await waModels()).flatMap((g) => g.models.map((m) => m.name));
  if (!(known.includes(input.model) || WA_MODELS.some((m) => m.value === input.model))) return fail(t.errModel);
  if (!WA_MILEAGE.some((m) => m.value === input.mileage)) return fail(t.errMileage);
  if (!WA_REGIONS.some((m) => m.value === input.region)) return fail(t.errRegion);
  const showroom = input.fromJmm ? null : String(input.showroom ?? "").trim().slice(0, 120);
  if (!input.fromJmm) {
    if (!showroom || showroom.length < 2) return fail(t.errShowroom);
    if (!input.invoice) return fail(t.errInvoice);
    if (!input.registration) return fail(t.errRegistration);
    if (!okFile(input.invoice) || !okFile(input.registration)) return fail(t.errFile);
  }
  if (typeof input.hasComment !== "boolean") return fail(t.errHasComment);
  const comment = input.hasComment ? String(input.comment ?? "").trim().slice(0, 2000) : null;
  if (input.hasComment && !comment) return fail(t.errComment);

  // The same customer pressing Submit twice: keep the first request.
  const { data: recent } = await waTable()
    .select("ref")
    .eq("vin", vin)
    .gte("created_at", new Date(Date.now() - 15 * 60_000).toISOString())
    .limit(1)
    .maybeSingle();
  if (recent?.ref) return { ref: recent.ref as string };

  try {
    const ref = newRef();
    const files: WaFile[] = [];
    if (!input.fromJmm) {
      for (const [kind, f] of [["invoice", input.invoice], ["registration", input.registration]] as const) {
        if (!f) continue;
        const fileName = `${kind === "invoice" ? "Purchase invoice" : "Registration card"} - ${vin}.${extOf(f.mimeType)}`;
        const id = await uploadWaFile(ref, vin, fileName, f.mimeType, Buffer.from(f.base64, "base64"));
        files.push({ kind, id, name: fileName, mime: f.mimeType });
      }
    }
    const { data: row, error } = await waTable()
      .insert({
        ref,
        lang,
        customer_name: name,
        phone,
        vin,
        purchase_date: purchaseDate,
        from_jmm: input.fromJmm,
        showroom,
        model: input.model,
        mileage: input.mileage,
        region: input.region,
        has_comment: input.hasComment,
        comment,
        branch_id: branch.id,
        files,
      })
      .select("id, ref")
      .single();
    if (error || !row) return fail(t.errSend);

    const people = await loadPeople();
    const to = (people.adminsByBranch.get(branch.id) ?? []).filter((e) => VALID_EMAIL.test(e));
    const cc = people.officers.filter((e) => VALID_EMAIL.test(e));
    if (to.length || cc.length) {
      const link = `${await siteOrigin()}/audit/warranty-activations`;
      const lines = [
        `A customer has asked to activate the warranty of their vehicle at ${branch.name}.`,
        "",
        `Reference: ${ref}`,
        `Customer: ${name} - ${phone}`,
        `VIN: ${vin}`,
        `Vehicle: ${choiceLabel(WA_MODELS, input.model)} - ${choiceLabel(WA_MILEAGE, input.mileage)}`,
        `Purchase date: ${purchaseDate}`,
        `Bought from Jiad Modern Motors: ${input.fromJmm ? "Yes" : `No - showroom: ${showroom}`}`,
        `Region: ${choiceLabel(WA_REGIONS, input.region)}`,
        `Comments on the vehicle at purchase: ${comment ?? "None"}`,
        "",
        `Please activate the warranty and mark the request as activated in the portal (Warranty Activations):`,
        link,
        "",
        "Warranty Department - Jiad Modern Motors",
      ];
      await sendMail({
        kind: "warranty-activation",
        to: to.length ? to : cc,
        cc: to.length ? cc : [],
        subject: `Warranty activation ${ref} - ${vin} - ${branch.name}`,
        text: lines.join("\n"),
        dedupeKey: `warranty-activation:${row.id}`,
      });
    }
    revalidatePath("/admin/warranty-activations");
    revalidatePath("/audit/warranty-activations");
    return { ref: row.ref as string };
  } catch {
    return fail(t.errSend);
  }
}

export type WaListRow = WaRow & { branch_name: string; handled_by_name: string | null };

/** The requests the person may see, newest first (up to 1,000). */
export async function listWarrantyActivations(): Promise<{ rows: WaListRow[]; all: boolean; branches: { code: string; name: string }[] }> {
  const user = await requireAnyViewer(["officer", "branch_admin"]);
  const scope = waScope(user);
  if (!scope) return { rows: [], all: false, branches: [] };
  let q = waTable().select("*").order("created_at", { ascending: false }).limit(1000);
  if (!scope.all) q = q.eq("branch_id", scope.branchId);
  const [{ data }, branches] = await Promise.all([q, activeBranches()]);
  const rows = (data ?? []) as WaRow[];
  const handlerIds = [...new Set(rows.map((r) => r.handled_by).filter(Boolean))] as string[];
  const { data: users } = handlerIds.length ? await createAdminClient().from("self_audit_users").select("id, full_name").in("id", handlerIds) : { data: [] };
  const userName = new Map((users ?? []).map((u: { id: string; full_name: string | null }) => [u.id, u.full_name]));
  const { data: allBranches } = await createAdminClient().from("self_audit_branches").select("id, name");
  const branchName = new Map((allBranches ?? []).map((b) => [b.id, b.name]));
  return {
    rows: rows.map((r) => ({ ...r, branch_name: (r.branch_id && branchName.get(r.branch_id)) || "Branch not set", handled_by_name: r.handled_by ? (userName.get(r.handled_by) ?? null) : null })),
    all: scope.all,
    branches: (scope.all ? branches : branches.filter((b) => b.id === scope.branchId)).map((b) => ({ code: b.code, name: b.name })),
  };
}

/** Marks a request activated / rejected (or back to new), with a note. */
export async function setWarrantyActivationStatus(id: string, status: "new" | "activated" | "rejected", note: string): Promise<{ error?: string }> {
  const user = await requireAnyRole(["officer", "branch_admin"]);
  const scope = waScope(user);
  if (!scope) return { error: "Not allowed." };
  if (!["new", "activated", "rejected"].includes(status)) return { error: "Unknown status." };
  const { data: row } = await waTable().select("id, branch_id").eq("id", id).maybeSingle();
  if (!row || (!scope.all && row.branch_id !== scope.branchId)) return { error: "Request not found." };
  const done = status !== "new";
  const { error } = await waTable()
    .update({ status, staff_note: String(note ?? "").trim().slice(0, 1000) || null, handled_by: done ? user.id : null, handled_at: done ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) return { error: "Could not save." };
  revalidatePath("/admin/warranty-activations");
  revalidatePath("/audit/warranty-activations");
  return {};
}
