import { faqJsonLd, jsonLd } from "@/lib/seo/site";
import { formatPrice } from "@/lib/catalog/price";
import { PICKUP_AREA } from "@/lib/rental-rules";

// Perguntas frequentes: ajudam quem chega pelo Google e viram dados estruturados.
export function FAQ({ fromPrice }: { fromPrice?: number }) {
  const items = [
    { question: "Como funciona o aluguel de decoração pegue e monte?", answer: "Você escolhe o kit e a data no site e reserva pagando 50% de sinal. No dia da festa você retira a decoração, monta do seu jeito e devolve no dia seguinte." },
    { question: "Quais temas vocês fazem?", answer: "Montamos o kit no tema que você escolher: infantil, mêsversário, 15 anos, chá revelação, aniversário adulto e outros. Você informa o tema, o nome e a idade do aniversariante na reserva." },
    { question: "Quanto custa alugar uma decoração de festa?", answer: `${fromPrice ? `Os kits começam em ${formatPrice(fromPrice)}. ` : ""}Na reserva você paga 50% de sinal e o restante até o dia da festa, no Pix ou no cartão.` },
    { question: "Onde retiro a decoração? Vocês entregam?", answer: `A retirada é em Jacareí - SP (${PICKUP_AREA.split(" · ")[0]}). Não fazemos entrega nem montagem: o kit é pegue e monte, pensado para você montar em casa ou no salão.` },
    { question: "Atendem outras cidades além de Jacareí?", answer: "Sim. Quem mora em São José dos Campos, Caçapava, Santa Branca, Guararema ou outra cidade da região pode reservar pelo site e retirar em Jacareí." },
    { question: "A mesa vem junto?", answer: "Depende do kit. Os kits marcados com \"Mesa inclusa\" trazem a mesa; nos outros, a mesa da foto é só apoio." },
    { question: "Posso cancelar ou trocar a data?", answer: "Pode. Cancelando até 7 dias depois do pagamento, o sinal volta inteiro; depois disso, metade. Trocas de data são feitas pelo WhatsApp com pelo menos 10 dias de antecedência." },
  ];
  return <section className="faq container" aria-labelledby="faq-title">
    <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faqJsonLd(items))} />
    <p className="eyebrow">Dúvidas</p>
    <h2 id="faq-title">Perguntas frequentes sobre decoração de festa</h2>
    <div className="faq-list">{items.map(item => <details key={item.question}><summary>{item.question}</summary><p>{item.answer}</p></details>)}</div>
  </section>;
}
