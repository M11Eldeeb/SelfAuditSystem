import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/supabase/types";

/** While a warranty officer views as another account the browser changes nothing either (session refresh excepted). */
const guarded: typeof fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD" && !url.includes("/auth/v1/") && document.cookie.includes("viewing-as="))
    return new Response(JSON.stringify({ message: "You are viewing as another user - nothing is changed." }), { status: 403, headers: { "Content-Type": "application/json" } });
  return fetch(input, init);
};

export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookieOptions: { sameSite: "lax", secure: typeof location !== "undefined" && location.protocol === "https:" }, global: { fetch: guarded } },
  );
}
