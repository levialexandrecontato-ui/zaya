"use client";
import { useState } from "react";
import type { CommerceAdminData } from "@/lib/admin/commerce-data";
import { validDate } from "@/lib/commerce/validation";
import styles from "@/app/admin/admin.module.css";
const dateTime = (value: string | null) => value ? new Date(value).toLocaleString("pt-BR",{ timeZone: "America/Sao_Paulo",dateStyle: "short",timeStyle: "short" }) : "Período não definido";
const activeStates = new Set(["held","awaiting_deposit","confirmed","balance_pending","fully_paid"]);
export function CalendarAdmin({ data,busy,createBlock,releaseBlock }: { data: CommerceAdminData;busy: boolean;createBlock: () => void;releaseBlock: (id: string) => void }) {
  const [day,setDay] = useState(new Date().toLocaleDateString("en-CA",{ timeZone: "America/Sao_Paulo" }));
  const start = Date.parse(`${day}T00:00:00-03:00`),end = start+86400000;
  const overlap = (from: string | null,to: string | null) => !!from && !!to && Date.parse(from)<end && Date.parse(to)>start;
  const blocks = data.blocks.filter(b => !b.released_at);
  const itemName = (id: string) => data.inventory.find(i => i.id===id)?.name || "Recurso";
  const bookedResources = (id: string) => data.bookingItems.filter(i => i.booking_id===id).flatMap(i => {
    const composition = i.combo_id || data.products.find(p => p.id===i.product_id)?.combo_id;
    return data.components.filter(c => c.combo_id===composition).map(c => c.inventory_item_id);
  });
  const agenda = [
    ...blocks.filter(b => b.end_date>=day).map(b => ({ id: b.id,date: b.start_at || `${b.start_date}T00:00:00-03:00`,end: b.end_at,label: `Bloqueio · ${itemName(b.inventory_item_id)}`,detail: b.reason,release: b.id })),
    ...data.holds.filter(h => h.end_at && Date.parse(h.end_at)>=start).map(h => ({ id: h.id,date: h.start_at!,end: h.end_at,label: `${h.status==="converted" ? "Recurso reservado" : "Disponibilidade temporária"} · ${itemName(h.inventory_item_id)}`,detail: h.status==="active" ? `Expira em ${dateTime(h.expires_at)}` : "Vinculado a uma reserva",release: null })),
    ...data.bookings.filter(b => b.event_date>=day && activeStates.has(b.status)).map(b => ({ id: b.id,date: b.start_at || `${b.event_date}T00:00:00-03:00`,end: b.end_at,label: `Reserva ${b.public_code}`,detail: bookedResources(b.id).map(itemName).join(", ") || "Recursos ainda não alocados",release: null })),
  ].sort((a,b) => Date.parse(a.date)-Date.parse(b.date));
  return <><div className={styles.toolbar}><button className="button-primary" onClick={createBlock}>Bloquear período</button><label className={styles.dateField}>Consultar data<input aria-label="Consultar data" type="date" value={day} onChange={e => {if (validDate(e.target.value)) setDay(e.target.value);}}/></label></div>
    <p className={styles.notice}>Horários de Jacareí (America/Sao_Paulo). Esta agenda mostra os conflitos registrados. A confirmação comercial sempre verifica o período completo no backend.</p>
    <div className={styles.cards}>{data.inventory.filter(i => i.is_active).map(i => {
      const blocked = blocks.some(b => b.inventory_item_id===i.id && (b.start_at ? overlap(b.start_at,b.end_at) : b.start_date<=day && b.end_date>=day));
      const held = data.holds.some(h => h.inventory_item_id===i.id && overlap(h.start_at,h.end_at));
      const booked = data.bookings.some(b => activeStates.has(b.status) && bookedResources(b.id).includes(i.id) && (!b.start_at || overlap(b.start_at,b.end_at)));
      return <article className={styles.card} key={i.id}><h3>{i.name}</h3><p>{i.status!=="available" ? "Indisponível no estoque" : blocked ? "Com bloqueio nesta data" : held || booked ? "Com locação ou disponibilidade temporária" : data.settings.pickup_day_offset===null ? "Sem conflito registrado; período operacional pendente" : "Sem conflito registrado nesta data"}</p></article>;
    })}</div>
    {!data.inventory.some(i => i.is_active) && <p className={styles.notice}>Cadastre os recursos físicos para acompanhar a agenda.</p>}
    <h2 className={styles.subheading}>Agenda a partir da data selecionada</h2><ul className={styles.list}>{agenda.map(row => <li key={row.id}><span><strong>{row.label}</strong><small>{dateTime(row.date)} até {dateTime(row.end)}</small><small>{row.detail}</small></span>{row.release && <button className="button-outline" disabled={busy} onClick={() => releaseBlock(row.release!)}>Liberar período</button>}</li>)}</ul>
    {!agenda.length && <p>Nenhum conflito futuro registrado.</p>}
    {!blocks.length && <p>Nenhum bloqueio ativo.</p>}
  </>;
}
