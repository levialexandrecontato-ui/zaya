import type { MetadataRoute } from "next";
import { getCatalog } from "@/lib/catalog/data";
import { SITE_URL, kitPhoto } from "@/lib/seo/site";

// Mapa do site para o Google: vitrine, cada kit ativo (com foto) e as políticas.
export const revalidate = 3600;
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const catalog = await getCatalog();
  const now = new Date();
  const kits = catalog.error ? [] : catalog.products.filter(p => p.isActive).map(p => ({ url: `${SITE_URL}/decoracoes/${p.slug}`, lastModified: now, changeFrequency: "weekly" as const, priority: 0.8, ...(p.photos.length ? { images: [kitPhoto(p)] } : {}) }));
  return [
    { url: SITE_URL, lastModified: now, changeFrequency: "daily", priority: 1 },
    ...kits,
    ...["/termos", "/cancelamento-e-reembolso", "/privacidade"].map(path => ({ url: `${SITE_URL}${path}`, changeFrequency: "yearly" as const, priority: 0.2 })),
  ];
}
