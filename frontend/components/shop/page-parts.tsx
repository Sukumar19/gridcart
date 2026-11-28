import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRightIcon } from "@/components/ui/icons";
import { ProductGridSkeleton } from "./product-card";

export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-7xl px-4 py-6 md:px-6 md:py-10 ${className}`}>{children}</div>;
}

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-4">
      <ol className="flex flex-wrap items-center gap-1 text-sm text-muted">
        {items.map((item, index) => (
          <li key={item.label} className="flex items-center gap-1">
            {index > 0 && <ChevronRightIcon width={14} height={14} aria-hidden="true" />}
            {item.href ? (
              <Link href={item.href} className="inline-flex min-h-8 items-center font-medium underline-offset-4 hover:text-brown hover:underline">
                {item.label}
              </Link>
            ) : (
              <span aria-current="page" className="font-semibold text-brown">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function PageTitle({ title, description }: { title: string; description?: string | null }) {
  return (
    <div className="mb-6 rounded-section bg-peach px-5 py-6 md:px-8 md:py-8">
      <h1 className="text-3xl font-extrabold text-brown md:text-4xl">{title}</h1>
      {description && <p className="mt-2 max-w-2xl text-lg text-ink">{description}</p>}
    </div>
  );
}

export function ListingSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)]" aria-busy="true" aria-label="Loading gifts">
      <div className="hidden h-96 animate-pulse rounded-card bg-peach lg:block motion-reduce:animate-none" />
      <ProductGridSkeleton count={8} />
    </div>
  );
}
