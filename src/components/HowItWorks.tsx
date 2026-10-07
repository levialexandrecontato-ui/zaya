const steps = [
  { title: "Escolha seu kit", text: "Encontre a decoração que combina com a sua festa." },
  { title: "Reserve a data", text: "Escolha o dia da comemoração." },
  { title: "Faça o pagamento", text: "Conclua sua reserva pelo site." },
  { title: "Retire e comemore", text: "Receba as instruções pelo WhatsApp." },
];

export function HowItWorks() {
  return <section id="como-funciona" className="how-section" aria-labelledby="how-title">
    <svg className="section-wave" viewBox="0 0 1440 70" preserveAspectRatio="none" aria-hidden="true"><path d="M0 47C170-18 280-4 430 27S690 62 870 22s258-3 360 20 168 16 210-22V70H0Z" /></svg>
    <div className="container how-inner"><p className="eyebrow">Como funciona</p><h2 id="how-title">É simples comemorar</h2><p className="booking-coming-soon">Assim funcionará a reserva online, em breve.</p><div className="steps">{steps.map(({ title, text }, index) => <article key={title} className="step"><div className="step-icon" aria-hidden="true">{String(index + 1).padStart(2, "0")}</div><h3>{title}</h3><p>{text}</p></article>)}</div></div>
  </section>;
}
