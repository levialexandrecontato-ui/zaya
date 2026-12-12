import type { Category, Product } from "@/types/catalog";

// Catálogo para a Meta (Instagram Shopping / Facebook). Os itens aparecem com
// preço, mas título e descrição deixam claro que é LOCAÇÃO: quem toca no produto
// vai para o site, onde a reserva é feita.
// O domínio principal na Vercel é o www (zayafest.com.br redireciona para ele):
// links diretos evitam redirecionamento no catálogo e no checkout da Meta.
export const SITE = "https://www.zayafest.com.br";
const escape = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const tag = (name: string, value: string) => `<g:${name}>${escape(value)}</g:${name}>`;

export function metaFeedItems(categories: Category[], products: Product[]) {
  return products.filter(p => p.isActive && p.price > 0 && p.photos.length).map(p => {
    const category = categories.find(c => c.id === p.categoryId);
    const addon = !!category?.slug.includes("adiciona");
    const title = `${p.name} - Locação${addon ? " (adicional)" : " de decoração"}`.slice(0, 150);
    const description = [
      `Locação de decoração para festa em Jacareí - SP${addon ? ", adicional para reservar junto com um kit" : ""}.`,
      p.description.trim(),
      "Montamos no tema que você escolher. Você retira no dia da festa e devolve no dia seguinte.",
      "Reserve a data no site pagando 50% de sinal.",
    ].filter(Boolean).join(" ").slice(0, 5000);
    const [, ...more] = [...p.photos].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder);
    // Fotos em JPEG servidas pelo próprio site (rota /feeds/meta/foto).
    const jpg = (n: number) => `${SITE}/feeds/meta/foto/${p.id}-${n}.jpg`;
    return { id: p.id, title, description, link: `${SITE}/decoracoes/${p.slug}?utm_source=instagram&utm_medium=shopping`, image: jpg(0), more: more.slice(0, 10).map((_, i) => jpg(i + 1)), price: `${p.price.toFixed(2)} BRL`, type: `Locação > Decoração de festa > ${category?.name.replace("Mini festas na mesa", "Kits") ?? "Decoração"}` };
  });
}

export function metaFeedXml(categories: Category[], products: Product[]) {
  const items = metaFeedItems(categories, products).map(item => ["<item>",
    tag("id", item.id), tag("title", item.title), tag("description", item.description),
    tag("availability", "in stock"), tag("condition", "used"), tag("price", item.price),
    tag("link", item.link), tag("image_link", item.image), ...item.more.map(src => tag("additional_image_link", src)),
    tag("brand", "Zaya Fest"), tag("product_type", item.type), tag("custom_label_0", "locacao"),
  "</item>"].join("")).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>Zaya Fest - Locação de decoração</title><link>${SITE}</link><description>Kits de decoração para locação em Jacareí - SP</description>\n${items}\n</channel></rss>\n`;
}
