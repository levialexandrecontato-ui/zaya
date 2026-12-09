import "server-only";
import { createHash } from "node:crypto";
import { normalizeOrder } from "../mercadopago/order";
import { MercadoPagoError, type createMercadoPagoClient } from "../mercadopago/client";
import { CheckoutError, type CheckoutStore } from "./store";
import type { CardArtifact } from "./types";
import { assertPaymentCreationAllowed } from "./payment-gate";
import { queueBookingNotification } from "../notifications/customer";
type Provider = ReturnType<typeof createMercadoPagoClient>;
export async function reconcileOrder(store: CheckoutStore, provider: Provider, orderId: string) {
  const raw = await provider.getOrder(orderId);
  const reference = raw.external_reference;
  const context = await store.command("context", { attempt_id: typeof reference === "string" && /^[a-f0-9-]{36}$/.test(reference) ? reference : null, order_id: orderId });
  if (context.missing) return { ignored: true }; // Unknown Orders do not create a financial record.
  try {
    const { pix, ...normalized } = normalizeOrder(raw);
    if (normalized.order_id !== orderId || normalized.external_reference !== context.attempt_id || (context.order_id && context.order_id !== orderId) || normalized.amount_cents !== context.amount_cents) throw new Error();
    // Orders may briefly process without transaction information. Await a GET/webhook;
    // a missing payment ID is never a financial receipt or an authorization to release.
    if (normalized.payment_id === null) return { processing: true };
    const result = await store.command("reconcile", { attempt_id: context.attempt_id, ...normalized });
    if (result.mismatch) throw new CheckoutError("ORDER_MISMATCH");
    const booking = result.booking && typeof result.booking === "object" ? result.booking as Record<string, unknown> : null;
    // Mensagens só na primeira vez que o recibo entra (o envio também é idempotente).
    if (booking && typeof booking.code === "string" && result.duplicate !== true) {
      if (normalized.state === "paid") queueBookingNotification(booking.code, booking.balance_payment_status === "paid" ? "BALANCE_PAID" : "DEPOSIT_CONFIRMED");
      else if (normalized.state === "unpaid_terminal" && normalized.method !== "pix" && (booking.status === "confirmed" || booking.status === "balance_pending")) queueBookingNotification(booking.code, "PAYMENT_FAILED", { attemptId: String(context.attempt_id), amountCents: normalized.amount_cents });
    }
    return { ...result, pix: normalized.state === "processing" ? pix : null };
  } catch (error) {
    if (!(error instanceof CheckoutError) || error.code === "ORDER_MISMATCH") await store.command("issue", { attempt_id: context.attempt_id, key: "ORDER_MISMATCH" });
    throw error instanceof CheckoutError ? error : new CheckoutError("ORDER_MISMATCH");
  }
}
export async function createDeposit(store: CheckoutStore, provider: Provider, input: { code: string; token: string; requestId: string; card?: CardArtifact }) {
  assertPaymentCreationAllowed();
  // Store only a digest of the artifact, never the card token or raw card fields.
  const requestHash = createHash("sha256").update(JSON.stringify(input.card ?? { method: "pix" })).digest("hex");
  const prepared = await store.command("prepare", { code: input.code, method: input.card ? "card" : "pix", request_id: input.requestId, request_hash: requestHash }, input.token);
  let orderId = typeof prepared.order_id === "string" ? prepared.order_id : null;
  if (prepared.send === true) {
    if (typeof prepared.attempt_id !== "string" || typeof prepared.amount_cents !== "string" || typeof prepared.email !== "string" || typeof prepared.cpf !== "string" || typeof prepared.pix_minutes !== "number") throw new CheckoutError("CHECKOUT_UNAVAILABLE");
    try {
      const raw = await provider.createDepositOrder({ cents: BigInt(prepared.amount_cents), attemptId: prepared.attempt_id, email: prepared.email, cpf: prepared.cpf, pixMinutes: prepared.pix_minutes, card: input.card });
      orderId = String(raw.id);
      await store.command("attach", { attempt_id: prepared.attempt_id, order_id: orderId });
    } catch (error) {
      // Uncertain network/invalid response is NOT a failed payment; keep stock and identity.
      await store.command("dispatch_error", { attempt_id: prepared.attempt_id, retry_seconds: error instanceof MercadoPagoError ? error.retryAfter ?? 5 : 5 });
      throw error;
    }
  }
  let pix = null;
  if (orderId) {
    const result = await reconcileOrder(store, provider, orderId); // Never confirms on create response alone.
    if (!input.card && "pix" in result) pix = result.pix;
  }
  const booking = await store.command("get", { code: input.code }, input.token);
  return { ...booking, pix, processing: prepared.busy === true };
}
// Restante (saldo): autorizado pelo token da reserva, não pelo cookie do carrinho.
export async function refreshBalance(store: CheckoutStore, provider: Provider, input: { code: string; balanceToken: string }) {
  const auth = { code: input.code, balance_token: input.balanceToken };
  const lookup = await store.command("balance_lookup", auth);
  let pix = null;
  if (Array.isArray(lookup.attempts)) for (const row of lookup.attempts) if (row && typeof row === "object" && typeof row.order_id === "string") {
    const result = await reconcileOrder(store, provider, row.order_id);
    if ("pix" in result && result.pix) pix = result.pix;
  }
  const booking = await store.command("balance_get", auth);
  return { ...booking, pix: booking.balance_payment_status === "paid" || booking.balance_payment_status === "failed" ? null : pix };
}
export async function createBalance(store: CheckoutStore, provider: Provider, input: { code: string; balanceToken: string; requestId: string; card?: CardArtifact }) {
  assertPaymentCreationAllowed();
  const auth = { code: input.code, balance_token: input.balanceToken };
  const requestHash = createHash("sha256").update(JSON.stringify(input.card ?? { method: "pix" })).digest("hex");
  const prepared = await store.command("balance_prepare", { ...auth, method: input.card ? "card" : "pix", request_id: input.requestId, request_hash: requestHash });
  let orderId = typeof prepared.order_id === "string" ? prepared.order_id : null;
  if (prepared.send === true) {
    if (typeof prepared.attempt_id !== "string" || typeof prepared.amount_cents !== "string" || typeof prepared.email !== "string" || typeof prepared.cpf !== "string" || typeof prepared.pix_minutes !== "number") throw new CheckoutError("CHECKOUT_UNAVAILABLE");
    try {
      const raw = await provider.createDepositOrder({ cents: BigInt(prepared.amount_cents), attemptId: prepared.attempt_id, email: prepared.email, cpf: prepared.cpf, pixMinutes: prepared.pix_minutes, card: input.card });
      orderId = String(raw.id);
      await store.command("attach", { attempt_id: prepared.attempt_id, order_id: orderId });
    } catch (error) {
      await store.command("dispatch_error", { attempt_id: prepared.attempt_id, retry_seconds: error instanceof MercadoPagoError ? error.retryAfter ?? 5 : 5 });
      throw error;
    }
  }
  let pix = null;
  if (orderId) {
    const result = await reconcileOrder(store, provider, orderId);
    if (!input.card && "pix" in result) pix = result.pix;
  }
  const booking = await store.command("balance_get", auth);
  return { ...booking, pix, processing: prepared.busy === true };
}
