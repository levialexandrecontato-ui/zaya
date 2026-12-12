import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";
import { PICKUP_AREA } from "@/lib/rental-rules";

export const metadata: Metadata = { title: "Termos de locação", description: "Como funciona a locação de kits de decoração da Zaya Fest: reserva, pagamento, retirada e devolução." , alternates: { canonical: "/termos" } };

export default function Terms() {
  return <LegalPage title="Termos de locação" updated="12 de dezembro de 2026">
    <p>Ao reservar pelo site zayafest.com.br, você aluga kits de decoração da Zaya Fest para a data da sua festa. Os itens continuam sendo da Zaya Fest e voltam para nós depois da festa.</p>
    <h2>Reserva e pagamento</h2>
    <ul>
      <li>Você escolhe o kit e a data e paga 50% de sinal pelo site, no Pix ou no cartão, pelo Mercado Pago. A data fica garantida quando o sinal é aprovado.</li>
      <li>O restante (50%) é pago até o dia da festa, pelo link que chega no WhatsApp ou em <Link href="/minha-conta">Minha conta</Link>.</li>
      <li>Os preços mostrados no site são o valor total da locação de cada item, para a data escolhida.</li>
    </ul>
    <h2>Personalização</h2>
    <p>Na reserva você informa o tema, o nome e a idade do aniversariante. Montamos o kit no tema escolhido. As fotos do site são ilustrativas: cores e peças decorativas podem variar conforme o tema. Os itens de cada kit estão listados na página dele; a mesa só acompanha os kits marcados com “Mesa inclusa”.</p>
    <h2>Retirada e devolução</h2>
    <ul>
      <li>A retirada é no dia da festa, com horário combinado pelo WhatsApp. Ficamos no bairro {PICKUP_AREA}; o endereço exato é enviado no seu WhatsApp 1 dia antes da festa. Não fazemos entrega.</li>
      <li>A devolução é no dia seguinte à festa, no mesmo endereço, com horário combinado.</li>
      <li>Confira as peças na retirada e devolva tudo limpo e completo. Peças danificadas ou faltando são cobradas pelo valor de reposição.</li>
    </ul>
    <h2>Cancelamento e troca de data</h2>
    <p>As regras de cancelamento, reembolso e troca de data estão na <Link href="/cancelamento-e-reembolso">Política de cancelamento e reembolso</Link>.</p>
    <h2>Seus dados</h2>
    <p>Como usamos seus dados está na <Link href="/privacidade">Política de privacidade</Link>.</p>
  </LegalPage>;
}
