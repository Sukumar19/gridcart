import type { Metadata } from "next";
import { Suspense } from "react";
import { OrderDetail } from "@/components/admin/orders/order-detail";
import { Skeleton } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Order" };

export const instant = false;

export default function AdminOrderPage({ params }: PageProps<"/admin/orders/[id]">) {
  return <Suspense fallback={<Skeleton className="h-96 w-full" />}>{params.then(({ id }) => <OrderDetail id={id} />)}</Suspense>;
}
