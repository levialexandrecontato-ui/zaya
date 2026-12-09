import "server-only";

// Kill switch for Pix/card Order creation. Reactivated on 2026-12-09 by the
// owner's explicit authorization. Disabling charges again requires a reviewed
// code change; environment variables, request data and admin roles cannot toggle it.
const PAYMENT_CREATION_ENABLED = true;

export function paymentCreationIsEnabled(): boolean {
  return PAYMENT_CREATION_ENABLED;
}

export class PaymentCreationSuspendedError extends Error {
  readonly code = "PAYMENT_CREATION_SUSPENDED";
  constructor() {
    super("PAYMENT_CREATION_SUSPENDED");
    this.name = "PaymentCreationSuspendedError";
  }
}

export function assertPaymentCreationAllowed(): void {
  if (!paymentCreationIsEnabled()) throw new PaymentCreationSuspendedError();
}
