import { cartReference } from "@/lib/commerce/session";
import type { NextRequest } from "next/server";
import { publicSupabase } from "@/lib/catalog/data";
import { readCart, validDate } from "@/lib/commerce/validation";
import { readRecoveryBody, recoveryResponse } from "@/lib/admin/recovery-http";
import type { Json } from "@/lib/supabase/database.types";

export async function POST(request: NextRequest) {
  const body = await readRecoveryBody(request);
  const items = readCart(body?.items);
  const action = body?.action;
  if (!body || !items || !["inspect", "validate", "acknowledge", "hold", "release"].includes(String(action)) || (body.date && !validDate(body.date))) return recoveryResponse({ message: "Confira os itens e a data da festa." },400);
  const key = process.env.ZAYA_COMMERCE_GATEWAY_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key)) return recoveryResponse({ message: "Não foi possível verificar a disponibilidade agora. Tente novamente em instantes." },503);
  const reference = await cartReference(request);
  try {
    const { data, error } = await publicSupabase().rpc("commerce_cart", { p_gateway_key: key, p_cart_token: reference, p_items: items as unknown as Json,
      p_event_date: validDate(body.date) ? body.date : undefined, p_action: String(action) });
    if (error || !data) return recoveryResponse({ message: "Não foi possível verificar os itens. Tente novamente." },503);
    return recoveryResponse(data as object);
  } catch { return recoveryResponse({ message: "A disponibilidade está temporariamente indisponível. Tente novamente." },503); }
}
