import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseConfig } from "./config";
import { recoveryCookieOptions } from "./recovery-cookies";
import { adminCookieOptions } from "./admin-cookies";
import type { Database } from "./database.types";

export async function createRecoveryClient() {
  const { url, publishableKey } = getSupabaseConfig();
  const store = await cookies();
  return createServerClient<Database>(url, publishableKey, {
    cookieOptions: recoveryCookieOptions,
    auth: { flowType: "pkce", detectSessionInUrl: false, debug: false },
    cookies: {
      getAll: () => store.getAll(),
      // SSR applies a long default maxAge; enforce our recovery lifetime here.
      setAll: values => values.forEach(({ name, value, options }) => store.set(name, value, { ...options, maxAge: options.maxAge === 0 ? 0 : recoveryCookieOptions.maxAge })),
    },
  });
}

export async function clearRecoveryCookies(includeAdmin = false) {
  const store = await cookies();
  for (const cookie of store.getAll()) {
    const options = cookie.name.startsWith(recoveryCookieOptions.name)
      ? recoveryCookieOptions
      : includeAdmin && cookie.name.startsWith(adminCookieOptions.name) ? adminCookieOptions : null;
    if (options) store.set(cookie.name, "", { ...options, maxAge: 0, expires: new Date(0) });
  }
}
