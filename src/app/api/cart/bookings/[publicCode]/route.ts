import type { NextRequest } from "next/server";
import { recoveryResponse, readRecoveryBody } from "@/lib/admin/recovery-http";
import { checkoutCookie, checkoutFailure, limitedStore, publicCode } from "@/lib/checkout/http";
import { reconcileOrder } from "@/lib/checkout/service";
import { mercadoPagoClient } from "@/lib/mercadopago/client";
type Context = { params: Promise<{ publicCode: string }> };
export async function GET(request: NextRequest, context: Context) {
  const { publicCode: code } = await context.params, token = checkoutCookie(request);
  if (!token || !publicCode.test(code)) return recoveryResponse({ message: "Reserva não encontrada nesta sessão." }, 404);
  try { return recoveryResponse(await (await limitedStore(request, "booking-read")).command("get", { code }, token)); }
  catch (error) { return checkoutFailure(error); }
}
export async function POST(request: NextRequest, context: Context) {
  const { publicCode: code } = await context.params, token = checkoutCookie(request), body = await readRecoveryBody(request);
  if (!token || !publicCode.test(code) || !body || Object.keys(body).length) return recoveryResponse({ message: "Não foi possível verificar esta reserva." }, 400);
  try {
    const store = await limitedStore(request, "booking-reconcile"), lookup = await store.command("lookup", { code }, token);
    let pix = null;
    if (Array.isArray(lookup.attempts)) for (const row of lookup.attempts) if (row && typeof row === "object" && typeof row.order_id === "string") {
      const result = await reconcileOrder(store, mercadoPagoClient(), row.order_id);
      if ("pix" in result && result.pix) pix = result.pix;
    }
    const booking = await store.command("get", { code }, token);
    return recoveryResponse({ ...booking, pix: booking.payment_status === "paid" || booking.payment_status === "failed" ? null : pix });
  } catch (error) { return checkoutFailure(error); }
}
