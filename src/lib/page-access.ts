// Page access (migration 0223): the warranty officers decide, per role, which pages it sees and whether it may change
// things there. A page is the same in every area ("Open WIPs" is /admin/open-wips, /audit/open-wips, /advisor/open-wips ...).
// Levels: "hidden" (not in the menu, the page sends the person home), "view" (read only), "edit" (as the role has it today -
// the default when nothing is set). Warranty officers always have everything. Shared by the server and the browser.

export type PageLevel = "hidden" | "view" | "edit";
export const PAGE_LEVELS: { level: PageLevel; label: string }[] = [
  { level: "hidden", label: "Hidden" },
  { level: "view", label: "View only" },
  { level: "edit", label: "View & edit" },
];

/** What is set for one role: page key -> level (only pages that are not "edit"). */
export type PageAccess = Record<string, PageLevel>;

/** `defaultLevel`: the level when nothing is set (default "edit"); "hidden" for a page the officers open to a role themselves. */
type PageDef = { key: string; label: string; group: string; patterns: string[]; defaultLevel?: PageLevel };

// Patterns: "*" is any one path segment; a trailing "$" means that exact path only. A path takes the page with the
// longest matching pattern, so "/technician/warranty-check" is Warranty check, not My technician claims.
export const MANUAL_PAGE = "warranty-manual";

export const PAGES: PageDef[] = [
  { key: "dashboard", label: "Dashboard", group: "Dashboards", patterns: ["*/dashboard"] },
  { key: "msi", label: "Major Service Indicators", group: "Dashboards", patterns: ["*/msi"] },
  { key: "workshop-kpi", label: "Workshop KPI", group: "Dashboards", patterns: ["*/workshop-kpi"] },
  { key: "query", label: "Query", group: "Warranty", patterns: ["*/query"] },
  { key: "audits", label: "Audits / My Audits / Audit Schedule", group: "Warranty", patterns: ["/admin/audits", "/admin/cycles", "/admin/internal-audit", "/admin/results", "/admin/review", "/audit$", "/audit/*", "/audit/results", "/audit/audit-schedule", "/audit/internal-audit", "/audit/branch-ops", "/workshop/audit-schedule"] },
  { key: "warranty-room", label: "Warranty Room", group: "Warranty", patterns: ["*/warranty-room"] },
  { key: "sub-dealer", label: "Sub-Dealer Analytics", group: "Warranty", patterns: ["*/sub-dealer", "/analyst$"] },
  { key: "reconciliation", label: "Reconciliation", group: "Warranty", patterns: ["*/reconciliation"] },
  { key: "technician-claims", label: "Technician Claims (review)", group: "Warranty", patterns: ["*/technician-claims"] },
  { key: "my-claims", label: "My technician claims (technicians)", group: "Warranty", patterns: ["/technician"] },
  { key: "warranty-check", label: "Warranty check (technicians)", group: "Warranty", patterns: ["/technician/warranty-check"] },
  { key: "rejected-claims", label: "Rejected Claims", group: "Warranty", patterns: ["*/rejected-claims"] },
  // Warranty officers only until they open it to a role or a person.
  { key: MANUAL_PAGE, label: "Warranty Manual", group: "Warranty", patterns: ["*/manual"], defaultLevel: "hidden" },
  { key: "warranty-activations", label: "Warranty Information Update", group: "Warranty", patterns: ["*/warranty-activations"] },
  { key: "technical-inquiries", label: "Technical Inquiries & Verification Codes", group: "Technical", patterns: ["*/technical-inquiries", "*/verification-codes"] },
  { key: "documents", label: "Warranty and Technical Documents", group: "Technical", patterns: ["*/documents"] },
  { key: "complaints", label: "Complaints", group: "Service", patterns: ["*/complaints"] },
  { key: "vor-parts", label: "VOR Part Query", group: "Service", patterns: ["*/vor-parts"] },
  { key: "open-wips", label: "Open WIPs", group: "Service", patterns: ["*/open-wips"] },
  { key: "maintenance-schedule", label: "Maintenance Schedule and Oil Specification", group: "Service", patterns: ["*/maintenance-schedule"] },
  { key: "courtesy-cars", label: "Courtesy Cars", group: "Service", patterns: ["*/courtesy-cars"] },
  { key: "card-reader", label: "Card Reader", group: "Service", patterns: ["*/card-reader"] },
  { key: "customer-queue", label: "Customer Queue", group: "Service", patterns: ["/queue"] },
  { key: "quality-control", label: "Quality Control", group: "Quality", patterns: ["*/quality-control", "/qc", "/qs"] },
  { key: "complaint-cases", label: "Complaint cases (complaints team, advisors)", group: "Service", patterns: ["/cx", "/complaint"] },
];

