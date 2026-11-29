import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { createRealClient, currentView, viewGuard } from "@/lib/view-as";

/**
 * Server-side Supabase client (Server Components, Route Handlers, Server Actions).
 * Uses the anon key + the caller's cookies, so Postgres RLS still applies. While a warranty officer views as another
 * account: that account's own access, reading only.
 */
export async function createClient(): Promise<Awaited<ReturnType<typeof createRealClient>>> {
  const view = await currentView();
  if (!view) return createRealClient();
  return createSupabaseClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    accessToken: async () => view.cookie.token,
    global: { fetch: viewGuard },
  }) as unknown as Awaited<ReturnType<typeof createRealClient>>;
}
