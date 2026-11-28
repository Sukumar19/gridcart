import Link from "next/link";
import { hrefFor, type Filters } from "@/lib/shop/query";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";

function windowOf(page: number, totalPages: number): (number | "gap")[] {
  const pages = new Set([1, totalPages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= totalPages));
  const sorted = [...pages].sort((a, b) => a - b);
  return sorted.flatMap((p, i) => (i > 0 && p - sorted[i - 1]! > 1 ? ["gap" as const, p] : [p]));
}

// Plain links, so every page of results can be opened, shared and indexed.
export function Pagination({ basePath, filters, totalPages }: { basePath: string; filters: Filters; totalPages: number }) {
  if (totalPages <= 1) return null;
  const href = (page: number) => hrefFor(basePath, { ...filters, page });
  const base = "flex min-h-11 min-w-11 items-center justify-center rounded-control px-3 font-semibold";

  return (
    <nav aria-label="Pages of results" className="mt-10 flex flex-wrap items-center justify-center gap-2">
      {filters.page > 1 && (
        <Link href={href(filters.page - 1)} className={`${base} border-2 border-brown text-brown hover:bg-peach`} rel="prev">
          <ChevronLeftIcon width={18} height={18} />
          <span className="ml-1">Previous</span>
        </Link>
      )}
      {windowOf(filters.page, totalPages).map((p, i) =>
        p === "gap" ? (
          <span key={`gap-${i}`} aria-hidden="true" className="px-1 text-muted">…</span>
        ) : (
          <Link
            key={p}
            href={href(p)}
            aria-current={p === filters.page ? "page" : undefined}
            aria-label={`Page ${p}`}
            className={`${base} ${p === filters.page ? "bg-brown text-cream" : "text-brown hover:bg-peach"}`}
          >
            {p}
          </Link>
        ),
      )}
      {filters.page < totalPages && (
        <Link href={href(filters.page + 1)} className={`${base} border-2 border-brown text-brown hover:bg-peach`} rel="next">
          <span className="mr-1">Next</span>
          <ChevronRightIcon width={18} height={18} />
        </Link>
      )}
    </nav>
  );
}
