"use client";

import { useId, useState } from "react";
import { ArrowRight, CalendarDays } from "lucide-react";
import { Dialog } from "./Dialog";
import { usePartyDate } from "./PartyDateProvider";

export function DateSelector({ compact = false, contextual = false }: { compact?: boolean; contextual?: boolean }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [minimum, setMinimum] = useState("");
  const { chosenDate, chooseDate } = usePartyDate();
  const inputId = useId();
  const label = chosenDate ? new Date(`${chosenDate}T12:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }) : "Para quando é sua festa?";
  return <>
    <button className={compact ? "icon-button" : contextual ? "button-primary" : "date-selector"} aria-label={compact ? "Escolher data da festa" : undefined} onClick={() => {
      const today = new Date();
      setMinimum(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`);
      setDate(chosenDate); setOpen(true);
    }}>
      <CalendarDays size={21} />{!compact && <><span>{contextual ? "Ver decorações disponíveis" : label}</span>{!contextual && <span className="circle-arrow"><ArrowRight size={21} /></span>}</>}
    </button>
    <Dialog open={open} onClose={() => setOpen(false)} title="Quando vamos comemorar?">
      <p>Escolha a data para começar a imaginar sua festa.</p>
      <form onSubmit={(event) => { event.preventDefault(); chooseDate(date); setOpen(false); document.getElementById("decoracoes")?.scrollIntoView({ behavior: "auto" }); }}>
        <label htmlFor={inputId}>Data da festa</label>
        <input id={inputId} type="date" min={minimum || undefined} required value={date} onChange={(event) => setDate(event.target.value)} />
        <p className="field-note">A escolha da data não confirma uma reserva. Verifique a disponibilidade na decoração ou no carrinho.</p>
        <button className="button-primary" type="submit">Explorar decorações <ArrowRight size={19} /></button>
      </form>
    </Dialog>
  </>;
}
