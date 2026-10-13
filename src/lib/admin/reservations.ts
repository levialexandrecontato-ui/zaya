import "server-only";
import { requireAdmin } from "./access";
import { publicCodePattern } from "../notifications/templates";
import { maskPhone } from "../notifications/phone";

export const reservationStatuses = { draft: "Rascunho", held: "Disponibilidade temporária", awaiting_deposit: "Aguardando sinal", confirmed: "Confirmada", balance_pending: "Saldo pendente", fully_paid: "Pagamento integral registrado", cancelled_by_customer: "Cancelada pelo cliente", cancelled_for_nonpayment: "Cancelada por falta de pagamento", cancelled_by_admin: "Cancelada pelo admin", completed: "Concluída" } as const;
export function reservationStatus(value: string) { return reservationStatuses[value as keyof typeof reservationStatuses] ?? value; }
export function financialStatus(payments: { status: string; amount_cents: number }[]) {
  if (!payments.length) return "Sem pagamentos registrados";
  if (payments.some(p => p.status === "partially_refunded" || p.status === "refunded")) return "Há registro de reembolso";
  if (payments.some(p => p.status === "paid")) return "Há pagamento recebido";
  if (payments.some(p => ["pending", "processing"].includes(p.status))) return "Pagamento pendente";
  return "Sem pagamento recebido";
}
export function reservationDate(value: string | null, time = false) {
  if (!value) return "Não registrado";
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", ...(time ? { timeStyle: "short" as const } : {}) }).format(new Date(value.length === 10 ? `${value}T12:00:00-03:00` : value));
}
export async function listReservations(input: { code?: string | string[]; status?: string | string[]; page?: string | string[] }) {
  const db = await requireAdmin(); // Authorization BEFORE resolving any public code.
  if ([input.code, input.status, input.page].some(value => value !== undefined && typeof value !== "string")) return { kind: "invalid" as const };
  const code = typeof input.code === "string" ? input.code.trim() : "", status = typeof input.status === "string" ? input.status : "";
  if ((code && (!publicCodePattern.test(code) || code.length > 80)) || (status && !Object.hasOwn(reservationStatuses, status))) return { kind: "invalid" as const };
  const page = Math.min(10000, Math.max(1, typeof input.page === "string" && /^\d{1,5}$/.test(input.page) ? Number(input.page) : 1));
  let query = db.from("bookings").select("id,public_code,customer_id,event_date,total_cents,status,created_at").order("created_at", { ascending: false }).order("id");
  if (code) query = query.eq("public_code", code);
  if (status) query = query.eq("status", status);
  const bookings = await query.range((page - 1) * 50, page * 50);
  if (bookings.error) return { kind: "unavailable" as const };
  const rows = bookings.data.slice(0, 50), ids = rows.map(r => r.id), customerIds = [...new Set(rows.map(r => r.customer_id))];
  if (!rows.length) return { kind: "ok" as const, rows: [], page, hasNext: false };
  const [customers, items, payments] = await Promise.all([
    db.from("profiles").select("id,full_name,phone_e164").in("id", customerIds),
    db.from("booking_items").select("booking_id,name_snapshot").in("booking_id", ids).order("created_at").limit(5000),
    db.from("payments").select("booking_id,status,amount_cents").in("booking_id", ids).limit(5000),
  ]);
  if (customers.error || items.error || payments.error || items.data.length === 5000 || payments.data.length === 5000) return { kind: "unavailable" as const };
  return { kind: "ok" as const, page, hasNext: bookings.data.length > 50, rows: rows.map(r => ({
    code: r.public_code, customer: customers.data.find(c => c.id === r.customer_id)?.full_name ?? "Cliente não disponível",
    phone: maskPhone(customers.data.find(c => c.id === r.customer_id)?.phone_e164 ?? null),
    products: items.data.filter(i => i.booking_id === r.id).map(i => i.name_snapshot).join(", ") || "Sem itens registrados",
    eventDate: r.event_date, total: r.total_cents, status: reservationStatus(r.status), createdAt: r.created_at,
    financial: financialStatus(payments.data.filter(p => p.booking_id === r.id)),
  })) };
}
export async function reservationDetail(code: string) {
  const db = await requireAdmin();
  if (!publicCodePattern.test(code) || code.length > 80) return { kind: "missing" as const };
  const booking = await db.from("bookings").select("*").eq("public_code", code).maybeSingle();
  if (booking.error) return { kind: "unavailable" as const };
  if (!booking.data) return { kind: "missing" as const };
  const b = booking.data;
  const [customer, addresses, items, payments, history] = await Promise.all([
    db.from("profiles").select("full_name,phone_e164,email,cpf").eq("id", b.customer_id).maybeSingle(),
    db.from("customer_addresses").select("label,recipient_name,postal_code,street,number,complement,neighborhood,city,state").eq("customer_id", b.customer_id).is("archived_at", null).order("created_at").limit(100),
    db.from("booking_items").select("id,name_snapshot,quantity,unit_price_cents,total_cents,created_at").eq("booking_id", b.id).order("created_at").limit(1000),
    db.from("payments").select("id,type,amount_cents,status,provider,created_at,paid_at").eq("booking_id", b.id).order("created_at").limit(1000),
    db.from("booking_status_history").select("from_status,to_status,reason,actor_type,created_at").eq("booking_id", b.id).order("created_at").limit(1000),
  ]);
  if ([customer, addresses, items, payments, history].some(r => r.error) || items.data?.length === 1000 || payments.data?.length === 1000 || history.data?.length === 1000) return { kind: "unavailable" as const };
  const entityIds = [b.id, ...items.data!.map(i => i.id), ...payments.data!.map(p => p.id)];
  const audit = await db.from("audit_logs").select("action,entity_type,metadata,actor_type,created_at").in("entity_id", entityIds).order("created_at", { ascending: false }).limit(100);
  if (audit.error) return { kind: "unavailable" as const };
  const exception = await db.rpc("admin_checkout_exception", { p_code: code });
  if (exception.error) return { kind: "unavailable" as const };
  const operational = exception.data && typeof exception.data === "object" && !Array.isArray(exception.data) && typeof exception.data.key === "string" ? exception.data.key : null;
  // Explicitly select operational fields; internal UUIDs never become route keys/UI output.
  return { kind: "ok" as const, operational, booking: { code: b.public_code, status: reservationStatus(b.status), eventDate: b.event_date, total: b.total_cents, deposit: b.deposit_cents, balance: b.balance_cents, balanceDue: b.balance_due_date, createdAt: b.created_at, confirmedAt: b.confirmed_at, start: b.start_at, end: b.end_at }, customer: customer.data, addresses: addresses.data!, items: items.data!.map(item => ({ name_snapshot: item.name_snapshot, quantity: item.quantity, unit_price_cents: item.unit_price_cents, total_cents: item.total_cents })), payments: payments.data!.map(p => ({ type: p.type, amount_cents: p.amount_cents, status: p.status, provider: p.provider, created_at: p.created_at, paid_at: p.paid_at })), history: history.data!, audit: audit.data!, financial: financialStatus(payments.data!) };
}
