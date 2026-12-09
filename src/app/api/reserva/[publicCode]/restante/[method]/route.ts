import type { NextRequest } from "next/server";
import { readRecoveryBody, recoveryResponse } from "@/lib/admin/recovery-http";
import { checkoutFailure, limitedStore, publicCode } from "@/lib/checkout/http";
import { readCard } from "@/lib/checkout/validation";
import { createBalance } from "@/lib/checkout/service";
import { mercadoPagoClient } from "@/lib/mercadopago/client";
import { paymentCreationIsEnabled, PaymentCreationSuspendedError } from "@/lib/checkout/payment-gate";
export async function POST(request: NextRequest, context: { params: Promise<{ publicCode: string; method: string }> }) {
  if (!paymentCreationIsEnabled()) return checkoutFailure(new PaymentCreationSuspendedError());
  const { publicCode: code, method } = await context.params, body = await readRecoveryBody(request);
  const requestId = request.headers.get("x-idempotency-key"), token = body && typeof body.balance_token === "string" ? body.balance_token : "";
  const keys = Object.keys(body ?? {}), card = method === "card" ? readCard(body?.card) : undefined;
  if (!publicCode.test(code) || !["pix", "card"].includes(method) || !/^[a-f0-9]{64}$/.test(token) || !requestId || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(requestId)
    || (method === "pix" && keys.length !== 1) || (method === "card" && (!card || keys.length !== 2))) return recoveryResponse({ message: "Confira o meio de pagamento e tente novamente." }, 400);
  try { return recoveryResponse(await createBalance(await limitedStore(request, "balance-create"), mercadoPagoClient(), { code, balanceToken: token, requestId, ...(card ? { card } : {}) })); }
  catch (error) { return checkoutFailure(error); }
}
