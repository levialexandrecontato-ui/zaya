"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { formatPrice } from "@/lib/catalog/price";
import type { Product, Category } from "@/types/catalog";
export function ProductCard({ product }: { product: Product }) {
  return <article className="product-card" data-category-id={product.categoryId} id={`produto-${product.id}`}><Link className="product-photo" href={`/decoracoes/${product.slug}`} aria-label={`Ver detalhes de ${product.name}`}>{product.photos[0] ? <Image src={product.photos[0].src} alt={product.photos[0].altText} fill sizes="(max-width: 767px) 75vw, (max-width: 1023px) 45vw, 25vw"/> : <span className="photo-placeholder">Fotografia em breve</span>}</Link>
    <div className="product-copy"><h3>{product.name}</h3><p className="product-price">{formatPrice(product.price)}</p><p className="product-description">{product.description}</p><Link className="button-outline" href={`/decoracoes/${product.slug}`}>Ver kit <ArrowRight size={17}/></Link></div></article>;
}
export function FeaturedProducts({ categories,products,unavailable=false }: { categories: Category[];products: Product[];unavailable?: boolean }) {
  const [category,setCategory] = useState("");const [displayedCategory,setDisplayedCategory] = useState("");const [showFilters,setShowFilters] = useState(false);
  const track = useRef<HTMLDivElement>(null);const catalog = useRef<HTMLDivElement>(null);
  useEffect(() => { if (category===displayedCategory) return;const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animation = reduced ? undefined : catalog.current?.animate([{ opacity: 1 },{ opacity: 0 }],{ duration: 150,fill: "forwards" });const timer = setTimeout(() => { animation?.cancel();setDisplayedCategory(category); },reduced ? 0 : 150);return () => { clearTimeout(timer);animation?.cancel(); };
  },[category,displayedCategory]);
  useEffect(() => { const readHash = () => { if (window.location.hash.startsWith("#decoracoes?")) { const slug = new URLSearchParams(window.location.hash.split("?")[1]).get("categoria") ?? "";setCategory(categories.find(i => i.slug===slug)?.id ?? "");setShowFilters(true);document.getElementById("decoracoes")?.scrollIntoView({ behavior: "auto" }); } };readHash();window.addEventListener("hashchange",readHash);return () => window.removeEventListener("hashchange",readHash); },[categories]);
  const shown = products.filter(p => p.isActive && (!displayedCategory || p.categoryId===displayedCategory) && (showFilters || p.isFeatured));
  const move = (direction: number) => track.current?.scrollBy({ left: direction*track.current.clientWidth*.8,behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return <section className="featured-section container" id="decoracoes" aria-labelledby="featured-title"><div className="section-heading"><div><p className="eyebrow">Em destaque</p><h2 id="featured-title">Decorações em destaque</h2></div><button className="button-outline all-products" aria-expanded={showFilters} onClick={() => { setShowFilters(!showFilters);setCategory(""); }}>Ver todas as decorações <ArrowRight size={18}/></button></div>
    <div className="category-filters" hidden={!showFilters} inert={!showFilters} aria-label="Filtrar decorações">{[{ id: "",name: "Todas" },...categories].map(item => <button key={item.id} aria-pressed={category===item.id} onClick={() => setCategory(item.id)}>{item.name}</button>)}</div>
    <div key={displayedCategory} ref={catalog} className="catalog-state" aria-busy={category!==displayedCategory}>{shown.length ? <div className="product-track" ref={track}>{shown.map(p => <ProductCard key={p.id} product={p}/>)}</div> : <div className="empty-products"><h3>{unavailable ? "O catálogo está temporariamente indisponível." : "Mais motivos para comemorar vêm aí."}</h3><p>{unavailable ? "Tente novamente em alguns instantes." : "Estamos preparando decorações para esse momento."}</p><button className="button-outline" onClick={() => { setCategory("");setShowFilters(true); }}>Explorar todas as decorações <ArrowRight size={18}/></button></div>}</div>
    <div className="carousel-controls"><span>Uma decoração para cada história.</span><div><button className="icon-button" aria-label="Decorações anteriores" onClick={() => move(-1)}><ArrowLeft size={20}/></button><button className="icon-button" aria-label="Próximas decorações" onClick={() => move(1)}><ArrowRight size={20}/></button></div></div></section>;
}
