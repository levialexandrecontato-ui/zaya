import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { Footer } from "@/components/Footer";
import { CNPJ, SUPPORT_EMAIL, WHATSAPP_DISPLAY, whatsappLink } from "@/lib/contact";

// Moldura comum das páginas de políticas: logo, texto, contato e rodapé completo.
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return <><main id="conteudo" className="privacy container">
    <Link href="/" className="not-found-logo" aria-label="Zaya Fest — Início"><Logo /></Link>
    <h1>{title}</h1>
    <p className="legal-updated">Atualizada em {updated}</p>
    {children}
    <h2>Fale com a gente</h2>
    <p>Zaya Fest · CNPJ {CNPJ} · Jacareí - SP<br />WhatsApp {WHATSAPP_DISPLAY} · E-mail <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p>
    <a className="button-primary privacy-cta" href={whatsappLink(`Olá! Tenho uma dúvida sobre: ${title}.`)} target="_blank" rel="noopener">Falar no WhatsApp</a>
    <Link href="/" className="privacy-back">Voltar ao site</Link>
  </main><Footer /></>;
}
