/** Page names for the user activity page. No ids and no search words are kept: "/qc/4f0c…" is "/qc/:id". */

const AREAS = ["admin", "audit", "advisor", "analyst", "qc", "qs", "queue", "reviewer", "technical", "technician", "workshop"];
const WORDS: Record<string, string> = { wips: "WIPs", qc: "QC", qs: "QC supervisor", vor: "VOR", msi: "Major Service Indicators", ams: "AMS" };

/** The page of a path, or null when it is not a portal page. */
export function pageOf(path: unknown): string | null {
  if (typeof path !== "string" || path.length > 300) return null;
  const parts = path.split(/[?#]/)[0].split("/").filter(Boolean);
  if (![...AREAS, "account"].includes(parts[0])) return null;
  const page = parts.slice(0, 5).map((p, i) => (i > 0 && (p.length > 40 || !/^[a-z][a-z-]*$/.test(p)) ? ":id" : p));
  // A branch's queue desk: /queue/<branch code>/...
  if (page[0] === "queue" && page[1] && !["home", "appointments", "team", "admin"].includes(page[1])) page[1] = ":id";
  return `/${page.join("/")}`;
}

const words = (s: string) =>
  s
    .split("-")
    .map((w) => WORDS[w] ?? w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

/** "/admin/open-wips" -> "Open WIPs"; "/qc/:id" -> "QC › Details". */
export function pageLabel(page: string): string {
  const parts = page.split("/").filter(Boolean);
  if (parts[0] === "queue" && parts[1] === ":id" && parts.length === 2) return "Queue › Service desk";
  // Areas that share pages (Open WIPs of the officer, of the branch...) are one line.
  const shared = ["admin", "audit", "advisor", "technician", "workshop"].includes(parts[0]) && parts.length > 1;
  const shown = (shared ? parts.slice(1) : parts).filter((p, i, a) => p !== ":id" || (i === a.length - 1 && a[0] !== "queue"));
  return shown.map((p) => (p === ":id" ? "Details" : words(p))).join(" › ");
}
