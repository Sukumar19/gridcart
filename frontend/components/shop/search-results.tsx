import Link from "next/link";
import { getCategories } from "@/lib/shop/api";
import { parseFilters, type RawSearchParams } from "@/lib/shop/query";
import type { CategoryGroup } from "@/lib/shop/types";
import { ListingView } from "./listing-view";
import { PageTitle } from "./page-parts";
import { SearchBox } from "./search-box";

export async function SearchResults({ searchParams }: { searchParams: RawSearchParams }) {
  const filters = parseFilters(searchParams);

  if (!filters.q) {
    const groups = await getCategories().catch((): CategoryGroup[] => []);
    const types = groups.find((g) => g.slug === "type")?.categories ?? [];
    return (
      <>
        <PageTitle title="Search the shop" description="Type what you are looking for, for example lamp or frame." />
        <SearchBox id="page-search" tone="page" autoFocus className="max-w-xl" />
        {types.length > 0 && (
          <section className="mt-10" aria-labelledby="browse-heading">
            <h2 id="browse-heading" className="mb-4 text-xl font-bold text-brown">
              Or browse by type
            </h2>
            <ul className="flex flex-wrap gap-3">
              {types.map((t) => (
                <li key={t.id}>
                  <Link href={`/category/${t.slug}`} className="inline-flex min-h-11 items-center rounded-full border-2 border-brown px-4 font-semibold text-brown hover:bg-peach">
                    {t.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </>
    );
  }

  return (
    <>
      <PageTitle title={`Results for “${filters.q}”`} />
      <SearchBox id="page-search" tone="page" defaultValue={filters.q} className="mb-6 max-w-xl" />
      <ListingView basePath="/search" filters={filters} />
    </>
  );
}
