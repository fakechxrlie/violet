import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { supabaseConfig } from "@/lib/supabase/config";

// Optional wildcard host for share links, for example 8k3f2x1q.violet.gg.
// Vercel cannot do this on *.vercel.app (Vercel owns that domain), so this
// only switches on when RADAR_BASE_DOMAIN is set to your own domain and the
// domain has a wildcard entry in Vercel. Without it, radar links use
// /radar/<room> on the normal site.
function radarSubdomain(request: NextRequest): string | null {
  const base = process.env.RADAR_BASE_DOMAIN?.trim().toLowerCase();
  if (!base) return null;

  const host = (request.headers.get("host") ?? "").split(":")[0].toLowerCase();
  if (!host.endsWith(`.${base}`)) return null;

  const sub = host.slice(0, host.length - base.length - 1);
  return /^[a-z0-9]{6,16}$/.test(sub) ? sub : null;
}

// Next.js 16 renamed middleware.ts to proxy.ts. This refreshes the Supabase
// session cookie on every request so Server Actions always see a valid token.
export async function proxy(request: NextRequest) {
  // A radar room subdomain shows the same page as /radar/<room>. Viewers are
  // not signed in, so skip the session refresh for it.
  const subdomain = radarSubdomain(request);
  if (subdomain && !request.nextUrl.pathname.startsWith("/api")) {
    const target = request.nextUrl.clone();
    target.pathname = `/radar/${subdomain}`;
    return NextResponse.rewrite(target);
  }

  const { url, key } = supabaseConfig();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }

        response = NextResponse.next({ request });

        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Touching getUser() is what triggers the refresh when the token is stale.
  await supabase.auth.getUser();

  return response;
}

export const config = {
  // The radar push, config share, build download and Paddle webhook routes
  // are called by the game client, loader or Paddle; they need no session
  // cookie, so they skip the proxy and its auth refresh.
  matcher: ["/((?!api/radar|api/config|api/builds|api/paddle|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
