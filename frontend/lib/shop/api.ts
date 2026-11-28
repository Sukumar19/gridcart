import "server-only";
import { cacheLife } from "next/cache";
import type { CategoryGroup, ProductPageData, ProductsResponse, StoreSettings } from "./types";

// Server-side calls go straight to the API; API_URL can differ from the browser-facing address in production.
const API = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

async function read<T>(path: string): Promise<T> {
  const response = await fetch(`${API}/api${path}`, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`The shop data could not be loaded (${response.status}).`);
  return (await response.json()) as T;
}

// Catalogue data changes only when the owner edits it, so a minute of caching keeps pages fast without feeling stale.
export async function getCategories(): Promise<CategoryGroup[]> {
  "use cache";
  cacheLife("minutes");
  return (await read<{ groups: CategoryGroup[] }>("/categories")).groups;
}

export async function getProducts(query: string): Promise<ProductsResponse> {
  "use cache";
  cacheLife("minutes");
  return read<ProductsResponse>(`/products${query}`);
}

export async function getProduct(slug: string): Promise<ProductPageData | null> {
  "use cache";
  cacheLife("minutes");
  const response = await fetch(`${API}/api/products/${encodeURIComponent(slug)}`, { headers: { Accept: "application/json" } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`The product could not be loaded (${response.status}).`);
  return ((await response.json()) as { product: ProductPageData }).product;
}

export async function getStoreSettings(): Promise<StoreSettings> {
  "use cache";
  cacheLife("minutes");
  return read<StoreSettings>("/store/settings");
}
