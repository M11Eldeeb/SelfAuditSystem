import type { ScorePoint } from "@/lib/branch-analytics";

const W = 880;
const H = 300;
const PAD = { l: 44, r: 44, t: 18, b: 38 };
const INSET = 18; // the first and last point keep clear of the axis and the border
const SELF = "#2563eb";
const INTERNAL = "#c4121a";

/** Months since year 0, with the day as a fraction, so two audits in one month do not sit on top of each other. */
const monthIndex = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1 + (Number(d.slice(8, 10)) - 1) / 31;
const monthLabel = (i: number) => new Date(Date.UTC(Math.floor(i / 12), i % 12, 1)).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });

/**
 * The branch's audit scores over time: one line for the self audits, one for the internal audits (hollow dot = a
 * historical result from before the website), with the 90% and 75% score bands behind them. Plain SVG, no script.
 */
export function BranchTrendChart({ points }: { points: ScorePoint[] }) {
  if (points.length === 0) return <p className="py-10 text-center text-sm text-neutral-500">No audit scores for this branch yet.</p>;

  const lo = Math.max(0, Math.floor((Math.min(...points.map((p) => p.score)) - 5) / 10) * 10);
  const first = Math.floor(monthIndex(points[0].date));
  const last = Math.max(Math.ceil(monthIndex(points[points.length - 1].date)), first + 1);
  const spanX = W - PAD.l - PAD.r - INSET * 2;
  const xm = (m: number) => PAD.l + INSET + ((m - first) / (last - first)) * spanX;
  const x = (d: string) => xm(monthIndex(d));
  const y = (v: number) => PAD.t + (1 - (v - lo) / (100 - lo)) * (H - PAD.t - PAD.b);

  const grid: number[] = [];
  for (let v = lo; v <= 100; v += 10) grid.push(v);
  const months: number[] = [];
  const step = Math.max(1, Math.ceil((last - first) / 10));
  for (let m = first; m <= last; m += step) months.push(m);

  const series = (kind: "self" | "internal") => points.filter((p) => p.kind === kind);
  const line = (kind: "self" | "internal") => series(kind).map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)},${y(p.score).toFixed(1)}`).join(" ");

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Audit scores over time">
        {[90, 75].filter((v) => v > lo).map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r + 2} y1={y(v)} y2={y(v)} stroke={v === 90 ? "#10b981" : "#f59e0b"} strokeDasharray="4 4" strokeOpacity={0.55} />
            <text x={W - PAD.r + 6} y={y(v) + 3} textAnchor="start" fontSize="10" fill={v === 90 ? "#059669" : "#d97706"}>
              {v}%
            </text>
          </g>
        ))}
        {grid.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="#e5e5e5" strokeOpacity={v === lo ? 1 : 0.6} />
            <text x={PAD.l - 8} y={y(v) + 3} textAnchor="end" fontSize="10" fill="#737373">
              {v}
            </text>
          </g>
        ))}
        {months.map((m) => (
          <text key={m} x={xm(m)} y={H - 14} textAnchor="middle" fontSize="10" fill="#737373">
            {monthLabel(m)}
          </text>
        ))}
        {(["self", "internal"] as const).map((kind) =>
          series(kind).length > 1 ? <path key={kind} d={line(kind)} fill="none" stroke={kind === "self" ? SELF : INTERNAL} strokeWidth={2} strokeLinejoin="round" /> : null,
        )}
        {points.map((p, i) => {
          const colour = p.kind === "self" ? SELF : INTERNAL;
          return (
            <g key={`${p.kind}-${p.date}-${i}`}>
              <circle cx={x(p.date)} cy={y(p.score)} r={5} fill={p.historical ? "#fff" : colour} stroke={colour} strokeWidth={2}>
                <title>{`${p.label} - ${p.date}: ${p.score}%`}</title>
              </circle>
              <text x={x(p.date)} y={y(p.score) - 9} textAnchor="middle" fontSize="10" fontWeight="600" fill={colour}>
                {p.score}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-neutral-600">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: SELF }} /> Self audit
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: INTERNAL }} /> Internal audit
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-neutral-500 bg-white" /> Historical (before the website)
        </span>
      </div>
    </div>
  );
}
