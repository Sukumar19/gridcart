export type ProductStatus = "DRAFT" | "ACTIVE" | "ARCHIVED";

export interface Issue {
  code: string;
  message: string;
}

export interface Readiness {
  canPublish: boolean;
  issues: Issue[];
  warnings: Issue[];
}

export interface CategoryRef {
  id: string;
  slug: string;
  name: string;
  group: string | null;
}

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ProductListItem {
  id: string;
  slug: string;
  name: string;
  status: ProductStatus;
  isFeatured: boolean;
  isCustomizable: boolean;
  gstRate: string | null;
  priceMin: string | null;
  priceMax: string | null;
  variantCount: number;
  activeVariantCount: number;
  stockTotal: number;
  lowStock: boolean;
  imageCount: number;
  image: string | null;
  categories: CategoryRef[];
  readiness: Readiness;
  updatedAt: string;
}

export interface ProductList extends Paged<ProductListItem> {
  statusCounts: Record<ProductStatus, number>;
}

export interface Variant {
  id: string;
  sku: string;
  color: string | null;
  colorHex: string | null;
  size: string | null;
  price: string;
  compareAtPrice: string | null;
  trackInventory: boolean;
  stockQuantity: number;
  lowStockThreshold: number;
  isDefault: boolean;
  isActive: boolean;
}

export interface ProductImage {
  id: string;
  url: string;
  altText: string | null;
  width: number | null;
  height: number | null;
  isPrimary: boolean;
  sortOrder: number;
  variantId: string | null;
}

export interface ProductDetail {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  status: ProductStatus;
  isFeatured: boolean;
  isCustomizable: boolean;
  maxCustomImages: number;
  customizationNote: string | null;
  hsnCode: string | null;
  gstRate: string | null;
  createdAt: string;
  updatedAt: string;
  categories: CategoryRef[];
  variants: Variant[];
  images: ProductImage[];
  readiness: Readiness;
}

export interface AdminCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
}

export interface AdminCategoryGroup extends AdminCategory {
  categories: AdminCategory[];
}

export type StockState = "OK" | "LOW" | "OUT" | "MADE_TO_ORDER";

export interface InventoryRow {
  variantId: string;
  sku: string;
  color: string | null;
  size: string | null;
  price: string;
  isActive: boolean;
  trackInventory: boolean;
  stockQuantity: number;
  lowStockThreshold: number;
  state: StockState;
  product: { id: string; name: string; slug: string; status: ProductStatus };
}

export interface InventoryList extends Paged<InventoryRow> {
  summary: { out: number; low: number };
}

export interface StockChange {
  variantId: string;
  stockBefore: number;
  stockAfter: number;
  change: number;
}

export interface StockHistoryEntry {
  id: string;
  change: number;
  stockAfter: number;
  reason: "RESERVED" | "RELEASED" | "RESTOCK" | "ADJUSTMENT" | "RETURN";
  note: string | null;
  orderId: string | null;
  createdAt: string;
  createdBy: { id: string; name: string } | null;
}

export interface StockHistory extends Paged<StockHistoryEntry> {
  variant: { id: string; sku: string; productName: string; stockQuantity: number };
}

export interface CustomerListItem {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  orderCount: number;
  totalSpent: string;
}

export interface CustomerDetail {
  id: string;
  name: string;
  firstName: string;
  lastName: string | null;
  email: string;
  phone: string | null;
  isActive: boolean;
  emailVerified: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  orderCount: number;
  totalSpent: string;
  addresses: {
    id: string;
    label: string;
    recipientName: string;
    phone: string;
    line1: string;
    line2: string | null;
    landmark: string | null;
    city: string;
    state: string;
    postalCode: string;
    isDefault: boolean;
  }[];
  recentOrders: {
    id: string;
    orderNumber: number;
    status: string;
    paymentStatus: string;
    totalAmount: string;
    createdAt: string;
  }[];
}

export interface StoreSettings {
  shipping: { flatFee: number; freeAbove: number | null; currency: string };
  delivery: { minDays: number | null; maxDays: number | null; productionDays: number | null };
  store: {
    displayName: string;
    legalName: string | null;
    gstin: string | null;
    address: {
      line1: string;
      line2: string | null;
      city: string;
      state: string;
      postalCode: string;
      country: string;
    };
    supportEmail: string | null;
    supportPhone: string | null;
  };
}

