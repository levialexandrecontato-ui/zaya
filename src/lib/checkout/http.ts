import "server-only";
import { createHmac } from "node:crypto";
import type { NextRequest } from "next/server";
import { recoveryResponse } from "../admin/recovery-http";
import { CheckoutError, checkoutStore, type CheckoutStore } from "./store";
import { PaymentCreationSuspendedError } from "./payment-gate";
export const publicCode = /^ZF-[0-9]{6,30}$/;
export function checkoutCookie(request: NextRequest) {
  const token = request.cookies.get("zaya-cart")?.value;
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}
export async function limitedStore(request: NextRequest, scope: string): Promise<CheckoutStore> {
  const key = process.env.ZAYA_COMMERCE_GATEWAY_KEY;
  if (!key) throw new CheckoutError("CHECKOUT_UNAVAILABLE");
  const store = checkoutStore();
  // Count per endpoint/IP across serverless instances; retain no raw IP/PII.
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const hash = createHmac("sha256", key).update(scope + ":" + ip).digest("hex");
  const rate = await store.command("rate", { scope: hash });
  if (!rate.allowed) throw new CheckoutError("RATE_LIMIT");
  return store;
}
export function checkoutFailure(error: unknown) {
  if (error instanceof PaymentCreationSuspendedError) return recoveryResponse({ message: "Os pagamentos estão temporariamente indisponíveis. Tente novamente mais tarde." }, 503);
  const code = error instanceof CheckoutError ? error.code : "CHECKOUT_UNAVAILABLE";
  const status = code === "OWNERSHIP_DENIED" ? 404 : code === "RATE_LIMIT" ? 429 : code === "CHECKOUT_REVIEW" ? 409 : 503;
  return recoveryResponse({ message: status === 404 ? "Reserva não encontrada nesta sessão." : status === 409 ? "Confira os dados e a disponibilidade antes de continuar." : status === 429 ? "Aguarde um instante antes de tentar novamente." : "Não foi possível concluir agora. Seu pagamento será verificado antes de uma nova tentativa." }, status);
}
