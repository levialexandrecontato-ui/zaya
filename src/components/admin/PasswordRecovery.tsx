"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { passwordGuidance, validateNewPassword } from "@/lib/admin/password-policy";
import { recoveryPath } from "@/lib/supabase/recovery-cookies";
import styles from "@/app/admin/admin.module.css";

type Status = "checking" | "ready" | "invalid";
async function initialiseRecovery(): Promise<Status> {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const failed = new URLSearchParams(window.location.search).has("estado") || fragment.has("error") || fragment.has("error_code");
  // Erase before validation, network calls, error rendering, or navigation.
  window.history.replaceState(null, "", recoveryPath);
  if (failed) return "invalid";
  try {
    const accessToken = fragment.get("access_token"), refreshToken = fragment.get("refresh_token");
    const response = accessToken || refreshToken
      ? await fetch(`${recoveryPath}/callback`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ access_token: accessToken, refresh_token: refreshToken, type: fragment.get("type") }), cache: "no-store" })
      : await fetch(`${recoveryPath}/session`, { cache: "no-store" });
    const data = await response.json();
    return data.status === "ready" ? "ready" : "invalid";
  } catch { return "invalid"; }
}

export function PasswordRecovery() {
  const [status, setStatus] = useState<Status>("checking");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const initialisation = useRef<Promise<Status> | null>(null);
  useEffect(() => {
    let mounted = true;
    // Keep one import even when React Strict Mode repeats the effect in development.
    initialisation.current ??= initialiseRecovery();
    function observe(pending: Promise<Status>) {
      pending.then(next => { if (mounted && initialisation.current === pending) setStatus(next); });
    }
    observe(initialisation.current);
    function receiveAnotherLink() {
      setStatus("checking"); setMessage("");
      initialisation.current = initialiseRecovery();
      observe(initialisation.current);
    }
    window.addEventListener("hashchange", receiveAnotherLink);
    return () => { mounted = false; window.removeEventListener("hashchange", receiveAnotherLink); };
  }, []);

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const password = values.get("password"), confirmation = values.get("confirmation");
    const error = validateNewPassword(password, confirmation);
    if (error) { setMessage(error); return; }
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`${recoveryPath}/password`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password, confirmation }), cache: "no-store" });
      const data = await response.json();
      if (data.status === "changed") { form.reset(); window.location.replace("/admin/login?senha=alterada"); return; }
      if (data.status === "invalid") { form.reset(); setStatus("invalid"); }
      else if (data.status === "finish-error") { form.reset(); setStatus("invalid"); setMessage(data.message); }
      else setMessage(data.message || "Não foi possível alterar a senha. Tente novamente.");
    } catch { setMessage("Não foi possível conectar agora. Tente novamente."); }
    finally { setBusy(false); }
  }

  async function requestLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const email = new FormData(event.currentTarget).get("email");
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`${recoveryPath}/request`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }), cache: "no-store" });
      setMessage(response.ok ? "Se esta conta estiver autorizada, você receberá um link por e-mail. Abra o novo link neste mesmo navegador." : "Confira o e-mail e tente novamente.");
    } catch { setMessage("Não foi possível conectar agora. Tente novamente."); }
    finally { setBusy(false); }
  }

  return <main id="conteudo" className={styles.loginPage}><section className={styles.loginCard} aria-busy={busy || status === "checking"}>
    <p className={styles.eyebrow}>Zaya Fest · Administração</p>
    <h1 className={styles.title}>Redefinir senha</h1>
    {status === "checking" ? <p role="status">Validando seu acesso…</p> : status === "ready" ? <>
      <p className={styles.description}>{passwordGuidance}</p>
      <form onSubmit={changePassword} className={styles.form}>
        <label htmlFor="new-password">Nova senha<input id="new-password" name="password" type="password" autoComplete="new-password" required maxLength={256} aria-describedby="recovery-message" /></label>
        <label htmlFor="confirm-password">Confirmar nova senha<input id="confirm-password" name="confirmation" type="password" autoComplete="new-password" required maxLength={256} aria-describedby="recovery-message" /></label>
        <button type="submit" disabled={busy}>{busy ? "Alterando…" : "Alterar senha"}</button>
      </form>
    </> : <>
      <p className={styles.notice}>O link está inválido, expirou ou já foi utilizado. Solicite um novo link para recuperar seu acesso.</p>
      <form onSubmit={requestLink} className={styles.form}>
        <label htmlFor="recovery-email">E-mail<input id="recovery-email" name="email" type="email" autoComplete="username" required maxLength={254} /></label>
        <button type="submit" disabled={busy}>{busy ? "Solicitando…" : "Enviar novo link"}</button>
      </form>
    </>}
    <p id="recovery-message" role="status" aria-live="polite" className={message ? styles.notice : undefined}>{message}</p>
    <Link href="/admin/login" className={styles.backLink} prefetch={false}>Voltar ao login</Link>
    <noscript><p className={styles.notice}>Ative o JavaScript para processar o link de recuperação com segurança.</p></noscript>
  </section></main>;
}
