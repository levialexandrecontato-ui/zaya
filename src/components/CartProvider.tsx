"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { Dialog } from "./Dialog";
import { DateSelector } from "./DateSelector";
import { usePartyDate } from "./PartyDateProvider";
import { useStoredCart } from "@/lib/browser-storage";
import { itemMessages, money, type CartItem, type CartQuote } from "@/lib/commerce/types";
interface CartContextValue {
  items: CartItem[]; openCart: () => void; addItem: (id: string) => void; addComposition: (id:string,draft:string)=>void;
  check: (items: CartItem[], action?: "inspect" | "validate" | "acknowledge" | "hold" | "release") => Promise<CartQuote>;
}
const CartContext = createContext<CartContextValue | null>(null);
export function CartProvider({ children }: { children: ReactNode }) {
  const [items,setItems] = useStoredCart();
  const [open,setOpen] = useState(false); const [validated,setValidated] = useState<{ signature: string;quote: CartQuote } | null>(null);
  const [busy,setBusy] = useState(false); const [error,setError] = useState("");
  const generation = useRef({ value: 0 }); const { chosenDate } = usePartyDate();
  const signature = JSON.stringify({ items,date: chosenDate });
  const quote = validated?.signature===signature ? validated.quote : null;
  const check = useCallback(async (selected: CartItem[], action: "inspect" | "validate" | "acknowledge" | "hold" | "release" = "validate"): Promise<CartQuote> => {
    const response = await fetch("/api/cart",{ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: selected,date: chosenDate || null,action }), cache: "no-store" });
    const body = await response.json(); if (!response.ok) throw new Error(body.message || "Não foi possível verificar a disponibilidade."); return body;
  },[chosenDate]);
  const refresh = useCallback(async (action: "validate" | "acknowledge" | "hold" = "validate") => {
    const tracker = generation.current;const current = ++tracker.value;setBusy(true);setError("");
    try {const value = await check(items,action);if (current===tracker.value) setValidated({ signature,quote: value });}
    catch (failure) {if (current===tracker.value) {setValidated(null);setError(failure instanceof Error ? failure.message : "Tente novamente.");}}
    finally {setBusy(false);}
  },[check,items,signature]);
  useEffect(() => {if (!open) return;const tracker = generation.current;const current = ++tracker.value;
    void check(items).then(value => {if (current===tracker.value) {setValidated({ signature,quote: value });setError("");}}).catch(failure => {if (current===tracker.value) {setValidated(null);setError(failure instanceof Error ? failure.message : "Tente novamente.");}});
    return () => {tracker.value++;};
  },[items,open,check,signature]);
  useEffect(() => {if (!quote?.expires_at || quote.status!=="HELD") return;const timeout = setTimeout(() => setValidated(q => q && ({ ...q,quote: { ...q.quote,status: "HOLD_EXPIRED" } })),Math.max(0,Date.parse(quote.expires_at)-Date.now()));return () => clearTimeout(timeout);},[quote]);
  function addItem(id: string) { setItems(previous => previous.some(i => i.product_id===id) ? previous : [...previous,{ product_id: id,quantity: 1 }].slice(0,20)); setOpen(true); }
  function addComposition(id:string,draft:string){setItems(previous=>[...previous.filter(i=>i.product_id!==id),{product_id:id,quantity:1,builder_draft_id:draft}].slice(0,20));setOpen(true);}
  function change(id: string,quantity: number) { setItems(previous => previous.flatMap(i => i.product_id!==id ? [i] : quantity>0 ? [{ ...i,quantity: Math.min(99,quantity) }] : [])); }
  const quoted = new Map(quote?.items.map(i => [i.product_id,i]) || []);
  return <CartContext.Provider value={{ items,openCart: () => setOpen(true),addItem,addComposition,check }}>{children}
    <Dialog open={open} onClose={() => setOpen(false)} title="Sua festa, no carrinho" className="cart-drawer">
      {!items.length ? <div className="cart-empty"><ShoppingBag size={36} /><p>Escolha uma decoração para começar a sua festa.</p><Link className="button-primary" href="/#decoracoes" onClick={() => setOpen(false)}>Explorar decorações</Link></div> : <>
        <DateSelector /><p className="field-note">A mesma data vale para todos os itens. O carrinho ainda não reserva os recursos.</p>
        <ul className="cart-list">{items.map(item => { const value = quoted.get(item.product_id); return <li key={item.product_id}><div><Link href={value?.slug ? `/decoracoes/${value.slug}` : "/#decoracoes"} onClick={() => setOpen(false)}>{value?.name || "Decoração no carrinho"}</Link>
          {value?.price_cents != null && <strong>{money(value.price_cents * item.quantity)}</strong>}
          {item.builder_draft_id && <small>Composição personalizada <Link href={value?.slug?`/decoracoes/${value.slug}/montar`:"/#decoracoes"} onClick={()=>setOpen(false)}>Editar composição</Link></small>}
          {value && <p className={value.status === "AVAILABLE" ? "field-note" : "commerce-message"}>{itemMessages[value.status]}</p>}
        </div><div className="quantity-controls"><button className="icon-button" aria-label="Diminuir quantidade" onClick={() => change(item.product_id,item.quantity-1)}><Minus size={16}/></button><output aria-label="Quantidade">{item.quantity}</output><button className="icon-button" aria-label="Aumentar quantidade" onClick={() => change(item.product_id,item.quantity+1)}><Plus size={16}/></button><button className="icon-button" aria-label="Remover decoração" onClick={() => change(item.product_id,0)}><Trash2 size={17}/></button></div></li>; })}</ul>
        {error && <p role="alert" className="commerce-message">{error}</p>}
        {quote?.total_cents != null && <div className="cart-summary"><p>Reserve com {quote.deposit_percentage}% de sinal.</p><div><span>Valor da locação</span><strong>{money(quote.total_cents)}</strong></div><div><span>Sinal para reservar ({quote.deposit_percentage}%)</span><strong>{money(quote.deposit_cents || 0)}</strong></div><div><span>Restante</span><strong>{money(quote.balance_cents || 0)}</strong></div><small>Confira seus dados antes de escolher o pagamento do sinal.</small></div>}
        {quote?.status === "HELD" ? <div role="status" className="commerce-message"><strong>Disponibilidade guardada por alguns minutos.</strong><p>Até {new Date(quote.expires_at!).toLocaleTimeString("pt-BR",{ hour: "2-digit",minute: "2-digit",timeZone: "America/Sao_Paulo" })}. Nenhuma locação ou cobrança foi confirmada.</p><button className="button-outline" disabled={busy} onClick={async () => { setBusy(true);try {await check([],"release");await refresh();} catch {setError("Não foi possível liberar agora; o prazo continuará expirando automaticamente.");} finally {setBusy(false);} }}>Liberar disponibilidade</button></div> : <>
          {quote?.status === "HOLD_EXPIRED" && <p role="status" className="commerce-message">O prazo do carrinho terminou. Consulte a disponibilidade novamente antes de continuar.</p>}
          {quote?.status === "SESSION_EXPIRED" && <p role="status" className="commerce-message">Sua sessão temporária terminou. Recarregue a página para verificar novamente.</p>}
          <button className="button-outline" disabled={busy} onClick={() => void refresh(quote?.items.some(i => i.status==="PRICE_CHANGED") ? "acknowledge" : "validate")}>{quote?.items.some(i => i.status==="PRICE_CHANGED") ? "Confirmar valores atualizados" : "Atualizar disponibilidade e valores"}</button>
          <button className="button-primary" disabled={busy || quote?.status !== "AVAILABLE" || !chosenDate} onClick={() => void refresh("hold")}>{busy ? "Verificando…" : "Continuar locação"}</button>
        </>}
        {quote?.status === "HELD" && <Link className="button-primary" href="/checkout" onClick={() => setOpen(false)}>Continuar para meus dados</Link>}
        <p className="field-note">A locação será confirmada após a verificação do pagamento do sinal.</p>
      </>}
    </Dialog>
  </CartContext.Provider>;
}
export function useCart() { const context = useContext(CartContext); if (!context) throw new Error("CartProvider is required"); return context; }
