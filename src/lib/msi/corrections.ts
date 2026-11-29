import type { AdvisorRow } from "./types";

/**
 * Advisors the analyst's report lists under another branch than theirs. Applied when a report is read (the stored report
 * stays as it was sent), and only while the report still says the wrong branch.
 */
const ADVISOR_BRANCH: { name: string; from: string; to: string; branch: string; region: string }[] = [
  // His figures are in E7's sales, and the SA targets sheet has him in E7.
  { name: "ammar tawfik", from: "B7", to: "E7", branch: "E7 MG RYD-North", region: "Central Region" },
];

const key = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** The report's advisors, each under the right branch (after the branch's other advisors). */
export function correctAdvisors(rows: AdvisorRow[] | null | undefined): AdvisorRow[] {
  let out = [...(rows ?? [])];
  for (const c of ADVISOR_BRANCH) {
    const wrong = out.find((a) => a.kind === "advisor" && key(a.name) === c.name && a.branch.toUpperCase().startsWith(c.from));
    if (!wrong) continue;
    out = out.filter((a) => a !== wrong);
    const last = out.findLastIndex((a) => a.kind === "advisor" && a.branch.toUpperCase().startsWith(c.to));
    const there = last >= 0 ? out[last] : null;
    out.splice(last >= 0 ? last + 1 : out.length, 0, { ...wrong, branch: there?.branch ?? c.branch, region: there?.region ?? c.region });
  }
  return out;
}
