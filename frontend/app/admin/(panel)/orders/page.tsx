import type { Metadata } from "next";
import { Suspense } from "react";
import { OrdersScreen } from "@/components/admin/orders/orders-screen";

export const metadata: Metadata = { title: "Orders" };

export const instant = false;

export default function AdminOrdersPage() {
  return (
    <Suspense fallback={null}>
      <OrdersScreen />
    </Suspense>
  );
}
