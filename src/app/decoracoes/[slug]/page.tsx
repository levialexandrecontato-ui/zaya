import { connection } from "next/server";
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
export default async function Decoration({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;const catalog = await getCatalog();
  if (catalog.error) await connection();
  if (catalog.error) return <><Header/><main id="conteudo" className="container rental-page"><h1>Não foi possível carregar a decoração.</h1><p>Tente novamente em instantes.</p><Link href="/">Voltar ao início</Link></main><Footer/></>;
  const product = catalog.products.find(p => p.slug===slug);if (!product) notFound();
  const { data } = await publicSupabase().rpc("catalog_components",{ p_product: product.id });
  const components = Array.isArray(data) ? data.flatMap(item => item && typeof item==="object" && !Array.isArray(item) && typeof item.name==="string" ? [{name:item.name,quantity:typeof item.quantity==="number"?item.quantity:1}] : []) : [];
  return <><main id="conteudo" className="rental-page"><FloatingContacts shopee={false} /><ProductRental product={product} category={catalog.categories.find(c => c.id===product.categoryId)?.name || "Decorações"} components={components} isAddon={!!catalog.categories.find(c => c.id===product.categoryId)?.slug.includes("adiciona")}/></main><Footer/></>;
}
