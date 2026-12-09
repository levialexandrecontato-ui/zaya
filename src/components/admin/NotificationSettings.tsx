"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/app/admin/admin.module.css";

export function NotificationSettings({ enabled, phone1, phone2 }: { enabled: boolean; phone1: string | null; phone2: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  return <section className={styles.card}><h2>Notificação de nova locação</h2><p>Configure os destinatários administrativos. Eles recebem pelo WhatsApp os avisos de novas reservas e de sinais pagos.</p><form className={styles.form} onSubmit={async event => {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setMessage("");
    try {
      const response = await fetch("/admin/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: form.has("enabled"), phone1: form.get("phone1"), phone2: form.get("phone2") }) });
      const result = await response.json(); setMessage(result.message); if (response.ok) router.refresh();
    } catch { setMessage("Não foi possível salvar. Tente novamente."); } finally { setBusy(false); }
  }}><label className={styles.checkbox}><input type="checkbox" name="enabled" defaultChecked={enabled}/>Habilitar destinatários para notificações futuras</label><label>Número 1<input name="phone1" type="tel" inputMode="tel" autoComplete="off" maxLength={50} defaultValue={phone1 ?? ""} aria-describedby="recipient-help"/></label><label>Número 2 (opcional)<input name="phone2" type="tel" inputMode="tel" autoComplete="off" maxLength={50} defaultValue={phone2 ?? ""} aria-describedby="recipient-help"/></label><small id="recipient-help">Obrigatório preencher o Número 1 para habilitar. Para números internacionais, inclua + e o código do país. Os dois números devem ser distintos.</small><button type="submit" disabled={busy}>{busy ? "Salvando…" : "Salvar destinatários"}</button><p role="status">{message}</p></form></section>;
}
