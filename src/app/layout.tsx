import type { Metadata } from "next";
import { KeyboardFocus } from "@/components/KeyboardFocus";
import "./globals.css";
import { PartyDateProvider } from "@/components/PartyDateProvider";
import { CartProvider } from "@/components/CartProvider";
import { BackgroundPattern } from "@/components/BackgroundPattern";

const title = "Zaya Fest | Decoração de Festas em Jacareí";
const description = "Kits de decoração para festas e momentos especiais em Jacareí - SP.";

export const metadata: Metadata = {
  title, description,
  openGraph: { title, description, locale: "pt_BR", type: "website", siteName: "Zaya Fest" },
  icons: { icon: "/icon.svg" },
  // Verificação do domínio no Gerenciador de Negócios da Meta (Instagram Shopping).
  // Um código por domínio: zayafest.com.br e www.zayafest.com.br.
  verification: { other: { "facebook-domain-verification": ["yptxb2ve2xjd30o96s49hiq1ovnjux", "an5lcjaof03gvm5av5boq5wv0fjtu4"] } },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body><KeyboardFocus /><BackgroundPattern /><a className="skip-link" href="#conteudo">Pular para o conteúdo</a><PartyDateProvider><CartProvider>{children}</CartProvider></PartyDateProvider></body></html>;
}
