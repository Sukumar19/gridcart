export type { StoreSettings } from "@/lib/admin-types";

export interface ShopImage {
  id: string;
  url: string;
  alt: string;
  width: number | null;
  height: number | null;
}

export interface ProductCardData {
  id: string;
  slug: string;
  name: string;
  isCustomizable: boolean;
  isFeatured: boolean;
  price: string;
  priceVaries: boolean;
  compareAtPrice: string | null;
  discountPercent: number | null;
  inStock: boolean;
  image: ShopImage | null;
}

export interface ProductsResponse {
  items: ProductCardData[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  sort: string;
}

export interface ShopCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  productCount: number;
}

export interface CategoryGroup {
  slug: string;
  name: string;
  categories: ShopCategory[];
}

export interface ProductVariantData {
  id: string;
  sku: string;
  color: string | null;
  colorHex: string | null;
  size: string | null;
  price: string;
  compareAtPrice: string | null;
  discountPercent: number | null;
  inStock: boolean;
  madeToOrder: boolean;
  stockLeft: number | null;
  isDefault: boolean;
}

export interface ProductPageData {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  isCustomizable: boolean;
  maxCustomImages: number | null;
  customizationNote: string | null;
  categories: { slug: string; name: string; group: string | null }[];
  images: (ShopImage & { variantId: string | null; isPrimary: boolean })[];
  variants: ProductVariantData[];
  related: ProductCardData[];
}