export interface SessionUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string | null;
  role: "CUSTOMER" | "ADMIN";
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

export type PaymentStatus = "PENDING" | "PAID" | "FAILED" | "PARTIALLY_REFUNDED" | "REFUNDED";

export type OrderTab = "action" | "shipped" | "delivered" | "cancelled" | "all";

export interface AdminOrderRow {
  id: string;
  number: string;
  createdAt: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  total: string;
  customer: { name: string; email: string; phone: string; isGuest: boolean };
  itemCount: number;
  items: { id: string; name: string; quantity: number; imageUrl: string | null }[];
}

export interface AdminOrderList extends Paged<AdminOrderRow> {
  counts: Record<OrderTab, number>;
}

export interface OrderPhoto {
  id: string;
  width: number;
  height: number;
  mimeType: string;
  sizeBytes: number;
  previewUrl: string;
}

export interface AdminOrderItem {
  id: string;
  productId: string;
  variantId: string;
  productName: string;
  sku: string;
  color: string | null;
  size: string | null;
  imageUrl: string | null;
  unitPrice: string;
  quantity: number;
  lineTotal: string;
  photos: OrderPhoto[];
}

export interface OrderAddress {
  recipientName: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  postalCode: string;
}

export interface OrderPayment {
  id: string;
  gatewayOrderId: string;
  gatewayPaymentId: string | null;
  status: "CREATED" | "AUTHORIZED" | "CAPTURED" | "FAILED";
  method: string | null;
  amount: string;
  failureReason: string | null;
  createdAt: string;
  verifiedAt: string | null;
}

export interface OrderRefund {
  id: string;
  amount: string;
  status: "PENDING" | "PROCESSED" | "FAILED";
  reason: string | null;
  gatewayRefundId: string | null;
  createdAt: string;
  processedAt: string | null;
  initiatedBy: string | null;
}

export interface OrderShipment {
  id: string;
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
}

export interface OrderHistoryEntry {
  id: string;
  from: OrderStatus | null;
  to: OrderStatus;
  note: string | null;
  at: string;
  by: string | null;
}

export interface AdminOrderDetail {
  id: string;
  number: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  createdAt: string;
  paidAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  expiresAt: string | null;
  contact: { email: string; phone: string };
  shippingAddress: OrderAddress;
  customerNote: string | null;
  adminNote: string | null;
  paymentNeedsReview: boolean;
  customer: { id: string; name: string; email: string } | null;
  items: AdminOrderItem[];
  summary: { subtotal: string; shipping: string; taxIncluded: string; total: string; currency: string };
  payments: OrderPayment[];
  refunds: OrderRefund[];
  shipments: OrderShipment[];
  history: OrderHistoryEntry[];
  actions: {
    next: { to: "CONFIRMED" | "PACKED" | "SHIPPED" | "DELIVERED"; label: string; needsTracking: boolean } | null;
    cancel: "UNPAID" | "REFUND" | null;
    canRefund: boolean;
    fullRefundAllowed: boolean;
    refundable: string;
  };
}

export interface DashboardData {
  today: { orders: number; revenue: string; refunds: string };
  month: { orders: number; revenue: string; refunds: string };
  needsAction: { toConfirm: number; toPack: number; toShip: number; refundsPending: number };
  lowStock: { out: number; low: number; items: InventoryRow[] };
  recentOrders: { id: string; number: string; status: OrderStatus; paymentStatus: PaymentStatus; total: string; email: string; paidAt: string }[];
  chart: { day: string; revenue: string; orders: number }[];
}

export interface SalesData {
  range: { from: string; to: string };
  totals: { orders: number; grossRevenue: string; refunds: string; netRevenue: string; averageOrderValue: string };
  byType: { name: string; units: number; sales: string }[];
  topProducts: { id: string; name: string; units: number; sales: string }[];
  ordersByStatus: { status: OrderStatus; count: number }[];
  paymentMethods: { method: string; payments: number; amount: string }[];
}
