"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { categories } from "@/data/categories";
import { products, formatPrice } from "@/data/products";
import type { Product } from "@/types/catalog";
import { Dialog } from "./Dialog";

export function ProductCard({ product }: { product: Product }) {
  const [open, setOpen] = useState(false);
  return <article className="product-card" id={`produto-${product.id}`}>
    <button className="product-photo" onClick={() => setOpen(true)} aria-label={`Ver detalhes de ${product.name}`}><Image src={product.images[0]} alt={`Decoração ${product.name} com painel, balões e mesas para doces`} fill sizes="(max-width: 767px) 75vw, (max-width: 1023px) 45vw, 25vw" /></button>
    <div className="product-copy"><h3>{product.name}</h3><p className="product-price">{formatPrice(product.price)}</p><p className="product-description">{product.description}</p><button className="button-outline" onClick={() => setOpen(true)}>Ver kit <ArrowRight size={17} /></button></div>
    <Dialog open={open} onClose={() => setOpen(false)} title={product.name}>
      <div className="detail-photo"><Image src={product.images[0]} alt={product.name} fill sizes="500px" /></div>
      <p className="product-price">{formatPrice(product.price)}</p><p>{product.description}</p>
      <p className="field-note">Imagem e preço ilustrativos. A reserva e a disponibilidade serão confirmadas futuramente.</p>
      <a href="#inicio" className="button-primary" onClick={() => setOpen(false)}>Escolher a data da festa <ArrowRight size={18} /></a>
    </Dialog>
  </article>;
}

export function FeaturedProducts() {
  const [category, setCategory] = useState("");
  const [displayedCategory, setDisplayedCategory] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const catalog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (category === displayedCategory) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animation = reduced ? undefined : catalog.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" });
    const timer = setTimeout(() => { animation?.cancel(); setDisplayedCategory(category); }, reduced ? 0 : 150);
    return () => { clearTimeout(timer); animation?.cancel(); };
  }, [category, displayedCategory]);
  useEffect(() => {
    const readHash = () => {
      if (window.location.hash.startsWith("#decoracoes?")) {
        const slug = new URLSearchParams(window.location.hash.split("?")[1]).get("categoria") ?? "";
        setCategory(categories.find(item => item.slug === slug)?.id ?? "");
        setShowFilters(true);
        document.getElementById("decoracoes")?.scrollIntoView({ behavior: "auto" });
      }
    };
    readHash(); window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, []);
  const shown = products.filter(product => product.isActive && (!displayedCategory || product.categoryId === displayedCategory));
  const move = (direction: number) => track.current?.scrollBy({ left: direction * track.current.clientWidth * 0.8, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return <section className="featured-section container" id="decoracoes" aria-labelledby="featured-title">
    <div className="section-heading"><div><p className="eyebrow">Em destaque</p><h2 id="featured-title">Decorações em destaque</h2></div><button className="button-outline all-products" aria-expanded={showFilters} onClick={() => { setShowFilters(!showFilters); setCategory(""); }}>Ver todas as decorações <ArrowRight size={18} /></button></div>
    <div className="category-filters" hidden={!showFilters} inert={!showFilters} aria-label="Filtrar decorações">{[{ id: "", name: "Todas" }, ...categories].map(item => <button key={item.id} aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>{item.name}</button>)}</div>
    <div key={displayedCategory} ref={catalog} className="catalog-state" aria-busy={category !== displayedCategory}>{shown.length ? <div className="product-track" ref={track}>{shown.map(product => <ProductCard key={product.id} product={product} />)}</div> : <div className="empty-products"><h3>Mais motivos para comemorar vêm aí.</h3><p>Estamos preparando decorações para esse momento.</p><button className="button-outline" onClick={() => setCategory("")}>Explorar os kits em destaque <ArrowRight size={18} /></button></div>}</div>
    <div className="carousel-controls"><span>Uma decoração para cada história.</span><div><button className="icon-button" aria-label="Decorações anteriores" onClick={() => move(-1)}><ArrowLeft size={20} /></button><button className="icon-button" aria-label="Próximas decorações" onClick={() => move(1)}><ArrowRight size={20} /></button></div></div>
  </section>;
}
