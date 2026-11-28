"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { ProductDetail } from "@/lib/admin-types";
import { percentError, wholeNumberError } from "@/lib/input";
import { useUnsavedWarning } from "@/lib/use-unsaved-warning";
import { Button } from "@/components/ui/button";
import { Banner, EmptyState, ErrorState, Skeleton, useToast } from "@/components/ui/feedback";
import { TextAreaField, TextField, Toggle } from "@/components/ui/fields";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { PageHeader, Section } from "@/components/ui/layout";
import { CategoryPicker } from "./category-picker";
import { ProductStatusChip } from "./common";
import { ImagesSection } from "./images-section";
import { PublishPanel } from "./publish-panel";
import { VariantsSection } from "./variants-section";

interface Draft {
  name: string;
  slug: string;
  description: string;
  isFeatured: boolean;
  isCustomizable: boolean;
  maxCustomImages: string;
  customizationNote: string;
  hsnCode: string;
  gstRate: string;
  categoryIds: string[];
}

const toDraft = (p: ProductDetail): Draft => ({
  name: p.name,
  slug: p.slug,
  description: p.description ?? "",
  isFeatured: p.isFeatured,
  isCustomizable: p.isCustomizable,
  maxCustomImages: String(p.maxCustomImages),
  customizationNote: p.customizationNote ?? "",
  hsnCode: p.hsnCode ?? "",
  gstRate: p.gstRate === null ? "" : String(Number(p.gstRate)),
  categoryIds: p.categories.map((c) => c.id).sort(),
});

const normalised = (d: Draft) => JSON.stringify({ ...d, categoryIds: [...d.categoryIds].sort() });
const sameDraft = (a: Draft, b: Draft) => normalised(a) === normalised(b);

function validate(d: Draft): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!d.name.trim()) errors.name = "Enter the product name";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.slug.trim())) errors.slug = "Use lowercase letters, numbers and hyphens only";
  if (d.hsnCode.trim() && !/^\d{4}(\d{2}(\d{2})?)?$/.test(d.hsnCode.trim())) errors.hsnCode = "HSN code is 4, 6 or 8 digits";
  const gst = percentError(d.gstRate);
  if (gst) errors.gstRate = gst;
  if (d.isCustomizable) {
    const max = wholeNumberError(d.maxCustomImages, 1, 10);
    if (max) errors.maxCustomImages = max;
  }
  return errors;
}

function EditorSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading product">
      <Skeleton className="h-10 w-72" />
      <Skeleton className="h-48 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function EditorBody({
  product,
  onProduct,
  refresh,
}: {
  product: ProductDetail;
  onProduct: (product: ProductDetail) => void;
  refresh: () => void;
}) {
  const toast = useToast();
  const saved = toDraft(product);
  const [draft, setDraft] = useState<Draft>(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dirty = !sameDraft(draft, saved);
  useUnsavedWarning(dirty);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  async function save() {
    const found = validate(draft);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      setFormError("Please fix the highlighted fields.");
      return;
    }

    setSaving(true);
    try {
      let latest = (
        await api.patch<{ product: ProductDetail }>(`/admin/products/${product.id}`, {
          name: draft.name.trim(),
          slug: draft.slug.trim(),
          description: draft.description,
          isFeatured: draft.isFeatured,
          isCustomizable: draft.isCustomizable,
          maxCustomImages: Number(draft.maxCustomImages),
          customizationNote: draft.customizationNote,
          hsnCode: draft.hsnCode.trim() || null,
          gstRate: draft.gstRate.trim() ? Number(draft.gstRate) : null,
        })
      ).product;

      if (JSON.stringify([...draft.categoryIds].sort()) !== JSON.stringify(saved.categoryIds)) {
        latest = (await api.put<{ product: ProductDetail }>(`/admin/products/${product.id}/categories`, { categoryIds: draft.categoryIds })).product;
      }

      onProduct(latest);
      setDraft(toDraft(latest));
      toast.success("Changes saved");
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors);
      setFormError(errorMessage(err));
      refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 pb-28">
      <div>
        <Link href="/admin/products" className="mb-3 inline-flex min-h-11 items-center gap-1 font-semibold text-action hover:underline">
          <ChevronLeftIcon width={18} height={18} /> All products
        </Link>
        <PageHeader title={product.name} actions={<ProductStatusChip status={product.status} />} />
      </div>

      {formError && <Banner tone="danger">{formError}</Banner>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        <aside className="xl:sticky xl:top-20 xl:col-start-2 xl:row-start-1">
          <PublishPanel product={product} dirty={dirty} onProduct={onProduct} />
        </aside>

        <div className="flex min-w-0 flex-col gap-6 xl:col-start-1 xl:row-start-1">
          <Section title="Basics">
            <div className="flex flex-col gap-4">
              <TextField label="Product name" required value={draft.name} error={errors.name} maxLength={200} onChange={(e) => set("name", e.target.value)} />
              <TextField
                label="Link in the shop"
                value={draft.slug}
                error={errors.slug}
                prefix="/"
                help="Letters, numbers and hyphens. Changing it breaks links that were already shared."
                onChange={(e) => set("slug", e.target.value.toLowerCase())}
              />
              <TextAreaField label="Description" value={draft.description} error={errors.description} rows={5} maxLength={5000} onChange={(e) => set("description", e.target.value)} />
              <Toggle label="Featured" help="Featured products can be shown first on the home page." checked={draft.isFeatured} onChange={(v) => set("isFeatured", v)} />
            </div>
          </Section>

          <Section title="Categories" description="Where the product appears in the menu and filters.">
            <CategoryPicker selected={draft.categoryIds} onChange={(ids) => set("categoryIds", ids)} />
          </Section>

          <Section title="Personalisation" description="For gifts the customer personalises with their own photos.">
            <div className="flex flex-col gap-4">
              <Toggle label="Customer can upload photos" checked={draft.isCustomizable} onChange={(v) => set("isCustomizable", v)} />
              {draft.isCustomizable && (
                <>
                  <TextField
                    label="Most photos a customer can upload"
                    inputMode="numeric"
                    value={draft.maxCustomImages}
                    error={errors.maxCustomImages}
                    help="From 1 to 10."
                    className="sm:max-w-40"
                    onChange={(e) => set("maxCustomImages", e.target.value)}
                  />
                  <TextAreaField
                    label="Note shown to the customer"
                    value={draft.customizationNote}
                    error={errors.customizationNote}
                    rows={3}
                    maxLength={500}
                    help="For example: send a clear, bright photo of the face."
                    onChange={(e) => set("customizationNote", e.target.value)}
                  />
                </>
              )}
            </div>
          </Section>

          <Section title="Tax" description="Prices include GST. These are needed for invoices.">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="HSN code" inputMode="numeric" value={draft.hsnCode} error={errors.hsnCode} help="4, 6 or 8 digits. Ask your CA if unsure." onChange={(e) => set("hsnCode", e.target.value)} />
              <TextField label="GST rate (%)" inputMode="decimal" value={draft.gstRate} error={errors.gstRate} help="Required to publish. 0 is allowed for exempt goods." onChange={(e) => set("gstRate", e.target.value)} />
            </div>
          </Section>

          <VariantsSection product={product} refresh={refresh} />
          <ImagesSection product={product} refresh={refresh} />
        </div>
      </div>

      {dirty && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line/30 bg-white/95 px-4 py-3 shadow-md backdrop-blur md:left-64 md:px-8">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <p role="status" className="font-semibold text-brown">
              You have unsaved changes
            </p>
            <div className="flex gap-3">
              <Button
                variant="secondary"
                onClick={() => {
                  setDraft(saved);
                  setErrors({});
                  setFormError(null);
                }}
                disabled={saving}
              >
                Discard
              </Button>
              <Button onClick={save} loading={saving}>
                Save changes
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ProductEditor({ id }: { id: string }) {
  const { data, error, mutate } = useSWR<{ product: ProductDetail }>(`/admin/products/${id}`);

  if (error && !data) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
      return (
        <EmptyState
          title="Product not found"
          message="It may have been deleted."
          action={
            <Link href="/admin/products" className="font-semibold text-action underline">
              Back to products
            </Link>
          }
        />
      );
    }
    return <ErrorState message={error.message} onRetry={() => void mutate()} />;
  }
  if (!data) return <EditorSkeleton />;

  return (
    <EditorBody
      key={data.product.id}
      product={data.product}
      onProduct={(product) => void mutate({ product }, { revalidate: false })}
      refresh={() => void mutate()}
    />
  );
}
