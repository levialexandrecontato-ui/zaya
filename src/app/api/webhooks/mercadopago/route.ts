import type { NextRequest } from "next/server";
import { recoveryResponse } from "@/lib/admin/recovery-http";
import { verifyMercadoPagoWebhookSignature } from "@/lib/mercadopago/signature";
import { mercadoPagoClient } from "@/lib/mercadopago/client";
import { checkoutStore } from "@/lib/checkout/store";
import { reconcileOrder } from "@/lib/checkout/service";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const ids = request.nextUrl.searchParams.getAll("data.id"), types = request.nextUrl.searchParams.getAll("type");
  const secret = process.env.MERCADO_PAGO_WEBHOOK_SECRET;
  if (!secret) return recoveryResponse({ received: false }, 503);
  if (ids.length !== 1 || types.length > 1 || !verifyMercadoPagoWebhookSignature({ signature: request.headers.get("x-signature"), requestId: request.headers.get("x-request-id"), dataId: ids[0], secret })) return recoveryResponse({ received: false }, 401);
  if (Number(request.headers.get("content-length") ?? 0) > 32768 || !request.body) return recoveryResponse({ received: false }, 400);
  const reader = request.body.getReader(); let text = "", size = 0; const decoder = new TextDecoder();
  try {
    for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > 32768) { await reader.cancel(); return recoveryResponse({ received: false }, 400); } text += decoder.decode(value, { stream: true }); }
    text += decoder.decode(); const body: unknown = JSON.parse(text);
    if (!body || typeof body !== "object" || !("type" in body)) return recoveryResponse({ received: false }, 400);
    if (body.type !== "order" || (types.length && types[0] !== "order")) return recoveryResponse({ received: true, ignored: true });
    if (!("data" in body) || !body.data || typeof body.data !== "object" || !("id" in body.data) || body.data.id !== ids[0]) return recoveryResponse({ received: false }, 400);
  } catch { return recoveryResponse({ received: false }, 400); }
  try {
    await reconcileOrder(checkoutStore(), mercadoPagoClient(), ids[0]);
    return recoveryResponse({ received: true });
  } catch { return recoveryResponse({ received: false }, 503); } // Provider retries; no false acknowledgement of financial failure.
}
