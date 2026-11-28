"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { withQuery } from "@/lib/api";
import { useSearchText, useUrlFilters } from "@/lib/use-url-filters";
import type { AdminCategoryGroup, ProductList as ProductListData, ProductListItem, ProductStatus } from "@/lib/admin-types";
import { priceRange } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Chip, EmptyState, ErrorState, Skeleton } from "@/components/ui/feedback";
import { CheckboxField, SelectField, TextField } from "@/components/ui/fields";
import { AlertIcon, CheckIcon, PlusIcon } from "@/components/ui/icons";
import { PageHeader, Pagination } from "@/components/ui/layout";
import { AddProductDialog } from "./add-product-dialog";
import { ProductStatusChip, Thumb } from "./common";

const PAGE_SIZE = 20;
const STATUSES: ProductStatus[] = ["ACTIVE", "DRAFT", "ARCHIVED"];
const TABS: { value: "" | ProductStatus; label: string }[] = [
  { value: "", label: "All" },
  { value: "ACTIVE", label: "Active" },
  { value: "DRAFT", label: "Draft" },
  { value: "ARCHIVED", label: "Archived" },
];
const SORTS = [
  { value: "updated", label: "Recently updated" },
  { value: "created", label: "Newest first" },
  { value: "name", label: "Name A to Z" },
];

const MISSING_LABEL: Record<string, string> = {
  NO_ACTIVE_VARIANT: "variant",
  ZERO_PRICE: "price",
  NO_IMAGE: "photo",
  NO_GST_RATE: "GST rate",
};

function Readiness({ product }: { product: ProductListItem }) {
  if (product.status !== "DRAFT") return null;
  if (product.readiness.canPublish) {
    return (
      <Chip tone="success" icon={<CheckIcon width={16} height={16} />}>
        Ready to publish
      </Chip>
    );
  }
  const missing = [...new Set(product.readiness.issues.map((i) => MISSING_LABEL[i.code] ?? i.message))];
  return (
    <span className="inline-flex items-center gap-1 text-sm font-medium text-brown">
      <AlertIcon width={16} height={16} className="shrink-0" />
      Needs {missing.join(", ")}
    </span>
  );
}

function Stock({ product }: { product: ProductListItem }) {
  if (product.stockTotal === 0 && !product.lowStock) return <span className="text-muted">Made to order</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {product.stockTotal}
      {product.lowStock && <Chip tone="danger" icon={<AlertIcon width={16} height={16} />}>{product.stockTotal === 0 ? "Out" : "Low"}</Chip>}
    </span>
  );
}

function ProductCell({ product }: { product: ProductListItem }) {
  return (
    <div className="flex items-center gap-3">
      <Thumb src={product.image} alt="" />
      <div className="min-w-0">
        <Link href={`/admin/products/${product.id}`} className="font-semibold text-brown underline-offset-2 hover:underline">
          {product.name}
        </Link>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted">
          <span className="truncate">{product.slug}</span>
          {product.isCustomizable && <span className="rounded-full bg-amber px-2 py-0.5 text-xs font-semibold text-brown">Personalised</span>}
        </div>
      </div>
    </div>
  );
}

const typeNames = (product: ProductListItem) =>
  product.categories
    .filter((c) => c.group === "type")
    .map((c) => c.name)
    .join(", ") || "No type";

