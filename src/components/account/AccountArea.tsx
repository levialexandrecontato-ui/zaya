"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { money } from "@/lib/commerce/types";
import { whatsappLink } from "@/lib/contact";
import type { CheckoutBooking } from "@/lib/checkout/types";
import styles from "@/components/checkout/checkout.module.css";
type Account = { name: string; reminders?: boolean; bookings: CheckoutBooking[] };
async function call(path: string, body?: object) {
  const response = await fetch(path, { method: body ? "POST" : "GET", cache: "no-store", headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}
const statusLabel: Record<string, string> = { awaiting_deposit: "Aguardando sinal", confirmed: "Confirmada · restante pendente", balance_pending: "Restante pendente", fully_paid: "Quitada", completed: "Concluída", cancelled_by_customer: "Cancelada", cancelled_for_nonpayment: "Cancelada", cancelled_by_admin: "Cancelada" };
const date = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
export function AccountArea() {
  const [account, setAccount] = useState<Account | null>(null), [loading, setLoading] = useState(true), [step, setStep] = useState<"identifier" | "code">("identifier");
  const [identifier, setIdentifier] = useState(""), [code, setCode] = useState(""), [message, setMessage] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { let disposed = false; void call("/api/conta").then(result => { if (disposed) return; if (result.ok) setAccount(result.data); setLoading(false); }); return () => { disposed = true; }; }, []);
  async function requestCode(event?: FormEvent) {
    event?.preventDefault(); if (busy) return; setBusy(true); setError(""); setMessage("");
    const result = await call("/api/conta/codigo", { identifier });
    setBusy(false); if (!result.ok) { setError(result.data.message ?? "Tente novamente."); return; }
    setMessage(result.data.message); setStep("code");
  }
  async function verify(event: FormEvent) {
    event.preventDefault(); if (busy) return; setBusy(true); setError("");
    const result = await call("/api/conta/entrar", { identifier, code });
    if (!result.ok) { setBusy(false); setError(result.data.message ?? "Tente novamente."); return; }
    const session = await call("/api/conta"); setBusy(false);
    if (session.ok) { setAccount(session.data); setCode(""); } else setError(session.data.message ?? "Tente novamente.");
  }
  async function toggleReminders(enabled: boolean) {
    if (!account || busy) return; setBusy(true); setError("");
    const result = await call("/api/conta/lembretes", { enabled });
    setBusy(false); if (result.ok) setAccount({ ...account, reminders: result.data.reminders === true }); else setError(result.data.message ?? "Não foi possível salvar agora.");
  }
  async function logout() { setBusy(true); await call("/api/conta/sair", {}); setBusy(false); setAccount(null); setStep("identifier"); setMessage(""); }
  return <main id="conteudo" className={styles.shell}><Link href="/" className={styles.brand} aria-label="Zaya Fest — Início"><Logo /></Link>
    <p className={styles.eyebrow}>Minha conta</p><h1>{account ? `Olá, ${account.name}!` : "Entre na sua conta"}</h1>
    <section className={styles.panel}>{loading ? <p role="status">Carregando…</p> : account ? <>
      {account.bookings.length ? account.bookings.map(booking => {
        const pending = (booking.status === "confirmed" || booking.status === "balance_pending") && booking.balance_payment_status !== "paid";
        return <article key={booking.code} className={styles.booking}>
          <header><strong>{booking.items?.map(item => item.name).join(", ") || "Decoração"}</strong><span>{statusLabel[booking.status] ?? booking.status}</span></header>
          <p>Festa em {date(booking.event_date)} · Reserva {booking.code}</p>
          <dl className={styles.amounts}><div><dt>Total</dt><dd>{money(booking.total_cents)}</dd></div><div><dt>Restante</dt><dd>{booking.status === "fully_paid" ? "Pago" : money(booking.balance_cents)}</dd></div></dl>
          {pending && booking.balance_token && <Link className="button-primary" href={`/reserva/${booking.code}/restante?t=${booking.balance_token}`}>Pagar restante agora</Link>}
          {booking.status !== "awaiting_deposit" && <a className={styles.whatsapp} href={whatsappLink(`Olá! Minha reserva na Zaya Fest é ${booking.code}.`)} target="_blank" rel="noopener">Falar sobre esta reserva</a>}
        </article>;
      }) : <p>Você ainda não tem reservas.</p>}
      <div className={styles.reminders}>
        <label className={styles.checkbox}><input type="checkbox" checked={account.reminders !== false} disabled={busy} onChange={e => void toggleReminders(e.target.checked)} />Lembretes no WhatsApp</label>
        <p>{account.reminders !== false ? "Avisamos quando o próximo aniversário (ou mêsversário) estiver chegando, para você garantir a decoração com antecedência." : "Lembretes desligados. Você continua recebendo os avisos das suas reservas (pagamento e retirada)."}</p>
      </div>
      <button className="button-outline" disabled={busy} onClick={() => void logout()}>Sair da conta</button>
    </> : step === "identifier" ? <form className={styles.form} onSubmit={requestCode}>
      <p>Sua conta é criada automaticamente na primeira reserva. Entre com o <strong>CPF, e-mail ou WhatsApp</strong> usado na reserva e enviaremos um código para o seu WhatsApp.</p>
      <label>CPF, e-mail ou WhatsApp<input value={identifier} onChange={e => setIdentifier(e.target.value)} required maxLength={254} autoComplete="username" /></label>
      <button className="button-primary" disabled={busy || identifier.trim().length < 5}>{busy ? "Enviando…" : "Receber código no WhatsApp"}</button>
    </form> : <form className={styles.form} onSubmit={verify}>
      {message && <p role="status">{message}</p>}
      <label>Código de 6 números<input value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} required inputMode="numeric" autoComplete="one-time-code" maxLength={6} /></label>
      <button className="button-primary" disabled={busy || code.length !== 6}>{busy ? "Entrando…" : "Entrar"}</button>
      <div className={styles.actions}><button type="button" className="button-outline" disabled={busy} onClick={() => { setStep("identifier"); setCode(""); setError(""); }}>Trocar dado</button><button type="button" className="button-outline" disabled={busy} onClick={() => void requestCode()}>Enviar novo código</button></div>
    </form>}
    {error && <p role="alert" className={styles.alert}>{error}</p>}</section>
    <Link href="/" className={styles.back}>Voltar ao site</Link>
  </main>;
}
