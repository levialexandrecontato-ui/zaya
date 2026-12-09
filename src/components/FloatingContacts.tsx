import Image from "next/image";
import { SHOPEE_URL, whatsappLink } from "@/lib/contact";

// Atalhos flutuantes no canto inferior direito: WhatsApp em cima, Shopee embaixo.
export function FloatingContacts({ shopee = true }: { shopee?: boolean }) {
  return <div className="floating-contacts" aria-label="Atendimento">
    <a href={whatsappLink("Olá! Quero ver os kits e reservar uma data.")} target="_blank" rel="noopener" aria-label="Falar no WhatsApp"><Image src="/images/icones/whatsapp.webp" alt="" width={52} height={52} /></a>
    {shopee && <a href={SHOPEE_URL} target="_blank" rel="noopener" aria-label="Loja na Shopee"><Image src="/images/icones/shopee.webp" alt="" width={52} height={52} /></a>}
  </div>;
}
