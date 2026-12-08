// Maintenance Schedule and Oil Specification: one card per vehicle model (shared by the server and the browser).

export const MAINT_TITLE = "Maintenance Schedule and Oil Specification";

/** The sections of a model's card, in order. "Replacement intervals" rows have an item name and an interval only. */
export const MAINT_SECTIONS = ["Engine oil", "Transmission oil", "Axles", "Coolant", "Brake fluid", "Transfer case", "Power steering oil", "Replacement intervals"] as const;
export type MaintSection = (typeof MAINT_SECTIONS)[number];

export type MaintItem = { section: string; item: string; spec: string; capacity: string; actual: string; interval: string };
export type MaintModel = { id: string; name: string; sort: number; items: MaintItem[]; updatedBy: string | null; updatedAt: string };

export const isIntervalSection = (s: string) => s === "Replacement intervals";

export const emptyItem = (section: string): MaintItem => ({ section, item: "", spec: "", capacity: "", actual: "", interval: "" });

/** A model's rows cleaned: known fields only, text trimmed and cut short, empty rows dropped. */
export function cleanItems(raw: unknown): MaintItem[] {
  if (!Array.isArray(raw)) return [];
  const cut = (v: unknown, n: number) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
  return raw
    .slice(0, 200)
    .map((r) => {
      const o = (r ?? {}) as Record<string, unknown>;
      const section = cut(o.section, 60);
      return { section: (MAINT_SECTIONS as readonly string[]).includes(section) ? section : "Replacement intervals", item: cut(o.item, 120), spec: cut(o.spec, 400), capacity: cut(o.capacity, 200), actual: cut(o.actual, 200), interval: cut(o.interval, 300) };
    })
    .filter((i) => i.item || i.spec || i.capacity || i.actual || i.interval);
}

/** Search: letters and digits only, so "rx5", "RX 5" and "MG RX5" all find "MG RX5 1.5T". */
export const searchKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
export function matchesModel(name: string, query: string): boolean {
  const q = searchKey(query).replace(/^mg/, "");
  if (!q) return true;
  return searchKey(name).includes(q);
}
