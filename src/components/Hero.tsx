import Image from "next/image";
import Link from "next/link";
import { Plus } from "lucide-react";
import { formatPrice } from "@/lib/catalog/price";
import type { Product } from "@/types/catalog";

// Cartão de destaque no estilo da referência: rótulo pequeno, nome do kit em
// letras condensadas grandes por cima da arte e pílula escura com preço e "+".
export function Hero({ product }: { product?: Product }) {
  const title = (product?.name ?? "Zaya Fest").split(" ");
  return <section id="inicio" className="hero spot container" aria-labelledby="hero-title">
    <div className="spot-card">
      <div className="spot-photo"><Image src="/images/destaque-kit-luxo.webp" alt="Decoração com painel redondo de nuvens e arco-íris, mesa com boleiras e arranjos de balões em tons pastel" fill priority sizes="(max-width: 767px) 92vw, 560px" /></div>
      <p className="spot-label">Favorito das clientes</p>
      <h1 id="hero-title" className="spot-title"><span className="sr-only">Zaya Fest, decoração de festas em Jacareí: </span>{title.map((word, i) => <span key={`${word}-${i}`}>{word}</span>)}</h1>
      {product && <Link className="spot-buy" href={`/decoracoes/${product.slug}`} aria-label={`${product.name}, ${formatPrice(product.price)}`}>
        <span className="spot-pill glass-dark"><span>{product.name}</span><strong>{formatPrice(product.price)}</strong></span><span className="spot-plus glass-dark" aria-hidden="true"><Plus size={22} /></span>
      </Link>}
    </div>
  </section>;
}
