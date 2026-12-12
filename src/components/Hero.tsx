import Image from "next/image";
import Link from "next/link";
import { Plus } from "lucide-react";
import { formatPrice } from "@/lib/catalog/price";
import type { Product } from "@/types/catalog";

// Cartão de destaque no estilo da referência: rótulo pequeno, nome do kit em
// letras condensadas grandes por cima da arte e pílula escura com preço e "+".
export function Hero({ product, fromPrice }: { product?: Product; fromPrice?: number }) {
  return <section id="inicio" className="hero spot container" aria-labelledby="hero-title">
    {/* Primeira tela: o que é, onde e quanto custa, com o botão principal logo acima da foto. */}
    <div className="spot-intro">
      <p className="spot-eyebrow">Locação de decoração em Jacareí</p>
      <h1 id="hero-title">Kits de festa para você retirar, montar e devolver</h1>
      <p className="spot-offer">{fromPrice ? <>A partir de <strong>{formatPrice(fromPrice)}</strong> · </> : null}reserve pagando só 50% de sinal</p>
      <a className="button-primary spot-cta" href="#decoracoes">Ver kits e preços</a>
    </div>
    <div className="spot-card">
      {/* A arte já traz "Pegue e Monte · Kit Luxo". */}
      <div className="spot-photo"><Image src="/images/destaque-pegue-e-monte.webp" alt="Pegue e Monte Kit Luxo: painel redondo de nuvens e arco-íris, mesa com boleiras e arranjos de balões em tons pastel" fill priority sizes="(max-width: 767px) 92vw, 720px" /></div>
      {product && <Link className="spot-buy" href={`/decoracoes/${product.slug}`} transitionTypes={["nav-forward"]} aria-label={`${product.name}, ${formatPrice(product.price)}`}>
        <span className="spot-pill glass-dark"><span>{product.name}</span><strong>{formatPrice(product.price)}</strong></span><span className="spot-plus glass-dark" aria-hidden="true"><Plus size={22} /></span>
      </Link>}
    </div>
  </section>;
}
