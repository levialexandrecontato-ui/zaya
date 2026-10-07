import { Instagram, MapPin, MessageCircle } from "lucide-react";
import { Logo } from "./Logo";

export function Footer() {
  return <footer id="contato" className="site-footer"><div className="container footer-main"><div><a className="brand-link" href="#inicio" aria-label="Zaya Fest — Início"><Logo /></a><p><MapPin size={15} /> Jacareí - SP</p></div><nav aria-label="Menu do rodapé"><a href="#decoracoes">Decorações</a><a href="#como-funciona">Como funciona</a><a href="#sobre">Sobre</a><a href="#contato">Contato</a></nav><div className="social-placeholders"><p>Vamos celebrar juntos</p><span><Instagram size={19} /> Instagram <small>Em breve</small></span><span><MessageCircle size={19} /> WhatsApp <small>Em breve</small></span></div></div><div className="container footer-bottom"><span>© Zaya Fest</span><span>Para os momentos que ficam.</span></div></footer>;
}
