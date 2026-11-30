// Working days for the daily invoicing averages. Shared by the browser and the server.

export type WorkCalendar = "ho" | "branch";

export const WORK_CALENDARS: { id: WorkCalendar; label: string; detail: string }[] = [
  { id: "ho", label: "Head office", detail: "Sunday to Thursday" },
  { id: "branch", label: "Branch", detail: "Saturday to Thursday, Thursday counts as half" },
];

/** How much of a working day a date is: head office Sun-Thu; branch Sat-Wed, Thursday half; a holiday is none. */
export function dayWeight(day: string, calendar: WorkCalendar, holidays: ReadonlySet<string>): number {
  if (holidays.has(day)) return 0;
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  if (dow === 5) return 0;
  if (calendar === "ho") return dow === 6 ? 0 : 1;
  return dow === 4 ? 0.5 : 1;
}

/** Working days from `from` to `to`, both included. */
export function workingDays(from: string, to: string, calendar: WorkCalendar, holidays: ReadonlySet<string>): number {
  let total = 0;
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) total += dayWeight(new Date(t).toISOString().slice(0, 10), calendar, holidays);
  return total;
}

/** "2026-11" or "2026-11-01" -> the month's last day. */
export function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** "21" or "22.5". */
export const daysText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
