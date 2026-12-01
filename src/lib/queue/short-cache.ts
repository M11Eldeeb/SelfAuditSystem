import "server-only";

// The queue's screens ask every few seconds; what hardly changes (working hours, the team's names) is read from the database
// once and kept for some seconds by this server. A read that fails is not kept.
const kept = new Map<string, { until: number; value: Promise<unknown> }>();

export function keepFor<T>(key: string, ms: number, read: () => Promise<T>): Promise<T> {
  const hit = kept.get(key);
  if (hit && hit.until > Date.now()) return hit.value as Promise<T>;
  if (kept.size > 500) kept.clear();
  const value = read();
  kept.set(key, { until: Date.now() + ms, value });
  value.catch(() => kept.delete(key));
  return value;
}

/** After a change: read again at once (the other servers within the few seconds). */
export const forget = (key: string) => void kept.delete(key);
