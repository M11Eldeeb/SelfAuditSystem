// A saved (not submitted) new QC: what it keeps, and what is still missing before it can be submitted. Shared by the
// browser and the server.

import { QC_PURPOSE_GROUPS, QC_REPAIR_TYPES, rcaMissing, type QcRca, type QcTechnician } from "./constants";
import { sectionsFor, unanswered, type Checklist } from "./checklist";

/** A file already uploaded, as a draft keeps it. */
export type SavedFile = { driveId: string; name: string; size: number; wip?: string };

/** What a draft of the new-QC form keeps. */
export type NewQcDraftData = {
  wip?: string; vin?: string; odometerIn?: string; group?: string; technicians?: QcTechnician[]; teamLeader?: string;
  model?: string; repairType?: string; checklist?: Checklist; replacedParts?: string; defectDescription?: string;
  result?: "pass" | "fail" | "close" | ""; comment?: string; finalOdometer?: string; files?: SavedFile[]; rca?: QcRca;
};

const digits = (s: string | undefined) => (s ?? "").replace(/\D/g, "");

/** The first thing missing in a saved QC, or null when it can be submitted as it is. */
export function newDraftMissing(d: NewQcDraftData): string | null {
  if (digits(d.wip).length !== 5) return "WIP number";
  if (!digits(d.odometerIn)) return "Odometer in";
  if (!d.model) return "Vehicle model";
  if (!QC_PURPOSE_GROUPS.some((g) => g.key === d.group)) return "Purpose of the QC test";
  if (!d.technicians?.length) return "Technician";
  if (!d.teamLeader?.trim()) return "Team leader";
  if (!QC_REPAIR_TYPES.some((r) => r.key === d.repairType)) return "Repair type";
  if (sectionsFor(d.repairType ?? "").length) {
    const left = d.checklist ? unanswered({ ...d.checklist, repairType: d.repairType ?? "" }).length : 1;
    if (left) return `Inspection sheet (${left} left)`;
  }
  if (!d.result) return "Result";
  if (!digits(d.finalOdometer)) return "Current odometer";
  if (Number(digits(d.finalOdometer)) < Number(digits(d.odometerIn))) return "Current odometer is lower than the odometer in";
  if (d.result !== "pass" && !d.comment?.trim()) return d.result === "fail" ? "What must be reworked" : "Justification";
  if (d.result === "close") return rcaMissing(d.rca);
  return null;
}
