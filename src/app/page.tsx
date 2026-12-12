import { connection } from "next/server";
import { Header } from "@/components/Header";
import { FloatingContacts } from "@/components/FloatingContacts";
import { Hero } from "@/components/Hero";
import { FeaturedProducts } from "@/components/FeaturedProducts";
import { HowItWorks } from "@/components/HowItWorks";
import { AboutSection } from "@/components/AboutSection";
import { FinalCTA } from "@/components/FinalCTA";
import { Footer } from "@/components/Footer";
import { SectionMotion } from "@/components/SectionMotion";
import { getCatalog, getCatalogComponents, getTestimonials } from "@/lib/catalog/data";
import { RentalRules } from "@/components/RentalInfo";
import { AvailabilityCTA } from "@/components/AvailabilityCTA";
import { PaymentNote } from "@/components/PaymentNote";
import { CustomerStories } from "@/components/CustomerStories";
import { FAQ } from "@/components/FAQ";
import { businessJsonLd, jsonLd, websiteJsonLd } from "@/lib/seo/site";

// Vitrine pronta em cache (ISR): abre na hora; o admin invalida ao salvar e,
// por garantia, ela se renova a cada 5 minutos.
export const revalidate = 300;
export default async function Home() {
  const catalog = await getCatalog();
  // Falha do banco: não guarda a página de erro no cache (mantém a última boa).
  if (catalog.error) await connection();
  const live = catalog.products.filter(p => p.isActive);
  const [components, stories] = await Promise.all([catalog.error ? {} : getCatalogComponents(live), getTestimonials()]);
  // Destaque: o kit mais completo com foto (Kit Luxo), senão o primeiro com foto.
  // "A partir de": só os kits, sem os adicionais.
  const kits = live.filter(p => !catalog.categories.find(c => c.id === p.categoryId)?.slug.includes("adiciona"));
  const spotlight = live.find(p => p.slug === "kit-luxo" && p.photos.length) ?? live.find(p => p.isFeatured && p.photos.length);
  return <><script type="application/ld+json" dangerouslySetInnerHTML={jsonLd([businessJsonLd(live), websiteJsonLd()])} /><Header products={catalog.products} /><main id="conteudo"><Hero product={spotlight} fromPrice={kits.length ? Math.min(...kits.map(p => p.price)) : undefined} /><FeaturedProducts categories={catalog.categories} products={catalog.products} components={components} unavailable={catalog.error} /><AvailabilityCTA /><HowItWorks /><PaymentNote /><CustomerStories stories={stories} /><RentalRules /><FAQ fromPrice={kits.length ? Math.min(...kits.map(p => p.price)) : undefined} /><AboutSection /><FinalCTA /></main><Footer /><SectionMotion /><FloatingContacts /></>;
}
