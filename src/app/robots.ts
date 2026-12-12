import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo/site";

// Buscadores podem ler a vitrine e os kits; áreas de conta, pagamento e admin ficam de fora.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/checkout", "/carrinho", "/minha-conta", "/reserva/", "/pagar/"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
