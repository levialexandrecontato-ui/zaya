"use client";
import { useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useStoredCart } from "@/lib/browser-storage";
import type { CartItem } from "@/lib/commerce/types";
import { useCart } from "./CartProvider";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// Lê "id:quantidade" separados por vírgula (formato da Meta), soma ao carrinho e abre o carrinho na vitrine.
export function parseCartLink(raw: string | null): CartItem[] {
  const items: CartItem[] = [];
  for (const part of (raw ?? "").split(",").slice(0, 20)) {
    const [id, qty] = decodeURIComponent(part).trim().split(":");
    const quantity = Math.min(10, Math.max(1, Number.parseInt(qty ?? "1", 10) || 1));
    if (uuid.test(id ?? "") && !items.some(i => i.product_id === id.toLowerCase())) items.push({ product_id: id.toLowerCase(), quantity });
  }
  return items;
}
export function CartFromLink() {
  const params = useSearchParams(), router = useRouter(), [, setItems] = useStoredCart(), { openCart } = useCart(), done = useRef(false);
  useEffect(() => {
    // Roda uma vez só: openCart muda a cada render do carrinho.
    if (done.current) return; done.current = true;
    const incoming = parseCartLink(params.get("products"));
    if (incoming.length) setItems(current => {
      const merged = [...current];
      for (const item of incoming) { const found = merged.find(i => i.product_id === item.product_id); if (found) found.quantity = Math.max(found.quantity, item.quantity); else merged.push(item); }
      return merged.slice(0, 20);
    });
    router.replace("/#decoracoes");
    if (incoming.length) openCart();
  }, [params, router, setItems, openCart]);
  return <p role="status">Preparando seu carrinho…</p>;
}
