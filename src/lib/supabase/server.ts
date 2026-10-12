import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseConfig } from "./config";
import type { Database } from "./database.client.types";
import { adminCookieOptions } from "./admin-cookies";

// Request-scoped ADMIN client. Publishable key + verified user's session: RLS applies.
// No privileged client or service key is needed for this phase.
export async function createClient() {
  const { url, publishableKey } = getSupabaseConfig();
  const cookieStore = await cookies();
  return createServerClient<Database>(url, publishableKey, {
    cookieOptions: adminCookieOptions,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Components cannot write cookies. /admin's proxy refreshes them
          // and applies the SSR library's anti-cache headers before rendering.
        }
      },
    },
  });
}
