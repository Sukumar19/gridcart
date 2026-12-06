"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import useSWR from "swr";
import { ApiError } from "@/lib/api";
import { formatDateTime, formatPhone, formatRupees, variantLabel } from "@/lib/format";
import type { CustomerOrder } from "@/lib/shop/account-types";
import { UNPAID_STATUSES } from "@/lib/shop/cart-types";
import { PAYMENT_METHOD_LABEL } from "@/lib/shop/order-status";
import { saveOrderToken } from "@/lib/shop/order-token";
import type { StoreSettings } from "@/lib/shop/types";
import { useLinkToken } from "@/lib/shop/use-link-token";
import { buttonClass } from "@/components/ui/button";
import { Banner, ErrorState, Skeleton } from "@/components/ui/feedback";
import { AlertIcon } from "@/components/ui/icons";
import { PriceSummary } from "../price-summary";
import { StatusChip } from "../status-chip";
import { useOrder } from "../use-order";
import { OrderTimeline } from "./order-timeline";

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-card bg-white p-5 shadow-sm md:p-6">
      <h2 className="mb-4 text-xl font-bold text-brown">{title}</h2>
      {children}
    </section>
  );
}

function Detail({ order, guestLink }: { order: CustomerOrder; guestLink: boolean }) {
  const { data: settings } = useSWR<StoreSettings>("/store/settings");
  const address = order.shippingAddress;
  const unpaid = UNPAID_STATUSES.includes(order.status);
  const support = settings?.store;
  const refunded = Number(order.refunds.processed);
  const refunding = Number(order.refunds.pending);
  const inProgress = !["DELIVERED", "CANCELLED", "REFUNDED"].includes(order.status) && !unpaid;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 rounded-section bg-white p-5 shadow-sm md:flex-row md:items-center md:justify-between md:p-6">
        <div>
          <h2 className="text-2xl font-extrabold text-brown">Order {order.number}</h2>
          <p className="text-muted">Placed on {formatDateTime(order.createdAt)}</p>
        </div>
        <StatusChip status={order.status} />
      </div>

      {unpaid && (
        <Banner tone="warning" title={order.status === "PAYMENT_FAILED" ? "Your payment did not go through" : "This order is waiting for payment"}>
          <Link href={`/checkout/processing?order=${order.id}`} className="font-semibold text-action underline underline-offset-4">
            Pay now
          </Link>{" "}
          while the order is held for you.
        </Banner>
      )}
      {order.cancelledAt && order.status !== "REFUNDED" && order.status !== "REFUND_PENDING" && <Banner tone="danger" title="This order was cancelled" />}
      {guestLink && <Banner tone="info">Anyone who has this link can see this order. Keep it to yourself.</Banner>}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card title="Your gifts">
            <ul className="flex flex-col gap-5">
              {order.items.map((item) => (
                <li key={item.id} className="flex gap-4">
                  <div className="relative size-20 shrink-0 overflow-hidden rounded-control bg-peach">
                    {item.imageUrl && <Image src={item.imageUrl} alt="" fill sizes="80px" className="object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-brown">{item.productName}</p>
                    <p className="text-sm text-muted">
                      {variantLabel(item) !== "Standard" && `${variantLabel(item)} · `}Quantity {item.quantity} · {formatRupees(item.unitPrice)} each
                    </p>
                    {item.photos.length > 0 && (
                      <ul className="mt-2 flex flex-wrap gap-2" aria-label="Your photos">
                        {item.photos.map((photo, index) => (
                          <li key={photo.id} className="relative size-14 overflow-hidden rounded-control bg-peach">
                            <Image src={photo.previewUrl} alt={`Your photo ${index + 1} for ${item.productName}`} fill unoptimized sizes="56px" className="object-cover" />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <p className="font-semibold">{formatRupees(item.lineTotal)}</p>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Progress">
            <OrderTimeline order={order} />
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Card title="Summary">
            <PriceSummary {...order.summary} />
          </Card>

          <Card title="Payment">
            {unpaid ? (
              <p>Not paid yet.</p>
            ) : (
              <div className="flex flex-col gap-1">
                <p>Paid{order.payment.method ? ` by ${PAYMENT_METHOD_LABEL[order.payment.method] ?? order.payment.method}` : ""}.</p>
                {refunded > 0 && <p className="font-semibold text-brown">{formatRupees(refunded)} refunded.</p>}
                {refunding > 0 && <p className="text-muted">A refund of {formatRupees(refunding)} is on its way. Banks usually take a few working days.</p>}
              </div>
            )}
          </Card>

          <Card title="Delivery">
            <address className="not-italic text-ink">
              <p className="font-semibold">{address.recipientName}</p>
              <p>{address.line1}</p>
              {address.line2 && <p>{address.line2}</p>}
              {address.landmark && <p>Landmark: {address.landmark}</p>}
              <p>
                {address.city}, {address.state} {address.postalCode}
              </p>
              <p>{formatPhone(address.phone)}</p>
            </address>

            {order.shipments.length > 0 ? (
              <ul className="mt-4 flex flex-col gap-3 border-t border-line/30 pt-4">
                {order.shipments.map((s, i) => (
                  <li key={i} className="flex flex-col gap-0.5">
                    <p className="font-semibold text-brown">Shipped with {s.carrier}</p>
                    <p className="break-all">Tracking number: {s.trackingNumber}</p>
                    {s.trackingUrl && (
                      <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer" className="w-fit font-semibold text-action underline underline-offset-4">
                        Track your parcel
                      </a>
                    )}
                    {s.deliveredAt && <p className="text-sm text-muted">Delivered {formatDateTime(s.deliveredAt)}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              inProgress && <p className="mt-4 border-t border-line/30 pt-4 text-sm text-muted">The courier details will appear here when your order ships.</p>
            )}
          </Card>

          <Card title="Need help?">
            <p className="text-ink">Tell us your order number, {order.number}, and we will sort it out.</p>
            <p className="mt-2 flex flex-col">
              {support?.supportPhone && <span>Call {support.supportPhone}</span>}
              {support?.supportEmail && <span>Email {support.supportEmail}</span>}
            </p>
            <Link href="/contact" className={buttonClass("secondary", "sm", "mt-3")}>
              Contact us
            </Link>
          </Card>
        </div>
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <div role="alert" className="mx-auto flex max-w-xl flex-col items-center gap-4 rounded-section bg-white p-8 text-center shadow-md">
      <AlertIcon width={36} height={36} className="text-danger" />
      <h2 className="text-2xl font-extrabold text-brown">We cannot find this order</h2>
      <p className="text-ink">Check that you are signed in to the account you ordered with, or use the link from your order email.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/login" className={buttonClass("primary")}>
          Sign in
        </Link>
        <Link href="/products" className={buttonClass("secondary")}>
          Continue shopping
        </Link>
      </div>
    </div>
  );
}

// An order seen from a signed-in account: the cookie is the proof of ownership.
export function AccountOrderView({ orderId }: { orderId: string }) {
  const { order, error, loading, refresh } = useOrder(orderId);
  if (loading) return <Skeleton className="h-96 w-full rounded-section" />;
  if (error instanceof ApiError && error.status === 404) return <NotFound />;
  if (error || !order) return <ErrorState message="We could not load your order. Check your connection and try again." onRetry={() => void refresh()} />;
  return <Detail order={order} guestLink={false} />;
}

// An order seen through the secret in an emailed link (or the one this device saved at checkout), for guests.
export function TrackOrderView({ orderId }: { orderId: string }) {
  const fromLink = useLinkToken();
  const { order, error, loading, refresh } = useOrder(orderId, { linkToken: fromLink });

  // Keep the secret on this device, so the page still works after a reload without the # part.
  useEffect(() => {
    if (fromLink) saveOrderToken(orderId, fromLink);
  }, [fromLink, orderId]);

  if (loading) return <Skeleton className="h-96 w-full rounded-section" />;
  if (error instanceof ApiError && error.status === 404) return <NotFound />;
  if (error || !order) return <ErrorState message="We could not load your order. Check your connection and try again." onRetry={() => void refresh()} />;
  return <Detail order={order} guestLink />;
}
