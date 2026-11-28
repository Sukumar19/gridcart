import Image from "next/image";
import Link from "next/link";
import { getCategories, getStoreSettings } from "@/lib/shop/api";
import type { CategoryGroup, StoreSettings } from "@/lib/shop/types";

export async function SiteFooter() {
  const [groups, settings] = await Promise.all([
    getCategories().catch((): CategoryGroup[] => []),
    getStoreSettings().catch((): StoreSettings | null => null),
  ]);
  const types = groups.find((g) => g.slug === "type")?.categories ?? [];
  const store = settings?.store;
  const address = store ? [store.address.line1, store.address.line2, [store.address.city, store.address.postalCode].filter(Boolean).join(" "), store.address.state].filter(Boolean) : [];

  return (
    <footer className="mt-16 bg-brown text-cream">
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-12 md:grid-cols-[1.2fr_1fr_1.2fr] md:px-6">
        <div className="flex flex-col gap-4">
          <Image src="/brand/logo-horizontal-light.png" alt="Gridcart" width={727} height={224} className="h-12 w-auto self-start" />
          <p className="max-w-xs">Gifts you can personalise with your own photo, made to order and delivered across India.</p>
        </div>

        {types.length > 0 && (
          <nav aria-label="Shop by type">
            <h2 className="mb-3 text-lg font-bold">Shop</h2>
            <ul className="flex flex-col gap-1">
              {types.map((t) => (
                <li key={t.id}>
                  <Link href={`/category/${t.slug}`} className="inline-block min-h-8 underline-offset-4 hover:underline">
                    {t.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}

        {store && (
          <div>
            <h2 className="mb-3 text-lg font-bold">{store.legalName ?? store.displayName}</h2>
            <address className="flex flex-col gap-1 not-italic">
              {address.map((line) => (
                <span key={line}>{line}</span>
              ))}
              {store.gstin && <span className="mt-2">GSTIN: {store.gstin}</span>}
              {store.supportEmail && (
                <a href={`mailto:${store.supportEmail}`} className="mt-2 underline underline-offset-4">
                  {store.supportEmail}
                </a>
              )}
              {store.supportPhone && (
                <a href={`tel:${store.supportPhone.replace(/\s/g, "")}`} className="underline underline-offset-4">
                  {store.supportPhone}
                </a>
              )}
            </address>
          </div>
        )}
      </div>
      <div className="border-t border-cream/20">
        <p className="mx-auto w-full max-w-7xl px-4 py-4 text-sm md:px-6">Secure payments by Razorpay</p>
      </div>
    </footer>
  );
}
