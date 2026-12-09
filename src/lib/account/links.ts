// Links curtos usados nos botões dos modelos do WhatsApp:
// /pagar/{{1}} e /reserva/{{1}}, com {{1}} = "<código da reserva>-<token do restante>".
export const reservationRef = /^(ZF-[0-9]{6,30})-([a-f0-9]{64})$/;
export function reservationLinkParam(code: string, balanceToken: string) { return `${code}-${balanceToken}`; }
export function balancePath(ref: string) {
  const match = reservationRef.exec(ref);
  return match ? `/reserva/${match[1]}/restante?t=${match[2]}` : null;
}
