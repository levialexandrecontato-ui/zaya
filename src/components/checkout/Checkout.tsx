"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCart } from "@/components/CartProvider";
import { usePartyDate } from "@/components/PartyDateProvider";
import { money, type CartQuote } from "@/lib/commerce/types";
import type { CardArtifact, CheckoutBooking } from "@/lib/checkout/types";
import { CardPayment } from "./CardPayment";
import styles from "./checkout.module.css";
async function request(path: string, body?: object, headers?: Record<string, string>) {
  const response = await fetch(path, { method: body ? "POST" : "GET", cache: "no-store", headers: { "Content-Type": "application/json", ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json(); if (!response.ok) throw new Error(data.message ?? "Não foi possível concluir agora."); return data;
}
function BookingSummary({ booking }: { booking: Pick<CheckoutBooking, "total_cents" | "deposit_cents" | "balance_cents"> }) {
  return <dl className={styles.amounts}><div><dt>Total da locação</dt><dd>{money(booking.total_cents)}</dd></div><div className={styles.deposit}><dt>Sinal para reservar a data</dt><dd>{money(booking.deposit_cents)}</dd></div><div><dt>Restante</dt><dd>{money(booking.balance_cents)}</dd></div></dl>;
}
export function Checkout() {
  const { items, check } = useCart(), { chosenDate } = usePartyDate(), router = useRouter();
  const [quote, setQuote] = useState<CartQuote | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [step, setStep] = useState<"summary" | "data">("summary"), [address, setAddress] = useState(false);
  const [offers, setOffers] = useState<{ product_id: string; addon_for: string; name: string; price_cents: number }[]>([]), [selected, setSelected] = useState<string[]>([]);
  useEffect(() => { if (!items.length || !chosenDate) return; let disposed = false; void check(items).then(value => { if (!disposed) setQuote(value); }).catch(() => { if (!disposed) setError("Não foi possível verificar sua decoração. Volte ao carrinho e tente novamente."); });return () => { disposed = true; }; }, [check, chosenDate, items]);
  useEffect(() => { if (!items.length) return; let disposed = false; void request("/api/cart/bookings/options", { items }).then(value => { if (!disposed) setOffers(value.offers ?? []); }).catch(() => {}); return () => { disposed = true; }; }, [items]);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const customer: Record<string, unknown> = Object.fromEntries(["full_name", "email", "phone_e164", "cpf"].map(k => [k, form.get(k)]));
    if (address) customer.address = Object.fromEntries(["postal_code", "street", "number", "complement", "neighborhood", "city", "state"].map(k => [k, form.get(k)]));
    setBusy(true); setError("");
    const additional = offers.filter(o => selected.includes(o.product_id) && !items.some(i => i.product_id === o.product_id)).map(o => ({ product_id: o.product_id, addon_for: o.addon_for, quantity: 1 }));
    try { const result = await request("/api/cart/bookings", { items: [...items, ...additional], date: chosenDate, customer }); if (result.review) { setQuote(result.review); throw new Error("A disponibilidade ou os valores mudaram. Confira seu carrinho antes de continuar."); } router.push(`/reserva/${result.code}`); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Confira os dados e tente novamente."); } finally { setBusy(false); }
  }
  const ready = quote && ["AVAILABLE", "HELD"].includes(quote.status);
  return <main id="conteudo" className={styles.shell}><Link href="/" className={styles.brand}>ZAYA FEST</Link><p className={styles.eyebrow}>Sua festa está quase pronta</p><h1>Reserve sua decoração</h1><ol className={styles.steps} aria-label="Etapas"><li aria-current={step === "summary" ? "step" : undefined}>1. Resumo</li><li aria-current={step === "data" ? "step" : undefined}>2. Dados</li><li>3. Pagamento</li></ol>
    <section className={styles.panel}>{!items.length || !chosenDate ? <><h2>Comece pelo carrinho</h2><p>Escolha sua decoração e a data da festa.</p><Link href="/#decoracoes" className="button-primary">Ver decorações</Link></> : <>
      <h2>{step === "summary" ? "Confira sua festa" : "Seus dados"}</h2><p>Data da festa: {new Date(`${chosenDate}T12:00:00`).toLocaleDateString("pt-BR")}</p>
      {quote && <><ul className={styles.items}>{quote.items.map(item => <li key={item.product_id}><span>{item.name}</span><strong>{item.price_cents !== null && money(item.price_cents)}</strong></li>)}</ul><BookingSummary booking={{ total_cents: quote.total_cents ?? 0, deposit_cents: quote.deposit_cents ?? 0, balance_cents: quote.balance_cents ?? 0 }} /></>}
      {step === "summary" && offers.length > 0 && <fieldset className={styles.form}><legend>Adicionais disponíveis</legend>{offers.filter(o => !items.some(i => i.product_id === o.product_id)).map(o => <label className={styles.checkbox} key={`${o.addon_for}-${o.product_id}`}><input type="checkbox" checked={selected.includes(o.product_id)} onChange={e => setSelected(previous => e.target.checked ? [...previous, o.product_id] : previous.filter(id => id !== o.product_id))} />{o.name} · {money(o.price_cents)}</label>)}<p>O total com os adicionais será conferido antes de você escolher o pagamento.</p></fieldset>}
      <p>Nesta etapa você paga somente o sinal de 50%. O restante não será cobrado agora.</p>
      {step === "summary" ? <button className="button-primary" disabled={!ready} onClick={() => setStep("data")}>Continuar para meus dados</button> : <form onSubmit={create} className={styles.form}>
        <label>Nome completo<input name="full_name" required minLength={3} maxLength={200} autoComplete="name" /></label><label>E-mail<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
        <label>WhatsApp<input name="phone_e164" type="tel" required maxLength={30} autoComplete="tel" /></label><label>CPF<input name="cpf" required inputMode="numeric" maxLength={14} /></label>
        <label className={styles.checkbox}><input type="checkbox" checked={address} onChange={e => setAddress(e.target.checked)} />Informar endereço de contato</label>
        {address && <fieldset><legend>Endereço de contato</legend><p>Informar endereço não contrata entrega ou altera o valor da locação.</p>{[["postal_code", "CEP"], ["street", "Rua"], ["number", "Número"], ["complement", "Complemento"], ["neighborhood", "Bairro"], ["city", "Cidade"], ["state", "UF"]].map(([name, label]) => <label key={name}>{label}<input name={name} required={name !== "complement"} maxLength={200} /></label>)}</fieldset>}
        <div className={styles.actions}><button type="button" className="button-outline" disabled={busy} onClick={() => setStep("summary")}>Voltar</button><button className="button-primary" disabled={busy || !ready}>{busy ? "Conferindo disponibilidade…" : "Continuar para pagamento"}</button></div>
      </form>}
    </>}{error && <p className={styles.alert} role="alert">{error}</p>}{quote && !ready && <p role="status">A decoração precisa ser revisada no carrinho antes de reservar.</p>}</section><Link href="/" className={styles.back}>Voltar ao site</Link>
  </main>;
}
export function BookingPayment({ code }: { code: string }) {
  const [booking, setBooking] = useState<CheckoutBooking | null>(null), [method, setMethod] = useState<"pix" | "card">("pix"), [error, setError] = useState(""), [busy, setBusy] = useState(false), [copied, setCopied] = useState(false);
  const attempts = useRef<Record<string, string>>({});
  useEffect(() => { let disposed = false; void request(`/api/cart/bookings/${code}`).then(async value => { if (!disposed) { setBooking(value); if (value.attempt_in_progress) { const live = await request(`/api/cart/bookings/${code}`, {}); if (!disposed) setBooking(live); } } }).catch(failure => { if (!disposed) setError(failure.message); }); return () => { disposed = true; }; }, [code]);
  async function refresh() { setBusy(true); setError(""); try { setBooking(await request(`/api/cart/bookings/${code}`, {})); } catch (failure) { setError(failure instanceof Error ? failure.message : "Tente novamente."); } finally { setBusy(false); } }
  async function pay(card?: CardArtifact) {
    if (!booking || busy) return; setBusy(true); setError("");
    const kind = card ? "card" : "pix", storageKey = `zaya-deposit-${code}-${kind}`;
    let identity = attempts.current[kind];
    if (!identity) { try { identity = sessionStorage.getItem(storageKey) ?? ""; } catch { /* Memory fallback. */ } if (!/^[a-f0-9-]{36}$/.test(identity)) identity = crypto.randomUUID(); attempts.current[kind] = identity; try { sessionStorage.setItem(storageKey, identity); } catch { /* Memory fallback. */ } }
    try {
      const value = await request(`/api/cart/bookings/${code}/deposit/${kind}`, card ?? {}, { "x-idempotency-key": identity }); setBooking(value);
      if (value.payment_status === "failed") { delete attempts.current[kind]; try { sessionStorage.removeItem(storageKey); } catch {} }
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Tente novamente."); if (card) throw new Error("Verifique o estado do pagamento antes de tentar novamente."); } finally { setBusy(false); }
  }
  const confirmed = booking?.status === "confirmed", received = booking?.payment_status === "paid", failed = booking?.payment_status === "failed";
  return <main id="conteudo" className={styles.shell}><Link href="/" className={styles.brand}>ZAYA FEST</Link><p className={styles.eyebrow}>Reserva {code}</p><h1>{confirmed ? "Reserva confirmada" : received ? "Pagamento recebido, reserva em análise" : failed ? "Pagamento não aprovado" : booking?.payment_status === "processing" ? "Pagamento em processamento" : "Pague o sinal para reservar"}</h1>
    <section className={styles.panel}>{booking ? <><BookingSummary booking={booking} /><p>Nesta etapa será cobrado somente o sinal. O restante não será cobrado agora.</p>
      {booking.exception && <p role="status" className={styles.alert}>Sua reserva precisa de uma conferência da equipe. Aguarde a análise antes de fazer outro pagamento.</p>}
      {confirmed ? <p role="status">Seu sinal foi confirmado e a decoração está reservada para sua festa.</p> : received ? <p role="status">O pagamento foi registrado. A equipe precisa conferir a disponibilidade antes de confirmar a reserva.</p> : booking.attempt_in_progress && !booking.pix ? <p role="status">Estamos verificando seu pagamento. Consulte o estado antes de fazer outra tentativa.</p> : <>
        <div className={styles.methods} aria-label="Meio de pagamento"><button type="button" aria-pressed={method === "pix"} disabled={busy || booking.attempt_in_progress} onClick={() => setMethod("pix")}>Pix</button><button type="button" aria-pressed={method === "card"} disabled={busy || booking.attempt_in_progress} onClick={() => setMethod("card")}>Cartão</button></div>
        {method === "pix" ? booking.pix ? <div className={styles.pix}><h2>Aguardando pagamento</h2><p>Sinal: <strong>{money(booking.deposit_cents)}</strong></p>
          {/* Provider PNG data is validated server-side, never a remote arbitrary image URL. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`data:image/png;base64,${booking.pix.image}`} width={240} height={240} alt="QR Code Pix para pagamento do sinal" />
          <label>Pix copia e cola<textarea readOnly value={booking.pix.code} rows={3} /></label><button className="button-primary" onClick={async () => { try { await navigator.clipboard.writeText(booking.pix!.code); setCopied(true); } catch { setError("Selecione o código acima para copiar."); } }}>{copied ? "Código copiado" : "Copiar código Pix"}</button><p>O Pix vale por {booking.pix_expiration_minutes} minutos. A reserva depende da confirmação do pagamento.</p>
        </div> : <button className="button-primary" disabled={busy} onClick={() => void pay()}>{busy ? "Verificando pagamento…" : `Gerar Pix de ${money(booking.deposit_cents)}`}</button> : <CardPayment deposit={booking.deposit_cents} submit={pay} />}
      </>}<button className="button-outline" disabled={busy} onClick={() => void refresh()}>{busy ? "Consultando pagamento…" : "Verificar estado do pagamento"}</button></> : !error && <p role="status">Consultando sua reserva…</p>}
      {error && <p role="alert" className={styles.alert}>{error}</p>}</section><p className={styles.back}>O estado exibido é consultado no servidor. Mantenha este navegador para acompanhar sua reserva.</p><Link href="/" className={styles.back}>Voltar ao site</Link>
  </main>;
}
