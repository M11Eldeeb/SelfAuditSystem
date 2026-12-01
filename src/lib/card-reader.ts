// The card reader: the VIN and the plate of a vehicle registration card (استمارة), and the model the portal knows for that VIN.

export type CardFields = {
  vin: string;
  plate: string;
  model: string;
  /** What the reader was not sure of: "vin", "plate" or both ("vin plate"). */
  check: string;
};
export const EMPTY_CARD: CardFields = { vin: "", plate: "", model: "", check: "" };

/** Only the known fields, as short plain text. */
export function cleanCard(v: unknown): CardFields {
  const o = (v ?? {}) as Record<string, unknown>;
  const text = (k: string, max: number) => String(o[k] ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  return {
    vin: text("vin", 17).toUpperCase().replace(/[^A-Z0-9]/g, ""),
    plate: text("plate", 12).toUpperCase(),
    model: text("model", 60),
    check: text("check", 10).replace(/[^a-z ]/g, ""),
  };
}
