const PREFIX = "gc_order_token:";
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

interface Stored {
  token: string;
  savedAt: number;
}

// A guest has no account, so the secret from checkout is the only way back to their order on this device.
// It is kept per order and forgotten after a week.
export function saveOrderToken(orderId: string, token: string) {
  try {
    const now = Date.now();
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(PREFIX)) continue;
      const entry = parse(localStorage.getItem(key));
      if (!entry || now - entry.savedAt > KEEP_MS) localStorage.removeItem(key);
    }
    localStorage.setItem(PREFIX + orderId, JSON.stringify({ token, savedAt: now } satisfies Stored));
  } catch {
    // Storage can be blocked (private mode); the order is still safe on the server and in the account.
  }
}

export function readOrderToken(orderId: string): string | undefined {
  try {
    return parse(localStorage.getItem(PREFIX + orderId))?.token;
  } catch {
    return undefined;
  }
}

function parse(raw: string | null): Stored | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Stored>;
    return typeof value.token === "string" && typeof value.savedAt === "number" ? { token: value.token, savedAt: value.savedAt } : null;
  } catch {
    return null;
  }
}

export const tokenHeader = (token: string | undefined): Record<string, string> | undefined => (token ? { "X-Order-Token": token } : undefined);

// After Razorpay says "paid", the three values are kept until the server has confirmed them, so a lost connection can be retried.
const VERIFY_PREFIX = "gc_pending_verify:";

export interface PendingVerify {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export function rememberPendingVerify(orderId: string, values: PendingVerify) {
  try {
    sessionStorage.setItem(VERIFY_PREFIX + orderId, JSON.stringify(values));
  } catch {
    // Nothing to do: the server's own checks (webhook, expiry job) still catch the payment.
  }
}

export function readPendingVerify(orderId: string): PendingVerify | null {
  try {
    const raw = sessionStorage.getItem(VERIFY_PREFIX + orderId);
    return raw ? (JSON.parse(raw) as PendingVerify) : null;
  } catch {
    return null;
  }
}

export function clearPendingVerify(orderId: string) {
  try {
    sessionStorage.removeItem(VERIFY_PREFIX + orderId);
  } catch {
    // Ignored for the same reason as above.
  }
}
