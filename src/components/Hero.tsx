import Image from "next/image";
import { Heart, Sparkles } from "lucide-react";
import { DateSelector } from "./DateSelector";

export function Hero() {
  return <section id="inicio" className="hero container" aria-labelledby="hero-title">
    <div className="hero-copy">
      <p className="eyebrow hero-eyebrow"><Sparkles size={17} /> Um motivo para celebrar</p>
      <h1 id="hero-title">Sua festa<br />começa aqui<span className="headline-dot">.</span></h1>
      <p className="hero-description">Decorações incríveis para tornar<br className="desktop-break" /> cada momento ainda mais especial.</p>
      <DateSelector />
      <span className="hero-footnote">Você escolhe o momento. A gente dá o encanto.</span>
    </div>
    <div className="hero-visual">
      <div className="hero-photo"><Image src="/images/hero.webp" alt="Decoração de festa com painel da gatinha Marie, balões rosa e mesas para doces" fill sizes="(max-width: 767px) 100vw, 54vw" priority /></div>
      <div className="hero-note">Momentos<br />que ficam<br />para sempre<Heart size={23} strokeWidth={1.6} /></div>
      <span className="hero-spark" aria-hidden="true">✳</span>
    </div>
  </section>;
}
