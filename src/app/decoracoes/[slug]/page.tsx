import type { Metadata } from "next";
import { connection } from "next/server";
import { kitPhoto, productJsonLd, jsonLd } from "@/lib/seo/site";
import { formatPrice } from "@/lib/catalog/price";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getCatalog, publicSupabase } from "@/lib/catalog/data";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { FloatingContacts } from "@/components/FloatingContacts";
import { ProductRental } from "@/components/ProductRental";
export const revalidate = 300;
// Páginas dos kits geradas antes (abrem na hora); kits novos são gerados no primeiro acesso.
export async function generateStaticParams() {
  const catalog = await getCatalog();
  return catalog.error ? [] : catalog.products.map(product => ({ slug: product.slug }));
}
// Título e descrição de cada kit para o Google e a foto do kit no compartilhamento.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params; const catalog = await getCatalog();
  const product = catalog.products.find(p => p.slug === slug);
  if (!product) return { title: "Decoração não encontrada", robots: { index: false, follow: true } };
  const addon = !!catalog.categories.find(c => c.id === product.categoryId)?.slug.includes("adiciona");
  const title = addon ? `${product.name}: adicional para decoração de festa em Jacareí` : `${product.name}: decoração de festa pegue e monte em Jacareí`;
  const description = `${product.name} por ${formatPrice(product.price)}. ${product.description} Aluguel no tema que você escolher, retirada em Jacareí - SP. Reserve online com 50% de sinal.`.replace(/\s+/g, " ").slice(0, 300);
  const images = product.photos.length ? [{ url: kitPhoto(product), width: 1200, height: 1200, alt: `${product.name} - decoração de festa da Zaya Fest` }] : undefined;
  return { title, description, alternates: { canonical: `/decoracoes/${product.slug}` }, openGraph: { title: `${title} | Zaya Fest`, description, url: `/decoracoes/${product.slug}`, type: "website", ...(images ? { images } : {}) }, twitter: { card: images ? "summary_large_image" : "summary", title: `${title} | Zaya Fest`, description, ...(images ? { images: images.map(i => i.url) } : {}) } };
}
export default async function Decoration({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;const catalog = await getCatalog();
  if (catalog.error) await connection();
  if (catalog.error) return <><Header/><main id="conteudo" className="container rental-page"><h1>Não foi possível carregar a decoração.</h1><p>Tente novamente em instantes.</p><Link href="/">Voltar ao início</Link></main><Footer/></>;
  const product = catalog.products.find(p => p.slug===slug);if (!product) notFound();
  const { data } = await publicSupabase().rpc("catalog_components",{ p_product: product.id });
  const components = Array.isArray(data) ? data.flatMap(item => item && typeof item==="object" && !Array.isArray(item) && typeof item.name==="string" ? [{name:item.name,quantity:typeof item.quantity==="number"?item.quantity:1}] : []) : [];
  const category = catalog.categories.find(c => c.id===product.categoryId);
  return <><script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(productJsonLd(product, category))} /><main id="conteudo" className="rental-page"><FloatingContacts shopee={false} /><ProductRental product={product} category={catalog.categories.find(c => c.id===product.categoryId)?.name || "Decorações"} components={components} isAddon={!!catalog.categories.find(c => c.id===product.categoryId)?.slug.includes("adiciona")}/></main><Footer/></>;
}
