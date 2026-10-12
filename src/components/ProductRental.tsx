"use client";
import { useState } from "react";
import Link from "next/link";
import { ProductGallery } from "./ProductGallery";
import type { Product } from "@/types/catalog";
import { usePartyDate } from "./PartyDateProvider";
import { useCart } from "./CartProvider";
import { DateSelector } from "./DateSelector";
import { itemMessages, money, type CartQuote } from "@/lib/commerce/types";
export function ProductRental({ product,category,components,hasBuilder=false }: { product: Product;category: string;components: string[];hasBuilder?:boolean }) {
  const { chosenDate } = usePartyDate();const { check,addItem } = useCart();const [quote,setQuote] = useState<CartQuote | null>(null);const [checkedDate,setCheckedDate] = useState("");const [busy,setBusy] = useState(false);const [error,setError] = useState("");
  const available = quote?.items[0]?.status==="AVAILABLE" && checkedDate===chosenDate;
  async function verify() {setBusy(true);setError("");try {const result = await check([{ product_id: product.id,quantity: 1 }],"inspect");setQuote(result);setCheckedDate(chosenDate);} catch(failure) {setQuote(null);setError(failure instanceof Error ? failure.message : "Tente novamente.");} finally {setBusy(false);} }
  return <div className="rental-layout"><ProductGallery photos={product.photos}/>
    <section className="rental-copy"><p className="eyebrow">{category}</p><h1>{product.name}</h1><p className="product-price">{money(quote?.items[0]?.price_cents ?? Math.round(product.price*100))}</p><p>Valor total da locação</p>{quote?.deposit_percentage != null && <p>Reserve com {quote.deposit_percentage}% de sinal. Valores informativos; nenhuma cobrança nesta etapa.</p>}<p>{product.description}</p>{components.length>0 && <div><h2>O que está incluso</h2><ul>{components.map((name,index) => <li key={`${name}-${index}`}>{name}</li>)}</ul></div>}
      <div className="rental-action"><DateSelector/>{error && <p role="alert" className="commerce-message">{error}</p>}{quote?.items[0] && checkedDate===chosenDate && <p role="status" className="commerce-message">{itemMessages[quote.items[0].status]}</p>}<button className="button-outline" disabled={busy || !chosenDate} onClick={() => void verify()}>{busy ? "Verificando…" : "Ver disponibilidade"}</button>{hasBuilder?<><Link className="button-primary" href={`/decoracoes/${product.slug}/montar`}>Montar minha decoração</Link><Link className="button-outline" href={`/decoracoes/${product.slug}/montar?suggested=1`}>Usar composição sugerida</Link></>:<button className="button-primary" disabled={!available || busy} onClick={() => addItem(product.id)}>Adicionar ao carrinho</button>}<small>A disponibilidade será verificada novamente antes de iniciar a locação.</small></div><p className="field-note">Após a confirmação da locação, você receberá pelo WhatsApp as informações para retirada.</p>
    </section></div>;
}
