"use client";

import { useState } from "react";
import { ArrowRight, CalendarDays } from "lucide-react";
import { Dialog } from "./Dialog";

export function DateSelector({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [chosenDate, setChosenDate] = useState("");
  const today = new Date();
  const minimum = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const label = chosenDate ? new Date(`${chosenDate}T12:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }) : "Para quando é sua festa?";
  return <>
    <button className={compact ? "icon-button" : "date-selector"} aria-label={compact ? "Escolher data da festa" : undefined} onClick={() => setOpen(true)}>
      <CalendarDays size={23} />{!compact && <><span>{label}</span><span className="circle-arrow"><ArrowRight /></span></>}
    </button>
    <Dialog open={open} onClose={() => setOpen(false)} title="Quando vamos comemorar?">
      <p>Escolha a data para começar a imaginar sua festa.</p>
      <form onSubmit={(event) => { event.preventDefault(); setChosenDate(date); setOpen(false); document.getElementById("decoracoes")?.scrollIntoView({ behavior: "auto" }); }}>
        <label htmlFor={compact ? "header-party-date" : "party-date"}>Data da festa</label>
        <input id={compact ? "header-party-date" : "party-date"} type="date" min={minimum} required value={date} onChange={(event) => setDate(event.target.value)} />
        <p className="field-note">A escolha da data não confirma uma reserva. A disponibilidade será informada futuramente.</p>
        <button className="button-primary" type="submit">Explorar decorações <ArrowRight size={19} /></button>
      </form>
    </Dialog>
  </>;
}
