"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { errorMessage } from "@/lib/api";
import { formatRupees, variantLabel } from "@/lib/format";
import type { CartItem } from "@/lib/shop/cart-types";
import { Button, buttonClass } from "@/components/ui/button";
import { Banner, EmptyState, ErrorState, Skeleton, useToast } from "@/components/ui/feedback";
import { TrashIcon } from "@/components/ui/icons";
import { FreeShippingBar, PriceSummary } from "./price-summary";
import { useCart } from "./shop-providers";

const MAX_QUANTITY = 50;

function Stepper({ value, disabled, onChange, label }: { value: number; disabled: boolean; onChange: (next: number) => void; label: string }) {
  return (
    <div className="flex items-center rounded-control border-2 border-line bg-white" role="group" aria-label={`Quantity of ${label}`}>
      <button type="button" disabled={disabled || value <= 1} onClick={() => onChange(value - 1)} aria-label="Decrease quantity" className="flex size-11 items-center justify-center text-xl font-bold text-brown disabled:opacity-40">
        −
      </button>
      <span className="w-10 text-center text-lg font-bold" aria-live="polite">
        {value}
      </span>
      <button type="button" disabled={disabled || value >= MAX_QUANTITY} onClick={() => onChange(value + 1)} aria-label="Increase quantity" className="flex size-11 items-center justify-center text-xl font-bold text-brown disabled:opacity-40">
        +
      </button>
    </div>
  );
}

function Warning({ item, busy, onFix }: { item: CartItem; busy: boolean; onFix: (quantity: number) => void }) {
  const status = item.availability;
  if (status.ok) return null;

  if (status.reason === "NOT_ENOUGH_STOCK" && status.stockLeft) {
    return (
      <Banner tone="warning" title={`Only ${status.stockLeft} left`}>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => onFix(status.stockLeft!)} className="mt-2">
          Change to {status.stockLeft}
        </Button>
      </Banner>
    );
  }
  const text = {
    UNAVAILABLE: "No longer available. Remove it to continue.",
    SOLD_OUT: "Sold out. Remove it to continue.",
    NOT_ENOUGH_STOCK: "Sold out. Remove it to continue.",
    PHOTOS_MISSING: "The photo for this gift is missing. Remove it and add the gift again.",
  }[status.reason];
  return <Banner tone="warning">{text}</Banner>;
}

function Line({ item }: { item: CartItem }) {
  const cart = useCart();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>, done?: string) {
    setBusy(true);
    try {
      await action();
      if (done) toast.success(done);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const unavailable = !item.availability.ok && item.availability.reason !== "NOT_ENOUGH_STOCK";
  const label = variantLabel(item.variant);

  return (
    <li className="flex gap-4 rounded-card bg-white p-4 shadow-sm">
      <Link href={`/product/${item.product.slug}`} aria-hidden="true" tabIndex={-1} className="relative size-24 shrink-0 overflow-hidden rounded-control bg-peach sm:size-28">
        {item.product.imageUrl && <Image src={item.product.imageUrl} alt="" fill sizes="112px" className="object-cover" />}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={`/product/${item.product.slug}`} className="font-bold text-brown underline-offset-4 hover:underline">
              {item.product.name}
            </Link>
            {label !== "Standard" && <p className="text-sm text-muted">{label}</p>}
            <p className="text-sm text-muted">{formatRupees(item.unitPrice)} each</p>
          </div>
          <p className="shrink-0 text-lg font-extrabold text-ink">{formatRupees(item.lineTotal)}</p>
        </div>

        {item.photos.length > 0 && (
          <div>
            <p className="mb-1 text-sm font-semibold text-brown">{item.photos.length === 1 ? "Your photo" : "Your photos"}</p>
            <ul className="flex flex-wrap gap-2">
              {item.photos.map((photo, index) => (
                <li key={photo.id} className="relative size-14 overflow-hidden rounded-control bg-peach">
                  {/* Customer photos are private and need the visitor's cookie, so they bypass the image optimiser. */}
                  <Image src={photo.previewUrl} alt={`Your photo ${index + 1} for ${item.product.name}`} fill unoptimized sizes="56px" className="object-cover" />
                </li>
              ))}
            </ul>
          </div>
        )}

        <Warning item={item} busy={busy} onFix={(quantity) => run(() => cart.setQuantity(item.id, quantity), "Quantity updated")} />

        <div className="mt-auto flex flex-wrap items-center justify-between gap-3">
          <Stepper value={item.quantity} disabled={busy || unavailable} label={item.product.name} onChange={(next) => run(() => cart.setQuantity(item.id, next))} />
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(() => cart.remove(item.id), "Removed from your cart")} aria-label={`Remove ${item.product.name}`}>
            <TrashIcon width={18} height={18} /> Remove
          </Button>
        </div>
      </div>
    </li>
  );
}

function CartSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your cart" className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-40 w-full rounded-card" />
        <Skeleton className="h-40 w-full rounded-card" />
      </div>
      <Skeleton className="h-64 w-full rounded-card" />
    </div>
  );
}

export function CartView() {
  const { cart, loading, failed, refresh } = useCart();

  if (loading && !cart) return <CartSkeleton />;
  if (failed || !cart) return <ErrorState message="We could not load your cart. Check your connection and try again." onRetry={() => void refresh()} />;

  if (cart.items.length === 0) {
    return (
      <EmptyState
        title="Your cart is empty"
        message="Find something special and it will wait for you here."
        action={
          <Link href="/products" className={buttonClass("primary")}>
            Browse gifts
          </Link>
        }
      />
    );
  }

  const { summary } = cart;

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex flex-col gap-4">
        <FreeShippingBar {...summary.freeShipping} subtotal={summary.subtotal} />
        <ul className="flex flex-col gap-4" aria-label="Items in your cart">
          {cart.items.map((item) => (
            <Line key={item.id} item={item} />
          ))}
        </ul>
      </div>

      <aside aria-label="Order summary" className="rounded-card bg-white p-5 shadow-sm lg:sticky lg:top-28">
        <h2 className="mb-4 text-xl font-bold text-brown">Order summary</h2>
        <PriceSummary {...summary} />
        {summary.canCheckout ? (
          <Link href="/checkout" className={buttonClass("primary", "md", "mt-5 w-full")}>
            Proceed to checkout
          </Link>
        ) : (
          <>
            <Button disabled className="mt-5 w-full">
              Proceed to checkout
            </Button>
            <p role="status" className="mt-2 text-sm text-danger">
              Fix the items marked above to continue.
            </p>
          </>
        )}
        <Link href="/products" className="mt-3 flex min-h-11 items-center justify-center font-semibold text-action underline-offset-4 hover:underline">
          Continue shopping
        </Link>
      </aside>
    </div>
  );
}
