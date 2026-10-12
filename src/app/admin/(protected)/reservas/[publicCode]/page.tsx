import Link from "next/link";
import { notFound } from "next/navigation";
import { reservationDetail, reservationDate, reservationStatus } from "@/lib/admin/reservations";
import { CustomerPhone } from "@/components/admin/CustomerPhone";
import { money } from "@/lib/commerce/types";
import styles from "../../../admin.module.css";
import r from "../../../reservations.module.css";

const amount = (value: number | null) => value === null ? "Não registrado" : money(value);
const actor = (value: string) => ({ admin: "Administrador", system: "Sistema", customer: "Cliente" } as Record<string, string>)[value] ?? "Não identificado";
const entity = (value: string) => ({ bookings: "Reserva", booking_items: "Item da reserva", payments: "Pagamento" } as Record<string, string>)[value] ?? "Registro relacionado";

export default async function Reservation({ params }: { params: Promise<{ publicCode: string }> }) {
  const result = await reservationDetail((await params).publicCode);
  if (result.kind === "missing") notFound();
  if (result.kind !== "ok") return <p role="alert" className={styles.notice}>Não foi possível consultar esta reserva. Tente novamente.</p>;
  const { booking: b, customer: c } = result;
  const fields = [["Data do evento", reservationDate(b.eventDate)], ["Status da reserva", b.status], ["Status financeiro", result.financial], ["Valor total", money(b.total)], ["Sinal previsto", amount(b.deposit)], ["Saldo previsto", amount(b.balance)], ["Vencimento previsto do saldo", reservationDate(b.balanceDue)], ["Criada em", reservationDate(b.createdAt, true)], ["Confirmada em", reservationDate(b.confirmedAt, true)], ["Retirada", reservationDate(b.start, true)], ["Devolução", reservationDate(b.end, true)]];
  return <><Link href="/admin/reservas">← Voltar às reservas</Link><p className={styles.eyebrow}>Reserva</p><h1 className={styles.title}>{b.code}</h1><div className={r.sections}>
    <section className={styles.card}><h2>Cliente</h2><h3>{c?.full_name ?? "Cliente não disponível"}</h3><CustomerPhone value={c?.phone_e164 ?? null}/><dl className={r.facts}><div><dt>E-mail</dt><dd>{c?.email || "Não informado"}</dd></div><div><dt>CPF</dt><dd>{c?.cpf ? c.cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : "Não informado"}</dd></div></dl><h3>Endereços cadastrados do cliente</h3><p>O banco ainda não vincula um endereço específico a esta reserva. Estes são os cadastros atuais do cliente.</p>{result.addresses.length ? result.addresses.map((a, i) => <address className={r.address} key={i}>{a.label && <strong>{a.label}<br/></strong>}{a.recipient_name}<br/>{a.street}, {a.number}{a.complement && ` · ${a.complement}`}<br/>{a.neighborhood} · {a.city}/{a.state}<br/>CEP {a.postal_code}</address>) : <p>Nenhum endereço registrado.</p>}</section>
    <section className={styles.card}><h2>Dados da reserva</h2><dl className={r.facts}>{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><p>Valores previstos do contrato. Os pagamentos registrados são apresentados abaixo.</p></section>
    <section className={styles.card}><h2>Itens da reserva</h2>{result.items.length ? result.items.map((item, i) => <article className={r.entry} key={i}><h3>{item.name_snapshot}</h3><p>{item.quantity} × {money(item.unit_price_cents)} · Total {amount(item.total_cents)}</p></article>) : <p>Sem itens registrados.</p>}</section>
    <section className={styles.card}><h2>Pagamentos existentes</h2>{result.payments.length ? result.payments.map((p, i) => <article className={r.entry} key={i}><p>{({ deposit: "Sinal", balance: "Saldo", other: "Outro" } as Record<string, string>)[p.type] ?? p.type} · {money(p.amount_cents)}</p><p>Status: {({ pending: "Pendente", processing: "Em processamento", paid: "Pago", failed: "Falhou", expired: "Expirado", cancelled: "Cancelado", refunded: "Reembolsado", partially_refunded: "Parcialmente reembolsado" } as Record<string, string>)[p.status] ?? p.status} · Provedor: {p.provider}</p><p>Criado em {reservationDate(p.created_at, true)} · Recebido em {reservationDate(p.paid_at, true)}</p></article>) : <p>Nenhum pagamento registrado.</p>}</section>
    <section className={styles.card}><h2>Histórico de status</h2>{result.history.length ? result.history.map((h, i) => <article className={r.entry} key={i}><p>{h.from_status ? `${reservationStatus(h.from_status)} → ` : ""}{reservationStatus(h.to_status)}</p>{h.reason && <p>{h.reason}</p>}<p>{reservationDate(h.created_at, true)} · Origem: {actor(h.actor_type)}</p></article>) : <p>Sem alterações registradas.</p>}</section>
    <section className={styles.card}><h2>Auditoria disponível</h2><p>Últimos 100 registros da reserva, seus itens e pagamentos.</p>{result.audit.length ? result.audit.map((a, i) => <article className={r.entry} key={i}><p>{a.action === "INSERT" ? "Criação" : "Atualização"} · {entity(a.entity_type)}</p><p>{reservationDate(a.created_at, true)} · Origem: {actor(a.actor_type)}</p></article>) : <p>Sem eventos disponíveis.</p>}</section>
  </div></>;
}
