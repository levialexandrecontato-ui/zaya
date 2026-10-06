import { CalendarDays, PartyPopper, Sparkles, Truck } from "lucide-react";

const steps = [
  { icon: PartyPopper, title: "Escolha a decoração", text: "Veja os kits disponíveis e encontre o que combina com a sua festa." },
  { icon: CalendarDays, title: "Reserve a data", text: "Escolha quando será a sua festa e verifique a disponibilidade." },
  { icon: Truck, title: "Retire ou receba", text: "Você pode retirar conosco ou solicitar a entrega, se disponível." },
  { icon: Sparkles, title: "Aproveite seu momento", text: "Nós cuidamos dos detalhes para que você viva uma festa inesquecível." },
];

export function HowItWorks() {
  return <section id="como-funciona" className="how-section" aria-labelledby="how-title">
    <svg className="section-wave" viewBox="0 0 1440 70" preserveAspectRatio="none" aria-hidden="true"><path d="M0 47C170-18 280-4 430 27S690 62 870 22s258-3 360 20 168 16 210-22V70H0Z" /></svg>
    <div className="container how-inner"><p className="eyebrow">Como funciona</p><h2 id="how-title">Do jeito mais fácil</h2><div className="steps">{steps.map(({ icon: Icon, title, text }, index) => <article key={title} className="step"><div className="step-icon"><Icon size={37} strokeWidth={1.5} /></div><h3>{index + 1}. {title}</h3><p>{text}</p></article>)}</div></div>
  </section>;
}
