import { ArrowUpRight } from "lucide-react";
import { SHOPEE_URL, whatsappLink } from "@/lib/contact";

export function QuickLinks() {
  return <section id="links" className="quick-links container" aria-labelledby="links-title">
    <p className="eyebrow">Fale com a gente</p>
    <h2 id="links-title" className="sr-only">Atendimento e loja</h2>
    <div className="quick-links-grid">
      <a className="link-card link-card-whatsapp" href={whatsappLink("Olá! Quero ver os kits e reservar uma data.")} target="_blank" rel="noopener">
        <span className="link-card-top"><span>WhatsApp</span><span className="link-card-icon"><ArrowUpRight size={18} /></span></span>
        <span><strong>Ver kits e reservar data</strong><small>Orçamento personalizado pelo WhatsApp</small></span>
      </a>
      <a className="link-card link-card-shopee" href={SHOPEE_URL} target="_blank" rel="noopener">
        <span className="link-card-top"><span>Shopee</span><span className="link-card-icon"><ArrowUpRight size={18} /></span></span>
        <span><strong>Comprar na nossa loja Shopee</strong><small>Itens personalizados com entrega</small></span>
      </a>
    </div>
  </section>;
}
