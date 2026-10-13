import "server-only";

// Gate 1 is suspended. Enabling charges requires a separately reviewed code
// change; environment variables, request data and admin roles cannot enable it.
const PAYMENT_CREATION_ENABLED = false;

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
