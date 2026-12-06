"use client";

import Link from "next/link";
import useSWR from "swr";
import { withQuery } from "@/lib/api";
import type { AdminOrderList, AdminOrderRow, OrderTab } from "@/lib/admin-types";
import { formatDateTime, formatRupees } from "@/lib/format";
import { useSearchText, useUrlFilters } from "@/lib/use-url-filters";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/fields";
import { PageHeader, Pagination } from "@/components/ui/layout";
import { Thumb } from "../products/common";
import { OrderStatusChip, PaymentStatusChip } from "./status";

const TABS: { value: OrderTab; label: string }[] = [
  { value: "action", label: "Needs action" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled and refunds" },
  { value: "all", label: "All" },
];

const isDay = (value: string | null): value is string => value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value);

function ItemsCell({ order }: { order: AdminOrderRow }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex -space-x-2">
        {order.items.map((item) => (
          <span key={item.id} className="rounded-control ring-2 ring-white">
            <Thumb src={item.imageUrl} alt="" size={36} />
          </span>
        ))}
      </div>
      <span className="text-sm text-muted">
        {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
      </span>
    </div>
  );
}

const numberCell = (order: AdminOrderRow) => (
  <Link href={`/admin/orders/${order.id}`} className="font-bold text-brown underline-offset-2 hover:underline">
    {order.number}
  </Link>
);

export function OrdersScreen() {
  const { search, update, reset } = useUrlFilters();
  const q = search.get("q") ?? "";
  const tab: OrderTab = TABS.find((t) => t.value === search.get("tab"))?.value ?? "action";
  const from = isDay(search.get("from")) ? search.get("from")! : "";
  const to = isDay(search.get("to")) ? search.get("to")! : "";
  const page = Math.max(1, Number(search.get("page")) || 1);
  const [text, setText] = useSearchText(q, (value) => update({ q: value || null }));

  const { data, error, isLoading, isValidating, mutate } = useSWR<AdminOrderList>(
    withQuery("/admin/orders", { tab, q, from, to, page: page > 1 ? page : undefined, pageSize: 25 }),
    // New paid orders arrive while the page is open, so the list refreshes itself now and then.
    { keepPreviousData: true, refreshInterval: 60_000 },
  );

  const filtered = q !== "" || from !== "" || to !== "";
  const rangeInvalid = from !== "" && to !== "" && from > to;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Orders"
        description="Confirm, pack and ship paid orders. Customer photos and the delivery address are inside each order."
        actions={
          <Button variant="secondary" onClick={() => void mutate()} loading={isValidating}>
            Refresh
          </Button>
        }
      />

      <div className="flex flex-col gap-4 rounded-card bg-white p-4 shadow-sm">
        <TextField
          label="Search orders"
          hideLabel
          type="search"
          placeholder="Search by order number, email or phone"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl">
          <TextField label="Ordered from" type="date" value={from} max={to || undefined} onChange={(e) => update({ from: e.target.value || null })} />
          <TextField
            label="Ordered until"
            type="date"
            value={to}
            min={from || undefined}
            error={rangeInvalid ? "This date is before the start date" : undefined}
            onChange={(e) => update({ to: e.target.value || null })}
          />
        </div>
        <div role="group" aria-label="Show orders" className="flex flex-wrap gap-2">
          {TABS.map((t) => {
            const count = data?.counts[t.value];
            return (
              <button
                key={t.value}
                type="button"
                aria-pressed={tab === t.value}
                onClick={() => update({ tab: t.value === "action" ? null : t.value })}
                className={`min-h-10 rounded-full border-2 px-4 text-sm font-semibold transition-colors ${
                  tab === t.value ? "border-brown bg-brown text-cream" : "border-line bg-white text-brown hover:bg-peach"
                }`}
              >
                {t.label}
                {count !== undefined && <span className={tab === t.value ? "ml-1.5 text-amber" : "ml-1.5 text-muted"}>{count}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {error && !data ? (
        <ErrorState message={error.message} onRetry={() => void mutate()} />
      ) : isLoading || !data ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading orders">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <EmptyState
          title={filtered ? "No orders match" : tab === "action" ? "Nothing needs action" : "No orders here"}
          message={
            filtered
              ? "Try a different search or date range."
              : tab === "action"
                ? "New paid orders appear here until they are shipped."
                : "Orders will appear here as they move along."
          }
          action={
            filtered ? (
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
              <caption className="sr-only">Orders, newest first</caption>
              <thead className="bg-peach text-sm text-brown">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Order</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Customer</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Items</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Total</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Payment</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/20">
                {data.items.map((o) => (
                  <tr key={o.id} className="align-middle">
                    <td className="px-4 py-3">
                      {numberCell(o)}
                      <span className="block whitespace-nowrap text-sm text-muted">{formatDateTime(o.createdAt)}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium">{o.customer.name}</span>
                      <span className="block text-sm text-muted">{o.customer.email}</span>
                    </td>
                    <td className="px-4 py-3"><ItemsCell order={o} /></td>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold">{formatRupees(o.total)}</td>
                    <td className="px-4 py-3"><PaymentStatusChip status={o.paymentStatus} /></td>
                    <td className="px-4 py-3"><OrderStatusChip status={o.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 md:hidden">
            {data.items.map((o) => (
              <li key={o.id} className="flex flex-col gap-3 rounded-card bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    {numberCell(o)}
                    <span className="block text-sm text-muted">{formatDateTime(o.createdAt)}</span>
                  </div>
                  <span className="font-semibold">{formatRupees(o.total)}</span>
                </div>
                <p>
                  <span className="font-medium">{o.customer.name}</span>
                  <span className="block text-sm text-muted">{o.customer.email}</span>
                </p>
                <ItemsCell order={o} />
                <div className="flex flex-wrap gap-2">
                  <OrderStatusChip status={o.status} />
                  <PaymentStatusChip status={o.paymentStatus} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data && data.items.length > 0 && (
        <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={(p) => update({ page: p > 1 ? String(p) : null })} />
      )}
    </div>
  );
}
