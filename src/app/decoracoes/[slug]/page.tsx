import { notFound } from "next/navigation";
import Link from "next/link";
import { getCatalog, publicSupabase } from "@/lib/catalog/data";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { ProductRental } from "@/components/ProductRental";
import { getBuilderOptions } from "@/lib/builder/data";
export const dynamic = "force-dynamic";
export default async function Decoration({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;const catalog = await getCatalog();
  if (catalog.error) return <><Header/><main id="conteudo" className="container rental-page"><h1>Não foi possível carregar a decoração.</h1><p>Tente novamente em instantes.</p><Link href="/">Voltar ao início</Link></main><Footer/></>;
  const product = catalog.products.find(p => p.slug===slug);if (!product) notFound();
  const { data } = await publicSupabase().rpc("catalog_components",{ p_product: product.id });
  const components = Array.isArray(data) ? data.flatMap(item => item && typeof item==="object" && !Array.isArray(item) && typeof item.name==="string" ? [item.name] : []) : [];
  const builder = await getBuilderOptions(product.id);
  return <><Header products={catalog.products}/><main id="conteudo" className="container rental-page"><Link className="rental-back" href="/#decoracoes">Voltar às decorações</Link><ProductRental product={product} category={catalog.categories.find(c => c.id===product.categoryId)?.name || "Decorações"} components={components} hasBuilder={builder.length>0}/></main><Footer/></>;
}
