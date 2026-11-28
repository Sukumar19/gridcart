import type { Metadata } from "next";
import { getCategories, getProducts, getStoreSettings } from "@/lib/shop/api";
import type { CategoryGroup, ProductCardData, StoreSettings } from "@/lib/shop/types";
import { BenefitsStrip, ChipRow, CollectionTiles, Hero, HowItWorks, ProductShelf } from "@/components/shop/home-sections";

export const metadata: Metadata = {
  title: { absolute: "Gridcart | Gifts you can personalise with your own photo" },
  description: "Lamps, photo frames, crystal gifts and more, made to order with your own photo and delivered across India.",
};

async function loadHome() {
  const [groups, featured, settings] = await Promise.all([
    getCategories().catch((): CategoryGroup[] => []),
    getProducts("?sort=featured&pageSize=8").then((r) => r.items).catch((): ProductCardData[] => []),
    getStoreSettings().catch((): StoreSettings | null => null),
  ]);
  return { groups, featured, settings };
}

export default async function HomePage() {
  const { groups, featured, settings } = await loadHome();
  const flagged = featured.filter((p) => p.isFeatured);
  const shelf = flagged.length > 0 ? flagged : featured;
  const group = (slug: string) => groups.find((g) => g.slug === slug);

  return (
    <>
      <Hero product={shelf[0] ?? null} />
      <BenefitsStrip settings={settings} />
      <CollectionTiles types={group("type")?.categories ?? []} />
      {shelf.length > 0 && <ProductShelf title={flagged.length > 0 ? "Our favourites" : "New arrivals"} products={shelf} href="/products" />}
      <ChipRow title="Shop by occasion" group={group("occasion")} />
      <ChipRow title="Gifts for" group={group("recipient")} />
      <HowItWorks />
    </>
  );
}
