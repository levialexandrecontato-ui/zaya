import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { DateSelector } from "./DateSelector";

export function Hero() {
  return <section id="inicio" className="hero container" aria-labelledby="hero-title">
    <div className="hero-copy">
      <p className="eyebrow hero-eyebrow">Decoração para seu momento</p>
      <h1 id="hero-title">Sua festa<br />começa aqui<span className="headline-dot">.</span></h1>
      <p className="hero-description">Escolha sua decoração, reserve a data e deixe tudo pronto para comemorar.</p>
      <a className="button-primary hero-cta" href="#decoracoes">Ver decorações <ArrowRight size={19} /></a>
      <DateSelector />
      <span className="hero-footnote">Kits para locação: você escolhe, retira e comemora.<br />Reservas online em breve.</span>
    </div>
    <div className="hero-visual">
      <div className="hero-photo"><Image src="/images/hero.webp" alt="Decoração de festa com painel da gatinha Marie, balões rosa e mesas para doces" fill sizes="(max-width: 767px) 100vw, 54vw" priority /></div>
      <div className="hero-note">Momentos<br />que ficam<br />para sempre</div>
    </div>
  </section>;
}
