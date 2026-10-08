import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

// All decisions use verified Auth claims and the existing UUID membership.
// Ordinary password sessions and user-editable metadata cannot grant recovery.
export async function validateAdminRecovery(client: SupabaseClient<Database>, accessToken?: string) {
  const { data, error } = await client.auth.getClaims(accessToken);
  const claims = data?.claims;
  if (error || !claims || claims.is_anonymous || !Array.isArray(claims.amr)) return false;
  const now = Math.floor(Date.now() / 1000);
  if (!claims.amr.some(method => typeof method === "object" && method !== null && method.method === "recovery" && typeof method.timestamp === "number" && method.timestamp <= now + 30 && method.timestamp > now - 15 * 60)) return false;
  const user = await client.auth.getUser(accessToken);
  if (user.error || !user.data.user || user.data.user.is_anonymous || user.data.user.id !== claims.sub) return false;
  if (accessToken) return true; // Session import will repeat the live membership check.
  const allowed = await client.rpc("current_admin_access");
  return !allowed.error && allowed.data === true;
}
