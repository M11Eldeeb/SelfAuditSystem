import "server-only";
import type { CurrentUser } from "@/lib/auth";

/**
 * Who sees which branches' workshop figures and who sets the available hours: warranty officers (and the managers on their
 * pages) every branch; the branch admin, the service manager and the workshop supervisor their own branch. The workshop
 * supervisor sets his branch's hours, a warranty officer any branch's.
 */
export function workshopScope(u: CurrentUser): { all: boolean; branchId: string | null; canEdit: (branchId: string) => boolean; canImport: boolean } {
  const all = u.role === "officer";
  const own = u.branch_id ?? null;
  const editor = !u.viewOnly && (u.role === "officer" || u.role === "workshop_supervisor");
  return {
    all,
    branchId: all ? null : own,
    canEdit: (b) => editor && (u.role === "officer" || b === own),
    canImport: u.role === "officer" && !u.viewOnly && !u.managerKind,
  };
}
