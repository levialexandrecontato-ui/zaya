import Link from "next/link";
import { Instagram, Mail, MapPin, MessageCircle } from "lucide-react";
import { Logo } from "./Logo";
import { CNPJ, INSTAGRAM_URL, SUPPORT_EMAIL, WHATSAPP_DISPLAY, whatsappLink } from "@/lib/contact";

// Rodapé com contato completo, dados da empresa e as políticas (exigências da Meta
// para o Instagram Shopping e do comércio eletrônico em geral).
export function Footer() {
  return <footer id="contato" className="site-footer"><div className="container footer-main">
    <div><Link className="brand-link" href="/#inicio" aria-label="Zaya Fest — Início"><Logo /></Link><p><MapPin size={15} /> Jacareí - SP</p></div>
    <nav aria-label="Menu do rodapé"><Link href="/#decoracoes">Decorações</Link><Link href="/#como-funciona">Como funciona</Link><Link href="/#sobre">Sobre</Link><Link href="/minha-conta">Minhas reservas</Link></nav>
    <div className="social-placeholders"><p>Atendimento</p>
      <a href={whatsappLink("Olá! Vim pelo site da Zaya Fest.")} target="_blank" rel="noopener"><MessageCircle size={19} /> WhatsApp <small>{WHATSAPP_DISPLAY}</small></a>
      <a href={`mailto:${SUPPORT_EMAIL}`}><Mail size={19} /> E-mail <small>{SUPPORT_EMAIL}</small></a>
      <a href={INSTAGRAM_URL} target="_blank" rel="noopener"><Instagram size={19} /> Instagram <small>@zayafest</small></a>
    </div>
  </div>
  <div className="container footer-policies"><nav aria-label="Políticas"><Link href="/termos">Termos de locação</Link><Link href="/cancelamento-e-reembolso">Cancelamento e reembolso</Link><Link href="/privacidade">Privacidade</Link></nav></div>
  <div className="container footer-bottom"><span>© Zaya Fest · CNPJ {CNPJ}</span><span>Para os momentos que ficam.</span></div></footer>;
}
