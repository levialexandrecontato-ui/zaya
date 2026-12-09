export interface CheckoutBooking {
  code: string; status: string; event_date: string; total_cents: number; deposit_cents: number; balance_cents: number;
  items: { name: string; quantity: number; price_cents: number }[];
  payment_status: string; checkout_expires_at: string | null; exception: boolean;
  pix_expiration_minutes: number;
  attempt_in_progress: boolean;
  payment_method: "pix" | "card" | null;
  balance_payment_status?: string;
  balance_attempt_in_progress?: boolean;
  balance_payment_method?: "pix" | "card" | null;
  balance_token?: string;
  pix: { code: string; image: string } | null;
}
export interface CardArtifact { token: string; method: string; type: "credit_card" | "debit_card"; installments: number }
export interface CustomerInput {
  full_name: string; email: string; phone_e164: string; cpf: string;
  address?: { postal_code: string; street: string; number: string; complement: string; neighborhood: string; city: string; state: string };
}
