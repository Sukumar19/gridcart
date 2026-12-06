import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountOrderView } from "@/components/shop/account/order-view";
import { Skeleton } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Order details", robots: { index: false } };

export const instant = false;

export default function AccountOrderPage({ params }: PageProps<"/account/orders/[id]">) {
  return <Suspense fallback={<Skeleton className="h-96 w-full rounded-section" />}>{params.then(({ id }) => <AccountOrderView orderId={id} />)}</Suspense>;
}
