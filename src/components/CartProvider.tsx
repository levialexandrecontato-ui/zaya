"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { catalogImage } from "@/lib/catalog/images";
import { useRouter } from "next/navigation";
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
    try {const value = await check(items,action);if (current===tracker.value) setValidated({ signature,quote: value });return value;}
    catch (failure) {if (current===tracker.value) {setValidated(null);setError(failure instanceof Error ? failure.message : "Tente novamente.");}return null;}
    finally {setBusy(false);}
  },[check,items,signature]);
  const router = useRouter();
  // Sem limite de locações: um toque guarda o pedido e já leva aos dados.
  async function proceed() {
    if (quote?.status === "HELD") { setOpen(false); router.push("/checkout", { transitionTypes: ["nav-forward"] }); return; }
    if (quote?.status === "HOLD_EXPIRED" && !(await refresh("validate"))) return;
    const value = await refresh(quote?.items.some(i => i.status==="PRICE_CHANGED") ? "acknowledge" : "hold");
    if (value?.status === "HELD") { setOpen(false); router.push("/checkout", { transitionTypes: ["nav-forward"] }); }
    else if (value) { await refresh(); setError("Não foi possível continuar agora. Toque em continuar de novo; se persistir, recarregue a página."); }
  }
  useEffect(() => {if (!open) return;const tracker = generation.current;const current = ++tracker.value;
    void check(items).then(value => {if (current===tracker.value) {setValidated({ signature,quote: value });setError("");}}).catch(failure => {if (current===tracker.value) {setValidated(null);setError(failure instanceof Error ? failure.message : "Tente novamente.");}});
    return () => {tracker.value++;};
  },[items,open,check,signature]);
  useEffect(() => {if (!quote?.expires_at || quote.status!=="HELD") return;const timeout = setTimeout(() => setValidated(q => q && ({ ...q,quote: { ...q.quote,status: "HOLD_EXPIRED" } })),Math.max(0,Date.parse(quote.expires_at)-Date.now()));return () => clearTimeout(timeout);},[quote]);
  function addItem(id: string) { setItems(previous => previous.some(i => i.product_id===id) ? previous : [...previous,{ product_id: id,quantity: 1 }].slice(0,20)); setOpen(true); }
  // Compatibility for unreachable historical builder modules: add the fixed SKU.
  function addComposition(id:string){addItem(id);}
  function change(id: string,quantity: number) { setItems(previous => previous.flatMap(i => i.product_id!==id ? [i] : quantity>0 ? [{ ...i,quantity: Math.min(99,quantity) }] : [])); }
  const quoted = new Map(quote?.items.map(i => [i.product_id,i]) || []);
  // Sugestões: tudo da categoria "Adicionais" que ainda não está no carrinho.
  const [addons,setAddons] = useState<{ id: string; name: string; slug: string; price: number; image: string | null; description: string }[] | null>(null);
  const loadingAddons = useRef(false);
  useEffect(() => {
    if (!open || addons || loadingAddons.current) return;
    loadingAddons.current = true;
    fetch("/api/adicionais").then(r => r.ok ? r.json() : { items: [] }).then(data => setAddons(Array.isArray(data.items) ? data.items : [])).catch(() => setAddons([])).finally(() => { loadingAddons.current = false; });
  },[open,addons]);
  const suggestions = (addons || []).filter(a => !items.some(i => i.product_id===a.id));
  return <CartContext.Provider value={{ items,openCart: () => setOpen(true),addItem,addComposition,check }}>{children}
    <Dialog open={open} onClose={() => setOpen(false)} title="Sua festa, no carrinho" className="cart-drawer">
      {!items.length ? <div className="cart-empty"><ShoppingBag size={36} /><p>Escolha uma decoração para começar a sua festa.</p><Link className="button-primary" href="/#decoracoes" onClick={() => setOpen(false)}>Explorar decorações</Link></div> : <>
        <DateSelector /><p className="field-note">A mesma data vale para todos os itens.</p>
        <ul className="cart-list">{items.map(item => { const value = quoted.get(item.product_id); const photo = catalogImage(value?.image_path); return <li key={item.product_id} className="cart-item">
          <Link className="cart-thumb" href={value?.slug ? `/decoracoes/${value.slug}` : "/#decoracoes"} onClick={() => setOpen(false)} aria-hidden="true" tabIndex={-1}>{photo ? <Image src={photo} alt="" fill sizes="76px" /> : <ShoppingBag size={24} />}</Link>
          <div className="cart-item-info">{value ? <Link href={value.slug ? `/decoracoes/${value.slug}` : "/#decoracoes"} onClick={() => setOpen(false)}>{value.name || "Decoração no carrinho"}</Link> : error ? <span>Decoração no carrinho</span> : <><span className="skeleton" style={{ width: "70%", height: 18 }} /><span className="skeleton" style={{ width: "40%", height: 18 }} /></>}
            {value?.price_cents != null && <strong>{money(value.price_cents * item.quantity)}</strong>}
            {value && value.status !== "AVAILABLE" && <p className="commerce-message">{itemMessages[value.status]}</p>}
            <div className="quantity-controls"><span className="quantity-pill"><button className="icon-button" aria-label="Diminuir quantidade" onClick={() => change(item.product_id,item.quantity-1)}><Minus size={16}/></button><output aria-label="Quantidade">{item.quantity}</output><button className="icon-button" aria-label="Aumentar quantidade" onClick={() => change(item.product_id,item.quantity+1)}><Plus size={16}/></button></span><button className="icon-button cart-remove" aria-label="Remover decoração" onClick={() => change(item.product_id,0)}><Trash2 size={17}/></button></div>
          </div></li>; })}</ul>
        {suggestions.length>0 && <section className="cart-upsell" aria-label="Adicionais sugeridos"><h3>Que tal completar sua festa?</h3><ul>{suggestions.map(a => <li key={a.id}>
          <span className="cart-upsell-thumb">{a.image ? <Image src={a.image} alt="" fill sizes="56px" /> : <ShoppingBag size={20} />}</span>
          <span className="cart-upsell-info"><strong>{a.name}</strong><small>+ {money(Math.round(a.price*100))}</small></span>
          <button type="button" className="cart-upsell-add" onClick={() => addItem(a.id)} aria-label={`Adicionar ${a.name}`}><Plus size={16} />Adicionar</button></li>)}</ul></section>}
        {error && <p role="alert" className="commerce-message">{error}</p>}
        {!quote && !error && chosenDate && <div className="cart-summary" aria-busy="true"><span className="skeleton" style={{ height: 16 }} /><span className="skeleton" style={{ height: 16 }} /><span className="skeleton" style={{ height: 22, width: "60%" }} /></div>}
        {quote?.total_cents != null && <div className="cart-summary"><div><span>Valor da locação</span><strong>{money(quote.total_cents)}</strong></div><div><span>Restante (depois)</span><strong>{money(quote.balance_cents || 0)}</strong></div><div className="cart-summary-total"><span>Sinal hoje ({quote.deposit_percentage}%)</span><strong>{money(quote.deposit_cents || 0)}</strong></div></div>}
        {quote?.status === "SESSION_EXPIRED" && <p role="status" className="commerce-message">Sua sessão temporária terminou. Recarregue a página para continuar.</p>}
        {!chosenDate && <p className="field-note">Informe a data da festa para continuar.</p>}
        <button className="cart-cta" disabled={busy || !chosenDate || !quote || quote.status === "SESSION_EXPIRED" || quote.items.some(i => i.status !== "AVAILABLE" && i.status !== "PRICE_CHANGED")} onClick={() => void proceed()}>{busy ? "Aguarde…" : quote?.items.some(i => i.status==="PRICE_CHANGED") ? "Confirmar valores atualizados" : "Continuar para meus dados"}</button>
        <p className="field-note">A locação será confirmada após a verificação do pagamento do sinal.</p>
      </>}
    </Dialog>
  </CartContext.Provider>;
}
export function useCart() { const context = useContext(CartContext); if (!context) throw new Error("CartProvider is required"); return context; }
