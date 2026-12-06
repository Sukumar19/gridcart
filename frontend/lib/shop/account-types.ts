import type { Order, OrderStatus } from "./cart-types";

// Shapes of the account API responses (see docs/PROJECT_STATUS.md section 7).

export interface SavedAddress {
  id: string;
  label: "HOME" | "WORK" | "OTHER";
  recipientName: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  postalCode: string;
  isDefault: boolean;
}

export interface MyOrderRow {
  id: string;
  number: string;
  status: OrderStatus;
  paymentStatus: Order["paymentStatus"];
  createdAt: string;
  total: string;
  itemCount: number;
  items: { id: string; name: string; quantity: number; imageUrl: string | null }[];
}

export interface MyOrders {
  items: MyOrderRow[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Shipment {
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
}

// What a customer, or a guest with the tracking link, sees of an order.
export interface CustomerOrder extends Order {
  paidAt: string | null;
  cancelledAt: string | null;
  timeline: { status: OrderStatus; at: string }[];
  shipments: Shipment[];
  payment: { method: string | null };
  refunds: { processed: string; pending: string };
}
