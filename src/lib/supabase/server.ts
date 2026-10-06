import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./config";

// Anonymous, request-scoped server client. No session or privileged key is used in this stage.
// When authenticated SSR is introduced, add a cookie adapter and token-refresh proxy together.
export function createClient() {
  const { url, publishableKey } = getSupabaseConfig();
  return createSupabaseClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
