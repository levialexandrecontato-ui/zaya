import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { createNotificationStore, type NotificationStore, type Receipt } from "./store";
import { providerIdPattern } from "./meta";

const headers = { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
const reply = (text: string, status = 200) => new Response(text, { status, headers });
const object = (v: unknown): Record<string, unknown> | null => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
export function verifyWebhook(request: Request) {
  const query = new URL(request.url).searchParams;
  const expected = process.env.META_WHATSAPP_VERIFY_TOKEN;
  const token = query.get("hub.verify_token");
  const challenge = query.get("hub.challenge");
  if (!expected || !token || token.length > 1024 || query.get("hub.mode") !== "subscribe" || challenge === null || challenge.length > 1024 || !timingSafeEqual(createHash("sha256").update(token).digest(), createHash("sha256").update(expected).digest())) return reply("Forbidden", 403);
  return reply(challenge);
}
async function rawBody(request: Request) {
  if (!request.body || Number(request.headers.get("content-length") ?? 0) > 262144) return null;
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.length; if (size > 262144) { await reader.cancel(); return null; } chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } catch { return null; }
}
export function extractReceipts(payload: unknown): Receipt[] {
  const row = object(payload), events: Receipt[] = [];
  const account = process.env.META_WHATSAPP_BUSINESS_ACCOUNT_ID, phone = process.env.META_WHATSAPP_PHONE_NUMBER_ID;
  if (!account || !phone || row?.object !== "whatsapp_business_account" || !Array.isArray(row.entry)) return events;
  const add = (input: unknown, kind: Receipt["kind"]) => {
    const v = object(input), id = v?.id, timestamp = v?.timestamp, status = v?.status;
    if (typeof id !== "string" || !providerIdPattern.test(id) || typeof timestamp !== "string" || !/^[0-9]{1,12}$/.test(timestamp) || Number(timestamp) < 1420070400 || Number(timestamp) > Date.now() / 1000 + 86400 || (kind === "status" && !["sent", "delivered", "read", "failed"].includes(String(status)))) return;
    const error = Array.isArray(v?.errors) ? object(v.errors[0])?.code : undefined;
    events.push({ id, kind, timestamp, ...(kind === "status" ? { status: status as Receipt["status"] } : {}), ...(typeof error === "number" && Number.isInteger(error) && error >= 0 && error <= 2147483647 ? { error_code: error } : {}) });
  };
  for (const entry of row.entry) {
    const e = object(entry); if (e?.id !== account || !Array.isArray(e.changes)) continue;
    for (const change of e.changes) {
      const c = object(change), value = object(c?.value);
      if (c?.field !== "messages" || object(value?.metadata)?.phone_number_id !== phone) continue;
      if (Array.isArray(value?.statuses)) value.statuses.forEach(v => add(v, "status"));
      if (Array.isArray(value?.messages)) value.messages.forEach(v => add(v, "inbound"));
    }
  }
  return events;
}
export async function receiveWebhook(request: Request, storeFactory: () => NotificationStore = createNotificationStore) {
  const secret = process.env.META_WHATSAPP_APP_SECRET;
  const signature = request.headers.get("x-hub-signature-256");
  if (!secret || !signature || !/^sha256=[a-fA-F0-9]{64}$/.test(signature)) return reply("Unauthorized", 401);
  const bytes = await rawBody(request); if (!bytes) return reply("Invalid body", 413);
  const digest = createHmac("sha256", secret).update(bytes).digest();
  if (!timingSafeEqual(digest, Buffer.from(signature.slice(7), "hex"))) return reply("Unauthorized", 401);
  let payload: unknown;
  try { payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { return reply("Invalid JSON", 400); }
  if (!/^[0-9]{1,30}$/.test(process.env.META_WHATSAPP_BUSINESS_ACCOUNT_ID ?? "") || !/^[0-9]{1,30}$/.test(process.env.META_WHATSAPP_PHONE_NUMBER_ID ?? "")) return reply("Temporarily unavailable", 503);
  const events = extractReceipts(payload);
  if (events.length > 100) return reply("Too many events", 413);
  if (!events.length) return reply("EVENT_RECEIVED");
  try { await storeFactory().ingest(events); return reply("EVENT_RECEIVED"); }
  catch { return reply("Temporarily unavailable", 503); }
}
