"use client";
import { useEffect, useState, ViewTransition, type CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { PartyPopper } from "lucide-react";
import { formatPrice } from "@/lib/catalog/price";
import { itemCount, kitTags, type KitItem } from "@/lib/catalog/tags";
import { INSTAGRAM_URL } from "@/lib/contact";
import { useCart } from "./CartProvider";
import type { Product, Category } from "@/types/catalog";

// Cartão de foto cheia: selo no topo, pontos do carrossel, nome, preço em
// pílula, descrição, etiquetas e botão branco sobre vidro embaçado.
// Kit sem "Mesa para decoração" na lista: a mesa da foto é só apoio.
export const tableNotIncluded = (items: KitItem[]) => items.length > 0 && !items.some(item => /^mesa\b/i.test(item.name.trim()));
export const tableIncluded = (items: KitItem[]) => items.some(item => /^mesa\b/i.test(item.name.trim()));
export function ProductCard({ product, items = [], index = 0, total = 1, isAddon = false }: { product: Product; items?: KitItem[]; index?: number; total?: number; isAddon?: boolean }) {
  const { addItem } = useCart();
  const photo = product.photos[0];
  const count = itemCount(items);
  return <article className="product-card" data-category-id={product.categoryId} id={`produto-${product.id}`}>
    <Link className="product-photo" href={`/decoracoes/${product.slug}`} transitionTypes={["nav-forward"]} aria-label={`Ver detalhes de ${product.name}`}>
      {photo ? <ViewTransition name={`kit-${product.id}`} share="kit-photo" default="none"><Image src={photo.src} alt={photo.altText || `${product.name}: decoração de festa para alugar em Jacareí`} fill sizes="(max-width: 767px) 80vw, 360px" /></ViewTransition> : <span className="photo-placeholder" aria-hidden="true"><PartyPopper size={56} /></span>}
    </Link>
    {count > 1 && <span className="product-badge glass-dark">{count} itens</span>}
    {!isAddon && (tableIncluded(items) ? <span className="table-note table-yes">Mesa inclusa</span> : tableNotIncluded(items) && <span className="table-note">Mesa não inclusa</span>)}
    <div className="product-copy">
      {total > 1 && <span className="product-dots" aria-hidden="true">{Array.from({ length: Math.min(total, 7) }, (_, i) => <i key={i} data-active={i === Math.min(index, 6) || undefined} />)}</span>}
      <div className="product-title"><h3><Link href={`/decoracoes/${product.slug}`} transitionTypes={["nav-forward"]}>{product.name}</Link></h3><span className="product-price glass-dark">{formatPrice(product.price)}</span></div>
      <p className="product-description">{product.description}</p>
      {kitTags(items).length > 0 && <ul className="product-tags">{kitTags(items).map(tag => <li key={tag} className="glass-dark">{tag}</li>)}</ul>}
      <button type="button" className="product-add" onClick={() => addItem(product.id)}>Adicionar ao carrinho</button>
    </div>
  </article>;
}
export function FeaturedProducts({ categories, products, components = {}, unavailable = false }: { categories: Category[]; products: Product[]; components?: Record<string, KitItem[]>; unavailable?: boolean }) {
  const [category, setCategory] = useState("");
  const [animate, setAnimate] = useState(false);
  const choose = (id: string) => { setAnimate(true); setCategory(id); };
  useEffect(() => {
    const readHash = () => { if (window.location.hash.startsWith("#decoracoes?")) { const slug = new URLSearchParams(window.location.hash.split("?")[1]).get("categoria") ?? ""; setCategory(categories.find(i => i.slug === slug)?.id ?? ""); document.getElementById("decoracoes")?.scrollIntoView({ behavior: "auto" }); } };
    readHash(); window.addEventListener("hashchange", readHash); return () => window.removeEventListener("hashchange", readHash);
  }, [categories]);
  const live = products.filter(p => p.isActive);
  const withProducts = categories.filter(c => live.some(p => p.categoryId === c.id));
  const shown = live.filter(p => !category || p.categoryId === category);
  // Ícones 3D da Zaya (256 px, fundo transparente) para as categorias.
  const chipArt = (name: "todos" | "kits" | "adicionais" | "whatsapp" | "shopee" | "instagram") => <Image src={`/images/icones/${name}.webp`} alt="" width={34} height={34} />;
  const chipIcon = (slug: string) => slug.includes("adiciona") ? chipArt("adicionais") : chipArt("kits");
  return <section className="featured-section" id="decoracoes" aria-labelledby="featured-title">
    <div className="section-mini-heading container featured-heading"><h2 id="featured-title">Escolha seu kit</h2><p>Todos os kits são montados com o tema que você quiser: é só informar na reserva.</p></div>
    <div className="chips container" aria-label="Categorias e atendimento">
      <button type="button" className="chip" aria-pressed={!category} onClick={() => choose("")}><span className="chip-icon chip-art">{chipArt("todos")}</span>Todos</button>
      {withProducts.map(item => <button type="button" key={item.id} className="chip" aria-pressed={category === item.id} onClick={() => choose(item.id)}><span className="chip-icon chip-art">{chipIcon(item.slug)}</span>{item.name.replace("Mini festas na mesa", "Kits")}</button>)}
      <a className="chip" href={INSTAGRAM_URL} target="_blank" rel="noopener"><span className="chip-icon chip-brand">{chipArt("instagram")}</span>Instagram</a>
    </div>
    {shown.length ? <div className="product-track" key={category || "todos"} data-animate={animate || undefined}>{shown.map((p, i) => <div key={p.id} className="product-slide" style={{ "--i": i } as CSSProperties}><ProductCard product={p} items={components[p.id]} index={i} total={shown.length} isAddon={!!categories.find(c => c.id === p.categoryId)?.slug.includes("adiciona")} /></div>)}</div>
      : <div className="empty-products container"><h3>{unavailable ? "O catálogo está temporariamente indisponível." : "Mais motivos para comemorar vêm aí."}</h3><p>{unavailable ? "Tente novamente em alguns instantes." : "Estamos preparando novas decorações."}</p></div>}
  </section>;
}
