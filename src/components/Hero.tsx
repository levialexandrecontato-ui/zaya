import Image from "next/image";
import Link from "next/link";
import { Plus } from "lucide-react";
import { formatPrice } from "@/lib/catalog/price";
import type { Product } from "@/types/catalog";

function AnnouncementBar({ fromPrice }: { fromPrice?: number }) {
  const items = ["Kits de festa para você retirar, montar e devolver", ...(fromPrice ? [`A partir de ${formatPrice(fromPrice)}`] : []), "Reserve pagando só 50% de sinal", "Locação em Jacareí - SP"];
  const row = (copy: string) => items.flatMap(item => [<span key={`${copy}-${item}`}>{item}</span>, <i key={`${copy}-${item}-dot`} />]);
  return <a className="announce" href="#decoracoes" aria-label={`${items.join(". ")}. Ver kits e preços`}><span className="announce-track" aria-hidden="true">{row("a")}{row("b")}</span></a>;
}

// Cartão de destaque no estilo da referência: rótulo pequeno, nome do kit em
// letras condensadas grandes por cima da arte e pílula escura com preço e "+".
export function Hero({ product, fromPrice }: { product?: Product; fromPrice?: number }) {
  return <section id="inicio" className="hero spot container" aria-labelledby="hero-title">
    {/* Primeira tela: recado e preço numa barra de anúncio animada, que leva aos kits. */}
    <h1 id="hero-title" className="sr-only">Decoração de festa em Jacareí: kits pegue e monte para alugar. Você retira, monta e devolve.</h1>
    <AnnouncementBar fromPrice={fromPrice} />
    <div className="spot-card">
      {/* A arte já traz "Pegue e Monte · Kit Luxo". */}
      <div className="spot-photo"><Image src="/images/destaque-pegue-e-monte.webp" alt="Pegue e Monte Kit Luxo: painel redondo de nuvens e arco-íris, mesa com boleiras e arranjos de balões em tons pastel" fill priority sizes="(max-width: 767px) 92vw, 720px" /></div>
      {product && <Link className="spot-buy" href={`/decoracoes/${product.slug}`} transitionTypes={["nav-forward"]} aria-label={`${product.name}, ${formatPrice(product.price)}`}>
        <span className="spot-pill glass-dark"><span>{product.name}</span><strong>{formatPrice(product.price)}</strong></span><span className="spot-plus glass-dark" aria-hidden="true"><Plus size={22} /></span>
      </Link>}
    </div>
  </section>;
}
