import type { CustomerOrder } from "@/lib/shop/account-types";
import type { OrderStatus } from "@/lib/shop/cart-types";
import { ORDER_STATUS_LABEL } from "@/lib/shop/order-status";
import { formatDateTime } from "@/lib/format";
import { CheckIcon } from "@/components/ui/icons";

const STEPS: { status: OrderStatus; label: string }[] = [
  { status: "PENDING_PAYMENT", label: "Order placed" },
  { status: "PAID", label: "Payment received" },
  { status: "CONFIRMED", label: "Confirmed" },
  { status: "PACKED", label: "Packed" },
  { status: "SHIPPED", label: "Shipped" },
  { status: "DELIVERED", label: "Delivered" },
];

const ENDED: OrderStatus[] = ["CANCELLED", "REFUND_PENDING", "REFUNDED"];

interface Row {
  key: string;
  label: string;
  at: string | null;
  done: boolean;
}

// Shows what has happened, with times, and for an order still on its way, what comes next.
function rowsFor(order: CustomerOrder): Row[] {
  const firstAt = new Map<OrderStatus, string>();
  for (const event of order.timeline) if (!firstAt.has(event.status)) firstAt.set(event.status, event.at);

  const steps: Row[] = STEPS.map((s) => ({ key: s.status, label: s.label, at: firstAt.get(s.status) ?? null, done: firstAt.has(s.status) }));
  const ended = ENDED.some((s) => firstAt.has(s));

  if (!ended) return steps;
  // Cancelled or refunded: only what really happened is listed, in order, so nothing "coming next" is promised.
  return order.timeline.map((e, i) => ({ key: `${e.status}-${i}`, label: e.status === "PENDING_PAYMENT" ? "Order placed" : ORDER_STATUS_LABEL[e.status], at: e.at, done: true }));
}

export function OrderTimeline({ order }: { order: CustomerOrder }) {
  const rows = rowsFor(order);
  return (
    <ol className="flex flex-col" aria-label="Order progress">
      {rows.map((row, index) => (
        <li key={row.key} className="relative flex gap-4 pb-6 last:pb-0">
          {index < rows.length - 1 && <span aria-hidden="true" className={`absolute left-[0.9rem] top-8 h-[calc(100%-1.5rem)] w-0.5 ${row.done && rows[index + 1]?.done ? "bg-success" : "bg-line/60"}`} />}
          <span
            aria-hidden="true"
            className={`relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full border-2 ${row.done ? "border-success bg-success text-white" : "border-line bg-white text-transparent"}`}
          >
            <CheckIcon width={16} height={16} />
          </span>
          <div className="min-w-0 pt-0.5">
            <p className={`font-semibold ${row.done ? "text-brown" : "text-muted"}`}>
              <span className="sr-only">{row.done ? "Done: " : "Not yet: "}</span>
              {row.label}
            </p>
            {row.at && <p className="text-sm text-muted">{formatDateTime(row.at)}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
