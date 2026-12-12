import "server-only";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "../supabase/config";
import type { Database, Json } from "../supabase/database.client.types";
import { reservationLinkParam } from "../account/links";
import { graphConfig, sendBuiltTemplate, sendWhatsAppTemplate, type BuiltTemplate } from "./meta";

// Mensagens automáticas da reserva com os modelos aprovados na Meta.
// Botões: pagamento -> /pagar/{código-token}; consulta -> /reserva/{código-token};
// admin -> /admin/reservas/{código}. Cada envio tem chave idempotente própria.
export type BookingEvent = "BOOKING_CREATED" | "DEPOSIT_CONFIRMED" | "BALANCE_PAID" | "PAYMENT_FAILED" | "BALANCE_REMINDER" | "BALANCE_DUE_TODAY" | "PICKUP_REMINDER" | "BIRTHDAY_REMINDER" | "MONTHSARY_REMINDER";
type DueEvent = "BALANCE_REMINDER" | "BALANCE_DUE_TODAY" | "PICKUP_REMINDER" | "BIRTHDAY_REMINDER" | "MONTHSARY_REMINDER";
// Endereço de retirada informado no aviso da véspera.
export const PICKUP_ADDRESS = "Rua Maria Osório Nogueira, 638 - Jacareí/SP, CEP 12312-310";
export type NotificationContext = {
  booking_id: string; code: string; status: string; event_date: string; balance_due_date: string | null;
  total_cents: string | number; deposit_cents: string | number; balance_cents: string | number; items: string | null;
  customer_name: string | null; customer_full_name: string | null; customer_phone: string | null;
  payment_status: string; balance_payment_status: string; balance_token: string;
  admin_enabled: boolean; admin_phone_1: string | null; admin_phone_2: string | null;
  theme?: string | null; honoree?: string | null; honoree_age?: number | null; honoree_age_unit?: "anos" | "meses" | null; reminders_opt_in?: boolean;
};
type Extra = { attemptId?: string; amountCents?: string; today?: string; turning?: number; unit?: "anos" | "meses"; when?: string };
type Sender = { built: typeof sendBuiltTemplate; admin: typeof sendWhatsAppTemplate };
type Dependencies = { context?: (code: string) => Promise<NotificationContext | null>; send?: Sender };

const clean = (value: unknown, fallback = "-") => {
  const text = String(value ?? "").replace(/[\x00-\x1f\x7f ]+/g, " ").replace(/ {2,}/g, " ").trim().slice(0, 200);
  return text || fallback;
};
export const brl = (cents: string | number) => clean(new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(BigInt(String(cents))) / 100));
export const dateBR = (value: string | null) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "-";
};
const header = (name: string | null) => ({ type: "header", parameters: [{ type: "text", text: clean(name, "cliente") }] });
const body = (values: string[]) => ({ type: "body", parameters: values.map(text => ({ type: "text", text: clean(text) })) });
const button = (index: number, suffix: string) => ({ type: "button", sub_type: "url", index: String(index), parameters: [{ type: "text", text: suffix }] });
const template = (name: string, components: Record<string, unknown>[]): BuiltTemplate => ({ name, language: { code: "pt_BR" }, components });
const key = (...parts: string[]) => createHash("sha256").update(parts.join(":")).digest("hex");
// "5 anos", "1 ano", "7 meses", "1 mês".
export const ageLabel = (value: number | null | undefined, unit: "anos" | "meses" | null | undefined) =>
  value === null || value === undefined || !unit ? "" : unit === "meses" ? `${value} ${value === 1 ? "mês" : "meses"}` : `${value} ${value === 1 ? "ano" : "anos"}`;
// Decoração + tema + nome e idade, numa linha só (vai na variável da decoração do aviso do admin).
export function partySummary(ctx: NotificationContext) {
  const who = [ctx.honoree ? clean(ctx.honoree, "") : "", ageLabel(ctx.honoree_age, ctx.honoree_age_unit)].filter(Boolean).join(", ");
  return [clean(ctx.items), ctx.theme ? `Tema: ${clean(ctx.theme, "")}` : "Tema: a combinar", who].filter(Boolean).join(" · ").slice(0, 900);
}
const dayMonth = (value: string | undefined) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? ""); return m ? `${m[3]}/${m[2]}` : "-"; };

