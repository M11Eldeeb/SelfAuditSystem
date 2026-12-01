"use server";

// Card reader: what a person read with the phone, for the same person's PC. Each one sees only their own; gone after 24 hours.

import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { isReception } from "@/lib/reception";
import { modelOfVin } from "@/lib/queue/join";
import { cleanCard, type CardFields } from "@/lib/card-reader";

export type CardScan = { id: string; fields: CardFields; at: string };

const KEEP_MS = 24 * 3600_000;
// The table is new (migration 0213): an untyped handle until the generated types know it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = () => (createAdminClient() as any).from("self_audit_card_scans");

async function reader(): Promise<CurrentUser | null> {
  const u = await getCurrentUser();
  return u && (u.role === "officer" || u.role === "service_advisor" || isReception(u)) ? u : null;
}

/** The phone sends a card it read (and a small photo of it, to check the reading). */
export async function saveCardScan(fields: CardFields, photo: string | null): Promise<{ id?: string; error?: string }> {
  const u = await reader();
  if (!u || u.viewOnly) return { error: "Not available for this account." };
  const f = cleanCard(fields);
  f.vin = f.vin.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 17);
  if (!f.model) f.model = (await modelOfVin(f.vin).catch(() => null)) ?? "";
  const jpeg = typeof photo === "string" && photo.length < 900_000 && /^[A-Za-z0-9+/=]+$/.test(photo) ? photo : null;
  await table().delete().lt("created_at", new Date(Date.now() - KEEP_MS).toISOString());
  const { data, error } = await table().insert({ user_id: u.id, fields: f, photo: jpeg }).select("id").single();
  return error || !data ? { error: "Could not send it to the PC - try again." } : { id: data.id };
}

export async function myCardScans(): Promise<CardScan[]> {
  const u = await reader();
  if (!u) return [];
  const { data } = await table()
    .select("id, fields, created_at")
    .eq("user_id", u.id)
    .gte("created_at", new Date(Date.now() - KEEP_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(10);
  return ((data ?? []) as { id: string; fields: unknown; created_at: string }[]).map((r) => ({ id: r.id, fields: cleanCard(r.fields), at: r.created_at }));
}

export async function cardScanPhoto(id: string): Promise<string | null> {
  const u = await reader();
  if (!u || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await table().select("photo").eq("id", id).eq("user_id", u.id).maybeSingle();
  return data?.photo ?? null;
}

/** A correction made by hand. */
export async function updateCardScan(id: string, fields: CardFields): Promise<{ error?: string }> {
  const u = await reader();
  if (!u || u.viewOnly || !/^[0-9a-f-]{36}$/i.test(id)) return { error: "Not available for this account." };
  const { error } = await table().update({ fields: cleanCard(fields) }).eq("id", id).eq("user_id", u.id);
  return error ? { error: "Could not save." } : {};
}

export async function deleteCardScan(id: string): Promise<void> {
  const u = await reader();
  if (!u || u.viewOnly || !/^[0-9a-f-]{36}$/i.test(id)) return;
  await table().delete().eq("id", id).eq("user_id", u.id);
}
