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
];

export const manualRoleLabel = (key: string | null | undefined) => MANUAL_ROLES.find((r) => r.key === key)?.label ?? "";

/** The manual role(s) a portal role belongs to. */
export const manualRolesOf = (portalRole: string): string[] => MANUAL_ROLES.filter((r) => r.roles.includes(portalRole)).map((r) => r.key);

/** May this person see the step's details? Nobody picked: everyone. The people who write the manual always see all. */
export function seesStep(step: { onlyFor?: string[] | null }, portalRole: string, editor: boolean): boolean {
  if (editor || !step.onlyFor?.length) return true;
  const mine = manualRolesOf(portalRole);
  return step.onlyFor.some((k) => mine.includes(k));
}
