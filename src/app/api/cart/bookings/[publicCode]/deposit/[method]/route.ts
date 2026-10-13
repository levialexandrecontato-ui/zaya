import type { NextRequest } from "next/server";
import { readRecoveryBody, recoveryResponse } from "@/lib/admin/recovery-http";
import { checkoutCookie, checkoutFailure, limitedStore, publicCode } from "@/lib/checkout/http";
import { readCard } from "@/lib/checkout/validation";
import { createDeposit } from "@/lib/checkout/service";
import { mercadoPagoClient } from "@/lib/mercadopago/client";
import { paymentCreationIsEnabled, PaymentCreationSuspendedError } from "@/lib/checkout/payment-gate";
export async function POST(request: NextRequest, context: { params: Promise<{ publicCode: string; method: string }> }) {
  if (!paymentCreationIsEnabled()) return checkoutFailure(new PaymentCreationSuspendedError());
  const { publicCode: code, method } = await context.params, body = await readRecoveryBody(request), token = checkoutCookie(request);
  const requestId = request.headers.get("x-idempotency-key"), card = method === "card" ? readCard(body) : undefined;
  if (!token || !publicCode.test(code) || !["pix", "card"].includes(method) || !requestId || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(requestId) || !body || (method === "pix" && Object.keys(body).length) || (method === "card" && !card)) return recoveryResponse({ message: "Confira o meio de pagamento e tente novamente." }, 400);
  try { return recoveryResponse(await createDeposit(await limitedStore(request, "deposit-create"), mercadoPagoClient(), { code, token, requestId, ...(card ? { card } : {}) })); }
  catch (error) { return checkoutFailure(error); }
}
