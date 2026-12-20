import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { supabaseConfig } from "@/lib/supabase/config";

// Server-side client for Server Actions and Server Components. It reads the
// session from request cookies, so it acts as the signed-in user.
export async function supabaseServer() {
  const { url, key } = supabaseConfig();
  const cookieStore = await cookies();

  return createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // A Server Component render cannot write cookies. The proxy refreshes
          // the session on every request, so this is safe to ignore.
        }
      },
    },
  });
}
