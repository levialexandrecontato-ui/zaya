import { Heart } from "lucide-react";

export function AboutSection() {
  return <section id="sobre" className="about-section container" aria-labelledby="about-title"><div className="about-symbol" aria-hidden="true"><Heart size={52} strokeWidth={1.3} /><span>feito para<br />celebrar</span></div><div><p className="eyebrow">Um pouco de Zaya</p><h2 id="about-title">Momentos especiais merecem<br className="desktop-break" /> cenários especiais.</h2><p>A Zaya Fest oferece kits de decoração para tornar a preparação das suas comemorações mais simples. Do aniversário ao novo capítulo da vida, cada momento merece seu próprio encanto.</p></div></section>;
}
