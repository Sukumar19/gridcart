import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Container } from "@/components/shop/page-parts";
import { ProcessingView } from "@/components/shop/processing-view";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Confirming your payment", robots: { index: false } };

export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ProcessingPage({ searchParams }: PageProps<"/checkout/processing">) {
  return (
    <Container>
      <h1 className="sr-only">Your payment</h1>
      <Suspense fallback={<Skeleton className="mx-auto h-64 w-full max-w-xl rounded-section" />}>
        {searchParams.then((sp) => {
          const order = typeof sp.order === "string" ? sp.order : "";
          return UUID.test(order) ? (
            <ProcessingView orderId={order} />
          ) : (
            <EmptyState
              title="No order to show"
              action={
                <Link href="/products" className={buttonClass("primary")}>
                  Browse gifts
                </Link>
              }
            />
          );
        })}
      </Suspense>
    </Container>
  );
}
