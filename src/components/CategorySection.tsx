import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { categories } from "@/data/categories";
import type { Category } from "@/types/catalog";

export function CategoryCard({ category }: { category: Category }) {
  return <a href={`#decoracoes?categoria=${category.slug}`} className={`category-card category-${category.slug}`} aria-label={`Ver decorações ${category.name}`}>
    <Image src={category.image} alt={`Decoração para festa ${category.name}`} fill sizes="(max-width: 767px) 55vw, 20vw" />
    <div className="category-label"><span>{category.name}</span><span className="circle-arrow"><ArrowRight size={19} /></span></div>
  </a>;
}

export function CategorySection() {
  return <section id="categorias" className="container categories-section" aria-label="Decorações por categoria">
    <div className="section-mini-heading"><span>Para todos os seus momentos</span><span className="swipe-hint">Deslize para descobrir <ArrowRight size={15} /></span></div>
    <div className="category-track">{categories.filter(category => category.isActive).map(category => <CategoryCard key={category.id} category={category} />)}</div>
  </section>;
}