// Monta as mensagens do evento. Confere o estado atual da reserva antes de enviar.
export function customerMessage(event: BookingEvent, ctx: NotificationContext, extra: Extra = {}) {
  const ref = reservationLinkParam(ctx.code, ctx.balance_token);
  const balanceOpen = ["confirmed", "balance_pending"].includes(ctx.status) && ctx.payment_status === "paid" && !["paid", "processing"].includes(ctx.balance_payment_status) && BigInt(String(ctx.balance_cents)) > BigInt(0);
  switch (event) {
    case "DEPOSIT_CONFIRMED":
      if (ctx.payment_status !== "paid" || !["confirmed", "balance_pending", "fully_paid"].includes(ctx.status)) return null;
      return { event: "CUSTOMER_DEPOSIT_CONFIRMED", extra: "", template: template("zaya_reserva_confirmada", [header(ctx.customer_name),
        body([clean(ctx.items), dateBR(ctx.event_date), brl(ctx.total_cents), brl(ctx.deposit_cents), brl(ctx.balance_cents), dateBR(ctx.balance_due_date), ctx.code]), button(0, ref), button(1, ref)]) };
    case "BALANCE_PAID":
      if (ctx.balance_payment_status !== "paid") return null;
      return { event, extra: "", template: template("zaya_pagamento_confirmado", [header(ctx.customer_name), body([clean(ctx.items), dateBR(ctx.event_date)]), button(0, ref)]) };
    case "PAYMENT_FAILED":
      if (!extra.attemptId || !/^[a-f0-9-]{36}$/.test(extra.attemptId) || !balanceOpen) return null;
      return { event, extra: extra.attemptId, template: template("zaya_pagamento_nao_aprovado", [header(ctx.customer_name), body([ctx.code, brl(extra.amountCents ?? ctx.balance_cents)]), button(0, ref)]) };
    case "BALANCE_REMINDER":
      if (!balanceOpen) return null;
      return { event, extra: extra.today ?? "", template: template("zaya_lembrete_saldo", [header(ctx.customer_name), body([brl(ctx.balance_cents), ctx.code, dateBR(ctx.balance_due_date)]), button(0, ref)]) };
    case "BALANCE_DUE_TODAY":
      if (!balanceOpen) return null;
      return { event, extra: extra.today ?? "", template: template("zaya_saldo_vence_hoje", [header(ctx.customer_name), body([brl(ctx.balance_cents), ctx.code]), button(0, ref)]) };
    case "PICKUP_REMINDER":
      if (ctx.payment_status !== "paid" || !["confirmed", "balance_pending", "fully_paid"].includes(ctx.status)) return null;
      return { event, extra: extra.today ?? "", template: template("zaya_retirada_vespera", [header(ctx.customer_name), body([clean(ctx.items), dateBR(ctx.event_date), PICKUP_ADDRESS, ctx.code]), button(0, ref)]) };
    case "BIRTHDAY_REMINDER":
    case "MONTHSARY_REMINDER": {
      const monthly = event === "MONTHSARY_REMINDER";
      if (!ctx.reminders_opt_in || !extra.turning || !extra.when || !/^\d{4}-\d{2}-\d{2}$/.test(extra.when) || extra.unit !== (monthly ? "meses" : "anos")) return null;
      const child = clean(ctx.honoree, "seu pequeno");
      return { event, extra: `${extra.when}:${extra.turning}`, template: template(monthly ? "zaya_lembrete_mesversario" : "zaya_lembrete_aniversario", [header(ctx.customer_name), body([child, ageLabel(extra.turning, extra.unit), dayMonth(extra.when)])]) };
    }
    default: return null;
  }
}

