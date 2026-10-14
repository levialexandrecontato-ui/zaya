export interface CartItem { product_id: string; quantity: number; builder_draft_id?: string }
export type ItemStatus = "AVAILABLE" | "UNAVAILABLE" | "PRICE_CHANGED" | "PRODUCT_INACTIVE" | "INVALID_DATE" | "INSUFFICIENT_AVAILABILITY" | "PERIOD_NOT_CONFIGURED" | "COMPONENT_UNAVAILABLE" | "COMPONENT_INACTIVE" | "HOLD_CONFLICT" | "COMPOSITION_INCOMPLETE";
export interface ValidatedItem extends CartItem { name: string; slug: string | null; price_cents: number | null; status: ItemStatus; image_path: string | null; component_prices?:Record<string,number>|null }
export interface CartQuote {
  status: "AVAILABLE" | "NEEDS_REVIEW" | "EMPTY" | "HELD" | "HOLD_EXPIRED" | "SESSION_EXPIRED";
  items: ValidatedItem[]; total_cents?: number; deposit_percentage?: number; deposit_cents?: number; balance_cents?: number;
  start_at?: string | null; end_at?: string | null; expires_at?: string | null;
}
export const itemMessages: Record<ItemStatus,string> = {
  COMPOSITION_INCOMPLETE:"Esta decoração não está disponível para locação no momento. Escolha outra decoração.",
  COMPONENT_UNAVAILABLE: "Esta decoração não tem todos os itens disponíveis para a data. Escolha outra data.",
  COMPONENT_INACTIVE: "Esta decoração não está disponível para locação no momento. Escolha outra decoração.",
  HOLD_CONFLICT: "Outra pessoa acabou de selecionar um dos itens. Confira a disponibilidade novamente.",
  AVAILABLE: "Disponível para a sua festa.", UNAVAILABLE: "Esta decoração não está mais disponível para a data escolhida.",
  PRICE_CHANGED: "O preço foi atualizado. Confira os novos valores antes de continuar.", PRODUCT_INACTIVE: "Esta decoração não está mais disponível para locação.",
  INVALID_DATE: "Escolha uma data futura válida para a festa.", INSUFFICIENT_AVAILABILITY: "Não há recursos suficientes para esta combinação ou quantidade.",
  PERIOD_NOT_CONFIGURED: "Estamos definindo os horários de retirada e devolução. A disponibilidade ainda não pode ser confirmada.",
};
export const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
