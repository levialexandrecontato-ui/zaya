import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { CategorySection } from "@/components/CategorySection";
import { FeaturedProducts } from "@/components/FeaturedProducts";
import { HowItWorks } from "@/components/HowItWorks";
import { AboutSection } from "@/components/AboutSection";
import { FinalCTA } from "@/components/FinalCTA";
import { Footer } from "@/components/Footer";
import { SectionMotion } from "@/components/SectionMotion";
import { PartyDateProvider } from "@/components/PartyDateProvider";
import { AvailabilityCTA } from "@/components/AvailabilityCTA";
import { PaymentNote } from "@/components/PaymentNote";
import { CustomerStories } from "@/components/CustomerStories";

export default function Home() {
  return <PartyDateProvider><Header /><main id="conteudo"><Hero /><CategorySection /><FeaturedProducts /><AvailabilityCTA /><HowItWorks /><PaymentNote /><CustomerStories stories={[]} /><AboutSection /><FinalCTA /></main><Footer /><SectionMotion /></PartyDateProvider>;
}
