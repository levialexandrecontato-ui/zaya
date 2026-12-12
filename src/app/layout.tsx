import type { Metadata } from "next";
import { KeyboardFocus } from "@/components/KeyboardFocus";
import "./globals.css";
import { PartyDateProvider } from "@/components/PartyDateProvider";
import { CartProvider } from "@/components/CartProvider";
import { BackgroundPattern } from "@/components/BackgroundPattern";

import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, KEYWORDS, OG_IMAGE, SITE_NAME, SITE_URL } from "@/lib/seo/site";

// SEO e compartilhamento (Google, WhatsApp, Instagram, Facebook). Cada página
// ajusta título e descrição; o resto vem daqui.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${DEFAULT_TITLE} | ${SITE_NAME}`, template: `%s | ${SITE_NAME}` },
  description: DEFAULT_DESCRIPTION, keywords: KEYWORDS, applicationName: SITE_NAME, category: "Decoração de festas",
  alternates: { canonical: "/" },
  openGraph: { title: `${DEFAULT_TITLE} | ${SITE_NAME}`, description: DEFAULT_DESCRIPTION, url: "/", locale: "pt_BR", type: "website", siteName: SITE_NAME, images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: `${DEFAULT_TITLE} | ${SITE_NAME}`, description: DEFAULT_DESCRIPTION, images: [OG_IMAGE.url] },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  formatDetection: { telephone: false },
  icons: { icon: "/icon.svg", apple: "/images/logo.png" },
  // Verificação do domínio no Gerenciador de Negócios da Meta (Instagram Shopping).
  // Um código por domínio: zayafest.com.br e www.zayafest.com.br.
  verification: { other: { "facebook-domain-verification": ["yptxb2ve2xjd30o96s49hiq1ovnjux", "an5lcjaof03gvm5av5boq5wv0fjtu4"] } },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body><KeyboardFocus /><BackgroundPattern /><a className="skip-link" href="#conteudo">Pular para o conteúdo</a><PartyDateProvider><CartProvider>{children}</CartProvider></PartyDateProvider></body></html>;
}
