import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Cancelamento, reembolso e trocas", description: "Como cancelar, trocar a data e receber reembolso de uma locação na Zaya Fest." , alternates: { canonical: "/cancelamento-e-reembolso" } };

export default function CancellationPolicy() {
  return <LegalPage title="Cancelamento, reembolso e trocas" updated="12 de dezembro de 2026">
    <p>Na Zaya Fest você <strong>aluga</strong> kits de decoração: reserva a data no site pagando 50% de sinal, retira no dia da festa e devolve no dia seguinte. Esta política explica o que acontece se você precisar cancelar ou mudar algo.</p>
    <h2>Cancelamento</h2>
    <ul>
      <li><strong>Até 7 dias depois do pagamento do sinal:</strong> devolvemos o sinal inteiro.</li>
      <li><strong>Depois desses 7 dias:</strong> devolvemos metade do sinal. A outra metade cobre a data que ficou reservada para você.</li>
      <li><strong>Restante:</strong> se você já tiver pago o restante, ele é devolvido por inteiro em qualquer caso.</li>
    </ul>
    <p>Para cancelar, fale com a gente pelo WhatsApp ou por e-mail informando o código da reserva (começa com ZF-). Você também encontra suas reservas em <Link href="/minha-conta">Minha conta</Link>.</p>
    <h2>Como o reembolso é feito</h2>
    <p>O valor volta pela mesma forma de pagamento: Pix para a conta de origem ou estorno no cartão, pelo Mercado Pago. No cartão, o prazo para aparecer na fatura depende do banco emissor.</p>
    <h2>Restante não pago</h2>
    <p>O restante (50%) pode ser pago até o dia da festa pelo link no WhatsApp ou em Minha conta. Se ele não for pago, a reserva é cancelada e devolvemos metade do sinal.</p>
    <h2>Troca de data</h2>
    <p>Precisa mudar a data? Fale com a gente pelo WhatsApp com pelo menos 10 dias de antecedência. A troca depende da disponibilidade da nova data.</p>
    <h2>Peças danificadas ou faltando</h2>
    <p>Confira as peças na retirada. Se alguma peça voltar danificada ou faltando, cobramos o valor de reposição dela, combinado com você pelo WhatsApp.</p>
    <p>Veja também os <Link href="/termos">Termos de locação</Link>.</p>
  </LegalPage>;
}