async function loadContext(code: string): Promise<NotificationContext | null> {
  const gateway = process.env.ZAYA_COMMERCE_GATEWAY_KEY;
  if (!gateway || !/^[a-f0-9]{64}$/.test(gateway)) return null;
  const { url, publishableKey } = getSupabaseConfig();
  const db = createClient<Database>(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(5000) }) } });
  const { data, error } = await (db.rpc as unknown as (name: string, args: Record<string, Json>) => Promise<{ data: Json; error: unknown }>)("notification_context", { p_key: gateway, p_code: code });
  return error || !data || typeof data !== "object" || Array.isArray(data) ? null : data as unknown as NotificationContext;
}
export type DueRow = { code: string; event: DueEvent; turning?: number; unit?: "anos" | "meses"; when?: string };
export async function dueReminders(): Promise<DueRow[]> {
  const gateway = process.env.ZAYA_COMMERCE_GATEWAY_KEY;
  if (!gateway || !/^[a-f0-9]{64}$/.test(gateway)) throw new Error("Notification storage unavailable");
  const { url, publishableKey } = getSupabaseConfig();
  const db = createClient<Database>(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data, error } = await (db.rpc as unknown as (name: string, args: Record<string, Json>) => Promise<{ data: Json; error: unknown }>)("notification_due", { p_key: gateway });
  if (error || !Array.isArray(data)) throw new Error("Notification storage unavailable");
  const events = ["BALANCE_REMINDER", "BALANCE_DUE_TODAY", "PICKUP_REMINDER", "BIRTHDAY_REMINDER", "MONTHSARY_REMINDER"];
  return data.filter((row): row is DueRow => !!row && typeof row === "object" && !Array.isArray(row) && typeof row.code === "string" && /^ZF-[0-9]{6,30}$/.test(row.code) && typeof row.event === "string" && events.includes(row.event));
}

export async function notifyBooking(code: string, event: BookingEvent, extra: Extra = {}, dependencies: Dependencies = {}) {
  if (!dependencies.send && !graphConfig()) return { sent: 0, skipped: "UNCONFIGURED" as const };
  const ctx = await (dependencies.context ?? loadContext)(code);
  if (!ctx || ctx.code !== code) return { sent: 0, skipped: "UNAVAILABLE" as const };
  const send = dependencies.send ?? { built: sendBuiltTemplate, admin: sendWhatsAppTemplate };
  const results: { ok: boolean }[] = [];
  if (event !== "BOOKING_CREATED") {
    const message = customerMessage(event, ctx, extra);
    if (message && ctx.customer_phone) results.push(await send.built({ recipient: ctx.customer_phone, template: message.template, event: message.event, bookingId: ctx.booking_id, idempotencyKey: key(message.event, ctx.booking_id, ctx.customer_phone, message.extra) }));
  }
  if ((event === "BOOKING_CREATED" || (event === "DEPOSIT_CONFIRMED" && ctx.payment_status === "paid")) && ctx.admin_enabled) {
    const name = event === "BOOKING_CREATED" ? "zaya_nova_locacao_admin_v2" : "zaya_locacao_confirmada_admin";
    const fifth = event === "BOOKING_CREATED" ? (ctx.payment_status === "paid" ? "Sinal pago" : "Aguardando sinal") : brl(ctx.deposit_cents);
    const values = [clean(ctx.customer_full_name ?? ctx.customer_name), partySummary(ctx), dateBR(ctx.event_date), brl(ctx.total_cents), fifth, ctx.code];
    for (const phone of [ctx.admin_phone_1, ctx.admin_phone_2]) if (phone) results.push(await send.admin({ recipient: phone, template: name, body: values, publicCode: ctx.code, bookingId: ctx.booking_id, idempotencyKey: key(event, ctx.booking_id, phone) }));
  }
  return { sent: results.filter(r => r.ok).length, attempted: results.length };
}

// Não atrasa a resposta do pagamento: envia depois que a resposta sai.
export function queueBookingNotification(code: string, event: BookingEvent, extra: Extra = {}) {
  const task = () => notifyBooking(code, event, extra).then(() => undefined, () => undefined);
  try { after(task); } catch { void task(); }
}
