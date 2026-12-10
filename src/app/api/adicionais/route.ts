import { getCatalog } from "@/lib/catalog/data";

// Itens da categoria "Adicionais", sugeridos no carrinho.
export const revalidate = 300;
export async function GET() {
  const catalog = await getCatalog();
  const category = catalog.categories.find(c => c.slug === "adicionais" && c.isActive);
  const items = category ? catalog.products.filter(p => p.categoryId === category.id).map(p => ({ id: p.id, name: p.name, slug: p.slug, price: p.price, image: p.photos[0]?.src ?? null, description: p.description.slice(0, 140) })) : [];
  return Response.json({ items }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" } });
}
