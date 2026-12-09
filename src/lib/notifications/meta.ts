import "server-only";
import { createHash } from "node:crypto";
import { normalizePhone } from "./phone";
import { buildTemplate, templateRegistry, type TemplateName } from "./templates";
import { createNotificationStore, type NotificationStore } from "./store";

export const providerIdPattern = /^[A-Za-z0-9_.:/+=-]{1,512}$/;
export function graphConfig() {
  const token = process.env.META_WHATSAPP_ACCESS_TOKEN;
  const phoneId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;
  const version = process.env.META_WHATSAPP_API_VERSION;
  if (!token || !phoneId || !/^[0-9]{1,30}$/.test(phoneId) || !version || !/^v[0-9]{1,3}\.[0-9]{1,2}$/.test(version)) return null;
  return { token, phoneId, version };
}
type ErrorKey = "INVALID_RECIPIENT" | "INVALID_TEMPLATE" | "INVALID_IDEMPOTENCY" | "UNCONFIGURED" | "STORAGE_UNAVAILABLE" | "ALREADY_ATTEMPTED" | "GRAPH_API_ERROR" | "TIMEOUT" | "NETWORK_ERROR" | "INVALID_PROVIDER_RESPONSE" | "RECONCILIATION_REQUIRED";
type Result = { ok: true; providerMessageId: string; reused: boolean } | { ok: false; error: ErrorKey; code?: number };
type Input = { recipient: string; template: string; body: readonly string[]; publicCode: string; idempotencyKey: string; bookingId?: string };
type Dependencies = { store?: NotificationStore; fetch?: typeof fetch; timeoutMs?: number };

// Same idempotency key never sends twice, including ambiguous timeout outcomes.
export async function sendWhatsAppTemplate(input: Input, dependencies: Dependencies = {}): Promise<Result> {
  if (!input.recipient.startsWith("+") || normalizePhone(input.recipient) !== input.recipient) return { ok: false, error: "INVALID_RECIPIENT" };
  const template = buildTemplate(input.template, input.body, input.publicCode);
  if (!template) return { ok: false, error: "INVALID_TEMPLATE" };
  return sendBuiltTemplate({ recipient: input.recipient, template, event: templateRegistry[input.template as TemplateName].event, idempotencyKey: input.idempotencyKey, bookingId: input.bookingId }, dependencies);
}
export type BuiltTemplate = { name: string; language: { code: string }; components: readonly Record<string, unknown>[] };
// Envio idempotente de um modelo já montado (mesma chave nunca envia duas vezes).
export async function sendBuiltTemplate(input: { recipient: string; template: BuiltTemplate; event: string; idempotencyKey: string; bookingId?: string }, dependencies: Dependencies = {}): Promise<Result> {
  const template = input.template;
  if (!input.recipient.startsWith("+") || normalizePhone(input.recipient) !== input.recipient) return { ok: false, error: "INVALID_RECIPIENT" };
  if (!/^[a-f0-9]{64}$/.test(input.idempotencyKey) || (input.bookingId && !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(input.bookingId))) return { ok: false, error: "INVALID_IDEMPOTENCY" };
  const config = graphConfig();
  if (!config) return { ok: false, error: "UNCONFIGURED" };
  const payload = { messaging_product: "whatsapp", recipient_type: "individual", to: input.recipient.slice(1), type: "template", template };
  let store: NotificationStore, reservation: Awaited<ReturnType<NotificationStore["prepare"]>>;
  try {
    store = dependencies.store ?? createNotificationStore();
    reservation = await store.prepare({ booking_id: input.bookingId ?? null, recipient: input.recipient, template: template.name, language: template.language.code, event: input.event, idempotency_key: input.idempotencyKey, payload_hash: createHash("sha256").update(JSON.stringify(payload)).digest("hex") });
  } catch { return { ok: false, error: "STORAGE_UNAVAILABLE" }; }
  if (!reservation.prepared) return reservation.providerMessageId ? { ok: true, providerMessageId: reservation.providerMessageId, reused: true } : { ok: false, error: "ALREADY_ATTEMPTED" };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.min(15000, Math.max(1, dependencies.timeoutMs ?? 10000)));
  let outcome: Result;
  try {
    const response = await (dependencies.fetch ?? fetch)(`https://graph.facebook.com/${config.version}/${config.phoneId}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: controller.signal, redirect: "error", cache: "no-store",
    });
    const data: unknown = await response.json().catch(() => null);
    const row = data && typeof data === "object" ? data as { error?: { code?: unknown }; messages?: { id?: unknown }[] } : null;
    const code = row?.error?.code;
    if (!response.ok || row?.error) outcome = { ok: false, error: "GRAPH_API_ERROR", ...(typeof code === "number" && Number.isInteger(code) && code >= 0 && code <= 2147483647 ? { code } : {}) };
    else {
      const id = row?.messages?.[0]?.id;
      if (typeof id !== "string" || !providerIdPattern.test(id)) outcome = { ok: false, error: "INVALID_PROVIDER_RESPONSE" };
      else {
        try { await store.accept(reservation.id, id); outcome = { ok: true, providerMessageId: id, reused: false }; }
        catch { outcome = { ok: false, error: "RECONCILIATION_REQUIRED" }; }
      }
    }
  } catch { outcome = { ok: false, error: controller.signal.aborted ? "TIMEOUT" : "NETWORK_ERROR" }; }
  finally { clearTimeout(timeout); }
  if (!outcome.ok && ["GRAPH_API_ERROR", "TIMEOUT", "NETWORK_ERROR", "INVALID_PROVIDER_RESPONSE"].includes(outcome.error)) {
    try { await store.fail(reservation.id, outcome.error, outcome.code); } catch { return { ok: false, error: "RECONCILIATION_REQUIRED" }; }
  }
  return outcome;
}
