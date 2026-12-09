"use client";

import { useId, useState } from "react";
import { ArrowRight, CalendarDays } from "lucide-react";
import { Dialog } from "./Dialog";
import { usePartyDate } from "./PartyDateProvider";

export function DateSelector({ compact = false, contextual = false, tile = false, id }: { compact?: boolean; contextual?: boolean; tile?: boolean; id?: string }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [minimum, setMinimum] = useState("");
  const { chosenDate, chooseDate } = usePartyDate();
  const inputId = useId();
  const label = chosenDate ? new Date(`${chosenDate}T12:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }) : "Para quando é sua festa?";
  return <>
    <button id={id} className={tile ? "pdp-tile" : compact ? "icon-button" : contextual ? "button-primary" : "date-selector"} aria-label={compact ? "Escolher data da festa" : undefined} onClick={() => {
      const today = new Date();
      setMinimum(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`);
      setDate(chosenDate); setOpen(true);
    }}>
      {tile ? <><span className="pdp-tile-label"><CalendarDays size={16} /> Data da festa</span><strong>{chosenDate ? new Date(`${chosenDate}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "") : "Escolher"}</strong></>
        : <><CalendarDays size={21} />{!compact && <><span>{contextual ? "Ver decorações disponíveis" : label}</span>{!contextual && <span className="circle-arrow"><ArrowRight size={21} /></span>}</>}</>}
    </button>
    <Dialog open={open} onClose={() => setOpen(false)} title="Quando vamos comemorar?">
      <p>Escolha a data para começar a imaginar sua festa.</p>
      <form onSubmit={(event) => { event.preventDefault(); chooseDate(date); setOpen(false); document.getElementById("decoracoes")?.scrollIntoView({ behavior: "auto" }); }}>
        <label htmlFor={inputId}>Data da festa</label>
        <input id={inputId} type="date" min={minimum || undefined} required value={date} onChange={(event) => setDate(event.target.value)} />
        <p className="field-note">A data vale para todos os itens do carrinho. A reserva é confirmada com o pagamento do sinal.</p>
        <button className="button-primary" type="submit">{tile ? "Confirmar data" : "Explorar decorações"} <ArrowRight size={19} /></button>
      </form>
    </Dialog>
  </>;
}
