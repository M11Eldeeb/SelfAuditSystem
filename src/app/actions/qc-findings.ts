"use server";

import { getCurrentUser } from "@/lib/auth";
import { myPendingFindings, updateFinding } from "@/lib/qc/findings";
import type { FindingStatus, QcFinding } from "@/lib/qc/finding-labels";

/** The signed-in advisor's QC items still waiting for the customer's answer (the alert on every page). */
export async function myQcFindings(): Promise<QcFinding[]> {
  const user = await getCurrentUser();
  return user ? myPendingFindings(user) : [];
}

/** The customer's answer on one QC item: approved, rejected, comes later (or done). */
export async function answerQcFinding(id: string, status: FindingStatus, note = ""): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in again." };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Not found." };
  return updateFinding(user, id, status, String(note ?? ""));
}
