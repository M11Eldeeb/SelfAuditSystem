// Maintenance Schedule and Oil Specification: one card per vehicle model (shared by the server and the browser).

export const MAINT_TITLE = "Maintenance Schedule and Oil Specification";

/** The sections of a model's card, in order. "Replacement intervals" rows have an item name and an interval (spare part rows also a part number and quantity). */
export const MAINT_SECTIONS = ["Engine oil", "Transmission oil", "Axles", "Coolant", "Brake fluid", "Transfer case", "Power steering oil", "Replacement intervals", "Service schedule"] as const;
export type MaintSection = (typeof MAINT_SECTIONS)[number];

export type MaintItem = { section: string; item: string; spec: string; capacity: string; actual: string; interval: string };
export type MaintModel = { id: string; name: string; sort: number; items: MaintItem[]; photoUrl?: string | null; updatedBy: string | null; updatedAt: string };

/** Who sees / edits the page, per role (set by the warranty officers; they themselves always have everything). */
export type MaintAccess = { role: string; canView: boolean; seeParts: boolean; canEdit: boolean };
export type MaintRights = { view: boolean; parts: boolean; edit: boolean; manage: boolean };
export const MAINT_ACCESS_ROLES: { role: string; label: string }[] = [
  { role: "manager", label: "Managers" },
  { role: "national_manager", label: "National managers" },
  { role: "branch_admin", label: "Branch admins" },
  { role: "service_manager", label: "Service managers" },
  { role: "service_advisor", label: "Service advisors" },
  { role: "queue_user", label: "Queue users (advisors, reception)" },
  { role: "technical", label: "Technical team" },
  { role: "workshop_supervisor", label: "Workshop supervisors" },
  { role: "team_leader", label: "Team leaders" },
  { role: "technician", label: "Technicians" },
  { role: "quality_controller", label: "Quality controllers" },
];

/** Rows with an item, its part numbers / quantity and an interval (not an oil specification). */
export const isIntervalSection = (s: string) => s === "Replacement intervals" || s === "Service schedule";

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
      return { section: (MAINT_SECTIONS as readonly string[]).includes(section) ? section : "Replacement intervals", item: cut(o.item, 120), spec: cut(o.spec, 800), capacity: cut(o.capacity, 200), actual: cut(o.actual, 200), interval: cut(o.interval, 300) };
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

/** The model families, in the order they are shown; a model can be in two ("MG RX5 / MG HS 2.0T" is in both). */
const FAMILIES: { name: string; test: RegExp }[] = [
  { name: "MG ZS", test: /\bZS\b/i },
  { name: "MG3", test: /\bMG\s?3\b/i },
  { name: "MG5", test: /\bMG\s?5\b/i },
  { name: "MG6", test: /\bMG\s?6\b/i },
  { name: "MG GT", test: /\bGT\b/i },
  { name: "MG One", test: /\bONE\b/i },
  { name: "MG7", test: /\bMG\s?7\b/i },
  { name: "MG8", test: /\bMG\s?8\b/i },
  { name: "MG RX5", test: /\bRX\s?5\b/i },
  { name: "MG HS", test: /\bHS\b/i },
  { name: "MG Whale", test: /\bWHALE\b/i },
  { name: "MG RX8", test: /\bRX\s?8\b/i },
  { name: "MG RX9", test: /\bRX\s?9\b/i },
  { name: "MG T60", test: /\bT\s?60\b/i },
];

/** The families of a model; a name none matches is its own family (its first two words). */
export function familiesOf(name: string): string[] {
  const f = FAMILIES.filter((x) => x.test.test(name)).map((x) => x.name);
  return f.length ? f : [name.split(/\s+/).slice(0, 2).join(" ")];
}

/** Every family with its models, in the families' order (new ones last). */
export function groupByFamily<T extends { name: string }>(models: T[]): { family: string; models: T[] }[] {
  const order = FAMILIES.map((f) => f.name);
  const m = new Map<string, T[]>();
  for (const x of models) for (const f of familiesOf(x.name)) m.set(f, [...(m.get(f) ?? []), x]);
  return [...m.entries()]
    .sort((a, b) => (order.indexOf(a[0]) + 1 || 999) - (order.indexOf(b[0]) + 1 || 999) || a[0].localeCompare(b[0]))
    .map(([family, models]) => ({ family, models }));
}

/** A model's name inside its family: "MG ZS MCE 1.5" in MG ZS -> "MCE 1.5"; "MG RX5 / MG HS 2.0T AWD" -> "RX5 / HS 2.0T AWD". */
export function versionLabel(name: string, family: string): string {
  const core = family.replace(/^MG\s?/i, "");
  const rest = name.replace(/\bMG\s?/gi, "").trim();
  if (rest.includes("/")) return rest;
  const v = rest.replace(new RegExp(`^${core.replace(/\s/g, "\\s?")}\\b`, "i"), "").trim();
  return v || "Standard";
}

/**
 * A "Service schedule" interval read as kilometres: "Replace every 20,000 KM", "Inspect, replace if needed at 10,000 KM,
 * then every 20,000 KM", "Replace at 85,000 KM", "Replace at 25K, 45K, 65K KM". Null when it is not one of these.
 */
export type ServiceRule = { kind: "replace" | "inspect"; first: number | null; every: number | null; at: number[] };
const kmOf = (s: string) => {
  const m = s.replace(/\s/g, "").match(/^([\d,.]+)(k)?/i);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(m[2] ? n * 1000 : n) : null;
};
export function parseServiceRule(interval: string): ServiceRule | null {
  const t = interval.replace(/\s+/g, " ").trim();
  if (!/^(replace|inspect)/i.test(t)) return null;
  const kind = /^replace/i.test(t) ? "replace" : "inspect";
  const everyM = t.match(/every ([\d,.]+(?:\s*k(?!m))?)/i);
  const every = everyM ? kmOf(everyM[1]) : null;
  const atM = t.match(/\bat ([\dKk,.\s]+?)\s*(?:km)?\s*(?:,\s*then|$)/i);
  const at = atM ? (atM[1].match(/\d[\d,.]*\s*k?(?=\s*,\s*\d|\s*$)/gi) ?? []).map(kmOf).filter((x): x is number => !!x) : [];
  if (!every && !at.length) return null;
  if (every && at.length === 1) return { kind, first: at[0], every, at: [] };
  return { kind, first: null, every, at: every ? [] : at };
}

/** Whether the rule is due at exactly this mileage. */
export function dueAt(rule: ServiceRule, km: number): boolean {
  if (km <= 0) return false;
  if (rule.at.includes(km)) return true;
  if (rule.first != null) return km === rule.first || (!!rule.every && km > rule.first && (km - rule.first) % rule.every === 0);
  return !!rule.every && km % rule.every === 0;
}

/** Every mileage up to `upTo` at which something of the schedule is due, in order. */
export function servicePoints(rules: ServiceRule[], upTo: number): number[] {
  const points = new Set<number>();
  for (const r of rules) {
    for (const a of r.at) if (a <= upTo) points.add(a);
    if (r.every) for (let km = r.first ?? r.every; km <= upTo; km += r.every) points.add(km);
    else if (r.first != null && r.first <= upTo) points.add(r.first);
  }
  return [...points].sort((a, b) => a - b);
}
