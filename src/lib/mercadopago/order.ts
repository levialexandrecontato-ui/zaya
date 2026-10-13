import "server-only";
import { decimalCents } from "./money";
import { orderIdPattern, type ProviderOrder } from "./client";
export function normalizeOrder(order: ProviderOrder) {
  if (typeof order.id !== "string" || !orderIdPattern.test(order.id) || order.type !== "online" || order.country_code !== "BRA" || (order.currency_id !== undefined && order.currency_id !== "BRL") || order.processing_mode !== "automatic" || typeof order.external_reference !== "string") throw new Error("MP_ORDER_MISMATCH");
  const amount = decimalCents(order.total_amount), paid = decimalCents(order.total_paid_amount ?? "0");
  const tx = order.transactions;
  if (order.status === "processing" && paid === BigInt(0) && (!tx || (typeof tx === "object" && "payments" in tx && Array.isArray(tx.payments) && tx.payments.length === 0))) return { order_id: order.id, payment_id: null, external_reference: order.external_reference, amount_cents: amount.toString(), paid_cents: "0", state: "processing", provider_status: "processing", provider_detail: "in_process", method: null, method_type: null, pix: null };
  if (!tx || typeof tx !== "object" || !("payments" in tx) || !Array.isArray(tx.payments) || tx.payments.length !== 1) throw new Error("MP_ORDER_MISMATCH");
  const payment: Record<string, unknown> = tx.payments[0], method = payment?.payment_method;
  if (!payment || !method || typeof method !== "object" || !("id" in method) || !("type" in method) || typeof order.id !== "string" || !orderIdPattern.test(order.id) || typeof payment.id !== "string" || !/^PAY[a-zA-Z0-9]{10,100}$/.test(payment.id) || order.type !== "online" || order.country_code !== "BRA" || (order.currency_id !== undefined && order.currency_id !== "BRL") || order.processing_mode !== "automatic" || typeof order.external_reference !== "string") throw new Error("MP_ORDER_MISMATCH");
  const safe = (v: unknown) => typeof v === "string" && /^[a-z_]{1,80}$/.test(v) ? v : "unknown";
  const status = safe(order.status), detail = safe(order.status_detail), paymentStatus = safe(payment.status), paymentDetail = safe(payment.status_detail);
  const transactionAmount = decimalCents(payment.amount);
  if (amount !== transactionAmount) throw new Error("MP_ORDER_MISMATCH");
  const transactionPaid = decimalCents(payment.paid_amount ?? "0");
  const accredited = status === "processed" && detail === "accredited" && paymentStatus === "processed" && paymentDetail === "accredited" && paid === amount && transactionPaid === amount;
  const terminal = ["failed", "expired", "canceled"].includes(status) && ["failed", "expired", "canceled"].includes(paymentStatus) && paid === BigInt(0) && transactionPaid === BigInt(0);
  const pending = ["created", "processing", "action_required"].includes(status) && ["created", "processing", "action_required"].includes(paymentStatus);
  const state = accredited ? "paid" : terminal ? "unpaid_terminal" : pending && paid === BigInt(0) && transactionPaid === BigInt(0) ? "processing" : "unknown";
  let pix: { code: string; image: string } | null = null;
  if (method.id === "pix" && method.type === "bank_transfer" && "qr_code" in method && "qr_code_base64" in method && typeof method.qr_code === "string" && /^[a-zA-Z0-9 .:+\-_/]{1,4096}$/.test(method.qr_code) && typeof method.qr_code_base64 === "string" && /^[a-zA-Z0-9+/=]{1,180000}$/.test(method.qr_code_base64)) pix = { code: method.qr_code, image: method.qr_code_base64 };
  return { order_id: order.id, payment_id: payment.id, external_reference: order.external_reference, amount_cents: amount.toString(), paid_cents: paid.toString(), state, provider_status: status, provider_detail: detail, method: String(method.id), method_type: String(method.type), pix };
}
