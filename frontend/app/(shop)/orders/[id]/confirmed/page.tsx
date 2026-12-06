import type { Metadata } from "next";
import { Suspense } from "react";
import { ConfirmationView } from "@/components/shop/confirmation-view";
import { Container } from "@/components/shop/page-parts";
import { Skeleton } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Order confirmed", robots: { index: false } };

export const instant = false;

export default function ConfirmedPage({ params }: PageProps<"/orders/[id]/confirmed">) {
  return (
    <Container>
      <h1 className="sr-only">Order confirmation</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-section" />}>{params.then(({ id }) => <ConfirmationView orderId={id} />)}</Suspense>
    </Container>
  );
}
