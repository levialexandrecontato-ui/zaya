import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { whatsappLink } from "@/lib/contact";

export const metadata: Metadata = { title: "Página não encontrada | Zaya Fest", robots: { index: false, follow: true } };

// Link antigo, kit desativado ou endereço digitado errado: sempre há um caminho de volta.
export default function NotFound() {
  return <main id="conteudo" className="not-found container">
    <Link href="/" className="not-found-logo" aria-label="Zaya Fest — Início"><Logo /></Link>
    <p className="eyebrow">Ops!</p>
    <h1>Essa página não está disponível</h1>
    <p>A decoração pode ter saído do catálogo ou o link mudou. Veja os kits que estão disponíveis agora ou fale com a gente.</p>
    <div className="not-found-actions">
      <Link className="button-primary" href="/#decoracoes">Ver kits e preços</Link>
      <a className="button-outline" href={whatsappLink("Olá! Vim pelo site da Zaya Fest e não encontrei uma página.")} target="_blank" rel="noopener">Falar no WhatsApp</a>
    </div>
  </main>;
}
