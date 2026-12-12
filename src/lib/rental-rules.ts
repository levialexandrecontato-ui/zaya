// Regras da locação mostradas no site. Mantenha igual às Configurações do admin
// (sinal, prazo do restante, retirada no dia da festa, devolução no dia seguinte).
// O endereço exato não fica público: vai no WhatsApp 1 dia antes da festa.
export const PICKUP_AREA = "Cidade Salvador · Jacareí/SP";
export const rentalRules = [
  { title: "Reserva", text: "Você paga só o sinal de 50% pelo site, no Pix ou cartão, e a data fica garantida." },
  { title: "Restante", text: "Os outros 50% você paga depois, pelo link que chega no WhatsApp ou em Minhas reservas, até o dia da festa." },
  { title: "Retirada", text: `No dia da festa, com horário combinado pelo WhatsApp. Ficamos no bairro ${PICKUP_AREA}; o endereço exato chega no seu WhatsApp 1 dia antes da festa.` },
  { title: "Devolução", text: "Em até 1 dia depois da festa, no mesmo endereço, com horário combinado." },
  { title: "Cuidados", text: "Confira as peças na retirada e devolva tudo limpo e completo, do jeitinho que recebeu." },
  { title: "Mudou algo?", text: "Trocas de data com pelo menos 10 dias de antecedência, pelo WhatsApp. Cancelou até 7 dias depois do pagamento? O sinal volta inteiro; depois disso, metade. Veja a política de cancelamento no rodapé." },
] as const;
