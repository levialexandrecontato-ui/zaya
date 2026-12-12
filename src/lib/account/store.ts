import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "../supabase/config";
import type { Database, Json } from "../supabase/database.client.types";
export class AccountError extends Error { constructor(readonly code: "DENIED" | "INVALID" | "UNAVAILABLE") { super(code); } }
// Mesma capacidade server-side do checkout; o banco confere o hash da chave.
export async function accountCommand(action: "request" | "verify" | "session" | "logout" | "reminders", document: Record<string, string>): Promise<Record<string, unknown>> {
  const key = process.env.ZAYA_COMMERCE_GATEWAY_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key)) throw new AccountError("UNAVAILABLE");
  const { url, publishableKey } = getSupabaseConfig();
  const db = createClient<Database>(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(5000) }) } });
  const { data, error } = await (db.rpc as unknown as (name: string, args: Record<string, Json>) => Promise<{ data: Json; error: { code: string } | null }>)("customer_auth_command", { p_key: key, p_action: action, p_document: document });
  if (error) throw new AccountError(error.code === "42501" ? "DENIED" : error.code === "22023" ? "INVALID" : "UNAVAILABLE");
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new AccountError("UNAVAILABLE");
  return data as Record<string, unknown>;
}
