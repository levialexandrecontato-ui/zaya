import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "../supabase/config";
import type { Database, Json } from "../supabase/database.client.types";

const text = (value: unknown, max: number) => typeof value === "string" ? value.replace(/[\x00-\x1f\x7f]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, max) : "";
export function readPersonalization(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const theme = text(record.theme, 120), honoree = text(record.honoree, 120);
  const unit = record.ageUnit === "meses" ? "meses" : record.ageUnit === "anos" ? "anos" : null;
  const raw = typeof record.age === "string" && /^\d{1,3}$/.test(record.age.trim()) ? Number(record.age.trim()) : typeof record.age === "number" && Number.isInteger(record.age) ? record.age : null;
  const age = unit && raw !== null && raw >= 0 && raw <= (unit === "meses" ? 11 : 120) ? raw : null;
  return theme.length >= 2 ? { theme, honoree: honoree || null, age, ageUnit: age === null ? null : unit, reminders: record.reminders === true } : null;
}
/** Grava tema, nome, idade e autorização de lembretes logo após criar a reserva (servidor, com a chave do gateway). */
export async function savePersonalization(code: string, value: unknown) {
  const input = readPersonalization(value), key = process.env.ZAYA_COMMERCE_GATEWAY_KEY;
  if (!input || !key || !/^[a-f0-9]{64}$/.test(key)) return false;
  const { url, publishableKey } = getSupabaseConfig();
  const db = createClient<Database>(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (i, init) => fetch(i, { ...init, signal: AbortSignal.timeout(5000) }) } });
  const { error } = await (db.rpc as unknown as (name: string, args: Record<string, Json>) => Promise<{ error: unknown }>)("booking_personalization_set", { p_key: key, p_code: code, p_theme: input.theme, p_honoree: input.honoree, p_age: input.age, p_age_unit: input.ageUnit, p_reminders: input.reminders });
  return !error;
}
