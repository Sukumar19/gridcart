"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import { api, ApiError, errorMessage } from "@/lib/api";
import { isCatalogueKey } from "@/lib/cache";
import type { AdminCategoryGroup, ProductDetail } from "@/lib/admin-types";
import { moneyError, percentError, wholeNumberError } from "@/lib/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Banner, useToast } from "@/components/ui/feedback";
import { SelectField, TextField } from "@/components/ui/fields";

function AddProductForm({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const { data: categories } = useSWR<{ groups: AdminCategoryGroup[] }>("/admin/categories");
  const types = categories?.groups.find((g) => g.slug === "type")?.categories.filter((c) => c.isActive) ?? [];

  const [form, setForm] = useState({ name: "", typeId: "", price: "", stock: "0", gstRate: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!form.name.trim()) found.name = "Enter the product name";
    const price = moneyError(form.price);
    if (price) found.price = price;
    const stock = wholeNumberError(form.stock, 0, 1_000_000);
    if (stock) found.stock = stock;
    const gst = percentError(form.gstRate);
    if (gst) found.gstRate = gst;
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    setFormError(null);
    try {
      const { product } = await api.post<{ product: ProductDetail }>("/admin/products", {
        name: form.name.trim(),
        categoryIds: form.typeId ? [form.typeId] : [],
        ...(form.gstRate.trim() && { gstRate: Number(form.gstRate) }),
        variant: { price: form.price.trim(), stockQuantity: Number(form.stock) },
      });
      await mutate(isCatalogueKey);
      toast.success("Product created as a draft. Add photos and details next.");
      onClose();
      router.push(`/admin/products/${product.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        const fields = err.fieldErrors;
        setErrors({ name: fields.name, price: fields["variant.price"], gstRate: fields.gstRate });
      }
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError && <Banner tone="danger">{formError}</Banner>}
      <TextField label="Product name" required value={form.name} error={errors.name} onChange={(e) => set("name")(e.target.value)} maxLength={200} />
      <SelectField label="Type" value={form.typeId} onChange={(e) => set("typeId")(e.target.value)} help="Decides which menu the product appears under. You can change it later.">
        <option value="">Choose later</option>
        {types.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </SelectField>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Selling price" required prefix="₹" inputMode="decimal" value={form.price} error={errors.price} help="What the customer pays, GST included." onChange={(e) => set("price")(e.target.value)} />
        <TextField label="Stock" inputMode="numeric" value={form.stock} error={errors.stock} help="Items ready to sell now." onChange={(e) => set("stock")(e.target.value)} />
      </div>
      <TextField
        label="GST rate (%)"
        inputMode="decimal"
        value={form.gstRate}
        error={errors.gstRate}
        help="Needed before the product can go live. Confirm the right rate with your CA."
        onChange={(e) => set("gstRate")(e.target.value)}
      />
      <DialogActions>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          Create draft
        </Button>
      </DialogActions>
    </form>
  );
}

export function AddProductDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Add product">
      <AddProductForm onClose={onClose} />
    </Dialog>
  );
}
