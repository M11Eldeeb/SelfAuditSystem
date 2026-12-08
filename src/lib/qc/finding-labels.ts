// QC findings: the statuses and the shape the browser shows (shared by the server and the browser).

export const FINDING_STATUSES = ["pending", "approved", "rejected", "later", "done"] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];
export const FINDING_STATUS_LABEL: Record<FindingStatus, string> = {
  pending: "Waiting for the customer",
  approved: "Customer approved",
  rejected: "Customer rejected",
  later: "Customer comes later",
  done: "Done",
};

export type QcFinding = {
  id: string;
  checkId: string;
  qcNo: string | null;
  wip: string | null;
  vin: string | null;
  model: string | null;
  item: string;
  note: string | null;
  advisorName: string | null;
  status: FindingStatus;
  statusNote: string | null;
  statusBy: string | null;
  statusAt: string | null;
  createdAt: string;
};
