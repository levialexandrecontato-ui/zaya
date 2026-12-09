import { Instagram, MapPin, MessageCircle } from "lucide-react";
import { Logo } from "./Logo";
import { INSTAGRAM_URL, whatsappLink } from "@/lib/contact";

export function Footer() {
  return <footer id="contato" className="site-footer"><div className="container footer-main"><div><a className="brand-link" href="#inicio" aria-label="Zaya Fest — Início"><Logo /></a><p><MapPin size={15} /> Jacareí - SP</p></div><nav aria-label="Menu do rodapé"><a href="#decoracoes">Decorações</a><a href="#como-funciona">Como funciona</a><a href="#sobre">Sobre</a><a href="#contato">Contato</a></nav><div className="social-placeholders"><p>Vamos celebrar juntos</p><a href={INSTAGRAM_URL} target="_blank" rel="noopener"><Instagram size={19} /> Instagram <small>@zayafest</small></a><a href={whatsappLink("Olá! Vim pelo site da Zaya Fest.")} target="_blank" rel="noopener"><MessageCircle size={19} /> WhatsApp <small>(12) 99166-5911</small></a></div></div><div className="container footer-bottom"><span>© Zaya Fest</span><span>Para os momentos que ficam.</span></div></footer>;
}
