"use client";

import { useState, type FormEvent } from "react";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { ProductDetail, Variant } from "@/lib/admin-types";
import { moneyError, wholeNumberError } from "@/lib/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Banner, useToast } from "@/components/ui/feedback";
import { CheckboxField, TextField, Toggle } from "@/components/ui/fields";

interface Form {
  sku: string;
  color: string;
  colorHex: string;
  size: string;
  price: string;
  compareAtPrice: string;
  trackInventory: boolean;
  stockQuantity: string;
  lowStockThreshold: string;
  isDefault: boolean;
  isActive: boolean;
}

const emptyForm = (isFirst: boolean): Form => ({
  sku: "",
  color: "",
  colorHex: "",
  size: "",
  price: "",
  compareAtPrice: "",
  trackInventory: true,
  stockQuantity: "0",
  lowStockThreshold: "5",
  isDefault: isFirst,
  isActive: true,
});

const fromVariant = (v: Variant): Form => ({
  sku: v.sku,
  color: v.color ?? "",
  colorHex: v.colorHex ?? "",
  size: v.size ?? "",
  price: v.price,
  compareAtPrice: v.compareAtPrice ?? "",
  trackInventory: v.trackInventory,
  stockQuantity: String(v.stockQuantity),
  lowStockThreshold: String(v.lowStockThreshold),
  isDefault: v.isDefault,
  isActive: v.isActive,
});

function VariantForm({ product, variant, onClose, onSaved }: { product: ProductDetail; variant: Variant | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const creating = variant === null;
  const [form, setForm] = useState<Form>(() => (variant ? fromVariant(variant) : emptyForm(product.variants.length === 0)));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const hex = form.colorHex.trim();
  const validHex = /^#[0-9a-fA-F]{6}$/.test(hex);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    const price = moneyError(form.price);
    if (price) found.price = price;
    const compare = moneyError(form.compareAtPrice, false);
    if (compare) found.compareAtPrice = compare;
    else if (form.compareAtPrice.trim() && Number(form.compareAtPrice) < Number(form.price)) found.compareAtPrice = "The old price must not be lower than the selling price";
    if (hex && !validHex) found.colorHex = "Use a colour like #FA6903";
    const threshold = wholeNumberError(form.lowStockThreshold, 0, 10000);
    if (threshold) found.lowStockThreshold = threshold;
    if (creating && form.trackInventory) {
      const stock = wholeNumberError(form.stockQuantity, 0, 1_000_000);
      if (stock) found.stockQuantity = stock;
    }
    if (form.sku.trim() && !/^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/.test(form.sku.trim())) found.sku = "Use letters, numbers, dots, hyphens and underscores";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const body = {
      ...(form.sku.trim() && { sku: form.sku.trim() }),
      color: form.color.trim() || null,
      colorHex: hex || null,
      size: form.size.trim() || null,
      price: form.price.trim(),
      compareAtPrice: form.compareAtPrice.trim() || null,
      trackInventory: form.trackInventory,
      lowStockThreshold: Number(form.lowStockThreshold),
      isDefault: form.isDefault,
      isActive: form.isActive,
    };

    setBusy(true);
    setFormError(null);
    try {
      if (creating) {
        await api.post(`/admin/products/${product.id}/variants`, { ...body, ...(form.trackInventory && { stockQuantity: Number(form.stockQuantity) }) });
      } else {
        await api.patch(`/admin/products/${product.id}/variants/${variant.id}`, body);
      }
      toast.success(creating ? "Variant added" : "Variant saved");
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "SKU_TAKEN") setErrors({ sku: err.message });
        else {
          setErrors(err.fieldErrors);
          setFormError(err.message);
        }
      } else setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError && <Banner tone="danger">{formError}</Banner>}

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Price" required prefix="₹" inputMode="decimal" value={form.price} error={errors.price} help="What the customer pays, GST included." onChange={(e) => set("price", e.target.value)} />
        <TextField label="Old price (MRP)" prefix="₹" inputMode="decimal" value={form.compareAtPrice} error={errors.compareAtPrice} help="Only fill this in if it was genuinely sold at this price. It shows crossed out." onChange={(e) => set("compareAtPrice", e.target.value)} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Colour" value={form.color} error={errors.color} maxLength={50} onChange={(e) => set("color", e.target.value)} />
        <div className="flex items-end gap-3">
          <div className="flex-1">
            <TextField label="Colour code" placeholder="#FA6903" value={form.colorHex} error={errors.colorHex} help="Optional. Shows a swatch in the shop." onChange={(e) => set("colorHex", e.target.value)} />
          </div>
          <input
            type="color"
            aria-label="Pick a colour"
            value={validHex ? hex : "#ffffff"}
            onChange={(e) => set("colorHex", e.target.value.toUpperCase())}
            className="mb-7 size-11 shrink-0 cursor-pointer rounded-control border border-line bg-white p-1"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Size" value={form.size} error={errors.size} maxLength={30} onChange={(e) => set("size", e.target.value)} />
        <TextField label="SKU" value={form.sku} error={errors.sku} placeholder={creating ? "Generated automatically" : undefined} help={creating ? "Leave blank to generate one." : undefined} onChange={(e) => set("sku", e.target.value)} />
      </div>

      <div className="flex flex-col gap-4 rounded-control bg-peach/60 p-4">
        <Toggle
          label="Count stock for this variant"
          help="Turn off for items made to order."
          checked={form.trackInventory}
          onChange={(v) => set("trackInventory", v)}
        />
        {form.trackInventory && (
          <div className="grid gap-4 sm:grid-cols-2">
            {creating ? (
              <TextField label="Stock" inputMode="numeric" value={form.stockQuantity} error={errors.stockQuantity} onChange={(e) => set("stockQuantity", e.target.value)} />
            ) : (
              <div>
                <p className="text-sm font-semibold text-brown">Stock</p>
                <p className="mt-1.5 text-lg font-bold">{variant.stockQuantity}</p>
                <p className="text-sm text-muted">Change it with Adjust stock so every change is recorded.</p>
              </div>
            )}
            <TextField label="Low stock alert at" inputMode="numeric" value={form.lowStockThreshold} error={errors.lowStockThreshold} help="Shown as Low when stock is at or below this." onChange={(e) => set("lowStockThreshold", e.target.value)} />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <CheckboxField
          label="Default variant"
          help={variant?.isDefault ? "Make another variant the default to change this." : "Shown first in the shop."}
          checked={form.isDefault}
          disabled={variant?.isDefault}
          onChange={(e) => set("isDefault", e.target.checked)}
        />
        <CheckboxField label="Active" help="Inactive variants cannot be bought." checked={form.isActive} onChange={(e) => set("isActive", e.target.checked)} />
      </div>

      <DialogActions>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          {creating ? "Add variant" : "Save variant"}
        </Button>
      </DialogActions>
    </form>
  );
}

export function VariantDialog({
  open,
  product,
  variant,
  onClose,
  onSaved,
}: {
  open: boolean;
  product: ProductDetail;
  variant: Variant | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={variant ? "Edit variant" : "Add variant"} wide>
      <VariantForm key={variant?.id ?? "new"} product={product} variant={variant} onClose={onClose} onSaved={onSaved} />
    </Dialog>
  );
}
