"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { AdminOrderDetail, AdminOrderItem } from "@/lib/admin-types";
import { formatDateTime, formatRupees, variantLabel } from "@/lib/format";
import { Button, buttonClass } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Banner, Chip, ErrorState, Skeleton, useToast } from "@/components/ui/feedback";
import { TextAreaField } from "@/components/ui/fields";
import { ChevronLeftIcon, CopyIcon, DownloadIcon, PrintIcon } from "@/components/ui/icons";
import { Section } from "@/components/ui/layout";
import { Thumb } from "../products/common";
import { CancelDialog, RefundDialog, ShipDialog } from "./order-dialogs";
import { addressLines, orderStatusLabel, OrderStatusChip, PaymentStatusChip } from "./status";

type DialogName = "ship" | "deliver" | "cancel" | "refund" | null;

const hasOpenRefund = (order: AdminOrderDetail) => order.status === "REFUND_PENDING" || order.refunds.some((r) => r.status === "PENDING");

function Items({ order }: { order: AdminOrderDetail }) {
  const { summary } = order;
  return (
    <Section title="Items">
      <ul className="divide-y divide-line/20">
        {order.items.map((item) => (
          <ItemRow key={item.id} item={item} />
        ))}
      </ul>
      <dl className="mt-4 ml-auto grid max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 border-t border-line/30 pt-4">
        <dt className="text-muted">Items</dt>
        <dd className="text-right">{formatRupees(summary.subtotal)}</dd>
        <dt className="text-muted">Shipping</dt>
        <dd className="text-right">{Number(summary.shipping) === 0 ? "Free" : formatRupees(summary.shipping)}</dd>
        <dt className="font-bold text-brown">Total</dt>
        <dd className="text-right font-bold text-brown">{formatRupees(summary.total)}</dd>
        <dt className="text-sm text-muted">GST included</dt>
        <dd className="text-right text-sm text-muted">{formatRupees(summary.taxIncluded)}</dd>
      </dl>
    </Section>
  );
}

