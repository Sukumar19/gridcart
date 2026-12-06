"use client";

import Link from "next/link";
import useSWR from "swr";
import type { DashboardData } from "@/lib/admin-types";
import { formatDateTime, formatRupees, variantLabel } from "@/lib/format";
import { Chip, ErrorState, Skeleton } from "@/components/ui/feedback";
import { AlertIcon } from "@/components/ui/icons";
import { PageHeader, Section } from "@/components/ui/layout";
import { OrderStatusChip } from "../orders/status";

const dayLabel = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const formatDay = (day: string) => dayLabel.format(new Date(`${day}T00:00:00Z`));

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-control bg-white p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="text-2xl font-extrabold text-brown">{value}</p>
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
  );
}

function ActionTile({ href, count, label }: { href: string; count: number; label: string }) {
  return (
    <Link
      href={href}
      className={`flex min-h-24 flex-col justify-between rounded-card border-2 p-4 transition-colors ${
        count > 0 ? "border-action bg-white hover:bg-peach" : "border-line/40 bg-white/60 hover:bg-peach"
      }`}
    >
      <span className={`text-3xl font-extrabold ${count > 0 ? "text-action" : "text-muted"}`}>{count}</span>
      <span className="font-semibold text-brown">{label}</span>
    </Link>
  );
}

// Bars show each day's revenue after refunds; a day with more refunded than sold shows no bar.
function RevenueChart({ chart }: { chart: DashboardData["chart"] }) {
  const values = chart.map((d) => Math.max(0, Number(d.revenue)));
  const max = Math.max(...values, 0);
  const total = chart.reduce((sum, d) => sum + Number(d.revenue), 0);
  const first = chart[0];
  const last = chart[chart.length - 1];

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted">
        {formatRupees(total)} in the last {chart.length} days
      </p>
      <div aria-hidden="true" className="flex h-44 items-end gap-1 border-b border-line/40">
        {chart.map((d, i) => (
          <div key={d.day} className="group relative flex h-full flex-1 items-end" title={`${formatDay(d.day)}: ${formatRupees(d.revenue)}, ${d.orders} ${d.orders === 1 ? "order" : "orders"}`}>
            <div className="w-full rounded-t-sm bg-action group-hover:bg-brown" style={{ height: max === 0 ? 0 : `${Math.max(values[i]! > 0 ? 3 : 0, (values[i]! / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      {first && last && (
        <div aria-hidden="true" className="flex justify-between text-xs text-muted">
          <span>{formatDay(first.day)}</span>
          <span>{formatDay(last.day)}</span>
        </div>
      )}
      <table className="sr-only">
        <caption>Revenue by day</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Revenue</th>
            <th scope="col">Orders</th>
          </tr>
        </thead>
        <tbody>
          {chart.map((d) => (
            <tr key={d.day}>
              <th scope="row">{formatDay(d.day)}</th>
              <td>{formatRupees(d.revenue)}</td>
              <td>{d.orders}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DashboardScreen() {
  const { data, error, isLoading, mutate } = useSWR<DashboardData>("/admin/dashboard", { refreshInterval: 60_000 });

  if (error && !data) return <ErrorState message={error.message} onRetry={() => void mutate()} />;
  if (isLoading || !data) {
    return (
      <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading the dashboard">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const { needsAction, lowStock } = data;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Dashboard" description="Revenue includes GST and has refunds taken off on the day Razorpay finishes them." />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Figure label="Orders today" value={String(data.today.orders)} hint={`${formatRupees(data.today.revenue)} revenue`} />
        <Figure label="Orders this month" value={String(data.month.orders)} hint={`${formatRupees(data.month.revenue)} revenue`} />
        <Figure label="Refunded today" value={formatRupees(data.today.refunds)} />
        <Figure label="Refunded this month" value={formatRupees(data.month.refunds)} />
      </div>

      <Section title="Needs action" description="Paid orders waiting for you.">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <ActionTile href="/admin/orders" count={needsAction.toConfirm} label="To confirm" />
          <ActionTile href="/admin/orders" count={needsAction.toPack} label="To pack" />
          <ActionTile href="/admin/orders" count={needsAction.toShip} label="To ship" />
          <ActionTile href="/admin/orders?tab=cancelled" count={needsAction.refundsPending} label="Refunds in progress" />
        </div>
      </Section>

      <Section title="Revenue, last 30 days">
        <RevenueChart chart={data.chart} />
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Recent orders" actions={<Link href="/admin/orders?tab=all" className="font-medium text-action underline">See all</Link>}>
          {data.recentOrders.length === 0 ? (
            <p className="text-muted">No paid orders yet.</p>
          ) : (
            <ul className="divide-y divide-line/20">
              {data.recentOrders.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div>
                    <Link href={`/admin/orders/${o.id}`} className="font-bold text-brown underline-offset-2 hover:underline">
                      {o.number}
                    </Link>
                    <p className="text-sm text-muted">{formatDateTime(o.paidAt)}</p>
                  </div>
                  <OrderStatusChip status={o.status} />
                  <span className="font-semibold">{formatRupees(o.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          title="Stock to look at"
          actions={<Link href="/admin/inventory?state=attention" className="font-medium text-action underline">Open inventory</Link>}
        >
          {lowStock.items.length === 0 ? (
            <p className="text-muted">Nothing is low or sold out.</p>
          ) : (
            <>
              <p className="mb-3 text-sm text-muted">
                {lowStock.out} sold out, {lowStock.low} running low.
              </p>
              <ul className="divide-y divide-line/20">
                {lowStock.items.map((row) => (
                  <li key={row.variantId} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{row.product.name}</p>
                      <p className="text-sm text-muted">{variantLabel(row)} · {row.sku}</p>
                    </div>
                    <Chip tone={row.state === "OUT" ? "danger" : "warning"} icon={<AlertIcon width={16} height={16} />}>
                      {row.state === "OUT" ? "Sold out" : `${row.stockQuantity} left`}
                    </Chip>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Section>
      </div>
    </div>
  );
}
