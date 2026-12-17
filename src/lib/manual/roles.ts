// Who does a Warranty Manual step, and who may see its details (client-safe: the editor and the reader use it too).

export const MANUAL_ROLES: { key: string; label: string; roles: string[] }[] = [
  { key: "service_advisor", label: "Service advisor", roles: ["service_advisor", "queue_user"] },
  { key: "branch_admin", label: "Branch warranty admin", roles: ["branch_admin"] },
  { key: "officer", label: "Warranty officer", roles: ["officer"] },
  { key: "workshop_supervisor", label: "Workshop supervisor", roles: ["workshop_supervisor"] },
  { key: "team_leader", label: "Team leader", roles: ["team_leader"] },
  { key: "technician", label: "Technician", roles: ["technician"] },
  { key: "quality_controller", label: "Quality controller", roles: ["quality_controller"] },
  { key: "service_manager", label: "Service manager", roles: ["service_manager", "manager"] },
  { key: "technical", label: "Technical team", roles: ["technical"] },
  { key: "claims_reviewer", label: "Claims reviewer", roles: ["claims_reviewer"] },
  { key: "complaints_team", label: "Complaints team", roles: ["complaints_team"] },
  { key: "national_manager", label: "National manager", roles: ["national_manager"] },
  { key: "data_analyst", label: "Data analyst", roles: ["data_analyst"] },
];

export const manualRoleLabel = (key: string | null | undefined) => MANUAL_ROLES.find((r) => r.key === key)?.label ?? "";

/** "Done by" can name several roles, kept as "officer,technical" (one role: as before). */
export const whoList = (who: string | null | undefined): string[] => (who ?? "").split(",").map((k) => k.trim()).filter((k) => MANUAL_ROLES.some((r) => r.key === k));
export const whoLabel = (who: string | null | undefined) => whoList(who).map(manualRoleLabel).join(" + ");

/** The manual role(s) a portal role belongs to. */
export const manualRolesOf = (portalRole: string): string[] => MANUAL_ROLES.filter((r) => r.roles.includes(portalRole)).map((r) => r.key);

/** May this person see the step's details? Nobody picked: everyone. The people who write the manual always see all. */
export function seesStep(step: { onlyFor?: string[] | null }, portalRole: string, editor: boolean): boolean {
  if (editor || !step.onlyFor?.length) return true;
  const mine = manualRolesOf(portalRole);
  return step.onlyFor.some((k) => mine.includes(k));
}

/**
 * A step's cases as this person may see them (every level): a case for other roles keeps its name, who does it and
 * the text for the others, without its details, files or inner cases.
 */
export function visibleBranches<B extends { onlyFor?: string[] | null; body?: string; media?: unknown[]; branches?: B[] | null; hidden?: boolean }>(list: B[] | null | undefined, portalRole: string, editor: boolean): B[] {
  return (list ?? []).map((b) => (seesStep(b, portalRole, editor) ? { ...b, branches: visibleBranches(b.branches, portalRole, editor) } : { ...b, body: "", media: [], branches: [], hidden: true }));
}

/** Calculators a step can show (the reader types the inputs and gets the answer). */
export const MANUAL_TOOLS: { key: string; label: string }[] = [{ key: "warranty_start", label: "Warranty start date (ATA + invoice date)" }];

/**
 * The corrected warranty start date: sold within 12 months of the ATA, the invoice date; sold later, the day 12 months
 * after the ATA (ATA 2024-01-01 → 2025-01-01). Dates as YYYY-MM-DD.
 */
export function warrantyStartDate(ata: string, invoice: string): { start: string; within: boolean; limit: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/;
  const a = m.exec(ata);
  if (!a || !m.test(invoice)) return null;
  const y = Number(a[1]) + 1;
  const mo = Number(a[2]);
  // 29 Feb + 12 months: 1 March of the next year (no 29 Feb there).
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const day = Number(a[3]);
  const limit = day > last ? `${y}-${String(mo + 1).padStart(2, "0")}-01` : `${y}-${a[2]}-${a[3]}`;
  const within = invoice < limit;
  return { start: within ? invoice : limit, within, limit };
}
