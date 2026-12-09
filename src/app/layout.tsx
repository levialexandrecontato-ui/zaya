import type { Metadata } from "next";
import { KeyboardFocus } from "@/components/KeyboardFocus";
import { ViewTransition } from "react";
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
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body><KeyboardFocus /><BackgroundPattern /><a className="skip-link" href="#conteudo">Pular para o conteúdo</a><PartyDateProvider><CartProvider><ViewTransition default="page">{children}</ViewTransition></CartProvider></PartyDateProvider></body></html>;
}
