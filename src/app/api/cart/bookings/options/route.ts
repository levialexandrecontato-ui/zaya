import type { NextRequest } from "next/server";
import { readRecoveryBody, recoveryResponse } from "@/lib/admin/recovery-http";
import { checkoutCookie, checkoutFailure, limitedStore } from "@/lib/checkout/http";
import { readCart } from "@/lib/commerce/validation";
export async function POST(request: NextRequest) {
  const body = await readRecoveryBody(request), token = checkoutCookie(request), items = readCart(body?.items);
  if (!token || !body || Object.keys(body).some(k => k !== "items") || !items?.length) return recoveryResponse({ message: "Confira os itens do carrinho." }, 400);
  try { return recoveryResponse(await (await limitedStore(request, "checkout-options")).command("offers", { items }, token)); }
  catch (error) { return checkoutFailure(error); }
}
