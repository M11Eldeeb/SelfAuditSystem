"use server";

import { revalidatePath } from "next/cache";
import { requireAnyUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { QC_MODEL_BY_CODE } from "@/lib/qc/constants";

// Quality control hints: the claimed parts the warranty officers picked (hidden parts only) are shown to the quality
// controller as "common items to check" for the vehicle model chosen on the QC form, most claimed first.

export type QcHint = { part: string; label: string; claims: number };
export type QcHintCandidate = { part: string; claims: number; models: string[]; picked: boolean; label: string };

const NOT_APPLIED = "The QC hints are not set up yet - apply migration 0233.";

/** The model codes of a model name ("MG RX5" -> AS22, ...); a name that is a code itself is kept. */
function codesFor(model: string): string[] {
  const name = model.trim();
  const codes = Object.entries(QC_MODEL_BY_CODE).filter(([, n]) => n === name).map(([c]) => c);
  return [...new Set([...codes, name.toUpperCase()])];
}

/** For the quality controller's form: the picked parts most claimed on this model. */
export async function qcHintsFor(model: string): Promise<{ hints?: QcHint[]; error?: string }> {
  const user = await requireAnyUser();
  if (!["quality_controller", "officer"].includes(user.role)) return { hints: [] };
  if (!model?.trim()) return { hints: [] };
  // All the ticked parts of the model, sorted here (the database function orders by the wrong column), the 12 most claimed kept.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (createAdminClient() as any).rpc("self_audit_qc_hints", { codes: codesFor(model), lim: 1000 });
  if (error) return { error: /does not exist|Could not find/i.test(error.message) ? NOT_APPLIED : error.message };
  const hints = ((data ?? []) as { part_name: string; label: string | null; claims: number }[]).map((r) => ({ part: r.part_name, label: r.label?.trim() || r.part_name, claims: Number(r.claims) }));
  return { hints: hints.sort((a, b) => b.claims - a.claims).slice(0, 12) };
}

async function officer() {
  const user = await requireAnyUser();
  if (user.role !== "officer") throw new Error("Only a warranty officer chooses the QC hints.");
  return user;
}

/** Every claimed main part with how often, its models, and whether it is picked. */
export async function qcHintCandidates(): Promise<{ list?: QcHintCandidate[]; error?: string }> {
  await officer();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const [{ data, error }, { data: picked, error: e2 }] = await Promise.all([admin.rpc("self_audit_qc_part_name_counts"), admin.from("self_audit_qc_hint_parts").select("part_name, label")]);
  const err = error ?? e2;
  if (err) return { error: /does not exist|Could not find/i.test(err.message) ? NOT_APPLIED : err.message };
  const pick = new Map(((picked ?? []) as { part_name: string; label: string | null }[]).map((p) => [p.part_name, p.label ?? ""]));
  return {
    list: ((data ?? []) as { part_name: string; claims: number; models: string[] | null }[]).map((r) => ({
      part: r.part_name,
      claims: Number(r.claims),
      models: [...new Set((r.models ?? []).map((c) => QC_MODEL_BY_CODE[c.trim().toUpperCase()] ?? c))].sort(),
      picked: pick.has(r.part_name),
      label: pick.get(r.part_name) ?? "",
    })),
  };
}

/** Show (with an optional text for the controller) or stop showing a part. */
export async function setQcHintPart(part: string, show: boolean, label?: string): Promise<{ error?: string }> {
  const user = await officer();
  if (user.viewOnly || user.viewedBy) return { error: "View only." };
  const name = String(part ?? "").trim().toUpperCase().slice(0, 200);
  if (!name) return { error: "No part." };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const table = (createAdminClient() as any).from("self_audit_qc_hint_parts");
  const { error } = show
    ? await table.upsert({ part_name: name, label: String(label ?? "").trim().slice(0, 200) || null, added_by_name: user.full_name ?? user.email })
    : await table.delete().eq("part_name", name);
  if (error) return { error: /does not exist|Could not find/i.test(error.message) ? NOT_APPLIED : error.message };
  revalidatePath("/admin/quality-control/hints");
  return {};
}

/** Show / stop showing several parts at once (the texts already written are kept). */
export async function setQcHintParts(parts: string[], show: boolean): Promise<{ error?: string }> {
  const user = await officer();
  if (user.viewOnly || user.viewedBy) return { error: "View only." };
  const names = [...new Set((Array.isArray(parts) ? parts : []).map((p) => String(p ?? "").trim().toUpperCase().slice(0, 200)).filter(Boolean))].slice(0, 2000);
  if (!names.length) return {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const table = (createAdminClient() as any).from("self_audit_qc_hint_parts");
  const by = user.full_name ?? user.email;
  const { error } = show
    ? await table.upsert(names.map((part_name) => ({ part_name, added_by_name: by })), { onConflict: "part_name", ignoreDuplicates: true })
    : await table.delete().in("part_name", names);
  if (error) return { error: error.message };
  revalidatePath("/admin/quality-control/hints");
  return {};
}
