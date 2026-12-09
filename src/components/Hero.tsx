import { ArrowRight } from "lucide-react";
import { DateSelector } from "./DateSelector";
import { Logo } from "./Logo";

export function Hero() {
  return <section id="inicio" className="hero" aria-labelledby="hero-title">
    <div className="hero-copy">
      <Logo className="hero-logo" />
      <h1 id="hero-title">Sua festa <strong>começa aqui<span className="headline-dot">.</span></strong></h1>
      <p className="hero-description">Escolha sua decoração, reserve a data e deixe tudo pronto para comemorar.</p>
      <a className="button-primary hero-cta" href="#decoracoes">Ver decorações <ArrowRight size={19} /></a>
      <DateSelector />
    </div>
  </section>;
}
