"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import useSWR from "swr";
import { ApiError } from "@/lib/api";
import { formatDateTime, variantLabel } from "@/lib/format";
import { PAID_STATUSES, UNPAID_STATUSES } from "@/lib/shop/cart-types";
import type { StoreSettings } from "@/lib/shop/types";
import { buttonClass } from "@/components/ui/button";
import { Banner, ErrorState, Skeleton } from "@/components/ui/feedback";
import { AlertIcon, CheckIcon } from "@/components/ui/icons";
import { PriceSummary } from "./price-summary";
import { useOrder } from "./use-order";

export function ConfirmationView({ orderId }: { orderId: string }) {
  const router = useRouter();
  const { order, error, loading, refresh } = useOrder(orderId);
  const { data: settings } = useSWR<StoreSettings>("/store/settings");

  const unpaid = order !== null && UNPAID_STATUSES.includes(order.status);
  useEffect(() => {
    if (unpaid) router.replace(`/checkout/processing?order=${orderId}`);
  }, [unpaid, orderId, router]);

  if (loading) return <Skeleton className="h-96 w-full rounded-section" />;

  if (error || !order) {
    const missing = error instanceof ApiError && error.status === 404;
    return missing ? (
      <div role="alert" className="mx-auto flex max-w-xl flex-col items-center gap-4 rounded-section bg-white p-8 text-center shadow-md">
        <AlertIcon width={36} height={36} className="text-danger" />
        <h2 className="text-2xl font-extrabold text-brown">We cannot find this order here</h2>
        <p className="text-ink">Orders are shown on the device where they were placed.</p>
        <Link href="/products" className={buttonClass("primary")}>
          Continue shopping
        </Link>
      </div>
    ) : (
      <ErrorState message="We could not load your order. Check your connection and try again." onRetry={() => void refresh()} />
    );
  }

  if (!PAID_STATUSES.includes(order.status)) return <Skeleton className="h-96 w-full rounded-section" />;

  const delivery = settings?.delivery;
  const support = settings?.store;
  const address = order.shippingAddress;

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col items-center gap-3 rounded-section bg-white p-8 text-center shadow-md">
        <span className="flex size-14 items-center justify-center rounded-full bg-success-tint text-success">
          <CheckIcon width={32} height={32} />
        </span>
        <h2 className="text-3xl font-extrabold text-brown">Thank you for your order</h2>
        <p className="text-lg text-ink">
          Your payment was received. Your order number is <strong className="text-brown">{order.number}</strong>.
        </p>
        <p className="max-w-xl text-muted">Keep this number if you need to contact us about your order.</p>
        {(order.status === "REFUND_PENDING" || order.status === "REFUNDED") && (
          <Banner tone="warning" title={order.status === "REFUNDED" ? "This order was refunded" : "A refund for this order is in progress"} />
        )}
        <Link href="/products" className={buttonClass("primary", "md", "mt-2")}>
          Continue shopping
        </Link>
      </section>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="items-heading" className="rounded-card bg-white p-5 shadow-sm md:p-6">
          <h2 id="items-heading" className="mb-4 text-xl font-bold text-brown">
            Your gifts
          </h2>
          <ul className="flex flex-col gap-5">
            {order.items.map((item) => (
              <li key={item.id} className="flex gap-4">
                <div className="relative size-20 shrink-0 overflow-hidden rounded-control bg-peach">
                  {item.imageUrl && <Image src={item.imageUrl} alt="" fill sizes="80px" className="object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-brown">{item.productName}</p>
                  <p className="text-sm text-muted">
                    {variantLabel(item) !== "Standard" && `${variantLabel(item)} · `}Quantity {item.quantity}
                  </p>
                  {item.photos.length > 0 && (
                    <ul className="mt-2 flex flex-wrap gap-2" aria-label="Your photos">
                      {item.photos.map((photo, index) => (
                        <li key={photo.id} className="relative size-12 overflow-hidden rounded-control bg-peach">
                          <Image src={photo.previewUrl} alt={`Your photo ${index + 1} for ${item.productName}`} fill unoptimized sizes="48px" className="object-cover" />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <aside aria-label="Order details" className="flex flex-col gap-6">
          <section className="rounded-card bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-xl font-bold text-brown">Summary</h2>
            <PriceSummary {...order.summary} />
          </section>

          <section className="rounded-card bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-xl font-bold text-brown">Delivery</h2>
            <address className="not-italic text-ink">
              <p className="font-semibold">{address.recipientName}</p>
              <p>{address.line1}</p>
              {address.line2 && <p>{address.line2}</p>}
              {address.landmark && <p>Landmark: {address.landmark}</p>}
              <p>
                {address.city}, {address.state} {address.postalCode}
              </p>
              <p>{address.phone}</p>
            </address>
            {delivery && delivery.minDays !== null && delivery.maxDays !== null && (
              <p className="mt-3 text-sm text-muted">We deliver across India in {delivery.minDays === delivery.maxDays ? delivery.minDays : `${delivery.minDays} to ${delivery.maxDays}`} days.</p>
            )}
            <p className="mt-3 text-sm text-muted">Placed on {formatDateTime(order.createdAt)} for {order.contact.email}.</p>
          </section>

          {(support?.supportEmail || support?.supportPhone) && (
            <section className="rounded-card bg-white p-5 shadow-sm">
              <h2 className="mb-2 text-xl font-bold text-brown">Need help?</h2>
              <p className="text-ink">
                {support.supportPhone && <span className="block">Call {support.supportPhone}</span>}
                {support.supportEmail && <span className="block">Email {support.supportEmail}</span>}
              </p>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
