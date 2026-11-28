import Image from "next/image";
import Link from "next/link";
import { formatRupees } from "@/lib/format";
import type { ProductCardData } from "@/lib/shop/types";
import { ImageIcon } from "@/components/ui/icons";

function Badge({ tone, children }: { tone: "sale" | "personalised" | "soldout"; children: string }) {
  const style = {
    sale: "bg-action text-white",
    personalised: "bg-amber text-brown",
    soldout: "bg-brown text-cream",
  }[tone];
  return <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${style}`}>{children}</span>;
}

export function ProductCard({ product, preload = false }: { product: ProductCardData; preload?: boolean }) {
  const p = product;
  return (
    <li className="group relative flex flex-col overflow-hidden rounded-card bg-white shadow-sm transition-shadow hover:shadow-md has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-brown">
      <div className="relative aspect-square bg-peach">
        {p.image ? (
          <Image
            src={p.image.url}
            alt={p.image.alt}
            fill
            sizes="(min-width: 1280px) 22vw, (min-width: 768px) 30vw, 46vw"
            preload={preload}
            className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
          />
        ) : (
          <span className="flex size-full items-center justify-center text-muted" role="img" aria-label="No photo yet">
            <ImageIcon width={32} height={32} />
          </span>
        )}
        <div className="absolute left-2 top-2 flex flex-col items-start gap-1.5">
          {!p.inStock && <Badge tone="soldout">Sold out</Badge>}
          {p.discountPercent !== null && <Badge tone="sale">{`${p.discountPercent}% off`}</Badge>}
          {p.isCustomizable && <Badge tone="personalised">Personalised</Badge>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3 md:p-4">
        <h3 className="line-clamp-2 font-semibold leading-snug text-brown">
          <Link href={`/product/${p.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none">
            {p.name}
          </Link>
        </h3>
        <p className="mt-auto flex flex-wrap items-baseline gap-x-2">
          <span className="text-lg font-bold text-ink">
            {p.priceVaries && <span className="mr-1 text-sm font-medium text-muted">From</span>}
            {formatRupees(p.price)}
          </span>
          {p.compareAtPrice && (
            <span className="text-sm text-muted line-through">
              <span className="sr-only">Was </span>
              {formatRupees(p.compareAtPrice)}
            </span>
          )}
        </p>
      </div>
    </li>
  );
}

export function ProductGrid({ products }: { products: ProductCardData[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5 xl:grid-cols-4">
      {products.map((product, index) => (
        <ProductCard key={product.id} product={product} preload={index < 2} />
      ))}
    </ul>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <ul aria-hidden="true" className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5 xl:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="overflow-hidden rounded-card bg-white shadow-sm">
          <div className="aspect-square animate-pulse bg-peach motion-reduce:animate-none" />
          <div className="space-y-2 p-4">
            <div className="h-4 w-3/4 animate-pulse rounded bg-peach motion-reduce:animate-none" />
            <div className="h-5 w-1/3 animate-pulse rounded bg-peach motion-reduce:animate-none" />
          </div>
        </li>
      ))}
    </ul>
  );
}
