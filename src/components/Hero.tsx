import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { DateSelector } from "./DateSelector";

export function Hero() {
  return <section id="inicio" className="hero" aria-labelledby="hero-title">
    <div className="hero-photo"><Image src="/images/hero.webp" alt="Decoração de festa com painel da gatinha Marie, balões rosa e mesas para doces" fill sizes="(max-width: 1280px) 100vw, 1280px" preload unoptimized /></div>
    <div className="hero-copy">
      <h1 id="hero-title">Sua festa<br />começa aqui<span className="headline-dot">.</span></h1>
      <p className="hero-description">Escolha sua decoração, reserve a data e deixe tudo pronto para comemorar.</p>
      <a className="button-primary hero-cta" href="#decoracoes">Ver decorações <ArrowRight size={19} /></a>
      <DateSelector />
    </div>
  </section>;
}
