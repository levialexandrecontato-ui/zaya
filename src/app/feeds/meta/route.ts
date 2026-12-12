import { getCatalog } from "@/lib/catalog/data";
import { metaFeedXml } from "@/lib/catalog/meta-feed";

// Endereço para o Gerenciador de Comércio da Meta buscar o catálogo sozinho
// (feed programado): https://zayafest.com.br/feeds/meta. Atualiza a cada hora.
export const revalidate = 3600;
export async function GET() {
  const catalog = await getCatalog();
  if (catalog.error) return new Response("Catálogo indisponível", { status: 503, headers: { "Cache-Control": "no-store" } });
  return new Response(metaFeedXml(catalog.categories, catalog.products), { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=3600" } });
}
