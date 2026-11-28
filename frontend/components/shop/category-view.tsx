import { notFound } from "next/navigation";
import { getCategories } from "@/lib/shop/api";
import { GROUPS, parseFilters, type RawSearchParams } from "@/lib/shop/query";
import { ListingView } from "./listing-view";
import { Breadcrumbs, PageTitle } from "./page-parts";

export async function findCategory(slug: string) {
  const groups = await getCategories();
  for (const group of groups) {
    const category = group.categories.find((c) => c.slug === slug);
    if (category) return { group, category };
  }
  return null;
}

export async function CategoryView({ slug, searchParams }: { slug: string; searchParams: RawSearchParams }) {
  const found = await findCategory(slug);
  const groupKey = GROUPS.find((g) => g === found?.group.slug);
  if (!found || !groupKey) notFound();

  const filters = parseFilters(searchParams);
  // The category page's own filter is always on; choices the visitor adds are applied on top.
  const apiFilters = { ...filters, [groupKey]: [slug, ...filters[groupKey].filter((s) => s !== slug)] };

  return (
    <>
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Shop", href: "/products" }, { label: found.category.name }]} />
      <PageTitle title={found.category.name} description={found.category.description} />
      <ListingView basePath={`/category/${slug}`} filters={filters} apiFilters={apiFilters} lockedSlug={slug} />
    </>
  );
}
