"use server";

import { createHmac } from "node:crypto";
import { getCurrentUser } from "@/lib/auth";
import { canReadCards } from "@/lib/card-reader";

/**
 * The name of the signed-in person's own live channel between their phone and their PC: made with the server's key, so nobody
 * else can know it. Null for people without the card reader.
 */
export async function cardTopic(): Promise<string | null> {
  const u = await getCurrentUser();
  if (!u || u.must_change_password || !canReadCards(u)) return null;
  return `card-${createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY!).update(`card-reader:${u.id}`).digest("hex")}`;
}
