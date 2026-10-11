"use client";
import { useState } from "react";
import Image from "next/image";
import type { Product } from "@/types/catalog";
import { usePartyDate } from "./PartyDateProvider";
import { useCart } from "./CartProvider";
import { DateSelector } from "./DateSelector";
import { itemMessages, money, type CartQuote } from "@/lib/commerce/types";
export function ProductRental({ product,category,components }: { product: Product;category: string;components: string[] }) {
  const { chosenDate } = usePartyDate();const { check,addItem } = useCart();const [image,setImage] = useState(0);const [quote,setQuote] = useState<CartQuote | null>(null);const [checkedDate,setCheckedDate] = useState("");const [busy,setBusy] = useState(false);const [error,setError] = useState("");
  const available = quote?.items[0]?.status==="AVAILABLE" && checkedDate===chosenDate;
  async function verify() {setBusy(true);setError("");try {const result = await check([{ product_id: product.id,quantity: 1 }],"inspect");setQuote(result);setCheckedDate(chosenDate);} catch(failure) {setQuote(null);setError(failure instanceof Error ? failure.message : "Tente novamente.");} finally {setBusy(false);} }
  return <div className="rental-layout"><section aria-label="Fotos da decoração"><div className="rental-photo">{product.images[image] ? <Image src={product.images[image]} alt={product.name} fill sizes="(max-width: 767px) 92vw, 55vw" priority/> : <span className="photo-placeholder">Fotografia em breve</span>}</div>{product.images.length>1 && <div className="rental-thumbnails">{product.images.map((src,index) => <button key={src} aria-label={`Ver foto ${index+1}`} aria-pressed={index===image} onClick={() => setImage(index)}><Image src={src} alt="" width={80} height={80}/></button>)}</div>}</section>
    <section className="rental-copy"><p className="eyebrow">{category}</p><h1>{product.name}</h1><p className="product-price">{money(quote?.items[0]?.price_cents ?? Math.round(product.price*100))}</p><p>Valor total da locação</p>{quote?.deposit_percentage != null && <p>Reserve com {quote.deposit_percentage}% de sinal. Valores informativos; nenhuma cobrança nesta etapa.</p>}<p>{product.description}</p>{components.length>0 && <div><h2>O que está incluso</h2><ul>{components.map((name,index) => <li key={`${name}-${index}`}>{name}</li>)}</ul></div>}
      <div className="rental-action"><DateSelector/>{error && <p role="alert" className="commerce-message">{error}</p>}{quote?.items[0] && checkedDate===chosenDate && <p role="status" className="commerce-message">{itemMessages[quote.items[0].status]}</p>}<button className="button-outline" disabled={busy || !chosenDate} onClick={() => void verify()}>{busy ? "Verificando…" : "Ver disponibilidade"}</button><button className="button-primary" disabled={!available || busy} onClick={() => addItem(product.id)}>Adicionar ao carrinho</button><small>A disponibilidade será verificada novamente antes de iniciar a locação.</small></div><p className="field-note">Após a confirmação da locação, você receberá pelo WhatsApp as informações para retirada.</p>
    </section></div>;
}
