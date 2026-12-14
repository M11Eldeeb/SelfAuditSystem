import "server-only";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getClaimSide, type ClaimSide } from "@/lib/dashboard/kpis";
import { getTrendData, type TrendData } from "@/lib/dashboard/trends";
import { getSettlementForecast, type SettlementForecast } from "@/lib/dashboard/forecast";

export const DASHBOARD_CLAIMS_TAG = "dashboard-claims";

const cachedClaimSide = unstable_cache(
  async (branchesKey: string, from: string, to: string, settlement: string): Promise<ClaimSide> =>
    getClaimSide(createAdminClient(), { branches: JSON.parse(branchesKey), from, to, settlement: settlement || undefined }),
  ["dashboard-claim-side-v3"],
  // Claims only change on upload (which expires this tag right away) and
  // scrap requests on the nightly cron - 10 minutes is a safety net.
  { revalidate: 600, tags: [DASHBOARD_CLAIMS_TAG] }
);

/**
 * The slow claims side of the dashboard, cached across requests and users.
 * Runs on the service-role client because a cache entry can't carry a
 * session - so the caller MUST pass only branches the viewer may see (a
 * branch admin: their own branch only, enforced by the page).
 */
export function getCachedClaimSide(branches: { id: string; name: string }[], from: string, to: string, settlement?: string): Promise<ClaimSide> {
  const key = JSON.stringify([...branches].sort((a, b) => a.id.localeCompare(b.id)).map(({ id, name }) => ({ id, name })));
  return cachedClaimSide(key, from, to, settlement ?? "");
}

const cachedTrends = unstable_cache(
  async (branchesKey: string, from: string, to: string): Promise<TrendData> =>
    getTrendData(createAdminClient(), { branches: JSON.parse(branchesKey), from, to }),
  ["dashboard-trends-v1"],
  { revalidate: 600, tags: [DASHBOARD_CLAIMS_TAG] }
);

/** Officer-only trend & repeat-repair data, cached like the claims side. */
export function getCachedTrends(branches: { id: string; name: string }[], from: string, to: string): Promise<TrendData> {
  const key = JSON.stringify([...branches].sort((a, b) => a.id.localeCompare(b.id)).map(({ id, name }) => ({ id, name })));
  return cachedTrends(key, from, to);
}

/**
 * Officer-only settlement history + forecast. Settlement orders only change
 * with a claims upload (which expires the tag), so it keeps for a day.
 */
export const getCachedForecast = unstable_cache(
  async (): Promise<SettlementForecast> => getSettlementForecast(createAdminClient()),
  ["dashboard-settlement-forecast-v1"],
  { revalidate: 86_400, tags: [DASHBOARD_CLAIMS_TAG] }
);

/**
 * SAIC settlement numbers (newest first) for the dashboards' settlement filter. get_settlement_orders answers the warranty
 * officers only (on their own session); the others type the number.
 */
export async function getSettlementOrders(): Promise<string[]> {
  try {
    const { data, error } = await (await createClient()).rpc("get_settlement_orders");
    return error ? [] : (data ?? []).map((o: { settlement_order: string }) => o.settlement_order).filter(Boolean);
  } catch {
    return [];
  }
}

/** A settlement number from the address: letters, digits and - / _ only. */
export const cleanSettlement = (v: string | string[] | undefined): string | undefined => {
  const s = (Array.isArray(v) ? v[0] : v)?.trim();
  return s && /^[\w\-/.]{1,60}$/.test(s) ? s : undefined;
};
