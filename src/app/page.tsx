import { Header } from "@/components/Header";
import { FloatingContacts } from "@/components/FloatingContacts";
import { Hero } from "@/components/Hero";
import { FeaturedProducts } from "@/components/FeaturedProducts";
import { HowItWorks } from "@/components/HowItWorks";
import { AboutSection } from "@/components/AboutSection";
import { FinalCTA } from "@/components/FinalCTA";
import { Footer } from "@/components/Footer";
import { SectionMotion } from "@/components/SectionMotion";
import { getCatalog, getCatalogComponents } from "@/lib/catalog/data";
import { AvailabilityCTA } from "@/components/AvailabilityCTA";
import { PaymentNote } from "@/components/PaymentNote";
import { CustomerStories } from "@/components/CustomerStories";

export const dynamic = "force-dynamic";
export default async function Home() {
  const catalog = await getCatalog();
  const live = catalog.products.filter(p => p.isActive);
  const components = catalog.error ? {} : await getCatalogComponents(live);
  // Destaque: o kit mais completo com foto (Kit Luxo), senão o primeiro com foto.
  const spotlight = live.find(p => p.slug === "kit-luxo" && p.photos.length) ?? live.find(p => p.isFeatured && p.photos.length);
  return <><Header products={catalog.products} /><main id="conteudo"><Hero product={spotlight} /><FeaturedProducts categories={catalog.categories} products={catalog.products} components={components} unavailable={catalog.error} /><AvailabilityCTA /><HowItWorks /><PaymentNote /><CustomerStories stories={[]} /><AboutSection /><FinalCTA /></main><Footer /><SectionMotion /><FloatingContacts /></>;
}
