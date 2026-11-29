import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { viewGuard } from "@/lib/view-as";

/**
 * Service-role Supabase client. Bypasses RLS - only use for officer-triggered
 * admin actions (creating accounts, etc.) that have already been authorized
 * by checking the caller's own role/session first.
 */
export function createAdminClient() {
  return createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
      // While a warranty officer views as another account, nothing is changed.
      global: { fetch: viewGuard },
    }
  );
}
