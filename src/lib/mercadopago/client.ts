import "server-only";
import { centsDecimal } from "./money";
import type { CardArtifact } from "../checkout/types";
import { assertPaymentCreationAllowed } from "../checkout/payment-gate";
export class MercadoPagoError extends Error {
  readonly code: string; readonly retryAfter: number | null;
  constructor(code: string, retryAfter: number | null = null) { super(code); this.code = code; this.retryAfter = retryAfter; }
}
export type ProviderOrder = Record<string, unknown>;
export type OrderGetDiagnostic = { outcome: "attempt" | "transport_failure"; durationMs: number } | { outcome: "response"; durationMs: number; status: number };
type OrderGetObserver = (event: OrderGetDiagnostic) => void;
export const orderIdPattern = /^ORD[a-zA-Z0-9]{10,100}$/;
export function createMercadoPagoClient(options: { accessToken: string; fetcher?: typeof fetch; timeoutMs?: number; observeOrderGet?: OrderGetObserver }) {
  if (!options.accessToken) throw new MercadoPagoError("MP_UNAVAILABLE");
  const fetcher = options.fetcher ?? fetch;
  async function call(path: string, init: RequestInit): Promise<ProviderOrder> {
    const started = performance.now();
    function observe(event: OrderGetDiagnostic) {
      if (init.method !== "GET") return;
      try { options.observeOrderGet?.(event); } catch { /* Diagnostics cannot change provider behavior. */ }
    }
    observe({ outcome: "attempt", durationMs: 0 });
    let response: Response;
    try { response = await fetcher(`https://api.mercadopago.com${path}`, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(options.timeoutMs ?? 8000), headers: { Authorization: `Bearer ${options.accessToken}`, "Content-Type": "application/json", ...init.headers } }); }
    catch {
      observe({ outcome: "transport_failure", durationMs: Math.max(0, Math.round(performance.now() - started)) });
      throw new MercadoPagoError("MP_NETWORK_UNCERTAIN");
    }
    observe({ outcome: "response", durationMs: Math.max(0, Math.round(performance.now() - started)), status: response.status });
    if (!response.ok) {
      const raw = response.headers.get("retry-after"), seconds = raw && /^\d+$/.test(raw) ? Math.min(3600, Number(raw)) : null;
      // Never propagate provider response text, payer data or tokens in errors.
      throw new MercadoPagoError(`MP_HTTP_${response.status}`, seconds);
    }
    let result: unknown;
    try {
      if (!response.body || Number(response.headers.get("content-length") ?? 0) > 262144) throw new Error();
      const reader = response.body.getReader(), decoder = new TextDecoder(); let text = "", size = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > 262144) { await reader.cancel(); throw new Error(); } text += decoder.decode(value, { stream: true }); }
      result = JSON.parse(text + decoder.decode());
    } catch { throw new MercadoPagoError("MP_INVALID_RESPONSE"); }
    if (!result || typeof result !== "object" || Array.isArray(result) || !("id" in result) || typeof result.id !== "string" || !orderIdPattern.test(result.id)) throw new MercadoPagoError("MP_INVALID_RESPONSE");
    return result as ProviderOrder;
  }
  return {
    async createDepositOrder(input: { cents: bigint; attemptId: string; email: string; cpf: string; pixMinutes: number; card?: CardArtifact }) {
      assertPaymentCreationAllowed();
      const amount = centsDecimal(input.cents), method = input.card ? { id: input.card.method, type: input.card.type, token: input.card.token, installments: input.card.installments } : { id: "pix", type: "bank_transfer" };
      return call("/v1/orders", { method: "POST", headers: { "X-Idempotency-Key": input.attemptId }, body: JSON.stringify({ type: "online", processing_mode: "automatic", external_reference: input.attemptId, total_amount: amount, transactions: { payments: [{ amount, payment_method: method, ...(!input.card ? { expiration_time: `PT${input.pixMinutes}M` } : {}) }] }, payer: { email: input.email, identification: { type: "CPF", number: input.cpf } } }) });
    },
    async getOrder(id: string) { if (!orderIdPattern.test(id)) throw new MercadoPagoError("MP_INVALID_ID"); return call(`/v1/orders/${id}`, { method: "GET" }); },
  };
}
export function mercadoPagoClient(observeOrderGet?: OrderGetObserver) { return createMercadoPagoClient({ accessToken: process.env.MERCADO_PAGO_ACCESS_TOKEN ?? "", observeOrderGet }); }
