import { DateSelector } from "./DateSelector";

export function AvailabilityCTA() {
  return <section className="availability-cta container" aria-labelledby="availability-title">
    <div><h2 id="availability-title">Já sabe a data da festa?</h2><p>Informe a data e escolha o seu kit. A reserva é confirmada com o pagamento do sinal.</p></div>
    <DateSelector contextual />
  </section>;
}
