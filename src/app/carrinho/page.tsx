import type { Metadata } from "next";
import { Suspense } from "react";
import { CartFromLink } from "@/components/CartFromLink";

export const metadata: Metadata = { title: "Carrinho | Zaya Fest", robots: { index: false, follow: false } };

// "URL de finalização da compra" do Instagram Shopping:
// https://zayafest.com.br/carrinho?products=<id>:<quantidade>,<id>:<quantidade>
export default function CartLink() {
  return <main id="conteudo" className="not-found container"><Suspense fallback={<p role="status">Preparando seu carrinho…</p>}><CartFromLink /></Suspense></main>;
}
