"use client";

import Link from "next/link";
import { CartIcon } from "@/components/ui/icons";
import { useCart } from "./shop-providers";

// The count comes from the visitor's own cart, so it is drawn in the browser rather than in the cached header.
export function CartLink() {
  const { count } = useCart();
  return (
    <Link
      href="/cart"
      aria-label={count > 0 ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart, empty"}
      className="relative flex size-11 shrink-0 items-center justify-center rounded-control hover:bg-cream/15"
    >
      <CartIcon width={24} height={24} />
      {count > 0 && (
        <span
          aria-hidden="true"
          className="absolute right-0 top-0 flex min-w-5 items-center justify-center rounded-full bg-amber px-1 text-xs font-bold leading-5 text-brown"
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
