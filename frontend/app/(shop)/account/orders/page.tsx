import type { Metadata } from "next";
import { Suspense } from "react";
import { OrdersView } from "@/components/shop/account/orders-view";
import { Skeleton } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "My orders", robots: { index: false } };

export const instant = false;

export default function OrdersPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-section" />}>
      <OrdersView />
    </Suspense>
  );
}
