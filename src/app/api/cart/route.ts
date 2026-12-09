import { cartReference, renewCartReference } from "@/lib/commerce/session";
import type { NextRequest } from "next/server";
import { publicSupabase } from "@/lib/catalog/data";
import { readCart, validDate } from "@/lib/commerce/validation";
import { readRecoveryBody, recoveryResponse } from "@/lib/admin/recovery-http";
import type { Json } from "@/lib/supabase/database.types";

export async function POST(request: NextRequest) {
  const body = await readRecoveryBody(request);
  const items = readCart(body?.items);
  const action = body?.action;
  if (!body || !items || Object.keys(body).some(key=>!['items','date','action'].includes(key)) || !["inspect", "validate", "acknowledge", "hold", "release"].includes(String(action)) || (body.date && !validDate(body.date))) return recoveryResponse({ message: "Confira os itens e a data da festa." },400);
  const key = process.env.ZAYA_COMMERCE_GATEWAY_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key)) return recoveryResponse({ message: "Não foi possível verificar a disponibilidade agora. Tente novamente em instantes." },503);
  const reference = await cartReference(request);
  try {
    const call = (token: string) => publicSupabase().rpc("commerce_cart", { p_gateway_key: key, p_cart_token: token, p_items: items as unknown as Json,
      p_event_date: validDate(body.date) ? body.date : undefined, p_action: String(action) });
    let { data, error } = await call(reference);
    // Sem limite de locações, o prazo interno do carrinho não deve travar o cliente:
    // se ele venceu (ou a sessão expirou), começa um carrinho novo e tenta de novo.
    const stale = !error && data && typeof data === "object" && !Array.isArray(data) && (((data as Record<string, Json>).status === "HOLD_EXPIRED" && action === "hold") || (data as Record<string, Json>).status === "SESSION_EXPIRED");
    if (stale && action !== "release") ({ data, error } = await call(await renewCartReference(request)));
    if (error || !data) return recoveryResponse({ message: "Não foi possível verificar os itens. Tente novamente." },503);
    // Internal snapshot IDs are for the server's checkout, not customer choices.
    if(typeof data!=="object"||Array.isArray(data))return recoveryResponse({message:"Resposta de disponibilidade inválida."},503);
    const quote=data as Record<string,Json|undefined>;
    const publicItems=Array.isArray(quote.items)?quote.items.map(item=>{
      if(!item||typeof item!=="object"||Array.isArray(item))return item;
      return Object.fromEntries(Object.entries(item).filter(([key])=>!["builder_draft_id","component_prices","components_count","composition"].includes(key)));
    }):[];
    return recoveryResponse({...quote,items:publicItems});
  } catch { return recoveryResponse({ message: "A disponibilidade está temporariamente indisponível. Tente novamente." },503); }
}
