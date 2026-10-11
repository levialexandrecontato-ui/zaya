import Image from "next/image";
import { ArrowRight } from "lucide-react";
import type { Category } from "@/types/catalog";

export function CategoryCard({ category }: { category: Category }) {
  return <a href={`#decoracoes?categoria=${category.slug}`} data-category-id={category.id} className={`category-card category-${category.slug}`} aria-label={`Ver decorações ${category.name}`}>
    {category.image ? <Image src={category.image} alt={`Decoração para festa ${category.name}`} fill sizes="(max-width: 767px) 55vw, 20vw" unoptimized={category.image.startsWith("/")} /> : <span className="photo-placeholder">{category.name}</span>}
    <div className="category-label"><span>{category.name}</span><span className="circle-arrow"><ArrowRight size={19} /></span></div>
  </a>;
}

export function CategorySection({ categories }: { categories: Category[] }) {
  return <section id="categorias" className="container categories-section" aria-label="Decorações por categoria">
    <div className="section-mini-heading"><h2>Encontre seu estilo</h2><p>Escolha uma categoria para começar.</p></div>
    <div className="category-track">{categories.filter(category => category.isActive).map(category => <CategoryCard key={category.id} category={category} />)}</div>
  </section>;
}
