import { DateSelector } from "./DateSelector";

export function AvailabilityCTA() {
  return <section className="availability-cta container" aria-labelledby="availability-title">
    <div><h2 id="availability-title">Já sabe a data da festa?</h2><p>Escolha a data e encontre seu kit. Confira a disponibilidade na página da decoração.</p></div>
    <DateSelector contextual />
  </section>;
}
