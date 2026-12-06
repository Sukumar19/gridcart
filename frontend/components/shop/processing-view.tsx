"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError, errorMessage } from "@/lib/api";
import { formatDateTime, formatRupees } from "@/lib/format";
import { PAID_STATUSES, UNPAID_STATUSES } from "@/lib/shop/cart-types";
import { payForOrder, verifyRemembered } from "@/lib/shop/pay";
import { Button, buttonClass } from "@/components/ui/button";
import { Banner, ErrorState, Skeleton, useToast } from "@/components/ui/feedback";
import { AlertIcon, ClockIcon } from "@/components/ui/icons";
import { useOrder } from "./use-order";

// How long the page keeps asking the server before it admits it does not know yet.
const WAIT_MS = 45_000;

function Panel({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section role="status" className="mx-auto flex max-w-xl flex-col items-center gap-4 rounded-section bg-white p-8 text-center shadow-md">
      {icon}
      <h2 className="text-2xl font-extrabold text-brown">{title}</h2>
      {children}
    </section>
  );
}

export function ProcessingView({ orderId }: { orderId: string }) {
  const router = useRouter();
  const toast = useToast();
  const search = useSearchParams();
  const waiting = search.get("paid") === "1";

  const { order, token, tokenKnown, error, loading, refresh } = useOrder(orderId, { poll: waiting });
  const [gaveUp, setGaveUp] = useState(false);
  const [paying, setPaying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const retried = useRef(false);

  const paid = order !== null && PAID_STATUSES.includes(order.status);
  const unpaid = order !== null && UNPAID_STATUSES.includes(order.status);

  // Customers who just paid wait here; if the first confirmation was interrupted it is sent again once.
  useEffect(() => {
    if (!waiting || !tokenKnown || retried.current) return;
    retried.current = true;
    void verifyRemembered(orderId, token)
      .then((outcome) => outcome && refresh())
      .catch(() => undefined);
  }, [waiting, tokenKnown, orderId, token, refresh]);

  useEffect(() => {
    if (!waiting || paid) return;
    const timer = window.setTimeout(() => setGaveUp(true), WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [waiting, paid]);

  useEffect(() => {
    if (paid) router.replace(`/orders/${orderId}/confirmed`);
  }, [paid, orderId, router]);

  async function tryAgain() {
    if (!order) return;
    setPaying(true);
    setNotice(null);
    try {
      const outcome = await payForOrder(order, token);
      if (outcome.status === "paid") router.push(`/orders/${orderId}/confirmed`);
      else if (outcome.status === "confirming") {
        setGaveUp(false);
        router.replace(`/checkout/processing?order=${orderId}&paid=1`);
      } else if (outcome.failure) toast.error(outcome.failure);
    } catch (e) {
      setNotice(errorMessage(e));
      if (e instanceof ApiError && e.status === 409) await refresh();
    } finally {
      setPaying(false);
    }
  }

  if (loading) return <Skeleton className="mx-auto h-64 w-full max-w-xl rounded-section" />;

  if (error || !order) {
    const missing = error instanceof ApiError && error.status === 404;
    return missing ? (
      <Panel icon={<AlertIcon width={36} height={36} className="text-danger" />} title="We cannot find this order here">
        <p className="text-ink">Orders are shown on the device where they were placed. If you paid, please keep your payment receipt and contact us with it.</p>
        <Link href="/products" className={buttonClass("primary")}>
          Continue shopping
        </Link>
      </Panel>
    ) : (
      <ErrorState message="We could not check your order. Check your connection and try again." onRetry={() => void refresh()} />
    );
  }

  if (paid) {
    return (
      <Panel icon={<span className="size-8 animate-spin rounded-full border-4 border-peach border-t-action motion-reduce:animate-none" aria-hidden="true" />} title="Payment received">
        <p className="text-ink">Taking you to your order…</p>
      </Panel>
    );
  }

  if (order.status === "CANCELLED") {
    return (
      <Panel icon={<AlertIcon width={36} height={36} className="text-danger" />} title="This order was cancelled">
        <p className="text-ink">The payment was not completed in time, so the items were released. If you were charged, the money is matched to your order or returned automatically.</p>
        <Link href="/products" className={buttonClass("primary")}>
          Browse gifts
        </Link>
      </Panel>
    );
  }

  if (waiting && unpaid) {
    return gaveUp ? (
      <Panel icon={<ClockIcon width={36} height={36} className="text-brown" />} title="We are still confirming your payment">
        <p className="text-ink">Your bank can take a few minutes. You do not need to pay again. If money was taken it is matched to order {order.number} automatically, or returned to you.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button
            onClick={() => {
              setGaveUp(false);
              void refresh();
            }}
          >
            Check again
          </Button>
          <Link href="/products" className={buttonClass("secondary")}>
            Continue shopping
          </Link>
        </div>
      </Panel>
    ) : (
      <Panel icon={<span className="size-8 animate-spin rounded-full border-4 border-peach border-t-action motion-reduce:animate-none" aria-hidden="true" />} title="Confirming your payment…">
        <p className="text-ink">Please keep this page open. This usually takes a few seconds.</p>
      </Panel>
    );
  }

  return (
    <Panel icon={<AlertIcon width={36} height={36} className="text-danger" />} title="Payment did not go through">
      <p className="text-ink">
        Your payment for order <strong>{order.number}</strong> was not completed. Your gifts are held for you{order.expiresAt ? ` until ${formatDateTime(order.expiresAt)}` : ""}. If your bank says money was taken, please wait a few minutes before trying again.
      </p>
      {notice && <Banner tone="danger">{notice}</Banner>}
      <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <Button loading={paying} onClick={() => void tryAgain()} className="min-h-12 sm:min-w-56">
          Try again, pay {formatRupees(order.summary.total)}
        </Button>
        <Link href="/products" className={buttonClass("secondary", "md", "min-h-12")}>
          Continue shopping
        </Link>
      </div>
    </Panel>
  );
}
