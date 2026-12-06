import { formatRupees } from "@/lib/format";

interface Totals {
  subtotal: string;
  shipping: string;
  taxIncluded: string;
  total: string;
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 ${strong ? "text-xl font-extrabold text-brown" : ""}`}>
      <dt className={strong ? "" : "text-muted"}>{label}</dt>
      <dd className={strong ? "" : "font-semibold"}>{value}</dd>
    </div>
  );
}

// Shared by the cart, checkout and confirmation, so the customer sees the same numbers everywhere.
export function PriceSummary({ subtotal, shipping, taxIncluded, total }: Totals) {
  return (
    <div>
      <dl className="flex flex-col gap-2">
        <Row label="Subtotal" value={formatRupees(subtotal)} />
        <Row label="Shipping" value={Number(shipping) === 0 ? "Free" : formatRupees(shipping)} />
        <div className="my-1 border-t border-line/40" />
        <Row label="Total" value={formatRupees(total)} strong />
      </dl>
      <p className="mt-2 text-sm text-muted">
        Inclusive of all taxes{Number(taxIncluded) > 0 ? `, including ${formatRupees(taxIncluded)} GST` : ""}.
      </p>
    </div>
  );
}

export function FreeShippingBar({ threshold, remaining, achieved, subtotal }: { threshold: string | null; remaining: string | null; achieved: boolean; subtotal: string }) {
  if (threshold === null) return null;
  const percent = Math.max(0, Math.min(100, Math.round((Number(subtotal) / Number(threshold)) * 100)));
  return (
    <div className="rounded-card bg-white p-4 shadow-sm">
      <p className="font-semibold text-brown">
        {achieved ? "You have got free shipping." : `You are ${formatRupees(remaining ?? "0")} away from free shipping.`}
      </p>
      <div
        role="progressbar"
        aria-label="Progress towards free shipping"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-2 h-2.5 overflow-hidden rounded-full bg-peach"
      >
        <div className="h-full rounded-full bg-orange transition-[width] motion-reduce:transition-none" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
