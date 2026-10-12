import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "../supabase/config";
import type { Database, Json } from "../supabase/database.client.types";

export type Receipt = { id: string; kind: "status" | "inbound"; status?: "sent" | "delivered" | "read" | "failed"; timestamp: string; error_code?: number };
export interface NotificationStore {
  prepare(document: Record<string, Json>): Promise<{ id: string; prepared: boolean; providerMessageId: string | null }>;
  accept(id: string, providerMessageId: string): Promise<void>;
  fail(id: string, errorKey: string, errorCode?: number): Promise<void>;
  ingest(events: Receipt[]): Promise<{ processed: number; duplicates: number }>;
}
const record = (v: Json) => v !== null && typeof v === "object" && !Array.isArray(v) ? v : null;

// Existing server-only commerce capability; not a service-role client.
// The database verifies its hash and only permits the two constrained Meta RPCs.
export function createNotificationStore(): NotificationStore {
  const key = process.env.ZAYA_COMMERCE_GATEWAY_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key)) throw new Error("Notification storage unavailable");
  const { url, publishableKey } = getSupabaseConfig();
  const db = createClient<Database>(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(5000) }) } });
  async function command(action: string, document: Record<string, Json>) {
    const { data, error } = await db.rpc("meta_notification_command", { p_key: key!, p_action: action, p_document: document });
    if (error || !record(data)) throw new Error("Notification storage unavailable");
    return record(data)!;
  }
  return {
    async prepare(document) {
      const row = await command("prepare", document);
      if (typeof row.id !== "string" || typeof row.prepared !== "boolean" || (row.providerMessageId !== null && typeof row.providerMessageId !== "string")) throw new Error("Notification storage unavailable");
      return { id: row.id, prepared: row.prepared, providerMessageId: row.providerMessageId };
    },
    async accept(id, providerMessageId) { await command("accept", { id, provider_message_id: providerMessageId }); },
    async fail(id, errorKey, errorCode) { await command("fail", { id, error_key: errorKey, error_code: errorCode ?? null }); },
    async ingest(events) {
      const { data, error } = await db.rpc("meta_whatsapp_ingest", { p_key: key!, p_events: events as Json });
      const row = record(data);
      if (error || !row || typeof row.processed !== "number" || typeof row.duplicates !== "number") throw new Error("Notification storage unavailable");
      return { processed: row.processed, duplicates: row.duplicates };
    },
  };
}
