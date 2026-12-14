import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/manifest.webmanifest"];

// The page asked for goes to the server as a header: the page access set by the warranty officers (lib/page-access) is
// checked against it in getCurrentUser - for pages and for the Server Actions sent from them (they post to the page's path).
function next(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", request.nextUrl.pathname);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export async function proxy(request: NextRequest) {
  let response = next(request);

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: { sameSite: "lax", secure: process.env.NODE_ENV === "production" },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = next(request);
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Refreshes the session cookie if needed - required for Server Components, which cannot write cookies themselves.
  // getClaims checks the token's signature here (the project signs with an asymmetric key) instead of asking the
  // auth server on every request: one network round trip less on every page.
  const { data: claimsData } = await supabase.auth.getClaims();
  // No valid claims: ask the auth server once before sending the person to the login page (a safety net).
  const user = claimsData?.claims?.sub ? claimsData.claims : (await supabase.auth.getUser()).data.user;

  const { pathname } = request.nextUrl;
  // The customer queue's public pages (joining at the branch, the ticket page, find my ticket, the branch TV) and its
  // alert service worker, and the customer's Warranty Activation form (/activate) the service centers (/locations) and the customers' warranty PDFs (public/warranty) need no sign-in.
  const isPublicPath = PUBLIC_PATHS.includes(pathname) || pathname.startsWith("/q/") || pathname.startsWith("/cc/") || pathname === "/activate" || pathname === "/locations" || pathname.startsWith("/warranty/") || pathname === "/queue-sw.js";

  if (!user && !isPublicPath) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user && pathname === "/login") {
    return NextResponse.redirect(new URL("/", request.url));
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except static assets, image optimization, and
     * /api routes. Route Handlers under /api do their own auth checks and
     * return JSON directly - routing them through proxy would (a) redirect
     * unauthenticated fetch() calls to an HTML login page instead of a JSON
     * 401, and (b) subject their request bodies to proxy's body-buffering
     * limit for no benefit. Role-based routing for pages (officer vs
     * branch_admin) is handled in layouts, since it needs a DB lookup that
     * shouldn't run on every prefetch. Static files anywhere under public/
     * (favicon, logos, etc.) are also excluded - otherwise an unauthenticated
     * request for one gets redirected to the /login HTML page instead of the
     * asset, which breaks direct <img>/<Image> loads and 400s next/image's
     * optimizer (it receives HTML where it expects image bytes).
     */
    "/((?!api|_next/static|_next/image|.*\\.(?:ico|png|jpg|jpeg|gif|webp|avif|svg|mjs|wasm)$).*)",
  ],
};
