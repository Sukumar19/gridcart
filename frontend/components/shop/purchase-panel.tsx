"use client";

import { useState } from "react";
import Link from "next/link";
import { errorMessage } from "@/lib/api";
import { formatRupees } from "@/lib/format";
import type { ProductPageData, ProductVariantData, StoreSettings } from "@/lib/shop/types";
import { Button, buttonClass } from "@/components/ui/button";
import { AlertIcon, CheckIcon } from "@/components/ui/icons";
import { PhotoUploader, type UploaderState } from "./photo-uploader";
import { useCart } from "./shop-providers";

const MAX_QUANTITY = 10;

const unique = (values: (string | null)[]) => [...new Set(values.filter((v): v is string => Boolean(v)))];

function Swatch({ hex }: { hex: string | null }) {
  if (!hex) return null;
  return <span aria-hidden="true" style={{ backgroundColor: hex }} className="size-5 shrink-0 rounded-full border border-line" />;
}

function OptionButton({ selected, disabled, onClick, children }: { selected: boolean; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-4 font-semibold transition-colors disabled:cursor-not-allowed disabled:text-muted disabled:line-through disabled:opacity-60 ${
        selected ? "border-brown bg-brown text-cream" : "border-line bg-white text-brown hover:bg-peach"
      }`}
    >
      {children}
    </button>
  );
}

function Availability({ variant }: { variant: ProductVariantData }) {
  if (!variant.inStock) {
    return (
      <p className="flex items-center gap-2 font-semibold text-danger">
        <AlertIcon width={18} height={18} /> Sold out
      </p>
    );
  }
  if (variant.madeToOrder) {
    return (
      <p className="flex items-center gap-2 font-semibold text-brown">
        <CheckIcon width={18} height={18} /> Made to order
      </p>
    );
  }
  if (variant.stockLeft !== null) {
    return (
      <p className="flex items-center gap-2 font-semibold text-brown">
        <AlertIcon width={18} height={18} /> Only {variant.stockLeft} left
      </p>
    );
  }
  return (
    <p className="flex items-center gap-2 font-semibold text-success">
      <CheckIcon width={18} height={18} /> In stock
    </p>
  );
}

export function PurchasePanel({
  product,
  settings,
  onVariant,
}: {
  product: ProductPageData;
  settings: StoreSettings | null;
  onVariant: (variant: ProductVariantData) => void;
}) {
  const variants = product.variants;
  const initial = variants.find((v) => v.isDefault && v.inStock) ?? variants.find((v) => v.inStock) ?? variants.find((v) => v.isDefault) ?? variants[0]!;
  const [variantId, setVariantId] = useState(initial.id);
  const [quantity, setQuantity] = useState(1);
  const [uploaded, setUploaded] = useState<UploaderState>({ photoIds: [], busy: false });
  // Changing this key empties the uploader once its photos belong to a cart line.
  const [uploaderRound, setUploaderRound] = useState(0);
  const [adding, setAdding] = useState(false);
  const [result, setResult] = useState<{ kind: "added" | "error"; text: string } | null>(null);
  const cart = useCart();

  const selected = variants.find((v) => v.id === variantId) ?? initial;
  const colors = unique(variants.map((v) => v.color));
  const sizes = unique(variants.map((v) => v.size));

  const choose = (variant: ProductVariantData | undefined) => {
    if (!variant) return;
    setVariantId(variant.id);
    setQuantity((q) => Math.min(q, variant.stockLeft ?? MAX_QUANTITY));
    onVariant(variant);
  };

  const chooseColor = (color: string) =>
    choose(variants.find((v) => v.color === color && v.size === selected.size && v.inStock) ?? variants.find((v) => v.color === color && v.inStock) ?? variants.find((v) => v.color === color));
  const chooseSize = (size: string) => choose(variants.find((v) => v.size === size && v.color === selected.color && v.inStock) ?? variants.find((v) => v.size === size && v.inStock));

  const max = Math.min(MAX_QUANTITY, selected.stockLeft ?? MAX_QUANTITY);
  const delivery = settings?.delivery;
  const shipping = settings?.shipping;

  const needsPhoto = product.isCustomizable && uploaded.photoIds.length === 0;
  const canAdd = selected.inStock && !adding && !uploaded.busy && !needsPhoto;

  async function addToCart() {
    setAdding(true);
    setResult(null);
    try {
      await cart.add({ variantId: selected.id, quantity, designAssetIds: product.isCustomizable ? uploaded.photoIds : undefined });
      setResult({ kind: "added", text: "Added to your cart." });
      if (product.isCustomizable) {
        setUploaded({ photoIds: [], busy: false });
        setUploaderRound((round) => round + 1);
      }
    } catch (error) {
      setResult({ kind: "error", text: errorMessage(error) });
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-extrabold leading-tight text-brown md:text-4xl">{product.name}</h1>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="text-3xl font-extrabold text-ink">{formatRupees(selected.price)}</p>
          {selected.compareAtPrice && (
            <p className="text-lg text-muted line-through">
              <span className="sr-only">Was </span>
              {formatRupees(selected.compareAtPrice)}
            </p>
          )}
          {selected.discountPercent !== null && <span className="rounded-full bg-action px-2.5 py-1 text-sm font-bold text-white">{selected.discountPercent}% off</span>}
        </div>
        <p className="mt-1 text-sm text-muted">Inclusive of all taxes</p>
      </div>

      {colors.length > 0 && (
        <fieldset>
          <legend className="mb-2 font-bold text-brown">
            Colour: <span className="font-medium text-ink">{selected.color}</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {colors.map((color) => {
              const group = variants.filter((v) => v.color === color);
              const soldOut = group.every((v) => !v.inStock);
              return (
                <OptionButton key={color} selected={selected.color === color} disabled={soldOut && selected.color !== color} onClick={() => chooseColor(color)}>
                  <Swatch hex={group[0]?.colorHex ?? null} />
                  {color}
                </OptionButton>
              );
            })}
          </div>
        </fieldset>
      )}

      {sizes.length > 0 && (
        <fieldset>
          <legend className="mb-2 font-bold text-brown">
            Size: <span className="font-medium text-ink">{selected.size}</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {sizes.map((size) => {
              const group = variants.filter((v) => v.size === size);
              const soldOut = group.every((v) => !v.inStock);
              return (
                <OptionButton key={size} selected={selected.size === size} disabled={soldOut && selected.size !== size} onClick={() => chooseSize(size)}>
                  {size}
                </OptionButton>
              );
            })}
          </div>
        </fieldset>
      )}

      <Availability variant={selected} />

      {product.isCustomizable && <PhotoUploader key={`${product.id}-${uploaderRound}`} max={product.maxCustomImages ?? 1} note={product.customizationNote} onChange={setUploaded} />}

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center rounded-control border-2 border-line bg-white" role="group" aria-label="Quantity">
          <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} disabled={quantity <= 1} aria-label="Decrease quantity" className="flex size-11 items-center justify-center text-xl font-bold text-brown disabled:opacity-40">
            −
          </button>
          <span className="w-10 text-center text-lg font-bold" aria-live="polite">
            {quantity}
          </span>
          <button type="button" onClick={() => setQuantity((q) => Math.min(max, q + 1))} disabled={quantity >= max} aria-label="Increase quantity" className="flex size-11 items-center justify-center text-xl font-bold text-brown disabled:opacity-40">
            +
          </button>
        </div>
        <Button onClick={addToCart} disabled={!canAdd} loading={adding} aria-describedby="add-status" className="min-w-48 flex-1 sm:flex-none">
          {selected.inStock ? "Add to cart" : "Sold out"}
        </Button>
      </div>
      <div id="add-status" role="status" className="-mt-3 text-sm">
        {needsPhoto && selected.inStock && !result && <p className="text-muted">Add your photo above to continue.</p>}
        {uploaded.busy && <p className="text-muted">Uploading your photo…</p>}
        {result?.kind === "added" && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold text-success">
            <span className="flex items-center gap-1.5">
              <CheckIcon width={18} height={18} /> {result.text}
            </span>
            <Link href="/cart" className={buttonClass("secondary", "sm")}>
              View cart
            </Link>
          </p>
        )}
        {result?.kind === "error" && (
          <p role="alert" className="flex items-start gap-1.5 font-medium text-danger">
            <AlertIcon width={18} height={18} className="mt-0.5 shrink-0" /> {result.text}
          </p>
        )}
      </div>

      <ul className="flex flex-col gap-1.5 rounded-card bg-white p-4 text-sm shadow-sm">
        {delivery && delivery.minDays !== null && delivery.maxDays !== null && (
          <li>
            Delivery in <strong>{delivery.minDays === delivery.maxDays ? delivery.minDays : `${delivery.minDays} to ${delivery.maxDays}`} days</strong> across India.
          </li>
        )}
        {product.isCustomizable && delivery?.productionDays != null && (
          <li>Personalised gifts take about {delivery.productionDays} {delivery.productionDays === 1 ? "day" : "days"} to make.</li>
        )}
        {shipping && (
          <li>
            {shipping.flatFee === 0
              ? "Free shipping on every order."
              : shipping.freeAbove !== null
                ? `Shipping ${formatRupees(shipping.flatFee)}, free on orders of ${formatRupees(shipping.freeAbove)} or more.`
                : `Shipping ${formatRupees(shipping.flatFee)}.`}
          </li>
        )}
      </ul>
    </div>
  );
}
