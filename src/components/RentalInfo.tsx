import { CalendarCheck, MapPin, RotateCcw, Wallet } from "lucide-react";
import { MAPS_LINK, PICKUP_ADDRESS_LINE, rentalRules } from "@/lib/rental-rules";

/** Resumo da retirada e devolução (página do kit e pagamento). */
export function PickupInfo({ compact = false }: { compact?: boolean }) {
  return <div className={`pickup-info${compact ? " compact" : ""}`}>
    <h2 className="pdp-section-title">Retirada e devolução</h2>
    <ul>
      <li><CalendarCheck size={20} aria-hidden="true" /><span><strong>Retirada no dia da festa</strong>Horário combinado com a gente pelo WhatsApp.</span></li>
      <li><RotateCcw size={20} aria-hidden="true" /><span><strong>Devolução em até 1 dia</strong>No dia seguinte à festa, no mesmo endereço.</span></li>
      <li><MapPin size={20} aria-hidden="true" /><span><strong>{PICKUP_ADDRESS_LINE}</strong><a href={MAPS_LINK} target="_blank" rel="noopener">Ver no mapa</a></span></li>
      <li><Wallet size={20} aria-hidden="true" /><span><strong>50% agora, 50% depois</strong>O restante até 10 dias antes da festa, pelo link no WhatsApp.</span></li>
    </ul>
  </div>;
}

/** Perguntas e regras da locação (tela inicial). */
export function RentalRules() {
  return <section id="regras" className="rules-section container" aria-labelledby="rules-title">
    <p className="eyebrow">Regras da locação</p><h2 id="rules-title">Tudo claro antes de reservar</h2>
    <div className="rules-list">{rentalRules.map(rule => <details key={rule.title}><summary>{rule.title}</summary><p>{rule.text}</p></details>)}</div>
  </section>;
}
