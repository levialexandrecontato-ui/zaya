import Link from "next/link";
import { CalendarDays, ChevronRight, Search } from "lucide-react";
import { reservationDate } from "@/lib/admin/reservations";
import { money } from "@/lib/commerce/types";
import r from "@/app/admin/reservations.module.css";

const tones: Record<string, string> = {
  awaiting_deposit: "wait", held: "wait", confirmed: "ok", balance_pending: "ok", fully_paid: "done", completed: "muted",
  cancelled_by_customer: "off", cancelled_for_nonpayment: "off", cancelled_by_admin: "off", draft: "muted",
};
const short: Record<string, string> = {
  awaiting_deposit: "Aguardando sinal", held: "Em andamento", confirmed: "Sinal pago", balance_pending: "Falta o restante", fully_paid: "Pago", completed: "Concluída",
  cancelled_by_customer: "Cancelada", cancelled_for_nonpayment: "Cancelada", cancelled_by_admin: "Cancelada", draft: "Rascunho",
};
export function StatusPill({ status }: { status: string }) {
  return <span className={r.pill} data-tone={tones[status] ?? "muted"}>{short[status] ?? status}</span>;
}

export function AdminSearch({ value = "", status = "", autoFocus = false }: { value?: string; status?: string; autoFocus?: boolean }) {
  return <form className={r.search} action="/admin/reservas" role="search">
    <Search size={20} aria-hidden="true" />
    <input type="search" name="q" defaultValue={value} maxLength={120} autoFocus={autoFocus} enterKeyHint="search" autoComplete="off" placeholder="Pedido, CPF ou telefone" aria-label="Buscar pedido por número, CPF, telefone ou nome" />
    {status && <input type="hidden" name="status" value={status} />}
    <button type="submit">Buscar</button>
  </form>;
}

export type ReservationRow = { code: string; customer: string; products: string; eventDate: string; total: number; statusKey: string; financial: string; phone: string };
export function ReservationCard({ row }: { row: ReservationRow }) {
  return <Link className={r.row} href={`/admin/reservas/${encodeURIComponent(row.code)}`}>
    <div className={r.rowTop}><strong>{row.code}</strong><StatusPill status={row.statusKey} /></div>
    <p className={r.rowName}>{row.customer}</p>
    <p className={r.rowMeta}><CalendarDays size={15} aria-hidden="true" />{reservationDate(row.eventDate)} · {row.products}</p>
    <div className={r.rowBottom}><span>{money(row.total)}</span><span className={r.rowPhone}>{row.phone}</span><ChevronRight size={18} aria-hidden="true" /></div>
  </Link>;
}
