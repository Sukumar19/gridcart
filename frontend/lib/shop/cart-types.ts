// Shapes of the cart and order API responses (see docs/PROJECT_STATUS.md section 7).

export interface CartPhoto {
  id: string;
  width: number | null;
  height: number | null;
  mimeType: string;
  sizeBytes: number;
  // Private: shown only to the owner of the cart, through the API with the visitor's cookie.
  previewUrl: string;
}

export type CartAvailability =
  | { ok: true }
  | { ok: false; reason: "UNAVAILABLE" | "SOLD_OUT" | "NOT_ENOUGH_STOCK" | "PHOTOS_MISSING"; stockLeft?: number };

export interface CartItem {
  id: string;
  quantity: number;
  unitPrice: string;
  compareAtPrice: string | null;
  lineTotal: string;
  product: {
    id: string;
    slug: string;
    name: string;
    isCustomizable: boolean;
    maxCustomImages: number | null;
    imageUrl: string | null;
  };
  variant: { id: string; sku: string; color: string | null; colorHex: string | null; size: string | null };
  photos: CartPhoto[];
  availability: CartAvailability;
}

export interface CartSummary {
  itemCount: number;
  subtotal: string;
  shipping: string;
  taxIncluded: string;
  total: string;
  freeShipping: { threshold: string | null; remaining: string | null; achieved: boolean };
  issues: number;
  canCheckout: boolean;
}

export interface Cart {
  items: CartItem[];
  summary: CartSummary;
}

export type OrderStatus =
  | "PENDING_PAYMENT"
  | "PAYMENT_FAILED"
  | "PAID"
  | "CONFIRMED"
  | "PACKED"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED"
  | "REFUND_PENDING"
  | "REFUNDED";

export interface ShippingAddress {
  recipientName: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: "IN";
}

export interface OrderItem {
  id: string;
  productName: string;
  sku: string;
  color: string | null;
  size: string | null;
  imageUrl: string | null;
  unitPrice: string;
  quantity: number;
  lineTotal: string;
  photos: CartPhoto[];
}

export interface Order {
  id: string;
  orderNumber: number;
  number: string;
  status: OrderStatus;
  paymentStatus: "PENDING" | "PAID" | "FAILED" | "PARTIALLY_REFUNDED" | "REFUNDED";
  createdAt: string;
  expiresAt: string | null;
  contact: { email: string; phone: string };
  shippingAddress: ShippingAddress;
  customerNote: string | null;
  items: OrderItem[];
  summary: { subtotal: string; shipping: string; taxIncluded: string; total: string; currency: string };
}

// What Razorpay Checkout needs; the key secret never reaches the browser.
export interface PaymentSession {
  keyId: string;
  gatewayOrderId: string;
  amount: number;
  currency: string;
  prefill: { email: string; contact: string };
}

// An order the customer has paid for, whatever has happened to it since.
export const PAID_STATUSES: readonly OrderStatus[] = ["PAID", "CONFIRMED", "PACKED", "SHIPPED", "DELIVERED", "REFUND_PENDING", "REFUNDED"];
export const UNPAID_STATUSES: readonly OrderStatus[] = ["PENDING_PAYMENT", "PAYMENT_FAILED"];
