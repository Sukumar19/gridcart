"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import useSWR, { SWRConfig } from "swr";
import { api, fetcher } from "@/lib/api";
import type { Cart } from "@/lib/shop/cart-types";
import { ToastProvider } from "@/components/ui/feedback";

const CART_KEY = "/cart";

interface AddInput {
  variantId: string;
  quantity: number;
  designAssetIds?: string[];
}

interface CartApi {
  cart: Cart | null;
  // Items in the cart, shown on the header icon. Zero until the cart has loaded.
  count: number;
  loading: boolean;
  failed: boolean;
  add: (input: AddInput) => Promise<void>;
  setQuantity: (itemId: string, quantity: number) => Promise<void>;
  remove: (itemId: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const CartContext = createContext<CartApi | null>(null);

export function useCart(): CartApi {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart must be used inside ShopProviders");
  return value;
}

function CartProvider({ children }: { children: ReactNode }) {
  const { data, error, isLoading, mutate } = useSWR<{ cart: Cart }>(CART_KEY);

  // Every cart change answers with the whole cart, so the screen can show it without asking again.
  const apply = useCallback(
    async (call: () => Promise<{ cart: Cart }>) => {
      await mutate(await call(), { revalidate: false });
    },
    [mutate],
  );

  const value = useMemo<CartApi>(
    () => ({
      cart: data?.cart ?? null,
      count: data?.cart.summary.itemCount ?? 0,
      loading: isLoading,
      failed: Boolean(error) && !data,
      add: (input) => apply(() => api.post("/cart/items", input)),
      setQuantity: (itemId, quantity) => apply(() => api.patch(`/cart/items/${itemId}`, { quantity })),
      remove: (itemId) => apply(() => api.delete(`/cart/items/${itemId}`)),
      refresh: async () => {
        await mutate();
      },
    }),
    [apply, data, error, isLoading, mutate],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function ShopProviders({ children }: { children: ReactNode }) {
  return (
    <SWRConfig value={{ fetcher, revalidateOnFocus: true, shouldRetryOnError: false }}>
      <ToastProvider>
        <CartProvider>{children}</CartProvider>
      </ToastProvider>
    </SWRConfig>
  );
}

export interface ShopUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string | null;
  phone: string | null;
  role: "CUSTOMER" | "ADMIN";
  emailVerified: boolean;
}

// The signed-in customer, or null for a guest. Checkout works for both.
export function useMe(): ShopUser | null {
  return useMeState().me;
}

// ready is false only until the first answer arrives, so pages can avoid flashing "sign in" at someone who is signed in.
export function useMeState(): { me: ShopUser | null; ready: boolean } {
  const { data, error } = useSWR<{ user: ShopUser }>("/auth/me", { revalidateOnFocus: false });
  return { me: data?.user ?? null, ready: data !== undefined || error !== undefined };
}
