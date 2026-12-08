"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { canEditMaint, maintTable } from "@/lib/maintenance/server";
import { cleanItems, type MaintItem } from "@/lib/maintenance/specs";

const UUID = /^[0-9a-f-]{36}$/i;

/** Saves one model (new when there is no id): its name and rows. Warranty officers and the technical team. */
export async function saveMaintModel(input: { id?: string | null; name: string; items: MaintItem[] }): Promise<{ id?: string; error?: string }> {
  const user = await getCurrentUser();
  if (!user || !canEditMaint(user)) return { error: "Only warranty officers and the technical team edit this." };
  const name = String(input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!name) return { error: "Type the model name." };
  const values = { name, items: cleanItems(input.items), updated_by_name: user.full_name || user.email, updated_at: new Date().toISOString() };
  let result;
  if (input.id) {
    if (!UUID.test(input.id)) return { error: "Not found." };
    result = await maintTable().update(values).eq("id", input.id).select("id").maybeSingle();
  } else {
    const { data: last } = await maintTable().select("sort").order("sort", { ascending: false }).limit(1).maybeSingle();
    result = await maintTable().insert({ ...values, sort: ((last?.sort as number | undefined) ?? 0) + 1 }).select("id").single();
  }
  if (result.error) return { error: result.error.code === "23505" ? "A model with this name is there already." : result.error.message };
  if (!result.data) return { error: "Not found - reload the page." };
  revalidatePath("/", "layout");
  return { id: result.data.id as string };
}

export async function deleteMaintModel(id: string): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user || !canEditMaint(user)) return { error: "Only warranty officers and the technical team edit this." };
  if (!UUID.test(id)) return { error: "Not found." };
  const { error } = await maintTable().delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return {};
}
