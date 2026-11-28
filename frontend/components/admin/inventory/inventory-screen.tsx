"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { withQuery } from "@/lib/api";
import type { InventoryList, InventoryRow, StockHistory, StockHistoryEntry, StockState } from "@/lib/admin-types";
import { formatDateTime, variantLabel } from "@/lib/format";
import { useSearchText, useUrlFilters } from "@/lib/use-url-filters";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Chip, EmptyState, ErrorState, Skeleton } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/fields";
import { AlertIcon, CheckIcon } from "@/components/ui/icons";
import { PageHeader, Pagination } from "@/components/ui/layout";
import { StockDialog, type StockTarget } from "../stock-dialog";

const TABS = [
  { value: "all", label: "All" },
  { value: "attention", label: "Needs attention" },
  { value: "out", label: "Out of stock" },
  { value: "low", label: "Low" },
  { value: "made_to_order", label: "Made to order" },
] as const;

type Tab = (typeof TABS)[number]["value"];

const REASON_LABEL: Record<StockHistoryEntry["reason"], string> = {
  RESERVED: "Held for an order",
  RELEASED: "Released from an order",
  RESTOCK: "New stock",
  ADJUSTMENT: "Correction",
  RETURN: "Customer return",
};

function StateChip({ state }: { state: StockState }) {
  if (state === "OUT") return <Chip tone="danger" icon={<AlertIcon width={16} height={16} />}>Out of stock</Chip>;
  if (state === "LOW") return <Chip tone="warning" icon={<AlertIcon width={16} height={16} />}>Low</Chip>;
  if (state === "OK") return <Chip tone="success" icon={<CheckIcon width={16} height={16} />}>In stock</Chip>;
  return <Chip tone="neutral">Made to order</Chip>;
}

