import { SectionPattern } from "./BackgroundPattern";

const steps = [
  { title: "Escolha seu kit", text: "Encontre a decoração que combina com a sua festa." },
  { title: "Reserve a data", text: "Escolha o dia da comemoração." },
  { title: "Pague o sinal", text: "Pix ou cartão, direto pelo site." },
  { title: "Retire e comemore", text: "Mande o tema pelo WhatsApp e receba as instruções." },
];

export function HowItWorks() {
  return <section id="como-funciona" className="how-section" aria-labelledby="how-title">
    <div className="container"><div className="how-card"><SectionPattern />
    <div className="how-inner"><p className="eyebrow">Como funciona</p><h2 id="how-title">É simples comemorar</h2><div className="steps">{steps.map(({ title, text }, index) => <article key={title} className="step"><div className="step-icon" aria-hidden="true">{String(index + 1).padStart(2, "0")}</div><h3>{title}</h3><p>{text}</p></article>)}</div></div></div></div>
  </section>;
}
