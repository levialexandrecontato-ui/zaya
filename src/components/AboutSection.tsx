import { Instagram, MessageCircle } from "lucide-react";
import { INSTAGRAM_URL, whatsappLink } from "@/lib/contact";

export function AboutSection() {
  return <section id="sobre" className="about-section container" aria-labelledby="about-title"><div className="about-symbol" aria-hidden="true"><span>feito para<br />celebrar</span></div><div><p className="eyebrow">Um pouco de Zaya</p><h2 id="about-title">Momentos especiais merecem<br className="desktop-break" /> cenários especiais.</h2>
    <p>A Zaya Fest é de Jacareí e aluga kits de decoração no estilo pegue e monte. Você escolhe o kit, conta o tema da festa, retira no dia, monta do seu jeito e devolve no dia seguinte.</p>
    <p>Cada kit é preparado no tema que você escolher, e os mais completos trazem papelaria personalizada com o nome do aniversariante. Ficou com dúvida? É só chamar a gente.</p>
    <div className="about-contacts"><a className="button-primary" href={whatsappLink("Olá! Vim pelo site da Zaya Fest.")} target="_blank" rel="noopener"><MessageCircle size={18} /> WhatsApp (12) 99166-5911</a><a className="button-outline" href={INSTAGRAM_URL} target="_blank" rel="noopener"><Instagram size={18} /> @zayafest</a></div>
  </div></section>;
}