function ItemRow({ item }: { item: AdminOrderItem }) {
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex gap-3">
        <Thumb src={item.imageUrl} alt="" size={64} />
        <div className="min-w-0 flex-1">
          <Link href={`/admin/products/${item.productId}`} className="font-semibold text-brown underline-offset-2 hover:underline">
            {item.productName}
          </Link>
          <p className="text-sm text-muted">
            {variantLabel(item)} · {item.sku}
          </p>
          <p className="text-sm">
            {item.quantity} × {formatRupees(item.unitPrice)}
          </p>
        </div>
        <p className="font-semibold">{formatRupees(item.lineTotal)}</p>
      </div>

      {item.photos.length > 0 && (
        <div className="rounded-control bg-peach/60 p-3">
          <p className="mb-2 text-sm font-semibold text-brown">
            Customer {item.photos.length === 1 ? "photo" : "photos"} to print ({item.photos.length})
          </p>
          <ul className="flex flex-wrap gap-4">
            {item.photos.map((photo, index) => (
              <li key={photo.id} className="flex flex-col gap-1.5">
                <a
                  href={photo.previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open customer photo ${index + 1} of ${item.productName} full size`}
                  className="relative block size-28 overflow-hidden rounded-control bg-white"
                >
                  <Image src={photo.previewUrl} alt={`Customer photo ${index + 1} for ${item.productName}`} fill unoptimized sizes="112px" className="object-cover" />
                </a>
                <a
                  href={`${photo.previewUrl}?download=1`}
                  aria-label={`Download customer photo ${index + 1} of ${item.productName}`}
                  className="inline-flex items-center gap-1 text-sm font-medium text-action underline"
                >
                  <DownloadIcon width={16} height={16} /> Download
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

function Payments({ order }: { order: AdminOrderDetail }) {
  const processed = order.refunds.filter((r) => r.status === "PROCESSED").reduce((sum, r) => sum + Number(r.amount), 0);
  return (
    <Section title="Payment and refunds">
      <div className="flex flex-col gap-5">
        {order.payments.length === 0 ? (
          <p className="text-muted">No payment was started for this order.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <caption className="sr-only">Payment attempts</caption>
              <thead className="text-muted">
                <tr className="border-b border-line/30">
                  <th scope="col" className="py-2 pr-3 font-semibold">Started</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Result</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Method</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Amount</th>
                  <th scope="col" className="py-2 font-semibold">Razorpay ids</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/20">
                {order.payments.map((p) => (
                  <tr key={p.id} className="align-top">
                    <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(p.createdAt)}</td>
                    <td className="py-2 pr-3">
                      {p.status === "CAPTURED" ? "Paid" : p.status === "FAILED" ? "Failed" : p.status === "AUTHORIZED" ? "Authorised" : "Not completed"}
                      {p.failureReason && <span className="block text-muted">{p.failureReason}</span>}
                    </td>
                    <td className="py-2 pr-3">{p.method ?? "–"}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{formatRupees(p.amount)}</td>
                    <td className="py-2 break-all text-muted">
                      {p.gatewayPaymentId ?? "No payment id"}
                      <span className="block">{p.gatewayOrderId}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {order.refunds.length > 0 && (
          <div>
            <h3 className="mb-2 font-bold text-brown">Refunds</h3>
            <ul className="flex flex-col gap-2">
              {order.refunds.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 rounded-control bg-peach/60 p-3 text-sm">
                  <div>
                    <p className="font-semibold">{formatRupees(r.amount)}</p>
                    <p className="text-muted">
                      {formatDateTime(r.createdAt)}
                      {r.initiatedBy && ` · by ${r.initiatedBy}`}
                    </p>
                    {r.reason && <p>{r.reason}</p>}
                  </div>
                  <Chip tone={r.status === "PROCESSED" ? "success" : r.status === "FAILED" ? "danger" : "warning"}>
                    {r.status === "PROCESSED" ? "Refunded" : r.status === "FAILED" ? "Failed" : "In progress"}
                  </Chip>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-muted">Refunded so far: {formatRupees(processed)}</p>
          </div>
        )}
      </div>
    </Section>
  );
}

function Timeline({ order }: { order: AdminOrderDetail }) {
  return (
    <Section title="History">
      <ol className="flex flex-col gap-4">
        {[...order.history].reverse().map((h) => (
          <li key={h.id} className="flex flex-col gap-0.5 border-l-2 border-line pl-4">
            <p className="font-semibold text-brown">{h.from === h.to ? "Update" : orderStatusLabel(h.to)}</p>
            {h.note && <p>{h.note}</p>}
            <p className="text-sm text-muted">
              {formatDateTime(h.at)} · {h.by ?? "System"}
            </p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function AdminNote({ order, onSaved }: { order: AdminOrderDetail; onSaved: (result: { order: AdminOrderDetail }) => void }) {
  const toast = useToast();
  const [text, setText] = useState(order.adminNote ?? "");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const changed = text.trim() !== (order.adminNote ?? "");

  async function save() {
    setBusy(true);
    setError(undefined);
    try {
      onSaved(await api.patch<{ order: AdminOrderDetail }>(`/admin/orders/${order.id}`, { adminNote: text.trim() }));
      toast.success("Note saved");
    } catch (err) {
      setError(err instanceof ApiError && err.fieldErrors.adminNote ? err.fieldErrors.adminNote : errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Internal note" description="Only admins see this.">
      <div className="flex flex-col gap-3">
        <TextAreaField label="Note" hideLabel value={text} error={error} maxLength={2000} onChange={(e) => setText(e.target.value)} />
        <div>
          <Button variant="secondary" size="sm" onClick={() => void save()} disabled={!changed} loading={busy}>
            Save note
          </Button>
        </div>
      </div>
    </Section>
  );
}

export function OrderDetail({ id }: { id: string }) {
  const toast = useToast();
  const { mutate: mutateAny } = useSWRConfig();
  const { data, error, mutate } = useSWR<{ order: AdminOrderDetail }>(`/admin/orders/${id}`, {
    // While a refund is with Razorpay the page checks now and then, so the admin sees it finish.
    refreshInterval: (latest) => (latest && hasOpenRefund(latest.order) ? 20_000 : 0),
  });
  const [dialog, setDialog] = useState<DialogName>(null);
  const [busy, setBusy] = useState(false);

  if (error && !data) return <ErrorState message={error.message} onRetry={() => void mutate()} />;
  if (!data) return <Skeleton className="h-96 w-full" />;
  const order = data.order;
  const { actions } = order;
  const address = order.shippingAddress;

  function applyResult(result: { order: AdminOrderDetail }, message: string) {
    void mutate(result, { revalidate: false });
    // The order list and the dashboard show this order too, so they fetch fresh numbers next time.
    void mutateAny((key) => typeof key === "string" && (key.startsWith("/admin/orders?") || key === "/admin/orders" || key.startsWith("/admin/dashboard")));
    toast.success(message);
  }

  async function advance(to: "CONFIRMED" | "PACKED" | "DELIVERED") {
    setBusy(true);
    try {
      applyResult(await api.post<{ order: AdminOrderDetail }>(`/admin/orders/${order.id}/advance`, { to }), to === "DELIVERED" ? "Marked as delivered" : "Order updated");
    } catch (err) {
      toast.error(errorMessage(err));
      // Someone else may have moved the order already; show it as it is now.
      if (err instanceof ApiError && err.status === 409) void mutate();
    } finally {
      setBusy(false);
    }
  }

  function onNext() {
    const next = actions.next;
    if (!next) return;
    if (next.to === "SHIPPED") setDialog("ship");
    else if (next.to === "DELIVERED") setDialog("deliver");
    else void advance(next.to);
  }

  const addressText = [address.recipientName, ...addressLines(address).filter(Boolean), `Phone: ${address.phone}`].join("\n");

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(addressText);
      toast.success("Address copied");
    } catch {
      toast.error("Could not copy. Select the address and copy it by hand.");
    }
  }

  const unpaid = order.status === "PENDING_PAYMENT" || order.status === "PAYMENT_FAILED";
  const failedRefund = order.refunds.some((r) => r.status === "FAILED") && order.refunds.every((r) => r.status !== "PENDING");

  return (
    <>
      <div className="flex flex-col gap-6 print:hidden">
        <div className="flex flex-col gap-4">
          <Link href="/admin/orders" className="inline-flex w-fit items-center gap-1 font-medium text-action underline-offset-2 hover:underline">
            <ChevronLeftIcon width={18} height={18} /> All orders
          </Link>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex flex-col gap-2">
              <h1 className="text-3xl font-extrabold text-brown">Order {order.number}</h1>
              <div className="flex flex-wrap items-center gap-2">
                <OrderStatusChip status={order.status} />
                <PaymentStatusChip status={order.paymentStatus} />
                <span className="text-sm text-muted">Placed {formatDateTime(order.createdAt)}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              {actions.next && (
                <Button onClick={onNext} loading={busy}>
                  {actions.next.label}
                </Button>
              )}
              {actions.canRefund && (
                <Button variant="secondary" onClick={() => setDialog("refund")}>
                  Refund
                </Button>
              )}
              {actions.cancel && (
                <Button variant="secondary" className="border-danger text-danger hover:bg-danger-tint" onClick={() => setDialog("cancel")}>
                  Cancel order
                </Button>
              )}
            </div>
          </div>
        </div>

        {unpaid && !order.paymentNeedsReview && (
          <Banner tone="info" title="Waiting for payment">
            {order.expiresAt
              ? `If it is not paid by ${formatDateTime(order.expiresAt)}, the order is cancelled and the items go back in stock.`
              : "Unpaid orders are cancelled automatically and the items go back in stock."}
          </Banner>
        )}
        {order.cancelledAt && (
          <Banner tone="danger" title={order.status === "CANCELLED" ? "Cancelled" : order.status === "REFUNDED" ? "Cancelled and refunded" : "Cancelled, refund in progress"}>
            {order.cancellationReason}
          </Banner>
        )}
        {order.status === "REFUND_PENDING" && !failedRefund && (
          <Banner tone="warning" title="Refund in progress">
            Razorpay is returning the money. This page checks by itself and updates when it is done.
          </Banner>
        )}
        {failedRefund && order.status === "REFUND_PENDING" && (
          <Banner tone="danger" title="The refund did not go through">
            Razorpay could not complete it. Press Refund to try again, or check the Razorpay dashboard.
          </Banner>
        )}
        {order.paymentNeedsReview && (
          <Banner tone="danger" title="A payment arrived that does not match this order">
            Razorpay took money for this order but the amount is different from the total. Check the payment in the Razorpay dashboard and refund it there. Once it is refunded, this order is cancelled automatically.
          </Banner>
        )}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex min-w-0 flex-col gap-6">
            {order.customerNote && (
              <Banner tone="warning" title="Note from the customer">
                <p className="whitespace-pre-wrap">{order.customerNote}</p>
              </Banner>
            )}
            <Items order={order} />
            <Payments order={order} />
            <Timeline order={order} />
          </div>

          <div className="flex min-w-0 flex-col gap-6">
            <Section title="Customer">
              <div className="flex flex-col gap-1">
                <p className="font-semibold">{order.customer?.name ?? address.recipientName}</p>
                {!order.customer && <p className="text-sm text-muted">Guest checkout (no account)</p>}
                <a href={`mailto:${order.contact.email}`} className="w-fit break-all font-medium text-action underline">
                  {order.contact.email}
                </a>
                <a href={`tel:${order.contact.phone}`} className="w-fit font-medium text-action underline">
                  {order.contact.phone}
                </a>
              </div>
            </Section>

            <Section title="Deliver to">
              <address className="flex flex-col gap-0.5 not-italic">
                <span className="font-semibold">{address.recipientName}</span>
                {addressLines(address)
                  .filter(Boolean)
                  .map((line) => (
                    <span key={line}>{line}</span>
                  ))}
                <span className="mt-1 text-muted">Phone: {address.phone}</span>
              </address>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => void copyAddress()}>
                  <CopyIcon width={18} height={18} /> Copy
                </Button>
                <button type="button" onClick={() => window.print()} className={buttonClass("secondary", "sm")}>
                  <PrintIcon width={18} height={18} /> Print label
                </button>
              </div>
            </Section>

            <Section title="Shipment">
              {order.shipments.length === 0 ? (
                <p className="text-muted">Not shipped yet.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {order.shipments.map((s) => (
                    <li key={s.id} className="flex flex-col gap-0.5">
                      <p className="font-semibold">{s.carrier}</p>
                      <p className="break-all">Tracking number: {s.trackingNumber}</p>
                      {s.trackingUrl && (
                        <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer" className="w-fit font-medium text-action underline">
                          Open tracking page
                        </a>
                      )}
                      {s.shippedAt && <p className="text-sm text-muted">Shipped {formatDateTime(s.shippedAt)}</p>}
                      {s.deliveredAt && <p className="text-sm text-muted">Delivered {formatDateTime(s.deliveredAt)}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <AdminNote key={order.adminNote ?? ""} order={order} onSaved={(result) => void mutate(result, { revalidate: false })} />
          </div>
        </div>
      </div>

      {/* Printed instead of the page: just what is needed to pack and post the parcel. */}
      <section className="hidden print:block">
        <p className="text-lg">Order</p>
        <p className="mb-4 text-4xl font-extrabold">{order.number}</p>
        <p className="text-2xl font-bold">{address.recipientName}</p>
        {addressLines(address)
          .filter(Boolean)
          .map((line) => (
            <p key={line} className="text-xl">
              {line}
            </p>
          ))}
        <p className="mt-2 text-xl font-bold">Phone: {address.phone}</p>
        <p className="mt-6 text-lg">
          Contents: {order.items.map((item) => `${item.quantity} × ${item.productName}`).join(", ")}
        </p>
      </section>

      <ShipDialog order={order} open={dialog === "ship"} onClose={() => setDialog(null)} onDone={applyResult} />
      <CancelDialog order={order} open={dialog === "cancel"} onClose={() => setDialog(null)} onDone={applyResult} />
      <RefundDialog order={order} open={dialog === "refund"} onClose={() => setDialog(null)} onDone={applyResult} />
      <ConfirmDialog
        open={dialog === "deliver"}
        title="Mark as delivered?"
        message={<p>Do this once the parcel has reached {address.recipientName}. It cannot be undone.</p>}
        confirmLabel="Mark delivered"
        onConfirm={async () => {
          await advance("DELIVERED");
          setDialog(null);
        }}
        onClose={() => setDialog(null)}
      />
    </>
  );
}