/** The roles the officers set access for (each with the pages its menu has today). */
export const ACCESS_ROLES: { role: string; label: string; pages: string[] }[] = [
  { role: "manager", label: "Manager", pages: ["dashboard", "msi", "workshop-kpi", "complaints", "vor-parts", "open-wips", "maintenance-schedule", "courtesy-cars", "customer-queue", MANUAL_PAGE] },
  { role: "national_manager", label: "National manager", pages: ["dashboard", "msi", "workshop-kpi", "query", "sub-dealer", "documents", "complaints", "open-wips", "maintenance-schedule", "courtesy-cars", "customer-queue", MANUAL_PAGE] },
  { role: "branch_admin", label: "Branch admin", pages: ["dashboard", "workshop-kpi", "audits", "warranty-room", "technician-claims", "rejected-claims", "technical-inquiries", "documents", "complaints", "vor-parts", "open-wips", "maintenance-schedule", "courtesy-cars", "quality-control", "customer-queue", MANUAL_PAGE, "warranty-activations", "complaint-cases"] },
  { role: "service_manager", label: "Service manager", pages: ["dashboard", "msi", "workshop-kpi", "query", "complaints", "vor-parts", "open-wips", "maintenance-schedule", "courtesy-cars", "customer-queue", MANUAL_PAGE, "warranty-activations", "complaint-cases"] },
  { role: "service_advisor", label: "Service advisor", pages: ["dashboard", "msi", "complaints", "vor-parts", "open-wips", "maintenance-schedule", "courtesy-cars", "card-reader", "customer-queue", MANUAL_PAGE, "complaint-cases"] },
  { role: "queue_user", label: "Queue user (advisors, reception)", pages: ["dashboard", "msi", "query", "complaints", "vor-parts", "open-wips", "maintenance-schedule", "courtesy-cars", "card-reader", "customer-queue", MANUAL_PAGE, "complaint-cases"] },
  { role: "technical", label: "Technical team", pages: ["technical-inquiries", "documents", "maintenance-schedule", MANUAL_PAGE] },
  { role: "workshop_supervisor", label: "Workshop supervisor", pages: ["dashboard", "workshop-kpi", "audits", "technical-inquiries", "documents", "open-wips", "maintenance-schedule", "courtesy-cars", "quality-control", MANUAL_PAGE] },
  { role: "team_leader", label: "Team leader", pages: ["audits", "technical-inquiries", "documents", "open-wips", "maintenance-schedule", "courtesy-cars", MANUAL_PAGE] },
  { role: "technician", label: "Technician", pages: ["my-claims", "warranty-check", "maintenance-schedule", MANUAL_PAGE] },
  { role: "quality_controller", label: "Quality controller", pages: ["quality-control", "maintenance-schedule", MANUAL_PAGE] },
  { role: "quality_supervisor", label: "Quality supervisor", pages: ["quality-control"] },
  { role: "claims_reviewer", label: "Claims reviewer", pages: ["technician-claims", MANUAL_PAGE] },
  { role: "data_analyst", label: "Data analyst", pages: ["sub-dealer", MANUAL_PAGE] },
  { role: "complaints_team", label: "Complaints team", pages: ["complaint-cases", MANUAL_PAGE, "dashboard", "msi", "workshop-kpi", "query", "audits", "warranty-room", "sub-dealer", "reconciliation", "technician-claims", "rejected-claims", "warranty-activations", "technical-inquiries", "documents", "complaints", "vor-parts", "open-wips", "maintenance-schedule", "courtesy-cars", "card-reader", "quality-control"] },
];

/**
 * The complaints team has its own area (/cx) and nothing else until the officers open a page to it here: then it opens the
 * warranty officer's page (/admin/...) for every branch, view only, and the page is in its menu.
 */
export const CX_ROLE = "complaints_team";
export const CX_OWN_PAGES = ["complaint-cases", MANUAL_PAGE];
export const cxOpenablePages = () => PAGES.filter((p) => ACCESS_ROLES.find((r) => r.role === CX_ROLE)!.pages.includes(p.key) && !CX_OWN_PAGES.includes(p.key));
export const cxPageHref = (key: string) => `/admin/${key}`;

/** The level of a page when nothing is set for it (`role`: the complaints team starts with its own pages only). */
export function defaultLevelOf(key: string, role?: string): PageLevel {
  if (role === CX_ROLE && key !== "complaint-cases") return "hidden";
  return PAGES.find((p) => p.key === key)?.defaultLevel ?? "edit";
}

/** How well a pattern fits a path: the number of its segments, or -1. */
function fit(pattern: string, path: string): number {
  const exact = pattern.endsWith("$");
  const want = pattern.replace(/\$$/, "").split("/").filter(Boolean);
  const have = path.split("?")[0].split("/").filter(Boolean);
  if (have.length < want.length || (exact && have.length !== want.length)) return -1;
  for (let i = 0; i < want.length; i++) if (want[i] !== "*" && want[i] !== have[i]) return -1;
  // Longer patterns first; then a fixed word later in the path beats a wildcard there ("*/open-wips" over "/audit/*").
  return want.length * 100 + want.reduce((sum, w, i) => sum + (w === "*" ? 0 : i + 1), 0);
}

/** The page a path belongs to (null: not one of the pages set here, e.g. Home - always open). */
export function pageKeyOf(path: string): string | null {
  // Home, feedback and the account pages stay open to everyone.
  if (/\/(home|feedback|my-feedback)(\/|$)/.test(path.split("?")[0]) || path.startsWith("/account")) return null;
  let best: { key: string; score: number } | null = null;
  for (const p of PAGES) for (const pattern of p.patterns) {
    const score = fit(pattern, path);
    if (score > 0 && (!best || score > best.score)) best = { key: p.key, score };
  }
  return best?.key ?? null;
}

/** The level of a path for someone with this access ("edit" when nothing is set). */
export function levelOf(access: PageAccess | null | undefined, path: string): PageLevel {
  const key = pageKeyOf(path);
  return (key && access?.[key]) || "edit";
}
