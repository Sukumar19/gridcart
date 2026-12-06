"use client";

import Image from "next/image";
import Link from "next/link";
import useSWR from "swr";
import { withQuery } from "@/lib/api";
import { formatDate, formatRupees } from "@/lib/format";
import type { MyOrders } from "@/lib/shop/account-types";
import { useUrlFilters } from "@/lib/use-url-filters";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/feedback";
import { ImageIcon } from "@/components/ui/icons";
import { Pagination } from "@/components/ui/layout";
import { StatusChip } from "../status-chip";

export function OrdersView() {
  const { search, update } = useUrlFilters();
  const page = Math.max(1, Number(search.get("page")) || 1);
  const { data, error, isLoading, mutate } = useSWR<MyOrders>(withQuery("/account/orders", { page: page > 1 ? page : undefined, pageSize: 10 }), { keepPreviousData: true });

  if (error && !data) return <ErrorState message={error.message} onRetry={() => void mutate()} />;
  if (isLoading || !data) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading your orders">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-32 w-full rounded-card" />
        ))}
      </div>
    );
  }

  if (data.items.length === 0) {
    return (
      <EmptyState
        title="No orders yet"
        message="When you place an order it will appear here, with its progress and tracking."
        action={
          <Link href="/products" className={buttonClass("primary")}>
            Browse gifts
          </Link>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-4">
        {data.items.map((o) => (
          <li key={o.id} className="flex flex-col gap-4 rounded-card bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <Link href={`/account/orders/${o.id}`} className="text-lg font-bold text-brown underline-offset-4 hover:underline">
                  Order {o.number}
                </Link>
                <p className="text-sm text-muted">Placed on {formatDate(o.createdAt)}</p>
              </div>
              <StatusChip status={o.status} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <ul className="flex -space-x-2" aria-label="Items in this order">
                  {o.items.map((item) => (
                    <li key={item.id} className="relative size-12 overflow-hidden rounded-control bg-peach ring-2 ring-white">
                      {item.imageUrl ? <Image src={item.imageUrl} alt={item.name} fill sizes="48px" className="object-cover" /> : <ImageIcon className="m-3 text-muted" />}
                    </li>
                  ))}
                </ul>
                <p className="text-sm text-muted">
                  {o.itemCount} {o.itemCount === 1 ? "item" : "items"}
                </p>
              </div>
              <div className="flex items-center gap-4">
                <p className="font-bold text-brown">{formatRupees(o.total)}</p>
                <Link href={`/account/orders/${o.id}`} className={buttonClass("secondary", "sm")}>
                  View details
                </Link>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={(p) => update({ page: p > 1 ? String(p) : null })} />
    </div>
  );
}
