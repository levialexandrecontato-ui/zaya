"use client";
import { useEffect, useState } from "react";
import { ProductGallery } from "./ProductGallery";
import type { Product } from "@/types/catalog";
import { usePartyDate } from "./PartyDateProvider";
import { useCart } from "./CartProvider";
import { DateSelector } from "./DateSelector";
import { itemMessages, money, type CartQuote } from "@/lib/commerce/types";
// Sem limite de locações: o cliente só informa a data. A consulta silenciosa
// serve apenas para mostrar o sinal e barrar datas inválidas (ex.: antecedência).
export function ProductRental({ product,category,components }: { product: Product;category: string;components: {name:string;quantity:number}[] }) {
  const { chosenDate } = usePartyDate();const { check,addItem } = useCart();
  const [quote,setQuote] = useState<{ date: string; value: CartQuote } | null>(null);
  useEffect(() => {
    if (!chosenDate) return;
    let disposed = false;
    check([{ product_id: product.id,quantity: 1 }],"inspect").then(value => { if (!disposed) setQuote({ date: chosenDate,value }); },() => {});
    return () => { disposed = true; };
  },[chosenDate,check,product.id]);
  const current = quote?.date===chosenDate ? quote.value : null;
  const status = current?.items[0]?.status;
  const blocked = !!status && status!=="AVAILABLE";
  return <div className="rental-layout"><ProductGallery photos={product.photos}/>
    <section className="rental-copy"><p className="eyebrow">{category}</p><h1>{product.name}</h1><p className="product-price">{money(current?.items[0]?.price_cents ?? Math.round(product.price*100))}</p><p>Valor total da locação</p><p>Reserve pagando {current?.deposit_percentage != null ? `${current.deposit_percentage}% de sinal` : "só o sinal"}; o restante fica para depois.</p><p>{product.description}</p>{components.length>0 && <details className="rental-included"><summary>O que está incluso</summary><ul>{components.map((component,index) => <li key={`${component.name}-${index}`}>{component.quantity} × {component.name}</li>)}</ul></details>}
      <div className="rental-action"><DateSelector/>{blocked && status && <p role="alert" className="commerce-message">{itemMessages[status]}</p>}<button className="button-primary" disabled={!chosenDate || blocked} onClick={() => addItem(product.id)}>Adicionar ao carrinho</button>{!chosenDate && <small>Informe a data da festa para adicionar ao carrinho.</small>}</div>
    </section></div>;
}
