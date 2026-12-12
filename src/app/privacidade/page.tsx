import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { whatsappLink } from "@/lib/contact";

export const metadata: Metadata = { title: "Política de privacidade | Zaya Fest", description: "Quais dados a Zaya Fest usa nas reservas, para quê e como pedir a exclusão." };

// Linguagem simples, só com o que o site realmente coleta e faz.
export default function Privacy() {
  return <main id="conteudo" className="privacy container">
    <Link href="/" className="not-found-logo" aria-label="Zaya Fest — Início"><Logo /></Link>
    <h1>Política de privacidade</h1>
    <p>Esta página explica quais dados a Zaya Fest usa quando você reserva uma decoração pelo site, para que servem e como pedir alterações ou exclusão.</p>
    <h2>Dados que pedimos</h2>
    <ul>
      <li><strong>Seus dados:</strong> nome, e-mail, WhatsApp e CPF. O endereço de contato só se você quiser informar.</li>
      <li><strong>Dados da festa:</strong> data, kit, tema, nome e idade do aniversariante, informados por você como responsável.</li>
      <li><strong>Pagamento:</strong> o Pix e o cartão são processados pelo Mercado Pago. Os dados do cartão vão direto para o Mercado Pago; a Zaya Fest não recebe nem guarda o número do cartão.</li>
    </ul>
    <h2>Para que usamos</h2>
    <ul>
      <li>Confirmar a reserva, receber o sinal e o restante e preparar a decoração no tema escolhido.</li>
      <li>Criar sua conta: você entra em <Link href="/minha-conta">Minha conta</Link> com CPF, e-mail ou WhatsApp e um código enviado no WhatsApp.</li>
      <li>Mandar avisos da reserva no WhatsApp (pagamento, retirada e devolução).</li>
      <li>Avisar quando o próximo aniversário ou mêsversário estiver chegando. Você pode desligar esses lembretes a qualquer momento em Minha conta.</li>
    </ul>
    <h2>Com quem compartilhamos</h2>
    <p>Só com os serviços necessários para o site funcionar: o Mercado Pago (pagamentos), o WhatsApp da Meta (mensagens) e os serviços que hospedam o site e o banco de dados. Não vendemos seus dados.</p>
    <h2>Seus direitos</h2>
    <p>Você pode pedir para ver, corrigir ou excluir seus dados, ou tirar dúvidas, pelo nosso WhatsApp. Alguns dados das reservas podem precisar ser guardados por mais tempo por obrigação legal ou fiscal.</p>
    <a className="button-primary privacy-cta" href={whatsappLink("Olá! Tenho uma dúvida sobre meus dados na Zaya Fest.")} target="_blank" rel="noopener">Falar no WhatsApp</a>
    <Link href="/" className="privacy-back">Voltar ao site</Link>
  </main>;
}
