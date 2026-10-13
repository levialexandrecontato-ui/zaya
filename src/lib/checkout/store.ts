import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "../supabase/config";
import type { Database, Json } from "../supabase/database.client.types";
export interface CheckoutStore { command(action: string, document: Record<string, unknown>, token?: string | null): Promise<Record<string, unknown>> }
export class CheckoutError extends Error {
  readonly code: string;
  constructor(code: string) { super(code); this.code = code; }
}
export function checkoutStore(): CheckoutStore {
  const key = process.env.ZAYA_COMMERCE_GATEWAY_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key)) throw new CheckoutError("CHECKOUT_UNAVAILABLE");
  const { url, publishableKey } = getSupabaseConfig();
  const db = createClient<Database>(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(5000) }) } });
  return { async command(action, document, token = null) {
    const { data, error } = await db.rpc("checkout_command", { p_key: key, p_token: token, p_action: action, p_document: document as Json });
    if (error) throw new CheckoutError(error.code === "42501" ? "OWNERSHIP_DENIED" : ["22023", "23514", "23505"].includes(error.code) ? "CHECKOUT_REVIEW" : "CHECKOUT_UNAVAILABLE");
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new CheckoutError("CHECKOUT_UNAVAILABLE");
    return data;
  } };
}
