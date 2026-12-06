import { ApiError, api } from "@/lib/api";
import { PAID_STATUSES, type Order, type PaymentSession } from "./cart-types";
import { clearPendingVerify, readPendingVerify, rememberPendingVerify, tokenHeader, type PendingVerify } from "./order-token";

interface RazorpayFailure {
  error?: { description?: string };
}

interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", callback: (response: RazorpayFailure) => void): void;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: { email: string; contact: string };
  theme: { color: string };
  handler: (response: PendingVerify) => void;
  modal: { ondismiss: () => void };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

const SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";
let loading: Promise<void> | null = null;

// Razorpay's window is only fetched when someone is about to pay, so it never slows the shop pages down.
function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("The payment window could not be loaded. Check your connection and try again."));
    };
    document.body.appendChild(script);
  });
  return loading;
}

type WindowResult = { closed: false; values: PendingVerify } | { closed: true; failure: string | null };

function openWindow(session: PaymentSession, description: string): Promise<WindowResult> {
  return new Promise((resolve) => {
    let failure: string | null = null;
    const checkout = new window.Razorpay!({
      key: session.keyId,
      amount: session.amount,
      currency: session.currency,
      name: "Gridcart",
      description,
      order_id: session.gatewayOrderId,
      prefill: session.prefill,
      theme: { color: "#C2410C" },
      handler: (values) => resolve({ closed: false, values }),
      modal: { ondismiss: () => resolve({ closed: true, failure }) },
    });
    // The window stays open for another try after a failure; the reason is kept in case the customer then closes it.
    checkout.on("payment.failed", (response) => {
      failure = response.error?.description ?? null;
    });
    checkout.open();
  });
}

export type PayOutcome =
  | { status: "paid"; order: Order }
  // Razorpay took the payment but the server has not confirmed it yet.
  | { status: "confirming" }
  | { status: "dismissed"; failure: string | null };

// Asks the server for the real state. Never trusts the browser's "paid" on its own (DATABASE.md 9.2).
export async function verifyPayment(orderId: string, token: string | undefined, values: PendingVerify): Promise<PayOutcome> {
  try {
    const { order } = await api.post<{ order: Order }>(`/orders/${orderId}/verify`, values, tokenHeader(token));
    clearPendingVerify(orderId);
    return PAID_STATUSES.includes(order.status) ? { status: "paid", order } : { status: "confirming" };
  } catch (error) {
    // If the server cannot be reached or cannot reach Razorpay, the money may still have moved, so keep waiting.
    if (error instanceof ApiError && (error.status === 0 || error.status >= 500)) return { status: "confirming" };
    throw error;
  }
}

// Used by the "confirming" page to retry a verification that was interrupted.
export async function verifyRemembered(orderId: string, token: string | undefined): Promise<PayOutcome | null> {
  const values = readPendingVerify(orderId);
  return values ? verifyPayment(orderId, token, values) : null;
}

export async function payForOrder(order: { id: string; number: string }, token: string | undefined): Promise<PayOutcome> {
  const { payment } = await api.post<{ payment: PaymentSession }>(`/orders/${order.id}/pay`, {}, tokenHeader(token));
  await loadRazorpay();

  const result = await openWindow(payment, `Order ${order.number}`);
  if (result.closed) return { status: "dismissed", failure: result.failure };

  rememberPendingVerify(order.id, result.values);
  return verifyPayment(order.id, token, result.values);
}
