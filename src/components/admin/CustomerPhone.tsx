"use client";
import { useState } from "react";
import { normalizePhone, whatsappLink } from "@/lib/notifications/phone";
import styles from "@/app/admin/reservations.module.css";

export function CustomerPhone({ value }: { value: string | null }) {
  const [message, setMessage] = useState("");
  const phone = normalizePhone(value), link = whatsappLink(value);
  if (!phone || !link) return <p>WhatsApp não informado ou inválido.</p>;
  return <div className={styles.contact}><p>{phone}</p><div className={styles.actions}><a className="button-outline" href={link} target="_blank" rel="noopener noreferrer">Falar no WhatsApp</a><button className="button-outline" type="button" onClick={async () => {
    try { await navigator.clipboard.writeText(phone); setMessage("Número copiado."); } catch { setMessage("Não foi possível copiar. Selecione o número acima."); }
  }}>Copiar número</button></div><p role="status">{message}</p></div>;
}
