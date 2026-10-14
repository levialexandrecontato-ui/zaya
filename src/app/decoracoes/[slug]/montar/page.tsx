import { notFound, redirect } from "next/navigation";
import { getCatalog } from "@/lib/catalog/data";
export const dynamic = "force-dynamic";
// Keep historical links useful without exposing a composition editor.
export default async function MountDecoration({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const catalog = await getCatalog();
  if (!catalog.products.some(product => product.slug === slug)) notFound();
  redirect(`/decoracoes/${slug}`);
}
