"use client";

import { useSyncExternalStore } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import type { Order } from "@/lib/shop/cart-types";
import { readOrderToken, tokenHeader } from "@/lib/shop/order-token";

const noSubscription = () => () => {};

// The guest token lives in this browser. null means "not read yet" (during the server render), "" means there is none,
// which is the normal case for a signed-in customer whose account is the proof of ownership.
export function useOrderToken(orderId: string): string | null {
  return useSyncExternalStore(
    noSubscription,
    () => readOrderToken(orderId) ?? "",
    () => null,
  );
}

export function useOrder(orderId: string, options: { poll?: boolean } = {}) {
  const token = useOrderToken(orderId);
  const swr = useSWR<{ order: Order }>(
    token === null ? null : ["order", orderId, token],
    () => api.get<{ order: Order }>(`/orders/${orderId}`, tokenHeader(token || undefined)),
    { refreshInterval: options.poll ? 2500 : 0, revalidateOnFocus: true },
  );
  return { token: token || undefined, tokenKnown: token !== null, order: swr.data?.order ?? null, error: swr.error as Error | undefined, loading: token === null || swr.isLoading, refresh: swr.mutate };
}
