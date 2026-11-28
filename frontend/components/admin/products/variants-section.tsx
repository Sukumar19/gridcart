"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { ProductDetail, Variant } from "@/lib/admin-types";
import { formatRupees, variantLabel } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Chip, EmptyState, useToast } from "@/components/ui/feedback";
import { AlertIcon, CheckIcon, PlusIcon } from "@/components/ui/icons";
import { Section } from "@/components/ui/layout";
import { StockDialog, type StockTarget } from "../stock-dialog";
import { VariantDialog } from "./variant-dialog";

function Swatch({ hex }: { hex: string | null }) {
  if (!hex) return null;
  return <span aria-hidden="true" style={{ backgroundColor: hex }} className="inline-block size-4 shrink-0 rounded-full border border-line" />;
}

function StockCell({ variant }: { variant: Variant }) {
  if (!variant.trackInventory) return <span className="text-muted">Made to order</span>;
  const low = variant.stockQuantity <= variant.lowStockThreshold;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {variant.stockQuantity}
      {low && (
        <Chip tone="danger" icon={<AlertIcon width={16} height={16} />}>
          {variant.stockQuantity === 0 ? "Out" : "Low"}
        </Chip>
      )}
    </span>
  );
}

function Flags({ variant }: { variant: Variant }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {variant.isDefault && (
        <Chip tone="highlight" icon={<CheckIcon width={16} height={16} />}>
          Default
        </Chip>
      )}
      {!variant.isActive && <Chip tone="neutral">Hidden</Chip>}
    </span>
  );
}

export function VariantsSection({ product, refresh }: { product: ProductDetail; refresh: () => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState<Variant | "new" | null>(null);
  const [stock, setStock] = useState<StockTarget | null>(null);
  const [deleting, setDeleting] = useState<Variant | null>(null);

  const openStock = (v: Variant): void =>
    setStock({ variantId: v.id, title: `${product.name} · ${variantLabel(v)}`, stock: v.stockQuantity });

  async function remove(variant: Variant) {
    try {
      await api.delete(`/admin/products/${product.id}/variants/${variant.id}`);
      toast.success("Variant deleted");
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(null);
    }
  }

  const actions = (v: Variant) => (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" size="sm" onClick={() => setEditing(v)} aria-label={`Edit ${variantLabel(v)}`}>
        Edit
      </Button>
      {v.trackInventory && (
        <Button variant="secondary" size="sm" onClick={() => openStock(v)} aria-label={`Change stock of ${variantLabel(v)}`}>
          Stock
        </Button>
      )}
      <Button variant="ghost" size="sm" className="text-danger hover:bg-danger-tint" onClick={() => setDeleting(v)} aria-label={`Delete ${variantLabel(v)}`}>
        Delete
      </Button>
    </div>
  );

  return (
    <Section
      title="Variants"
      description="Each colour or size you sell, with its own price and stock."
      actions={
        <Button size="sm" onClick={() => setEditing("new")}>
          <PlusIcon width={18} height={18} /> Add variant
        </Button>
      }
    >
      {product.variants.length === 0 ? (
        <EmptyState title="No variants" message="Add a variant with a price so the product can be sold." />
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[40rem] text-left">
              <caption className="sr-only">Variants of {product.name}</caption>
              <thead className="text-sm text-muted">
                <tr className="border-b border-line/30">
                  <th scope="col" className="py-2 pr-3 font-semibold">Variant</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">SKU</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Price</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Stock</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Status</th>
                  <th scope="col" className="py-2 font-semibold"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/20">
                {product.variants.map((v) => (
                  <tr key={v.id} className="align-middle">
                    <td className="py-3 pr-3">
                      <span className="inline-flex items-center gap-2 font-semibold">
                        <Swatch hex={v.colorHex} />
                        {variantLabel(v)}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-sm">{v.sku}</td>
                    <td className="whitespace-nowrap py-3 pr-3">
                      {formatRupees(v.price)}
                      {v.compareAtPrice && <span className="ml-2 text-sm text-muted line-through">{formatRupees(v.compareAtPrice)}</span>}
                    </td>
                    <td className="py-3 pr-3"><StockCell variant={v} /></td>
                    <td className="py-3 pr-3"><Flags variant={v} /></td>
                    <td className="py-3">{actions(v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 md:hidden">
            {product.variants.map((v) => (
              <li key={v.id} className="flex flex-col gap-3 rounded-control border border-line/40 p-4">
                <div className="flex items-start justify-between gap-3">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <Swatch hex={v.colorHex} />
                    {variantLabel(v)}
                  </span>
                  <Flags variant={v} />
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted">SKU</dt>
                  <dd>{v.sku}</dd>
                  <dt className="text-muted">Price</dt>
                  <dd>
                    {formatRupees(v.price)}
                    {v.compareAtPrice && <span className="ml-2 text-muted line-through">{formatRupees(v.compareAtPrice)}</span>}
                  </dd>
                  <dt className="text-muted">Stock</dt>
                  <dd><StockCell variant={v} /></dd>
                </dl>
                {actions(v)}
              </li>
            ))}
          </ul>
        </>
      )}

      <VariantDialog open={editing !== null} product={product} variant={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} />
      <StockDialog target={stock} onClose={() => setStock(null)} onDone={refresh} />
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this variant?"
        message={<p>{deleting ? `${variantLabel(deleting)} (${deleting.sku}) will be removed. If it was ever ordered, deactivate it instead.` : ""}</p>}
        confirmLabel="Delete variant"
        danger
        onConfirm={() => (deleting ? remove(deleting) : Promise.resolve())}
        onClose={() => setDeleting(null)}
      />
    </Section>
  );
}
