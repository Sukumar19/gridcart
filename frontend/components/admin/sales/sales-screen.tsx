"use client";

import useSWR from "swr";
import { withQuery } from "@/lib/api";
import type { SalesData } from "@/lib/admin-types";
import { formatRupees } from "@/lib/format";
import { useUrlFilters } from "@/lib/use-url-filters";
import { Button } from "@/components/ui/button";
import { ErrorState, Skeleton } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/fields";
import { PageHeader, Section } from "@/components/ui/layout";
import { OrderStatusChip } from "../orders/status";

const isDay = (value: string | null): value is string => value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value);

const METHODS: Record<string, string> = { upi: "UPI", card: "Card", netbanking: "Net banking", wallet: "Wallet", emi: "EMI", paylater: "Pay later", unknown: "Not recorded" };

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const dayOf = (instant: number) => new Date(instant + IST_OFFSET_MS).toISOString().slice(0, 10);

// Quick ranges are worked out when clicked, in Indian time, because the page itself must not depend on the clock.
function presetRange(kind: "month" | "30days" | "year"): { from: string; to: string } {
  const now = Date.now();
  const today = dayOf(now);
  if (kind === "30days") return { from: dayOf(now - 29 * DAY_MS), to: today };
  if (kind === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  // Indian financial year: 1 April to 31 March.
  const year = Number(today.slice(0, 4));
  const start = Number(today.slice(5, 7)) >= 4 ? year : year - 1;
  return { from: `${start}-04-01`, to: today };
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-control bg-white p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="text-2xl font-extrabold text-brown">{value}</p>
    </div>
  );
}

function Table({ caption, columns, rows, empty }: { caption: string; columns: string[]; rows: (string | number)[][]; empty: string }) {
  if (rows.length === 0) return <p className="text-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="text-muted">
          <tr className="border-b border-line/30">
            {columns.map((c, i) => (
              <th key={c} scope="col" className={`py-2 font-semibold ${i === 0 ? "pr-3" : "px-3 text-right"}`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line/20">
          {rows.map((row) => (
            <tr key={String(row[0])}>
              {row.map((cell, i) => (
                <td key={i} className={`py-2 ${i === 0 ? "pr-3 font-medium" : "px-3 text-right"}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SalesScreen() {
  const { search, update } = useUrlFilters();
  const from = isDay(search.get("from")) ? search.get("from")! : "";
  const to = isDay(search.get("to")) ? search.get("to")! : "";
  const rangeInvalid = from !== "" && to !== "" && from > to;

  const { data, error, isLoading, isValidating, mutate } = useSWR<SalesData>(rangeInvalid ? null : withQuery("/admin/sales", { from, to }), { keepPreviousData: true });

  const applyPreset = (kind: "month" | "30days" | "year") => {
    const range = presetRange(kind);
    update({ from: range.from, to: range.to });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Sales" description="Orders are counted on the day they were paid. Money includes GST. Refunds are taken off on the day Razorpay finished them." />

      <div className="flex flex-col gap-4 rounded-card bg-white p-4 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl">
          <TextField label="From" type="date" value={from || data?.range.from || ""} max={to || undefined} onChange={(e) => update({ from: e.target.value || null })} />
          <TextField
            label="Until"
            type="date"
            value={to || data?.range.to || ""}
            min={from || undefined}
            error={rangeInvalid ? "This date is before the start date" : undefined}
            onChange={(e) => update({ to: e.target.value || null })}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => applyPreset("month")}>This month</Button>
          <Button variant="secondary" size="sm" onClick={() => applyPreset("30days")}>Last 30 days</Button>
          <Button variant="secondary" size="sm" onClick={() => applyPreset("year")}>This financial year</Button>
        </div>
      </div>

      {rangeInvalid ? null : error && !data ? (
        <ErrorState message={error.message} onRetry={() => void mutate()} />
      ) : isLoading || !data ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading sales">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <div className={`flex flex-col gap-6 ${isValidating ? "opacity-70 transition-opacity" : "transition-opacity"}`} aria-busy={isValidating}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Figure label="Revenue after refunds" value={formatRupees(data.totals.netRevenue)} />
            <Figure label="Orders" value={String(data.totals.orders)} />
            <Figure label="Average order" value={formatRupees(data.totals.averageOrderValue)} />
            <Figure label="Refunded" value={formatRupees(data.totals.refunds)} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Section title="Sales by type" description="Item prices only, without shipping. Refunded orders are left out.">
              <Table
                caption="Sales by type"
                columns={["Type", "Units", "Sales"]}
                rows={data.byType.map((r) => [r.name, r.units, formatRupees(r.sales)])}
                empty="No sales in this period."
              />
            </Section>

            <Section title="Top products" description="By sales, up to ten.">
              <Table
                caption="Top products"
                columns={["Product", "Units", "Sales"]}
                rows={data.topProducts.map((r) => [r.name, r.units, formatRupees(r.sales)])}
                empty="No sales in this period."
              />
            </Section>

            <Section title="Payment methods">
              <Table
                caption="Payment methods"
                columns={["Method", "Payments", "Amount"]}
                rows={data.paymentMethods.map((r) => [METHODS[r.method] ?? r.method, r.payments, formatRupees(r.amount)])}
                empty="No payments in this period."
              />
            </Section>

            <Section title="Orders by status" description="Orders placed in this period, including unpaid ones.">
              {data.ordersByStatus.length === 0 ? (
                <p className="text-muted">No orders in this period.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {data.ordersByStatus.map((s) => (
                    <li key={s.status} className="flex items-center justify-between gap-3">
                      <OrderStatusChip status={s.status} />
                      <span className="font-semibold">{s.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        </div>
      )}
    </div>
  );
}
