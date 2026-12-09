import Image from "next/image";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Logo } from "./Logo";
import { formatPrice } from "@/lib/catalog/price";
import type { Product } from "@/types/catalog";

// Cartão de destaque no estilo da referência: rótulo, logo grande e o kit
// favorito com o preço numa pílula de vidro embaçado.
export function Hero({ product }: { product?: Product }) {
  const photo = product?.photos[0];
  return <section id="inicio" className="hero spot container" aria-labelledby="hero-title">
    <h1 id="hero-title" className="sr-only">Zaya Fest: decoração de festas em Jacareí</h1>
    <div className="spot-card">
      <p className="spot-label">Favorito das clientes</p>
      <Logo light className="hero-logo spot-logo" />
      {photo && <div className="spot-photo"><Image src={photo.src} alt={photo.altText} fill priority sizes="(max-width: 767px) 92vw, 620px" /></div>}
      {product && <Link className="spot-buy" href={`/decoracoes/${product.slug}`} aria-label={`${product.name}, ${formatPrice(product.price)}`}>
        <span className="spot-pill glass"><span>{product.name}</span><strong>{formatPrice(product.price)}</strong></span><span className="spot-plus glass" aria-hidden="true"><Plus size={22} /></span>
      </Link>}
    </div>
  </section>;
}
