import type { Metadata } from "next";
import { Suspense } from "react";
import { Breadcrumbs, Container } from "@/components/shop/page-parts";
import { TrackOrderView } from "@/components/shop/account/order-view";
import { Skeleton } from "@/components/ui/feedback";

// The secret to open the order is in the part of the link after the #, which is never sent to a server or shared in a Referer.
export const metadata: Metadata = { title: "Track your order", robots: { index: false }, referrer: "no-referrer" };

export const instant = false;

export default function TrackOrderPage({ params }: PageProps<"/track/[id]">) {
  return (
    <Container>
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Track your order" }]} />
      <h1 className="mb-6 text-3xl font-extrabold text-brown md:text-4xl">Track your order</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-section" />}>{params.then(({ id }) => <TrackOrderView orderId={id} />)}</Suspense>
    </Container>
  );
}
