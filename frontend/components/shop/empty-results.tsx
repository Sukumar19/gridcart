"use client";

import Link from "next/link";
import { activeFilterCount } from "@/lib/shop/query";
import { buttonClass, Button } from "@/components/ui/button";
import { useListing } from "./listing-provider";

export function EmptyResults({ pageTooHigh = false }: { pageTooHigh?: boolean }) {
  const { filters, update, clear } = useListing();
  const active = activeFilterCount(filters);
  const emptyShop = !pageTooHigh && active === 0 && !filters.q;

  return (
    <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-line bg-white px-6 py-14 text-center">
      <p className="text-xl font-bold text-brown">{pageTooHigh ? "There are no more gifts on this page" : emptyShop ? "Our gifts are on their way" : "No gifts match"}</p>
      <p className="max-w-md text-muted">
        {pageTooHigh ? "Go back to the first page to see the results." : active > 0 ? "Try removing a filter to see more of the shop." : filters.q ? "Check the spelling or try a shorter word." : "We are getting the shop ready. Please check back soon."}
      </p>
      {pageTooHigh ? (
        <Button onClick={() => update({ page: null })}>First page</Button>
      ) : active > 0 ? (
        <Button onClick={clear}>Clear all filters</Button>
      ) : filters.q ? (
        <Link href="/products" className={buttonClass("primary")}>
          Browse all gifts
        </Link>
      ) : null}
    </div>
  );
}
