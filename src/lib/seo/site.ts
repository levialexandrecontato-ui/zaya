import { CNPJ, INSTAGRAM_URL, SUPPORT_EMAIL } from "@/lib/contact";
import type { Category, Product } from "@/types/catalog";

// Endereço principal do site (zayafest.com.br redireciona para o www).
export const SITE_URL = "https://www.zayafest.com.br";
export const SITE_NAME = "Zaya Fest";
export const DEFAULT_TITLE = "Decoração de festa em Jacareí: kits pegue e monte para alugar";
export const DEFAULT_DESCRIPTION = "Aluguel de decoração de festa em Jacareí - SP: kits pegue e monte para aniversário infantil, mêsversário, 15 anos, chá revelação e festas adultas, no tema que você escolher. Reserve online com 50% de sinal.";
// O Google ignora a meta keywords, mas outros buscadores ainda leem.
export const KEYWORDS = ["decoração de festa Jacareí", "aluguel de decoração", "locação de decoração de festa", "pegue e monte Jacareí", "kit pegue e monte", "decoração de aniversário", "decoração infantil", "decoração de mêsversário", "mesversário", "decoração de festa pequena", "mini festa na mesa", "decoração 15 anos", "chá revelação decoração", "arco de balões", "decoração Vale do Paraíba", "festa em casa"];
export const OG_IMAGE = { url: "/og/zaya-fest.jpg", width: 1200, height: 630, alt: "Zaya Fest: kits de decoração pegue e monte para festas em Jacareí" };

const absolute = (path: string) => path.startsWith("http") ? path : `${SITE_URL}${path}`;
export const kitPhoto = (product: Product) => `${SITE_URL}/feeds/meta/foto/${product.id}-0.jpg`;

// Empresa local (Google: perfil de empresa e resultados com mapa).
export function businessJsonLd(products: Product[] = []) {
  const prices = products.filter(p => p.isActive && p.price > 0).map(p => p.price);
  return {
    "@context": "https://schema.org", "@type": "LocalBusiness", "@id": `${SITE_URL}/#empresa`,
    name: SITE_NAME, url: SITE_URL, logo: absolute("/images/logo.png"), image: absolute(OG_IMAGE.url),
    description: DEFAULT_DESCRIPTION, telephone: "+55-12-99166-5911", email: SUPPORT_EMAIL, taxID: CNPJ,
    address: { "@type": "PostalAddress", addressLocality: "Jacareí", addressRegion: "SP", addressCountry: "BR" },
    areaServed: [{ "@type": "City", name: "Jacareí" }, { "@type": "AdministrativeArea", name: "Vale do Paraíba" }],
    sameAs: [INSTAGRAM_URL], currenciesAccepted: "BRL", paymentAccepted: "Pix, cartão de crédito",
    ...(prices.length ? { priceRange: `R$ ${Math.min(...prices)} a R$ ${Math.max(...prices)}` } : {}),
  };
}
export const websiteJsonLd = () => ({ "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#site`, name: SITE_NAME, url: SITE_URL, inLanguage: "pt-BR", publisher: { "@id": `${SITE_URL}/#empresa` } });

// Kit como produto alugado (Offer com businessFunction LeaseOut = locação).
export function productJsonLd(product: Product, category?: Category) {
  const url = `${SITE_URL}/decoracoes/${product.slug}`;
  return [{
    "@context": "https://schema.org", "@type": "Product", name: `${product.name} - locação de decoração`, description: product.description, url,
    image: product.photos.length ? [kitPhoto(product)] : undefined, brand: { "@type": "Brand", name: SITE_NAME }, category: category?.name,
    offers: { "@type": "Offer", url, priceCurrency: "BRL", price: product.price.toFixed(2), availability: "https://schema.org/InStock", businessFunction: "http://purl.org/goodrelations/v1#LeaseOut", itemCondition: "https://schema.org/UsedCondition", seller: { "@id": `${SITE_URL}/#empresa` }, areaServed: "Jacareí - SP" },
  }, {
    "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Início", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Decorações", item: `${SITE_URL}/#decoracoes` },
      { "@type": "ListItem", position: 3, name: product.name, item: url },
    ],
  }];
}
export function faqJsonLd(items: { question: string; answer: string }[]) {
  return { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map(item => ({ "@type": "Question", name: item.question, acceptedAnswer: { "@type": "Answer", text: item.answer } })) };
}
// JSON dentro de <script>: escapa "<" para não fechar a tag.
export const jsonLd = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });
