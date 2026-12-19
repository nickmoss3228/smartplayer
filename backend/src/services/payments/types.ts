// services/payments/types.ts
//
// The driver contract described at the top of ./index.ts, as types.
//
// Type-only, so a driver can import it without importing the registry that
// imports the drivers (the same reason ./errors.ts is its own module). Nothing
// here exists at runtime: the checks a driver must pass at boot still live in
// assertDriverShape, and the behavioural ones in ./driverContract.ts.

/** The closed set of statuses allowed to cross the driver boundary. */
export type PaymentStatus = "pending" | "succeeded" | "failed" | "canceled" | "refunded";

/** What the controller hands a driver to start a payment. Money in kopecks. */
export interface CreatePaymentInput {
  orderId: string;
  amountMinor: number;
  currency?: string;
  description?: string;
  customer?: Record<string, string> | null;
  returnUrls?: { success: string; fail: string };
  callbackUrl: string;
  metadata?: Record<string, unknown>;
}

export interface CreatedPayment {
  providerPaymentId: string | null;
  confirmationUrl: string | null;
  status: PaymentStatus;
  raw: unknown;
}

/** The webhook request, as bytes plus what Express parsed around them. */
export interface CallbackInput {
  rawBody?: unknown;
  query?: Record<string, unknown>;
  headers?: Record<string, unknown>;
}

/** A notification translated into the contract's vocabulary. */
export interface ParsedCallback {
  orderId: string;
  providerPaymentId: string | null;
  status: PaymentStatus;
  amountMinor: number | null;
  currency: string | null;
  paidAt: Date | null;
  raw: unknown;
}

/** The answer to getPayment(). */
export interface ProviderPayment {
  status: PaymentStatus;
  amountMinor: number | null;
  raw: unknown;
}

export interface RefundInput {
  providerPaymentId: string;
  amountMinor: number;
  currency: string;
  idempotenceKey: string;
}

export interface PaymentDriver {
  name: string;
  /** Whether this driver can actually charge someone. */
  realMoney: boolean;
  createPayment(input: CreatePaymentInput): Promise<CreatedPayment>;
  /** Throws CallbackRejected (403) or CallbackUnparseable (400). */
  parseCallback(input: CallbackInput): ParsedCallback;
  /** Optional: absent on acquirers with no status endpoint. */
  getPayment?(providerPaymentId: string): Promise<ProviderPayment>;
  /** Optional, and absent from every driver today. */
  refund?(input: RefundInput): Promise<unknown>;
}
