import Link from "next/link";
import type { StandingsEntry } from "@/lib/standings";
import { scoreBarClasses } from "@/lib/score-color";

const RANK_BADGE = [
  "bg-amber-400 text-amber-950",
  "bg-neutral-300 text-neutral-800",
  "bg-orange-300 text-orange-950",
];

export function StandingsList({
  entries,
  hideScores = false,
  hrefFor,
}: {
  entries: StandingsEntry[];
  hideScores?: boolean;
  /** Makes each branch a link (to the branch's analytics page). */
  hrefFor?: (branchId: string) => string;
}) {
  if (entries.length === 0) return null;
  const topScore = entries[0].avg;

  return (
    <div className="space-y-2 rounded-xl border border-neutral-200/70 bg-white shadow-sm p-4">
      {entries.map((e, i) => {
        const diff = Math.round((e.avg - topScore) * 10) / 10;
        const href = hrefFor?.(e.branchId);
        const row = (
          <div className={`flex items-center gap-3 ${href ? "rounded-lg px-2 py-1 -mx-2 transition-colors hover:bg-neutral-50" : ""}`}>
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                i < 3 ? RANK_BADGE[i] : "bg-neutral-100 text-neutral-500"
              }`}
            >
              {i + 1}
            </span>
            <span className="w-40 shrink-0 truncate text-sm text-neutral-900">{e.name}</span>
            <div className="h-3 flex-1 overflow-hidden rounded-full bg-neutral-100">
              <div
                className={`h-full rounded-full ${scoreBarClasses(e.avg)}`}
                style={{ width: `${Math.min(e.avg, 100)}%` }}
              />
            </div>
            {!hideScores && (
              <>
                <span className="w-16 text-right text-sm font-medium text-neutral-900">{e.avg}%</span>
                <span className="w-24 text-right text-xs text-neutral-500">
                  {i === 0 ? "Best" : `${diff} pts`}
                </span>
              </>
            )}
            {href && (
              <span className="shrink-0 text-neutral-300" aria-hidden="true">
                &rsaquo;
              </span>
            )}
          </div>
        );
        return href ? (
          <Link key={e.branchId} href={href} title={`${e.name}: analytics and trend`} className="block">
            {row}
          </Link>
        ) : (
          <div key={e.branchId}>{row}</div>
        );
      })}
    </div>
  );
}
