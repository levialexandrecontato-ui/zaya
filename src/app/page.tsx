import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { CategorySection } from "@/components/CategorySection";
import { FeaturedProducts } from "@/components/FeaturedProducts";
import { HowItWorks } from "@/components/HowItWorks";
import { AboutSection } from "@/components/AboutSection";
import { FinalCTA } from "@/components/FinalCTA";
import { Footer } from "@/components/Footer";
import { SectionMotion } from "@/components/SectionMotion";
import { getCatalog } from "@/lib/catalog/data";
import { AvailabilityCTA } from "@/components/AvailabilityCTA";
import { PaymentNote } from "@/components/PaymentNote";
import { CustomerStories } from "@/components/CustomerStories";

export const dynamic = "force-dynamic";
export default async function Home() {
  const catalog = await getCatalog();
  return <><Header products={catalog.products} /><main id="conteudo"><Hero /><CategorySection categories={catalog.categories} /><FeaturedProducts categories={catalog.categories} products={catalog.products} unavailable={catalog.error} /><AvailabilityCTA /><HowItWorks /><PaymentNote /><CustomerStories stories={[]} /><AboutSection /><FinalCTA /></main><Footer /><SectionMotion /></>;
}
