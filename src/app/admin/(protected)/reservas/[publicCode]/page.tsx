import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays } from "lucide-react";
import { reservationDetail, reservationDate, reservationStatus } from "@/lib/admin/reservations";
import { CustomerPhone } from "@/components/admin/CustomerPhone";
import { StatusPill } from "@/components/admin/ReservationParts";
import { money } from "@/lib/commerce/types";
import styles from "../../../admin.module.css";
import r from "../../../reservations.module.css";

const amount = (value: number | null) => value === null ? "—" : money(value);
const actor = (value: string) => ({ admin: "Administrador", system: "Sistema", customer: "Cliente" } as Record<string, string>)[value] ?? "Não identificado";
const entity = (value: string) => ({ bookings: "Reserva", booking_items: "Item da reserva", payments: "Pagamento" } as Record<string, string>)[value] ?? "Registro relacionado";
const paymentType = (value: string) => ({ deposit: "Sinal", balance: "Restante", other: "Outro" } as Record<string, string>)[value] ?? value;
const paymentStatus = (value: string) => ({ pending: "Pendente", processing: "Em processamento", paid: "Pago", failed: "Falhou", expired: "Expirado", cancelled: "Cancelado", refunded: "Reembolsado", partially_refunded: "Parcialmente reembolsado" } as Record<string, string>)[value] ?? value;
const problems: Record<string, string> = { ORDER_MISMATCH: "divergência nos dados do pagamento", UNKNOWN_STATUS: "estado do pagamento ainda não reconhecido", LATE_PAYMENT_NO_STOCK: "pagamento recebido sem garantia de disponibilidade", NETWORK_UNCERTAIN: "resposta do provedor ainda não confirmada", DUPLICATE_PROVIDER_CREDIT: "mais de um crédito informado pelo provedor", INVALID_CONTRACT_STATE: "estado da reserva requer revisão" };

export default async function Reservation({ params }: { params: Promise<{ publicCode: string }> }) {
  const result = await reservationDetail((await params).publicCode);
  if (result.kind === "missing") notFound();
  if (result.kind !== "ok") return <p role="alert" className={styles.notice}>Não foi possível consultar este pedido. Tente novamente.</p>;
  const { booking: b, customer: c } = result;
  const paid = result.payments.filter(p => p.status === "paid").reduce((sum, p) => sum + p.amount_cents, 0);
  return <>
    <Link className={r.back} href="/admin/reservas"><ArrowLeft size={18} aria-hidden="true" />Pedidos</Link>
    <section className={r.hero}>
      <div className={r.rowTop}><h1>{b.code}</h1><StatusPill status={b.statusKey} /></div>
      <p className={r.heroDate}><CalendarDays size={18} aria-hidden="true" />Festa em <strong>{reservationDate(b.eventDate)}</strong></p>
      {result.personalization ? <p className={r.heroTheme}>🎈 Tema: <strong>{result.personalization.theme}</strong>{result.personalization.honoree && <> · Nome: <strong>{result.personalization.honoree}</strong></>}{result.personalization.honoree_age !== null && <> · Idade: <strong>{result.personalization.honoree_age} {result.personalization.honoree_age_unit === "meses" ? (result.personalization.honoree_age === 1 ? "mês" : "meses") : (result.personalization.honoree_age === 1 ? "ano" : "anos")}</strong></>}{result.personalization.reminders_off && <> · 🔕 desligou os lembretes</>}</p> : <p className={r.heroTheme}>Tema ainda não informado no site (combinar pelo WhatsApp).</p>}
      <p className={r.heroItems}>{result.items.map(i => i.quantity > 1 ? `${i.quantity}× ${i.name_snapshot}` : i.name_snapshot).join(" + ") || "Sem itens registrados"}</p>
      <dl className={r.money}><div><dt>Total</dt><dd>{money(b.total)}</dd></div><div><dt>Recebido</dt><dd>{money(paid)}</dd></div><div><dt>Falta</dt><dd>{money(Math.max(0, b.total - paid))}</dd></div></dl>
    </section>
    {result.operational && <p role="alert" className={styles.notice}>Confira este pagamento: {problems[result.operational] ?? "pagamento precisa de revisão"}. Nenhum cancelamento ou reembolso automático foi feito.</p>}
    <div className={r.sections}>
      <section className={styles.card}><h2>Cliente</h2><p className={r.customerName}>{c?.full_name ?? "Cliente não disponível"}</p><CustomerPhone value={c?.phone_e164 ?? null}/>
        <dl className={r.facts}><div><dt>CPF</dt><dd>{c?.cpf ? c.cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : "Não informado"}</dd></div><div><dt>E-mail</dt><dd>{c?.email || "Não informado"}</dd></div></dl>
        {result.addresses.length > 0 && <><h3>Endereço</h3>{result.addresses.map((a, i) => <address className={r.address} key={i}>{a.label && <strong>{a.label}<br/></strong>}{a.recipient_name}<br/>{a.street}, {a.number}{a.complement && ` · ${a.complement}`}<br/>{a.neighborhood} · {a.city}/{a.state}<br/>CEP {a.postal_code}</address>)}</>}
      </section>
      <section className={styles.card}><h2>Itens</h2>{result.items.length ? result.items.map((item, i) => <div className={r.line} key={i}><span>{item.quantity}× {item.name_snapshot}</span><strong>{amount(item.total_cents)}</strong></div>) : <p>Sem itens registrados.</p>}
        <dl className={r.facts}><div><dt>Sinal previsto</dt><dd>{amount(b.deposit)}</dd></div><div><dt>Restante previsto</dt><dd>{amount(b.balance)}</dd></div><div><dt>Vencimento do restante</dt><dd>{reservationDate(b.balanceDue)}</dd></div><div><dt>Pedido feito em</dt><dd>{reservationDate(b.createdAt, true)}</dd></div>{b.start && <div><dt>Retirada</dt><dd>{reservationDate(b.start, true)}</dd></div>}{b.end && <div><dt>Devolução</dt><dd>{reservationDate(b.end, true)}</dd></div>}</dl>
      </section>
      <section className={styles.card}><h2>Pagamentos</h2>{result.payments.length ? result.payments.map((p, i) => <div className={r.line} key={i}><span>{paymentType(p.type)} · {paymentStatus(p.status)}<small>{p.paid_at ? `Recebido em ${reservationDate(p.paid_at, true)}` : `Criado em ${reservationDate(p.created_at, true)}`}</small></span><strong>{money(p.amount_cents)}</strong></div>) : <p>Nenhum pagamento registrado.</p>}</section>
      <details className={styles.card}><summary>Histórico do pedido</summary>{result.history.length ? result.history.map((h, i) => <div className={r.entry} key={i}><p>{h.from_status ? `${reservationStatus(h.from_status)} → ` : ""}{reservationStatus(h.to_status)}</p>{h.reason && <p>{h.reason}</p>}<p>{reservationDate(h.created_at, true)} · {actor(h.actor_type)}</p></div>) : <p>Sem alterações registradas.</p>}</details>
      <details className={styles.card}><summary>Auditoria técnica</summary>{result.audit.length ? result.audit.map((a, i) => <div className={r.entry} key={i}><p>{a.action === "INSERT" ? "Criação" : "Atualização"} · {entity(a.entity_type)}</p><p>{reservationDate(a.created_at, true)} · {actor(a.actor_type)}</p></div>) : <p>Sem eventos disponíveis.</p>}</details>
    </div>
  </>;
}