function HistoryBody({ target }: { target: StockTarget }) {
  const [page, setPage] = useState(1);
  const { data, error, mutate } = useSWR<StockHistory>(withQuery(`/admin/variants/${target.variantId}/stock-history`, { page: page > 1 ? page : undefined, pageSize: 10 }), { keepPreviousData: true });

  if (error && !data) return <ErrorState message={error.message} onRetry={() => void mutate()} />;
  if (!data) return <Skeleton className="h-40 w-full" />;

  return (
    <div className="flex flex-col gap-4">
      <p>
        <span className="font-semibold">{data.variant.productName}</span> · {data.variant.sku}
        <br />
        In stock now: <span className="font-semibold">{data.variant.stockQuantity}</span>
      </p>
      {data.items.length === 0 ? (
        <p className="text-muted">No changes recorded yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] text-left text-sm">
            <caption className="sr-only">Stock changes, newest first</caption>
            <thead className="text-muted">
              <tr className="border-b border-line/30">
                <th scope="col" className="py-2 pr-3 font-semibold">When</th>
                <th scope="col" className="py-2 pr-3 font-semibold">Change</th>
                <th scope="col" className="py-2 pr-3 font-semibold">Stock after</th>
                <th scope="col" className="py-2 font-semibold">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/20">
              {data.items.map((entry) => (
                <tr key={entry.id} className="align-top">
                  <td className="py-2 pr-3">{formatDateTime(entry.createdAt)}</td>
                  <td className={`py-2 pr-3 font-semibold ${entry.change > 0 ? "text-success" : "text-danger"}`}>{entry.change > 0 ? `+${entry.change}` : entry.change}</td>
                  <td className="py-2 pr-3">{entry.stockAfter}</td>
                  <td className="py-2">
                    {REASON_LABEL[entry.reason]}
                    {entry.note && <span className="block text-muted">{entry.note}</span>}
                    {entry.createdBy && <span className="block text-muted">by {entry.createdBy.name}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
    </div>
  );
}

export function InventoryScreen() {
  const { search, update, reset } = useUrlFilters();
  const q = search.get("q") ?? "";
  const tab: Tab = TABS.find((t) => t.value === search.get("state"))?.value ?? "all";
  const page = Math.max(1, Number(search.get("page")) || 1);
  const [text, setText] = useSearchText(q, (value) => update({ q: value || null }));

  const [adjusting, setAdjusting] = useState<StockTarget | null>(null);
  const [history, setHistory] = useState<StockTarget | null>(null);

  const { data, error, isLoading, isValidating, mutate } = useSWR<InventoryList>(
    withQuery("/admin/inventory", { q, state: tab === "all" ? undefined : tab, page: page > 1 ? page : undefined, pageSize: 25 }),
    { keepPreviousData: true },
  );

  const targetOf = (row: InventoryRow): StockTarget => ({
    variantId: row.variantId,
    title: `${row.product.name} · ${variantLabel(row)}`,
    stock: row.stockQuantity,
  });

  const rowActions = (row: InventoryRow) => (
    <div className="flex flex-wrap gap-2">
      {row.trackInventory && (
        <Button variant="secondary" size="sm" onClick={() => setAdjusting(targetOf(row))} aria-label={`Change stock of ${row.product.name}, ${variantLabel(row)}`}>
          Change stock
        </Button>
      )}
      <Button variant="ghost" size="sm" onClick={() => setHistory(targetOf(row))} aria-label={`Stock history of ${row.product.name}, ${variantLabel(row)}`}>
        History
      </Button>
    </div>
  );

  const nameCell = (row: InventoryRow) => (
    <div className="min-w-0">
      <Link href={`/admin/products/${row.product.id}`} className="font-semibold text-brown underline-offset-2 hover:underline">
        {row.product.name}
      </Link>
      <p className="text-sm text-muted">
        {variantLabel(row)} · {row.sku}
        {!row.isActive && " · Hidden"}
      </p>
    </div>
  );

  const stockCell = (row: InventoryRow) => (row.trackInventory ? <span className="text-lg font-bold">{row.stockQuantity}</span> : <span className="text-muted">Not counted</span>);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Inventory" description="Stock for every variant. Each change is recorded with who made it and why." />

      <div className="grid gap-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => update({ state: "out" })}
          className="flex items-center justify-between rounded-card bg-white p-5 text-left shadow-sm hover:bg-peach/60"
        >
          <span className="font-semibold text-brown">Out of stock</span>
          <span className="text-3xl font-extrabold text-danger">{data?.summary.out ?? "–"}</span>
        </button>
        <button
          type="button"
          onClick={() => update({ state: "low" })}
          className="flex items-center justify-between rounded-card bg-white p-5 text-left shadow-sm hover:bg-peach/60"
        >
          <span className="font-semibold text-brown">Running low</span>
          <span className="text-3xl font-extrabold text-brown">{data?.summary.low ?? "–"}</span>
        </button>
      </div>

      <div className="flex flex-col gap-4 rounded-card bg-white p-4 shadow-sm">
        <TextField label="Search inventory" hideLabel type="search" placeholder="Search by product name or SKU" value={text} onChange={(e) => setText(e.target.value)} />
        <div role="group" aria-label="Filter by stock" className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              aria-pressed={tab === t.value}
              onClick={() => update({ state: t.value === "all" ? null : t.value })}
              className={`min-h-10 rounded-full border-2 px-4 text-sm font-semibold transition-colors ${
                tab === t.value ? "border-brown bg-brown text-cream" : "border-line bg-white text-brown hover:bg-peach"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && !data ? (
        <ErrorState message={error.message} onRetry={() => void mutate()} />
      ) : isLoading || !data ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading inventory">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <EmptyState
          title="Nothing to show"
          message={q || tab !== "all" ? "No variants match. Try a different search or filter." : "Variants appear here once products are added."}
          action={
            q || tab !== "all" ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setText("");
                  reset();
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className={isValidating ? "opacity-70 transition-opacity" : "transition-opacity"} aria-busy={isValidating}>
          <div className="hidden overflow-hidden rounded-card bg-white shadow-sm md:block">
            <table className="w-full text-left">
              <caption className="sr-only">Inventory by variant</caption>
              <thead className="bg-peach text-sm text-brown">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Product</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Stock</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Alert at</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-4 py-3 font-semibold"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/20">
                {data.items.map((row) => (
                  <tr key={row.variantId} className="align-middle">
                    <td className="px-4 py-3">{nameCell(row)}</td>
                    <td className="px-4 py-3">{stockCell(row)}</td>
                    <td className="px-4 py-3 text-sm">{row.trackInventory ? row.lowStockThreshold : "–"}</td>
                    <td className="px-4 py-3"><StateChip state={row.state} /></td>
                    <td className="px-4 py-3">{rowActions(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 md:hidden">
            {data.items.map((row) => (
              <li key={row.variantId} className="flex flex-col gap-3 rounded-card bg-white p-4 shadow-sm">
                {nameCell(row)}
                <div className="flex items-center justify-between gap-3">
                  <span>
                    <span className="text-sm text-muted">Stock </span>
                    {stockCell(row)}
                  </span>
                  <StateChip state={row.state} />
                </div>
                {rowActions(row)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {data && data.items.length > 0 && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={(p) => update({ page: p > 1 ? String(p) : null })} />}

      <StockDialog target={adjusting} onClose={() => setAdjusting(null)} onDone={() => void mutate()} />
      <Dialog open={history !== null} onClose={() => setHistory(null)} title="Stock history" wide>
        {history && <HistoryBody key={history.variantId} target={history} />}
      </Dialog>
    </div>
  );
}
