import type { NextRequest } from "next/server";
import { readRecoveryBody, recoveryResponse } from "@/lib/admin/recovery-http";
import { checkoutFailure, limitedStore, publicCode } from "@/lib/checkout/http";
import { refreshBalance } from "@/lib/checkout/service";
import { mercadoPagoClient } from "@/lib/mercadopago/client";
type Context = { params: Promise<{ publicCode: string }> };
// POST para o token da reserva nunca aparecer em URLs de API ou logs de acesso.
export async function POST(request: NextRequest, context: Context) {
  const { publicCode: code } = await context.params, body = await readRecoveryBody(request);
  const token = body && typeof body.balance_token === "string" ? body.balance_token : "";
  if (!publicCode.test(code) || !/^[a-f0-9]{64}$/.test(token) || Object.keys(body ?? {}).length !== 1) return recoveryResponse({ message: "Link de pagamento inválido." }, 400);
  try { return recoveryResponse(await refreshBalance(await limitedStore(request, "balance-read"), mercadoPagoClient(), { code, balanceToken: token })); }
  catch (error) { return checkoutFailure(error); }
}
