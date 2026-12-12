"use client";
import { useEffect, useState, ViewTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, PartyPopper, ShoppingBag, Wallet } from "lucide-react";
import type { Product } from "@/types/catalog";
import { usePartyDate } from "./PartyDateProvider";
import { useCart } from "./CartProvider";
import { PickupInfo } from "./RentalInfo";
import { DateSelector } from "./DateSelector";
import { Logo } from "./Logo";
import { itemMessages, money, type CartQuote } from "@/lib/commerce/types";
import { itemCount } from "@/lib/catalog/tags";
import { tableIncluded, tableNotIncluded } from "./FeaturedProducts";

// Página do kit no estilo da referência: palco colorido com o nome gigante ao
// fundo, foto por cima, título condensado, dois quadros e botão flutuante.
// Sem limite de locações: só a data da festa é pedida (consulta silenciosa
// apenas para o sinal e para barrar datas inválidas).
export function ProductRental({ product, category, components, isAddon = false }: { product: Product; category: string; components: { name: string; quantity: number }[]; isAddon?: boolean }) {
  const { chosenDate } = usePartyDate(); const { check, addItem, items, openCart } = useCart();
  const [quote, setQuote] = useState<{ date: string; value: CartQuote } | null>(null);
  const [photo, setPhoto] = useState(0);
  useEffect(() => {
    if (!chosenDate) return;
    let disposed = false;
    check([{ product_id: product.id, quantity: 1 }], "inspect").then(value => { if (!disposed) setQuote({ date: chosenDate, value }); }, () => {});
    return () => { disposed = true; };
  }, [chosenDate, check, product.id]);
  const current = quote?.date === chosenDate ? quote.value : null;
  const status = current?.items[0]?.status;
  const blocked = !!status && status !== "AVAILABLE";
  const price = current?.items[0]?.price_cents ?? Math.round(product.price * 100);
  const percent = current?.deposit_percentage ?? 50;
  const count = itemCount(components);
  const inCart = items.reduce((n, i) => n + i.quantity, 0);
  const shown = product.photos[photo] ?? product.photos[0];
  return <div className="pdp">
    <div className="pdp-stage">
      <div className="pdp-ghost" aria-hidden="true">{Array.from({ length: 3 }, (_, i) => <span key={i}>{product.name}</span>)}</div>
      <Link className="pdp-round pdp-back" href="/#decoracoes" transitionTypes={["nav-back"]} aria-label="Voltar às decorações"><ArrowLeft size={22} /></Link>
      <button type="button" className="pdp-round pdp-cart" aria-label={`Abrir carrinho${inCart ? `, ${inCart} ${inCart === 1 ? "item" : "itens"}` : ""}`} onClick={openCart}><ShoppingBag size={20} />{inCart > 0 && <span className="cart-badge">{inCart}</span>}</button>
      <ViewTransition name={`kit-${product.id}`} share="kit-photo" default="none"><div className="pdp-photo">{shown ? <Image src={shown.src} alt={shown.altText || `${product.name}: decoração de festa para alugar em Jacareí`} fill priority sizes="(max-width: 767px) 78vw, 420px" /> : <span className="photo-placeholder" aria-hidden="true"><PartyPopper size={64} /></span>}{!isAddon && (tableIncluded(components) ? <span className="table-note table-yes">Mesa inclusa</span> : tableNotIncluded(components) && <span className="table-note">Foto ilustrativa · mesa não inclusa</span>)}</div></ViewTransition>
      {product.photos.length > 1 && <div className="pdp-thumbs">{product.photos.map((p, i) => <button key={p.id} type="button" aria-label={`Foto ${i + 1}`} aria-pressed={i === photo} onClick={() => setPhoto(i)} />)}</div>}
    </div>
    <section className="pdp-body container">
      <p className="pdp-brand"><Logo className="pdp-brand-logo" /><span>{category}</span></p>
      <div className="pdp-head">
        <div><h1 className="display">{product.name}</h1><p className="pdp-sub">{count > 1 ? `${count} itens · ` : ""}locação para a sua festa</p></div>
        <div className="pdp-price"><strong>{money(price)}</strong><small>sinal {money(Math.round(price * percent / 100))}</small></div>
      </div>
      <div className="pdp-tiles">
        <div className="pdp-tile"><span className="pdp-tile-label"><Wallet size={16} /> Sinal de {percent}%</span><strong>{money(Math.round(price * percent / 100))}</strong></div>
        <DateSelector tile id="pdp-date" />
      </div>
      {blocked && status && <p role="alert" className="commerce-message">{itemMessages[status]}</p>}
      <p className="pdp-description">{product.description}</p>
      <p className="pdp-highlight"><span>Você informa o <strong>tema</strong>, o <strong>nome</strong> e a <strong>idade</strong> do aniversariante na hora de reservar, aqui mesmo no site.</span></p>
      {components.length > 0 && <><h2 className="pdp-section-title">O que vem no kit</h2><ul className="pdp-included">{components.map((c, i) => <li key={`${c.name}-${i}`}><span>{c.quantity}×</span>{c.name}</li>)}</ul></>}
      <PickupInfo />
      <Link className="pdp-all" href="/#decoracoes" transitionTypes={["nav-back"]}>Ver todos os kits</Link>
    </section>
    <div className="pdp-cta-bar"><button type="button" className="pdp-cta" disabled={blocked} onClick={() => chosenDate ? addItem(product.id) : document.getElementById("pdp-date")?.click()}>{chosenDate ? "Adicionar ao carrinho" : "Escolher a data"}</button></div>
  </div>;
}
