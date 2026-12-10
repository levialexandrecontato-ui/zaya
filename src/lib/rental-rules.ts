// Regras da locação mostradas no site. Mantenha igual às Configurações do admin
// (sinal, prazo do restante, retirada no dia da festa, devolução no dia seguinte).
export const PICKUP_ADDRESS_LINE = "Rua Maria Osório Nogueira, 638 · Jacareí/SP";
export const PICKUP_CEP = "12312-310";
export const MAPS_LINK = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("Rua Maria Osório Nogueira, 638, Jacareí - SP, 12312-310");
export const rentalRules = [
  { title: "Reserva", text: "Você paga só o sinal de 50% pelo site, no Pix ou cartão, e a data fica garantida." },
  { title: "Restante", text: "Os outros 50% você paga depois, pelo link que chega no WhatsApp ou em Minhas reservas, até 10 dias antes da festa." },
  { title: "Retirada", text: `No dia da festa, com horário combinado pelo WhatsApp. Endereço: ${PICKUP_ADDRESS_LINE}.` },
  { title: "Devolução", text: "Em até 1 dia depois da festa, no mesmo endereço, com horário combinado." },
  { title: "Cuidados", text: "Confira as peças na retirada e devolva tudo limpo e completo, do jeitinho que recebeu." },
  { title: "Mudou algo?", text: "Precisa trocar a data ou cancelar? Fale com a gente pelo WhatsApp com pelo menos 10 dias de antecedência." },
] as const;
