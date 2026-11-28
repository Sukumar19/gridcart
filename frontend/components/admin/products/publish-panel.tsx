"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { ProductDetail } from "@/lib/admin-types";
import { priceRange } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Banner, useToast } from "@/components/ui/feedback";
import { AlertIcon, ArchiveIcon, CheckIcon, InfoIcon } from "@/components/ui/icons";
import { Section } from "@/components/ui/layout";
import { ProductStatusChip } from "./common";

type Action = "publish" | "unpublish" | "archive" | "restore" | "delete";

const CHECKLIST: { label: string; codes: string[] }[] = [
  { label: "An active variant with a price above ₹0", codes: ["NO_ACTIVE_VARIANT", "ZERO_PRICE"] },
  { label: "At least one photo", codes: ["NO_IMAGE"] },
  { label: "A GST rate", codes: ["NO_GST_RATE"] },
];

function ChecklistItem({ done, label, optional = false }: { done: boolean; label: string; optional?: boolean }) {
  return (
    <li className="flex items-start gap-3">
      {done ? (
        <CheckIcon className="mt-0.5 shrink-0 text-success" />
      ) : optional ? (
        <InfoIcon className="mt-0.5 shrink-0 text-muted" />
      ) : (
        <AlertIcon className="mt-0.5 shrink-0 text-danger" />
      )}
      <span className="flex-1">
        {label}
        <span className="sr-only">{done ? ": done" : optional ? ": recommended" : ": missing"}</span>
      </span>
      {!done && <span className="text-sm font-semibold text-muted">{optional ? "Recommended" : "Missing"}</span>}
    </li>
  );
}

export function PublishPanel({
  product,
  dirty,
  onProduct,
}: {
  product: ProductDetail;
  dirty: boolean;
  onProduct: (product: ProductDetail) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [confirming, setConfirming] = useState<Action | null>(null);

  const failing = new Set(product.readiness.issues.map((i) => i.code));
  const ready = product.readiness.canPublish;
  const activePrices = product.variants.filter((v) => v.isActive).map((v) => v.price);
  const price = activePrices.length ? priceRange(activePrices.reduce((a, b) => (Number(b) < Number(a) ? b : a)), activePrices.reduce((a, b) => (Number(b) > Number(a) ? b : a))) : "no price";

  async function run(action: Action) {
    try {
      if (action === "delete") {
        await api.delete(`/admin/products/${product.id}`);
        toast.success("Product deleted");
        router.push("/admin/products");
        return;
      }
      const { product: updated } = await api.post<{ product: ProductDetail }>(`/admin/products/${product.id}/${action}`);
      onProduct(updated);
      toast.success(
        {
          publish: "Product is live in the shop",
          unpublish: "Product is hidden from the shop",
          archive: "Product archived",
          restore: "Product restored as a draft",
        }[action],
      );
      setConfirming(null);
    } catch (err) {
      toast.error(errorMessage(err));
      setConfirming(null);
    }
  }

  const copy: Record<Action, { title: string; message: string; label: string; danger?: boolean }> = {
    publish: {
      title: "Publish this product?",
      message: `Customers will see it in the shop and can buy it at ${price}. Check that the price is correct.`,
      label: "Publish",
    },
    unpublish: {
      title: "Hide this product?",
      message: "Customers will no longer see it. Orders already placed are not affected. You can publish it again any time.",
      label: "Unpublish",
    },
    archive: {
      title: "Archive this product?",
      message: "It is hidden from the shop and kept for order history. You can restore it later.",
      label: "Archive",
    },
    restore: { title: "", message: "", label: "Restore" },
    delete: {
      title: "Delete this product?",
      message: "This permanently deletes the product, its variants and its photos. It only works for products that were never ordered. Otherwise archive it instead.",
      label: "Delete permanently",
      danger: true,
    },
  };

  return (
    <Section title="Publishing">
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-muted">Status</span>
          <ProductStatusChip status={product.status} />
        </div>

        {product.status === "DRAFT" && (
          <>
            <ul className="flex flex-col gap-3">
              {CHECKLIST.map((item) => (
                <ChecklistItem key={item.label} label={item.label} done={!item.codes.some((c) => failing.has(c))} />
              ))}
              <ChecklistItem
                label="A product type, so it shows in the menu"
                done={product.readiness.warnings.length === 0}
                optional
              />
            </ul>
            {dirty && <Banner tone="info">Save your changes to refresh this checklist.</Banner>}
            <Button onClick={() => setConfirming("publish")} disabled={!ready || dirty} className="w-full">
              Publish product
            </Button>
            {!ready && <p className="text-sm text-muted">Finish the missing items above to publish.</p>}
          </>
        )}

        {product.status === "ACTIVE" && (
          <>
            <Banner tone="success">This product is live in the shop.</Banner>
            <Button variant="secondary" onClick={() => setConfirming("unpublish")} className="w-full">
              Unpublish
            </Button>
          </>
        )}

        {product.status === "ARCHIVED" && (
          <>
            <Banner tone="info">Archived products are hidden from the shop and kept for order history.</Banner>
            <Button variant="secondary" onClick={() => void run("restore")} className="w-full">
              Restore as draft
            </Button>
          </>
        )}

        <div className="flex flex-col gap-2 border-t border-line/30 pt-4">
          {product.status !== "ARCHIVED" && (
            <Button variant="ghost" onClick={() => setConfirming("archive")} className="w-full">
              <ArchiveIcon width={18} height={18} /> Archive
            </Button>
          )}
          {product.status !== "ACTIVE" && (
            <Button variant="ghost" onClick={() => setConfirming("delete")} className="w-full text-danger hover:bg-danger-tint">
              Delete product
            </Button>
          )}
        </div>
      </div>

      {confirming && confirming !== "restore" && (
        <ConfirmDialog
          open
          title={copy[confirming].title}
          message={<p>{copy[confirming].message}</p>}
          confirmLabel={copy[confirming].label}
          danger={copy[confirming].danger}
          onConfirm={() => run(confirming)}
          onClose={() => setConfirming(null)}
        />
      )}
    </Section>
  );
}
