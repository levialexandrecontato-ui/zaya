"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCart } from "@/components/CartProvider";
import { usePartyDate } from "@/components/PartyDateProvider";
import { money, type CartQuote } from "@/lib/commerce/types";
import type { CardArtifact, CheckoutBooking } from "@/lib/checkout/types";
import { CardPayment, CardPaymentBoundary } from "./CardPayment";
import styles from "./checkout.module.css";
import { Logo } from "@/components/Logo";
import { PickupInfo } from "@/components/RentalInfo";
import { whatsappLink } from "@/lib/contact";
async function request(path: string, body?: object, headers?: Record<string, string>) {
  const response = await fetch(path, { method: body ? "POST" : "GET", cache: "no-store", headers: { "Content-Type": "application/json", ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json(); if (!response.ok) throw new Error(data.message ?? "Não foi possível concluir agora."); return data;
}
// Máscaras leves: o servidor aceita os números com ou sem pontuação.
const maskCpf = (value: string) => value.replace(/\D/g, "").slice(0, 11).replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
const maskPhone = (value: string) => { const d = value.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "").slice(0, 11); return d.length <= 2 ? d : d.length <= 6 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}`; };
function validCpf(raw: string) {
  const d = raw.replace(/\D/g, ""); if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const digit = (n: number) => { let sum = 0; for (let i = 0; i < n; i++) sum += Number(d[i]) * (n + 1 - i); const r = (sum * 10) % 11; return r === 10 ? 0 : r; };
  return digit(9) === Number(d[9]) && digit(10) === Number(d[10]);
}
// Nome do campo para a mensagem de erro (texto do rótulo, sem o próprio campo).
const fieldName = (field: Element) => (field.closest("label")?.childNodes[0]?.textContent ?? field.getAttribute("aria-label") ?? "um campo").trim();
function BookingSummary({ booking }: { booking: Pick<CheckoutBooking, "total_cents" | "deposit_cents" | "balance_cents"> }) {
  return <dl className={styles.amounts}><div><dt>Total da locação</dt><dd>{money(booking.total_cents)}</dd></div><div className={styles.deposit}><dt>Sinal para reservar a data</dt><dd>{money(booking.deposit_cents)}</dd></div><div><dt>Restante</dt><dd>{money(booking.balance_cents)}</dd></div></dl>;
}
export function Checkout() {
  const { items, check, openCart } = useCart(), { chosenDate } = usePartyDate(), router = useRouter();
  const [quote, setQuote] = useState<CartQuote | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [step, setStep] = useState<"summary" | "data">("summary"), [address, setAddress] = useState(false);
  useEffect(() => { if (!items.length || !chosenDate) return; let disposed = false; void check(items).then(value => { if (!disposed) setQuote(value); }).catch(() => { if (!disposed) setError("Não foi possível verificar sua decoração. Volte ao carrinho e tente novamente."); });return () => { disposed = true; }; }, [check, chosenDate, items]);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const element = event.currentTarget, form = new FormData(element);
    const problem = (name: string, message: string) => { setError(message); element.querySelector<HTMLInputElement>(`[name="${name}"]`)?.focus(); };
    if (!String(form.get("full_name") ?? "").trim().includes(" ")) return problem("full_name", "Informe seu nome completo, com sobrenome.");
    if (String(form.get("phone_e164") ?? "").replace(/\D/g, "").length < 10) return problem("phone_e164", "Confira o WhatsApp: informe o DDD e o número.");
    if (!validCpf(String(form.get("cpf") ?? ""))) return problem("cpf", "Confira o CPF: os números não formam um CPF válido.");
    const customer: Record<string, unknown> = Object.fromEntries(["full_name", "email", "phone_e164", "cpf"].map(k => [k, form.get(k)]));
    if (address) customer.address = Object.fromEntries(["postal_code", "street", "number", "complement", "neighborhood", "city", "state"].map(k => [k, form.get(k)]));
    if (form.get("age_unit") === "meses" && Number(form.get("age")) > 11) { setError("Para bebês, a idade vai de 0 a 11 meses. A partir de 12 meses, escolha anos."); return; }
    setBusy(true); setError("");
    const personalization = { theme: String(form.get("theme") ?? ""), honoree: String(form.get("honoree") ?? ""), age: String(form.get("age") ?? ""), ageUnit: String(form.get("age_unit") ?? "anos") };
    try { const result = await request("/api/cart/bookings", { items, date: chosenDate, customer, personalization }); if (result.review) { setQuote(result.review); throw new Error("A disponibilidade ou os valores mudaram. Confira seu carrinho antes de continuar."); }
      if (result.personalization_saved) { try { sessionStorage.setItem(`zaya-tema-${result.code}`, "1"); } catch { /* sem armazenamento */ } }
      router.push(`/reserva/${result.code}`, { transitionTypes: ["nav-forward"] }); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Confira os dados e tente novamente."); } finally { setBusy(false); }
  }
  const ready = quote && ["AVAILABLE", "HELD"].includes(quote.status);
  return <main id="conteudo" className={styles.shell}><Link href="/" className={styles.brand} aria-label="Zaya Fest — Início"><Logo /></Link><p className={styles.eyebrow}>Sua festa está quase pronta</p><h1>Reserve sua decoração</h1><ol className={styles.steps} aria-label="Etapas"><li aria-current={step === "summary" ? "step" : undefined}>1. Resumo</li><li aria-current={step === "data" ? "step" : undefined}>2. Dados</li><li>3. Pagamento</li></ol>
    <section className={styles.panel}>{!items.length || !chosenDate ? <><h2>Comece pelo carrinho</h2><p>Escolha sua decoração e a data da festa.</p><Link href="/#decoracoes" className="button-primary">Ver decorações</Link></> : <>
      <h2>{step === "summary" ? "Confira sua festa" : "Seus dados"}</h2><p>Data da festa: <strong>{new Date(`${chosenDate}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</strong></p>
      {quote && <><ul className={styles.items}>{quote.items.map(item => <li key={item.product_id}><span>{item.name}</span><strong>{item.price_cents !== null && money(item.price_cents)}</strong></li>)}</ul><BookingSummary booking={{ total_cents: quote.total_cents ?? 0, deposit_cents: quote.deposit_cents ?? 0, balance_cents: quote.balance_cents ?? 0 }} /></>}
      <p>Nesta etapa você paga somente o sinal de 50%. O restante não será cobrado agora.</p>
      {step === "summary" && <><button type="button" className={`button-outline ${styles.edit}`} onClick={openCart}>Alterar data ou itens</button><PickupInfo compact /></>}
      {step === "summary" ? <button className="button-primary" disabled={!ready} onClick={() => setStep("data")}>Continuar para meus dados</button> : <form onSubmit={create} className={styles.form} onInvalidCapture={event => { const first = event.currentTarget.querySelector("input:invalid, select:invalid, textarea:invalid"); if (first === event.target) setError(`Falta preencher: ${fieldName(first)}.`); }}>
        <fieldset className={styles.personal}><legend>Personalização da festa</legend>
          <label>Tema da festa<input name="theme" required minLength={2} maxLength={120} placeholder="Ex.: Stitch, Safari, Princesas" autoComplete="off" /></label>
          <label>Nome do aniversariante<input name="honoree" required minLength={2} maxLength={120} placeholder="Ex.: Helena" autoComplete="off" /></label>
          <div className={styles.ageRow}><label>Idade<input name="age" type="number" required inputMode="numeric" min={0} max={120} placeholder="Ex.: 5" /></label><label>&nbsp;<select name="age_unit" defaultValue="anos" aria-label="Anos ou meses"><option value="anos">anos</option><option value="meses">meses</option></select></label></div>
          <p>Usamos essas informações no painel e na papelaria personalizada. Com a idade, avisamos no WhatsApp quando o próximo aniversário (ou mêsversário) estiver chegando; dá para desligar em <strong>Minha conta</strong>. Se quiser, depois do pagamento você também pode mandar fotos de referência pelo WhatsApp.</p>
        </fieldset>
        <label>Nome completo<input name="full_name" required minLength={3} maxLength={200} autoComplete="name" /></label><label>E-mail<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
        <label>WhatsApp<input name="phone_e164" type="tel" inputMode="tel" required maxLength={16} autoComplete="tel" placeholder="(12) 99999-9999" onChange={e => { e.currentTarget.value = maskPhone(e.currentTarget.value); }} /></label>
        <label>CPF<input name="cpf" required inputMode="numeric" maxLength={14} placeholder="000.000.000-00" aria-describedby="cpf-why" onChange={e => { e.currentTarget.value = maskCpf(e.currentTarget.value); }} /><small id="cpf-why" className={styles.hint}>O Mercado Pago pede o CPF para o Pix e o cartão, e ele também serve para entrar em Minha conta. Veja nossa <Link href="/privacidade" target="_blank">política de privacidade</Link>.</small></label>
        <p>Com estes dados criamos sua conta automaticamente. Depois é só entrar em <strong>Minha conta</strong> com CPF, e-mail ou WhatsApp e um código enviado no seu WhatsApp.</p>
        <label className={styles.checkbox}><input type="checkbox" checked={address} onChange={e => setAddress(e.target.checked)} />Informar endereço de contato</label>
        {address && <fieldset><legend>Endereço de contato</legend><p>Informar endereço não contrata entrega ou altera o valor da locação.</p>{[["postal_code", "CEP"], ["street", "Rua"], ["number", "Número"], ["complement", "Complemento"], ["neighborhood", "Bairro"], ["city", "Cidade"], ["state", "UF"]].map(([name, label]) => <label key={name}>{label}<input name={name} required={name !== "complement"} maxLength={200} /></label>)}</fieldset>}
        <p className={styles.hint}>Ao continuar, você concorda com os <Link href="/termos" target="_blank">Termos de locação</Link> e a <Link href="/cancelamento-e-reembolso" target="_blank">Política de cancelamento e reembolso</Link>.</p>
        <div className={styles.actions}><button type="button" className="button-outline" disabled={busy} onClick={() => setStep("summary")}>Voltar</button><button className="button-primary" disabled={busy || !ready}>{busy ? "Conferindo disponibilidade…" : "Continuar para pagamento"}</button></div>
      </form>}
    </>}{error && <p className={styles.alert} role="alert">{error}</p>}{quote && !ready && <p role="status">A decoração precisa ser revisada no carrinho antes de reservar.</p>}</section><Link href="/" className={styles.back}>Voltar ao site</Link>
  </main>;
}
// Enquanto o Pix (ou um pagamento) está em andamento, consulta sozinho a cada 2 s
// (pausa com a aba escondida e para em 30 min); o botão continua como reserva.
function usePaymentPolling(active: boolean, tick: (count: number) => Promise<void>) {
  const tickRef = useRef(tick);
  useEffect(() => { tickRef.current = tick; });
  useEffect(() => {
    if (!active) return;
    let count = 0, running = false;
    const started = Date.now();
    const timer = setInterval(() => {
      if (running || document.visibilityState !== "visible" || Date.now() - started > 120 * 60_000) return;
      running = true; count += 1;
      void tickRef.current(count).finally(() => { running = false; });
    }, 2000);
    // Voltou para a aba (ex.: depois de pagar no app do banco): consulta na hora.
    const onVisible = () => { if (document.visibilityState !== "visible" || running) return; running = true; count += 1; void tickRef.current(count).finally(() => { running = false; }); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [active]);
}
const keepPix = (next: CheckoutBooking, previous: CheckoutBooking | null, settled: boolean): CheckoutBooking => ({ ...next, pix: settled ? null : next.pix ?? previous?.pix ?? null });
export function BookingPayment({ code }: { code: string }) {
  const [booking, setBooking] = useState<CheckoutBooking | null>(null), [method, setMethod] = useState<"pix" | "card">("pix"), [cardOpened, setCardOpened] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false), [copied, setCopied] = useState(false);
  const attempts = useRef<Record<string, string>>({});
  // Quando o sinal é confirmado nesta tela, leva o cliente ao WhatsApp para
  // mandar o tema e o nome (uma vez por reserva; o botão continua na tela).
  const wasPaid = useRef<boolean | null>(null), [redirecting, setRedirecting] = useState(false);
  // Só aparece depois que a reserva carrega no navegador, então ler o sessionStorage aqui é seguro.
  const [themeSaved] = useState(() => { try { return typeof window !== "undefined" && sessionStorage.getItem(`zaya-tema-${code}`) === "1"; } catch { return false; } });
  const themeLink = whatsappLink(`Olá! Fiz minha locação pelo site da Zaya Fest (reserva ${code}) e gostaria de enviar minhas informações para a personalização: tema, nome e idade.`);
  const track = (value: CheckoutBooking) => {
    const paid = value.payment_status === "paid";
    const read = (key: string) => { try { return sessionStorage.getItem(key) === "1"; } catch { return false; } };
    const save = (key: string) => { try { sessionStorage.setItem(key, "1"); } catch { /* sem armazenamento */ } };
    // Marca que esta aba viu o sinal pendente: se o navegador recarregar a página
    // enquanto a pessoa paga no app do banco, ainda redireciona ao voltar.
    if (!paid) save(`zaya-aguardando-${code}`);
    const sawPending = wasPaid.current === false || read(`zaya-aguardando-${code}`);
    // Se o tema e o nome já foram informados no site, não precisa abrir o WhatsApp.
    if (paid && sawPending && !read(`zaya-whatsapp-${code}`) && !read(`zaya-tema-${code}`)) {
      save(`zaya-whatsapp-${code}`);
      setRedirecting(true);
      setTimeout(() => { window.location.href = themeLink; }, 1200);
    }
    wasPaid.current = paid;
  };
  const trackRef = useRef(track);
  useEffect(() => { trackRef.current = track; });
  useEffect(() => { let disposed = false; void request(`/api/cart/bookings/${code}`).then(async value => { if (!disposed) { setBooking(value); trackRef.current(value); if (value.attempt_in_progress) { const live = await request(`/api/cart/bookings/${code}`, {}); if (!disposed) { setBooking(live); trackRef.current(live); } } } }).catch(failure => { if (!disposed) setError(failure.message); }); return () => { disposed = true; }; }, [code]);
  const waiting = !!booking && !["paid", "failed"].includes(booking.payment_status) && (!!booking.pix || booking.attempt_in_progress);
  // Leitura leve (o webhook atualiza o banco) a cada 2 s; consulta o Mercado Pago a cada 10 s.
  usePaymentPolling(waiting, async count => {
    try {
      const value: CheckoutBooking = count % 5 === 0 ? await request(`/api/cart/bookings/${code}`, {}) : await request(`/api/cart/bookings/${code}`);
      setBooking(previous => keepPix(value, previous, value.payment_status === "paid" || value.payment_status === "failed")); track(value);
    } catch { /* tenta de novo no próximo ciclo */ }
  });
  async function pay(card?: CardArtifact) {
    if (!booking || busy) return; setBusy(true); setError("");
    const kind = card ? "card" : "pix", storageKey = `zaya-deposit-${code}-${kind}`;
    let identity = attempts.current[kind];
    if (!identity) { try { identity = sessionStorage.getItem(storageKey) ?? ""; } catch { /* Memory fallback. */ } if (!/^[a-f0-9-]{36}$/.test(identity)) identity = crypto.randomUUID(); attempts.current[kind] = identity; try { sessionStorage.setItem(storageKey, identity); } catch { /* Memory fallback. */ } }
    try {
      const value = await request(`/api/cart/bookings/${code}/deposit/${kind}`, card ?? {}, { "x-idempotency-key": identity }); setBooking(value); track(value);
      if (value.payment_status === "failed") { delete attempts.current[kind]; try { sessionStorage.removeItem(storageKey); } catch {} }
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Tente novamente."); if (card) throw new Error("Verifique o estado do pagamento antes de tentar novamente."); } finally { setBusy(false); }
  }
  const confirmed = booking?.status === "confirmed", received = booking?.payment_status === "paid", failed = booking?.payment_status === "failed";
  return <main id="conteudo" className={styles.shell}><Link href="/" className={styles.brand} aria-label="Zaya Fest — Início"><Logo /></Link><p className={styles.eyebrow}>Reserva {code}</p><h1>{confirmed ? "Reserva confirmada" : received ? "Pagamento recebido, reserva em análise" : failed ? "Pagamento não aprovado" : booking?.payment_status === "processing" ? "Pagamento em processamento" : "Pague o sinal para reservar"}</h1>
    <section className={styles.panel}>{booking ? <><BookingSummary booking={booking} /><p>Nesta etapa será cobrado somente o sinal. O restante não será cobrado agora.</p>
      {booking.exception && <p role="status" className={styles.alert}>Sua reserva precisa de uma conferência da equipe. Aguarde a análise antes de fazer outro pagamento.</p>}
      {confirmed || received ? <><p role="status">{confirmed ? "Seu sinal foi confirmado e a decoração está reservada para sua festa." : "O pagamento foi registrado. A equipe precisa conferir a disponibilidade antes de confirmar a reserva."}</p>
        {redirecting && <p className={styles.polling} role="status"><span aria-hidden="true" />Abrindo o WhatsApp para você enviar o tema e o nome…</p>}
        <a className={styles.whatsapp} href={themeLink} target="_blank" rel="noopener">{themeSaved ? "Enviar fotos de referência pelo WhatsApp (opcional)" : "Enviar tema e personalização pelo WhatsApp"}</a>
        {booking.balance_token && booking.status !== "fully_paid" && booking.balance_payment_status !== "paid" && <><Link className="button-primary" href={`/reserva/${code}/restante?t=${booking.balance_token}`}>Pagar restante agora</Link><p>Guarde este link: você pode pagar o restante de {money(booking.balance_cents)} por ele até a data da festa.</p></>}</> : booking.attempt_in_progress && !booking.pix ? <p role="status">Estamos verificando seu pagamento. Consulte o estado antes de fazer outra tentativa.</p> : <>
        <div className={styles.methods} aria-label="Meio de pagamento"><button type="button" aria-pressed={method === "pix"} disabled={busy || booking.attempt_in_progress} onClick={() => setMethod("pix")}>Pix</button><button type="button" aria-pressed={method === "card"} disabled={busy || booking.attempt_in_progress} onClick={() => { setCardOpened(true); setMethod("card"); }}>Cartão</button></div>
        {method === "pix" && (booking.pix ? <div className={styles.pix}><h2>Aguardando pagamento</h2><p>Sinal: <strong>{money(booking.deposit_cents)}</strong></p>
          {/* Provider PNG data is validated server-side, never a remote arbitrary image URL. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`data:image/png;base64,${booking.pix.image}`} width={240} height={240} alt="QR Code Pix para pagamento do sinal" />
          <label>Pix copia e cola<textarea readOnly value={booking.pix.code} rows={3} /></label><button className="button-primary" onClick={async () => { try { await navigator.clipboard.writeText(booking.pix!.code); setCopied(true); } catch { setError("Selecione o código acima para copiar."); } }}>{copied ? "Código copiado" : "Copiar código Pix"}</button><p>O Pix vale por {booking.pix_expiration_minutes} minutos. A reserva depende da confirmação do pagamento.</p>
        </div> : <button className="button-primary" disabled={busy} onClick={() => void pay()}>{busy ? "Verificando pagamento…" : `Gerar Pix de ${money(booking.deposit_cents)}`}</button>)}
        {/* O formulário do cartão fica montado (só escondido) ao voltar para o Pix: desmontar o Brick do Mercado Pago no meio da troca derrubava a página. */}
        {cardOpened && <div hidden={method !== "card"}><CardPaymentBoundary><CardPayment deposit={booking.deposit_cents} submit={pay} /></CardPaymentBoundary></div>}
      </>}{waiting && <p className={styles.polling} role="status"><span aria-hidden="true" />Aguardando a confirmação automática…</p>}</> : !error && <p role="status">Consultando sua reserva…</p>}
      {error && <p role="alert" className={styles.alert}>{error}</p>}</section><p className={styles.back}>O estado exibido é consultado no servidor. Mantenha este navegador para acompanhar sua reserva.</p><Link href="/" className={styles.back}>Voltar ao site</Link>
  </main>;
}

export function BalancePayment({ code, token: rawToken }: { code: string; token: string }) {
  const token = /^[a-f0-9]{64}$/.test(rawToken) ? rawToken : null;
  const [booking, setBooking] = useState<CheckoutBooking | null>(null), [method, setMethod] = useState<"pix" | "card">("pix"), [cardOpened, setCardOpened] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false), [copied, setCopied] = useState(false);
  const attempts = useRef<Record<string, string>>({});
  useEffect(() => {
    // O token vem do link da reserva; nas chamadas de API vai só no corpo dos POSTs.
    if (!token) return;
    let disposed = false;
    void request(`/api/reserva/${code}/restante`, { balance_token: token }).then(result => { if (!disposed) setBooking(result); }).catch(failure => { if (!disposed) setError(failure.message); });
    return () => { disposed = true; };
  }, [code, token]);
  const waiting = !!booking && !!token && !["paid", "failed"].includes(booking.balance_payment_status ?? "") && (!!booking.pix || !!booking.balance_attempt_in_progress);
  usePaymentPolling(waiting, async () => {
    try {
      const value: CheckoutBooking = await request(`/api/reserva/${code}/restante`, { balance_token: token });
      setBooking(previous => keepPix(value, previous, value.balance_payment_status === "paid" || value.balance_payment_status === "failed"));
    } catch { /* tenta de novo no próximo ciclo */ }
  });
  async function pay(card?: CardArtifact) {
    if (!booking || !token || busy) return; setBusy(true); setError("");
    const kind = card ? "card" : "pix", storageKey = `zaya-balance-${code}-${kind}`;
    let identity = attempts.current[kind];
    if (!identity) { try { identity = sessionStorage.getItem(storageKey) ?? ""; } catch { /* Memory fallback. */ } if (!/^[a-f0-9-]{36}$/.test(identity)) identity = crypto.randomUUID(); attempts.current[kind] = identity; try { sessionStorage.setItem(storageKey, identity); } catch { /* Memory fallback. */ } }
    try {
      const value = await request(`/api/reserva/${code}/restante/${kind}`, card ? { balance_token: token, card } : { balance_token: token }, { "x-idempotency-key": identity }); setBooking(value);
      if (value.balance_payment_status === "failed") { delete attempts.current[kind]; try { sessionStorage.removeItem(storageKey); } catch {} }
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Tente novamente."); if (card) throw new Error("Verifique o estado do pagamento antes de tentar novamente."); } finally { setBusy(false); }
  }
  const paid = booking?.status === "fully_paid" || booking?.balance_payment_status === "paid", inProgress = booking?.balance_attempt_in_progress === true, allowed = booking?.status === "confirmed" || booking?.status === "balance_pending";
  return <main id="conteudo" className={styles.shell}><Link href="/" className={styles.brand} aria-label="Zaya Fest — Início"><Logo /></Link><p className={styles.eyebrow}>Reserva {code}</p><h1>{paid ? "Reserva quitada" : booking?.balance_payment_status === "processing" ? "Pagamento em processamento" : "Pagar o restante"}</h1>
    <section className={styles.panel}>{booking ? <><BookingSummary booking={booking} />
      {booking.exception && <p role="status" className={styles.alert}>Sua reserva precisa de uma conferência da equipe. Aguarde antes de fazer outro pagamento.</p>}
      {paid ? <><p role="status">Pagamento do restante confirmado. Está tudo pago para a sua festa!</p><a className={styles.whatsapp} href={whatsappLink(`Olá! Paguei o restante da reserva ${code} na Zaya Fest.`)} target="_blank" rel="noopener">Falar com a Zaya Fest pelo WhatsApp</a></>
        : !allowed ? <p role="status">O pagamento do restante fica disponível depois que o sinal for confirmado e até a data da festa.</p>
        : inProgress && !booking.pix ? <p role="status">Estamos verificando seu pagamento. Consulte o estado antes de fazer outra tentativa.</p> : <>
        <div className={styles.methods} aria-label="Meio de pagamento"><button type="button" aria-pressed={method === "pix"} disabled={busy || inProgress} onClick={() => setMethod("pix")}>Pix</button><button type="button" aria-pressed={method === "card"} disabled={busy || inProgress} onClick={() => { setCardOpened(true); setMethod("card"); }}>Cartão</button></div>
        {method === "pix" && (booking.pix ? <div className={styles.pix}><h2>Aguardando pagamento</h2><p>Restante: <strong>{money(booking.balance_cents)}</strong></p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`data:image/png;base64,${booking.pix.image}`} width={240} height={240} alt="QR Code Pix para pagamento do restante" />
          <label>Pix copia e cola<textarea readOnly value={booking.pix.code} rows={3} /></label><button className="button-primary" onClick={async () => { try { await navigator.clipboard.writeText(booking.pix!.code); setCopied(true); } catch { setError("Selecione o código acima para copiar."); } }}>{copied ? "Código copiado" : "Copiar código Pix"}</button><p>O Pix vale por {booking.pix_expiration_minutes} minutos.</p>
        </div> : <button className="button-primary" disabled={busy} onClick={() => void pay()}>{busy ? "Verificando pagamento…" : `Gerar Pix de ${money(booking.balance_cents)}`}</button>)}
        {/* O formulário do cartão fica montado (só escondido) ao voltar para o Pix: desmontar o Brick do Mercado Pago no meio da troca derrubava a página. */}
        {cardOpened && <div hidden={method !== "card"}><CardPaymentBoundary><CardPayment deposit={booking.balance_cents} submit={pay} /></CardPaymentBoundary></div>}
      </>}{waiting && <p className={styles.polling} role="status"><span aria-hidden="true" />Aguardando a confirmação automática…</p>}</> : !error && token && <p role="status">Consultando sua reserva…</p>}
      {!token && <p role="alert" className={styles.alert}>Link de pagamento inválido. Use o link recebido na confirmação da reserva.</p>}
      {error && <p role="alert" className={styles.alert}>{error}</p>}</section><Link href="/" className={styles.back}>Voltar ao site</Link>
  </main>;
}
