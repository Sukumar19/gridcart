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