export function ProductList() {
  const { search, update, reset } = useUrlFilters();
  const [adding, setAdding] = useState(false);

  const q = search.get("q") ?? "";
  const statusParam = search.get("status");
  const status = STATUSES.find((s) => s === statusParam) ?? "";
  const type = search.get("type") ?? "";
  const sort = SORTS.find((s) => s.value === search.get("sort"))?.value ?? "updated";
  const incomplete = search.get("incomplete") === "true";
  const page = Math.max(1, Number(search.get("page")) || 1);

  const [text, setText] = useSearchText(q, (value) => update({ q: value || null }));

  const { data, error, isLoading, isValidating, mutate } = useSWR<ProductListData>(
    withQuery("/admin/products", {
      q,
      status,
      type,
      incomplete: incomplete || undefined,
      sort: sort === "updated" ? undefined : sort,
      page: page > 1 ? page : undefined,
      pageSize: PAGE_SIZE,
    }),
    { keepPreviousData: true },
  );
  const { data: categories } = useSWR<{ groups: AdminCategoryGroup[] }>("/admin/categories");
  const types = categories?.groups.find((g) => g.slug === "type")?.categories ?? [];

  const counts = data?.statusCounts;
  const countOf = (value: "" | ProductStatus) =>
    counts ? (value ? counts[value] : counts.ACTIVE + counts.DRAFT + counts.ARCHIVED) : undefined;
  const filtered = Boolean(q || status || type || incomplete);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Products"
        description="Add products, set prices and photos, and publish them to the shop."
        actions={
          <Button onClick={() => setAdding(true)}>
            <PlusIcon /> Add product
          </Button>
        }
      />

      <div className="flex flex-col gap-4 rounded-card bg-white p-4 shadow-sm">
        <div className="grid gap-4 md:grid-cols-[1fr_12rem_12rem]">
          <TextField
            label="Search products"
            hideLabel
            type="search"
            placeholder="Search by name or SKU"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <SelectField label="Type" hideLabel value={type} onChange={(e) => update({ type: e.target.value || null })}>
            <option value="">All types</option>
            {types.map((t) => (
              <option key={t.id} value={t.slug}>
                {t.name}
              </option>
            ))}
          </SelectField>
          <SelectField label="Sort by" hideLabel value={sort} onChange={(e) => update({ sort: e.target.value === "updated" ? null : e.target.value })}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </SelectField>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
            {TABS.map((tab) => {
              const active = status === tab.value;
              const count = countOf(tab.value);
              return (
                <button
                  key={tab.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => update({ status: tab.value || null })}
                  className={`min-h-10 rounded-full border-2 px-4 text-sm font-semibold transition-colors ${
                    active ? "border-brown bg-brown text-cream" : "border-line bg-white text-brown hover:bg-peach"
                  }`}
                >
                  {tab.label}
                  {count !== undefined && <span className="ml-1.5 opacity-80">({count})</span>}
                </button>
              );
            })}
          </div>
          <CheckboxField label="Only products that are not ready" checked={incomplete} onChange={(e) => update({ incomplete: e.target.checked ? "true" : null })} />
        </div>
      </div>

      {error && !data ? (
        <ErrorState message={error.message} onRetry={() => void mutate()} />
      ) : isLoading || !data ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading products">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        filtered ? (
          <EmptyState
            title="No products match"
            message="Try a different search or clear the filters."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setText("");
                  reset();
                }}
              >
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="No products yet"
            message="Add your first product to get started."
            action={
              <Button onClick={() => setAdding(true)}>
                <PlusIcon /> Add product
              </Button>
            }
          />
        )
      ) : (
        <div className={isValidating ? "opacity-70 transition-opacity" : "transition-opacity"} aria-busy={isValidating}>
          <div className="hidden overflow-hidden rounded-card bg-white shadow-sm md:block">
            <table className="w-full text-left">
              <caption className="sr-only">Products</caption>
              <thead className="bg-peach text-sm text-brown">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Product</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Type</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Price</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Stock</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/20">
                {data.items.map((p) => (
                  <tr key={p.id} className="align-middle">
                    <td className="px-4 py-3"><ProductCell product={p} /></td>
                    <td className="px-4 py-3 text-sm">{typeNames(p)}</td>
                    <td className="whitespace-nowrap px-4 py-3">{priceRange(p.priceMin, p.priceMax)}</td>
                    <td className="px-4 py-3"><Stock product={p} /></td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1.5">
                        <ProductStatusChip status={p.status} />
                        <Readiness product={p} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 md:hidden">
            {data.items.map((p) => (
              <li key={p.id} className="flex flex-col gap-3 rounded-card bg-white p-4 shadow-sm">
                <ProductCell product={p} />
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <dt className="text-muted">Type</dt>
                  <dd>{typeNames(p)}</dd>
                  <dt className="text-muted">Price</dt>
                  <dd>{priceRange(p.priceMin, p.priceMax)}</dd>
                  <dt className="text-muted">Stock</dt>
                  <dd><Stock product={p} /></dd>
                </dl>
                <div className="flex flex-wrap items-center gap-2">
                  <ProductStatusChip status={p.status} />
                  <Readiness product={p} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data && data.items.length > 0 && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={(p) => update({ page: p > 1 ? String(p) : null })} />}

      <AddProductDialog open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}
