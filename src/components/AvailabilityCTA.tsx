import { DateSelector } from "./DateSelector";

export function AvailabilityCTA() {
  return <section className="availability-cta container" aria-labelledby="availability-title">
    <div><h2 id="availability-title">Já sabe a data da festa?</h2><p>Escolha uma data para explorar os kits. A consulta de disponibilidade estará disponível em breve.</p></div>
    <DateSelector contextual />
  </section>;
}
