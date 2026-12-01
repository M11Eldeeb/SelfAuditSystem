// The card reader: the VIN and the plate of a vehicle registration card (استمارة), sent live from the phone to the same person's
// PC. Nothing is stored: it is on the phone's screen and on the PC's, until they are closed.

import type { CurrentUser } from "@/lib/auth";

export type Card = {
  id: string;
  vin: string;
  plate: string;
  /** What the reader was not sure of: "vin", "plate" or both ("vin plate"). */
  check: string;
  /** The card's picture (JPEG, base64), to check the reading against. */
  photo: string | null;
};

/** Service advisors, the reception (advisors and managers of the queue) and warranty officers. */
export const canReadCards = (u: Pick<CurrentUser, "role" | "queue_role" | "viewOnly" | "viewedBy">) =>
  !u.viewOnly && !u.viewedBy && (u.role === "officer" || u.role === "service_advisor" || (u.role === "queue_user" && (u.queue_role === "advisor" || u.queue_role === "manager")));

/** What arrived, as short plain text (or null when it is not a card). */
export function cleanCard(v: unknown): Card | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const text = (k: string, max: number) => (typeof o[k] === "string" ? (o[k] as string).replace(/\s+/g, " ").trim().slice(0, max) : "");
  const id = text("id", 40);
  const photo = typeof o.photo === "string" && o.photo.length < 220_000 && /^[A-Za-z0-9+/=]+$/.test(o.photo) ? o.photo : null;
  const card = { id, vin: text("vin", 17).toUpperCase().replace(/[^A-Z0-9]/g, ""), plate: text("plate", 12).toUpperCase(), check: text("check", 10).replace(/[^a-z ]/g, ""), photo };
  return id && (card.vin || card.plate) ? card : null;
}
