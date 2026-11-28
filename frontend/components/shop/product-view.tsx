import { notFound } from "next/navigation";
import { formatRupees } from "@/lib/format";
import { getProduct, getStoreSettings } from "@/lib/shop/api";
import type { ProductPageData, StoreSettings } from "@/lib/shop/types";
import { ProductBuy } from "./product-buy";
import { ProductGrid } from "./product-card";
import { Breadcrumbs, Container } from "./page-parts";

function Accordion({ title, defaultOpen = false, children }: { title: string; defaultOpen?: boolean; children: React.ReactNode }) {
  return (
    <details open={defaultOpen} className="group rounded-card bg-white shadow-sm">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-lg font-bold text-brown [&::-webkit-details-marker]:hidden">
        {title}
        <span aria-hidden="true" className="text-2xl font-normal leading-none transition-transform group-open:rotate-45 motion-reduce:transition-none">+</span>
      </summary>
      <div className="px-5 pb-5 text-ink">{children}</div>
    </details>
  );
}

function jsonLd(product: ProductPageData) {
  const prices = product.variants.map((v) => Number(v.price));
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description ?? undefined,
    image: product.images.map((i) => i.url),
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "INR",
      lowPrice: Math.min(...prices).toFixed(2),
      highPrice: Math.max(...prices).toFixed(2),
      offerCount: product.variants.length,
      availability: product.variants.some((v) => v.inStock) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
  }).replace(/</g, "\\u003c");
}

function DeliveryText({ settings }: { settings: StoreSettings | null }) {
  const delivery = settings?.delivery;
  const shipping = settings?.shipping;
  return (
    <div className="flex flex-col gap-3">
      {delivery && delivery.minDays !== null && delivery.maxDays !== null && (
        <p>We deliver across India in {delivery.minDays === delivery.maxDays ? delivery.minDays : `${delivery.minDays} to ${delivery.maxDays}`} days.</p>
      )}
      {shipping && (
        <p>
          {shipping.flatFee === 0
            ? "Shipping is free on every order."
            : shipping.freeAbove !== null
              ? `Shipping is ${formatRupees(shipping.flatFee)}. Orders of ${formatRupees(shipping.freeAbove)} or more ship free.`
              : `Shipping is ${formatRupees(shipping.flatFee)}.`}
        </p>
      )}
      <p>Gifts are not returnable, except if an item arrives damaged, defective or wrong. Tell us within 48 hours of delivery and send photos, and we will replace it or refund you.</p>
    </div>
  );
}

export async function ProductView({ slug }: { slug: string }) {
  const [product, settings] = await Promise.all([getProduct(slug), getStoreSettings().catch((): StoreSettings | null => null)]);
  if (!product) notFound();

  const type = product.categories.find((c) => c.group === "type");

  return (
    <Container>
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Shop", href: "/products" },
          ...(type ? [{ label: type.name, href: `/category/${type.slug}` }] : []),
          { label: product.name },
        ]}
      />

      <ProductBuy product={product} settings={settings} />

      <div className="mt-10 grid gap-3 lg:max-w-3xl">
        {product.description && (
          <Accordion title="About this gift" defaultOpen>
            <p className="whitespace-pre-line">{product.description}</p>
          </Accordion>
        )}
        {product.isCustomizable && (
          <Accordion title="How personalising works">
            <ol className="list-decimal space-y-1 pl-5">
              <li>Choose your options and add your photo{(product.maxCustomImages ?? 1) > 1 ? "s" : ""}.</li>
              <li>We make your gift with your photo.</li>
              <li>We pack it and ship it to you.</li>
            </ol>
          </Accordion>
        )}
        <Accordion title="Delivery and returns">
          <DeliveryText settings={settings} />
        </Accordion>
      </div>

      {product.related.length > 0 && (
        <section className="mt-14" aria-labelledby="related-heading">
          <h2 id="related-heading" className="mb-5 text-2xl font-extrabold text-brown">
            You may also like
          </h2>
          <ProductGrid products={product.related} />
        </section>
      )}

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(product) }} />
    </Container>
  );
}
