import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "../supabase/config";
import type { Database, Json } from "../supabase/database.client.types";

const text = (value: unknown, max: number) => typeof value === "string" ? value.replace(/[\x00-\x1f\x7f]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, max) : "";
export function readPersonalization(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const theme = text(record.theme, 120), honoree = text(record.honoree, 120);
  return theme.length >= 2 ? { theme, honoree: honoree || null } : null;
}
/** Grava tema e nome da festa logo após criar a reserva (servidor, com a chave do gateway). */
export async function savePersonalization(code: string, value: unknown) {
  const input = readPersonalization(value), key = process.env.ZAYA_COMMERCE_GATEWAY_KEY;
  if (!input || !key || !/^[a-f0-9]{64}$/.test(key)) return false;
  const { url, publishableKey } = getSupabaseConfig();
  const db = createClient<Database>(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (i, init) => fetch(i, { ...init, signal: AbortSignal.timeout(5000) }) } });
  const { error } = await (db.rpc as unknown as (name: string, args: Record<string, Json>) => Promise<{ error: unknown }>)("booking_personalization_set", { p_key: key, p_code: code, p_theme: input.theme, p_honoree: input.honoree });
  return !error;
}
