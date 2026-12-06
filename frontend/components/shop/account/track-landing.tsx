"use client";

import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { useMe } from "../shop-providers";

// Where "Track order" in the footer leads: there is no order number lookup, because an order number alone must not open an order.
export function TrackLanding() {
  const me = useMe();
  return (
    <div className="flex max-w-2xl flex-col gap-5 rounded-section bg-white p-6 shadow-sm md:p-8">
      <p className="text-lg text-ink">
        Your order email has a link that opens your order and follows it from payment to delivery. If you placed the order while signed in, you can also find it in your account.
      </p>
      <p className="text-muted">We do not look orders up by number alone, so nobody else can open yours.</p>
      <div className="flex flex-wrap gap-3">
        {me ? (
          <Link href="/account/orders" className={buttonClass("primary")}>
            Go to my orders
          </Link>
        ) : (
          <>
            <Link href="/login?next=/account/orders" className={buttonClass("primary")}>
              Sign in
            </Link>
            <Link href="/contact" className={buttonClass("secondary")}>
              I cannot find my email
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
