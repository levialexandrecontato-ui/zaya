"use client";

import { formatPrice } from "@/lib/catalog/price";

export const reservationSteps = ["Produto", "Data", "Dados pessoais", "Retirada", "Resumo", "Pagamento", "Confirmação"] as const;

// Presentational components for future product/checkout pages; not mounted on Home.
export function ReservationProgress({ currentStep }: { currentStep: typeof reservationSteps[number] }) {
  const position = reservationSteps.indexOf(currentStep);
  return <nav aria-label="Progresso da reserva"><p className="field-note">Etapa {position + 1} de {reservationSteps.length}: {currentStep}</p><ol className="reservation-progress">{reservationSteps.map(step => <li key={step} aria-current={step === currentStep ? "step" : undefined}>{step}</li>)}</ol></nav>;
}

export function ProductReservationBar({ price, onReserve, disabled = false }: { price: number; onReserve: () => void; disabled?: boolean }) {
  return <div className="product-reservation-bar"><strong className="product-price">{formatPrice(price)}</strong><button className="button-primary" disabled={disabled} onClick={onReserve}>Reservar</button></div>;
}
