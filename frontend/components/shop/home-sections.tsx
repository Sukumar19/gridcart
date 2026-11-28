import Image from "next/image";
import Link from "next/link";
import { formatRupees } from "@/lib/format";
import { getProducts } from "@/lib/shop/api";
import type { CategoryGroup, ProductCardData, ShopCategory, StoreSettings } from "@/lib/shop/types";
import { buttonClass } from "@/components/ui/button";
import { BoxIcon, CheckIcon, ImageIcon, StarIcon, TagIcon, UploadIcon } from "@/components/ui/icons";
import { ProductGrid } from "./product-card";

const shell = "mx-auto w-full max-w-7xl px-4 md:px-6";

export function Hero({ product }: { product: ProductCardData | null }) {
  return (
    <section className={`${shell} pt-6 md:pt-10`}>
      <div className="grid items-center gap-8 overflow-hidden rounded-section bg-peach p-6 md:grid-cols-2 md:gap-12 md:p-12">
        <div className="flex flex-col items-start gap-5">
          <p className="rounded-full bg-amber px-3 py-1 text-sm font-bold text-brown">Personalised gifts, made to order</p>
          <h1 className="text-4xl font-extrabold leading-tight text-brown md:text-5xl">
            Make every gift <span className="text-action">truly yours</span>
          </h1>
          <p className="max-w-md text-lg text-ink">Add your own photo to a lamp, a frame or a keepsake. We make it just for you and send it across India.</p>
          <Link href="/products" className={buttonClass("primary", "md", "text-lg")}>
            Explore collection
          </Link>
        </div>
        <div className="relative aspect-square overflow-hidden rounded-card bg-white shadow-md md:aspect-[4/5]">
          {product?.image ? (
            <Image src={product.image.url} alt={product.image.alt} fill sizes="(min-width: 768px) 40vw, 100vw" preload className="object-cover" />
          ) : (
            <span className="flex size-full items-center justify-center text-muted" role="img" aria-label="Gift photo coming soon">
              <ImageIcon width={56} height={56} />
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

export function BenefitsStrip({ settings }: { settings: StoreSettings | null }) {
  const freeAbove = settings?.shipping.freeAbove;
  const items = [
    { icon: <UploadIcon />, title: "Personalised for you", text: "Made to order with your own photo" },
    { icon: <CheckIcon />, title: "Secure payments", text: "Pay safely online with Razorpay" },
    ...(freeAbove != null ? [{ icon: <BoxIcon />, title: "Free shipping", text: `On orders of ${formatRupees(freeAbove)} or more` }] : []),
    { icon: <TagIcon />, title: "Delivery across India", text: "Straight to your door" },
  ];
  return (
    <section className={`${shell} py-8`} aria-label="Why shop with us">
      <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {items.map((item) => (
          <li key={item.title} className="flex items-start gap-3 rounded-card bg-white p-4 shadow-sm">
            <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-peach text-brown">{item.icon}</span>
            <div>
              <p className="font-bold text-brown">{item.title}</p>
              <p className="text-sm text-muted">{item.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function CollectionTile({ category }: { category: ShopCategory }) {
  const first = await getProducts(`?type=${category.slug}&sort=newest&pageSize=1`).then((r) => r.items[0]?.image ?? null).catch(() => null);
  return (
    <li className="group relative overflow-hidden rounded-card bg-peach shadow-sm transition-shadow hover:shadow-md has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-brown">
      <div className="relative aspect-[4/3]">
        {first && <Image src={first.url} alt="" fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none" />}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/70 to-transparent p-4 pt-12 text-cream">
          <h3 className="text-lg font-bold leading-tight">
            <Link href={`/category/${category.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none">
              {category.name}
            </Link>
          </h3>
          <p className="text-sm">
            {category.productCount} {category.productCount === 1 ? "gift" : "gifts"}
          </p>
        </div>
      </div>
    </li>
  );
}

export function CollectionTiles({ types }: { types: ShopCategory[] }) {
  if (types.length === 0) return null;
  return (
    <section className={`${shell} py-8`} aria-labelledby="collections-heading">
      <h2 id="collections-heading" className="mb-5 text-2xl font-extrabold text-brown md:text-3xl">
        Shop by collection
      </h2>
      <ul className="grid grid-cols-2 gap-4 md:gap-5 lg:grid-cols-4">
        {types.map((category) => (
          <CollectionTile key={category.id} category={category} />
        ))}
      </ul>
    </section>
  );
}

export function ChipRow({ title, group }: { title: string; group: CategoryGroup | undefined }) {
  if (!group || group.categories.length === 0) return null;
  return (
    <section className={`${shell} py-6`} aria-label={title}>
      <h2 className="mb-3 text-xl font-bold text-brown">{title}</h2>
      <ul className="flex flex-wrap gap-3">
        {group.categories.map((c) => (
          <li key={c.id}>
            <Link href={`/category/${c.slug}`} className="inline-flex min-h-11 items-center rounded-full border-2 border-brown bg-white px-5 font-semibold text-brown hover:bg-peach">
              {c.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ProductShelf({ title, products, href }: { title: string; products: ProductCardData[]; href?: string }) {
  return (
    <section className={`${shell} py-8`} aria-labelledby="shelf-heading">
      <div className="mb-5 flex items-end justify-between gap-4">
        <h2 id="shelf-heading" className="text-2xl font-extrabold text-brown md:text-3xl">
          {title}
        </h2>
        {href && (
          <Link href={href} className="min-h-11 shrink-0 py-2.5 font-semibold text-action underline underline-offset-4 hover:text-action-hover">
            View all
          </Link>
        )}
      </div>
      <ProductGrid products={products} />
    </section>
  );
}

export function HowItWorks() {
  const steps = [
    { icon: <StarIcon />, title: "Choose your gift", text: "Pick a lamp, frame or keepsake you love." },
    { icon: <UploadIcon />, title: "Upload your photo", text: "Add the photo you want on it. It only takes a minute." },
    { icon: <BoxIcon />, title: "We make and ship it", text: "Your gift is made just for you and sent to your door." },
  ];
  return (
    <section className={`${shell} py-10`} aria-labelledby="how-heading">
      <h2 id="how-heading" className="mb-6 text-center text-2xl font-extrabold text-brown md:text-3xl">
        How personalising works
      </h2>
      <ol className="grid gap-4 md:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="flex flex-col items-center gap-3 rounded-card bg-white p-6 text-center shadow-sm">
            <span className="flex size-14 items-center justify-center rounded-full bg-peach text-brown">{step.icon}</span>
            <p className="font-bold text-brown">
              {index + 1}. {step.title}
            </p>
            <p className="text-muted">{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
